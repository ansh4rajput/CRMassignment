import { staffDashboardUrl } from "@/lib/app-url.server";
import {
  deadlineReminderOverviewEmail,
  type DeadlineReminderAssignment,
} from "@/lib/email-templates";
import { sendEmail } from "@/lib/email.server";
import { supabase } from "@/lib/supabase.server";

export type DeadlineReminderSlot = "morning" | "evening";

const FOUR_DAYS_MS = 4 * 24 * 60 * 60 * 1000;
const DEFAULT_TIME_ZONE = "Asia/Kolkata";
const DEFAULT_RECIPIENTS = ["emailforwoek.abhishek@gmail.com", "ransh649@gmail.com"] as const;

function reminderTimeZone() {
  return process.env.DEADLINE_REMINDER_TIMEZONE?.trim() || DEFAULT_TIME_ZONE;
}

function reminderRecipients() {
  const configured = process.env.DEADLINE_REMINDER_RECIPIENTS?.split(",")
    .map((recipient) => recipient.trim())
    .filter(Boolean);
  return configured?.length ? [...new Set(configured)] : [...DEFAULT_RECIPIENTS];
}

function dateKey(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const value = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${value.year}-${value.month}-${value.day}`;
}

function formatDeadline(date: Date, timeZone: string) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone,
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(date);
}

function formatRemaining(milliseconds: number) {
  const totalMinutes = Math.max(1, Math.ceil(milliseconds / 60_000));
  const days = Math.floor(totalMinutes / 1_440);
  const hours = Math.floor((totalMinutes % 1_440) / 60);
  const minutes = totalMinutes % 60;
  if (days > 0) return `${days}d ${hours}h remaining`;
  if (hours > 0) return `${hours}h ${minutes}m remaining`;
  return `${minutes}m remaining`;
}

async function assignmentNames(
  assignments: Array<{ client_id: string; assigned_writer_id: string | null }>,
) {
  const clientIds = [...new Set(assignments.map((assignment) => assignment.client_id))];
  const writerIds = [
    ...new Set(
      assignments
        .map((assignment) => assignment.assigned_writer_id)
        .filter((id): id is string => Boolean(id)),
    ),
  ];
  const [clientsResult, writersResult] = await Promise.all([
    clientIds.length
      ? supabase.from("clients").select("id, name").in("id", clientIds)
      : Promise.resolve({ data: [], error: null }),
    writerIds.length
      ? supabase.from("writers").select("id, name").in("id", writerIds)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (clientsResult.error) throw clientsResult.error;
  if (writersResult.error) throw writersResult.error;
  return {
    clients: new Map((clientsResult.data ?? []).map((client) => [client.id, client.name])),
    writers: new Map((writersResult.data ?? []).map((writer) => [writer.id, writer.name])),
  };
}

export async function sendDeadlineReminderOverview(slot: DeadlineReminderSlot, now = new Date()) {
  const deadlineLimit = new Date(now.getTime() + FOUR_DAYS_MS);
  const { data, error } = await supabase
    .from("assignments")
    .select("id, client_id, assigned_writer_id, title, deadline, priority, status")
    .neq("status", "completed")
    .neq("status", "cancelled")
    .neq("status", "to_be_continued")
    .gt("deadline", now.toISOString())
    .lte("deadline", deadlineLimit.toISOString())
    .order("deadline", { ascending: true });
  if (error) throw error;

  const assignments = (data ?? []).filter(
    (assignment): assignment is typeof assignment & { deadline: string } =>
      Boolean(assignment.deadline),
  );
  if (!assignments.length) {
    return { assignmentCount: 0, recipientCount: 0, sent: 0, failed: 0 };
  }

  const timeZone = reminderTimeZone();
  const names = await assignmentNames(assignments);
  const emailAssignments: DeadlineReminderAssignment[] = assignments.map((assignment) => {
    const deadline = new Date(assignment.deadline);
    return {
      title: assignment.title,
      clientName: names.clients.get(assignment.client_id) ?? "Unknown client",
      writerName: assignment.assigned_writer_id
        ? (names.writers.get(assignment.assigned_writer_id) ?? "Unknown writer")
        : "Unassigned",
      priority: assignment.priority,
      deadline: formatDeadline(deadline, timeZone),
      remaining: formatRemaining(deadline.getTime() - now.getTime()),
    };
  });
  const content = deadlineReminderOverviewEmail({
    assignments: emailAssignments,
    dashboardUrl: staffDashboardUrl(),
    timeZone,
  });
  const recipients = reminderRecipients();
  const reminderDate = dateKey(now, timeZone);
  const results = await Promise.all(
    recipients.map((recipient) =>
      sendEmail({
        to: recipient,
        ...content,
        type: "deadline_reminder",
        idempotencyKey: `deadline-reminder-${reminderDate}-${slot}-${recipient}`,
      }),
    ),
  );
  const sent = results.filter((result) => result.ok).length;
  return {
    assignmentCount: assignments.length,
    recipientCount: recipients.length,
    sent,
    failed: results.length - sent,
  };
}

export async function handleDeadlineReminderRequest(request: Request, slot: DeadlineReminderSlot) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) {
    console.error("Deadline reminder cron is not configured: missing CRON_SECRET");
    return Response.json({ ok: false, error: "Cron is not configured" }, { status: 503 });
  }
  if (request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    const result = await sendDeadlineReminderOverview(slot);
    return Response.json(
      { ok: result.failed === 0, slot, ...result },
      {
        status: result.failed === 0 ? 200 : 502,
        headers: { "cache-control": "no-store" },
      },
    );
  } catch (caught) {
    console.error(`Deadline reminder ${slot} run failed`, caught);
    return Response.json(
      { ok: false, slot, error: "Deadline reminder run failed" },
      { status: 500, headers: { "cache-control": "no-store" } },
    );
  }
}
