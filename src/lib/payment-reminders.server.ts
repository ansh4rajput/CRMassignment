// Server-only. Twice-daily payment reminder emails to clients, driven by Vercel cron
// (see vercel.json). Off unless PAYMENT_REMINDERS_ENABLED=true so a deploy never starts mailing by surprise.
import { clientPortalUrl } from "@/lib/app-url.server";
import { DISCOUNT_PERCENT, REQUIRED_VERIFIED_CONTACTS } from "@/lib/discount";
import { paymentReminderEmail, type PaymentReminderItem } from "@/lib/email-templates";
import { sendEmail } from "@/lib/email.server";
import { supabase } from "@/lib/supabase.server";

export type PaymentReminderSlot = "morning" | "evening";

const DEFAULT_TIME_ZONE = "Asia/Kolkata";
const money = (n: number) => Math.round(n * 100) / 100;

const timeZone = () => process.env.PAYMENT_REMINDER_TIMEZONE?.trim() || DEFAULT_TIME_ZONE;
const dateKey = (date: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: timeZone() }).format(date);

export interface PaymentReminderOptions {
  now?: Date;
  dryRun?: boolean;
}

/**
 * A client is reminded about an assignment when money is still owed AND the assignment is
 * completed, or one of its payment-schedule instalments has reached its due date.
 * Clients without an email, or with reminders paused, are skipped.
 */
export async function sendPaymentReminders(slot: PaymentReminderSlot, { now = new Date(), dryRun = false }: PaymentReminderOptions = {}) {
  const today = dateKey(now);

  const { data: assignments, error } = await supabase
    .from("assignments")
    .select("id, client_id, title, price, currency, status")
    .neq("status", "cancelled")
    .not("price", "is", null)
    .limit(5000);
  if (error) throw error;
  const open = assignments ?? [];
  if (!open.length) return { clients: 0, sent: 0, failed: 0, skipped: 0, dryRun };

  const ids = open.map((a) => a.id);
  const [paymentRows, scheduleRows] = await Promise.all([
    supabase.from("payments").select("assignment_id, amount").in("assignment_id", ids).limit(50000),
    supabase
      .from("payment_schedule_items")
      .select("assignment_id, due_date")
      .in("assignment_id", ids)
      .is("cancelled_at", null)
      .lte("due_date", today)
      .order("due_date", { ascending: true }),
  ]);
  const paid = new Map<string, number>();
  for (const p of paymentRows.data ?? []) paid.set(p.assignment_id, (paid.get(p.assignment_id) ?? 0) + Number(p.amount));
  const dueSince = new Map<string, string>();
  for (const s of scheduleRows.data ?? []) if (!dueSince.has(s.assignment_id)) dueSince.set(s.assignment_id, s.due_date);

  const byClient = new Map<string, PaymentReminderItem[]>();
  for (const a of open) {
    const remaining = money(Number(a.price) - (paid.get(a.id) ?? 0));
    if (remaining <= 0) continue;
    const due = dueSince.get(a.id);
    if (a.status !== "completed" && !due) continue;
    const item: PaymentReminderItem = {
      title: a.title,
      currency: a.currency,
      remaining,
      note: due ? `Instalment due ${due}` : "Assignment delivered — payment due",
    };
    byClient.set(a.client_id, [...(byClient.get(a.client_id) ?? []), item]);
  }
  if (!byClient.size) return { clients: 0, sent: 0, failed: 0, skipped: 0, dryRun };

  const clientIds = [...byClient.keys()];
  const [clientRows, verifiedRows] = await Promise.all([
    supabase.from("clients").select("id, name, email, client_token, discount_redeemed_at, payment_reminders_paused").in("id", clientIds),
    supabase.from("client_contacts").select("client_id").in("client_id", clientIds).eq("status", "verified"),
  ]);
  const verified = new Map<string, number>();
  for (const v of verifiedRows.data ?? []) verified.set(v.client_id, (verified.get(v.client_id) ?? 0) + 1);

  let sent = 0;
  let failed = 0;
  let skipped = 0;
  for (const client of clientRows.data ?? []) {
    if (!client.email || client.payment_reminders_paused) {
      skipped++;
      continue;
    }
    if (dryRun) {
      sent++;
      continue;
    }
    const discountReady = !client.discount_redeemed_at && (verified.get(client.id) ?? 0) >= REQUIRED_VERIFIED_CONTACTS;
    const content = paymentReminderEmail({
      name: client.name,
      items: byClient.get(client.id)!,
      portalUrl: clientPortalUrl(client.client_token),
      discountPercent: discountReady ? DISCOUNT_PERCENT : null,
    });
    const result = await sendEmail({
      to: client.email,
      ...content,
      type: "payment_reminder",
      relatedId: client.id,
      idempotencyKey: `payment-reminder-${today}-${slot}-${client.id}`,
    });
    if (result.ok) sent++;
    else failed++;
  }
  return { clients: byClient.size, sent, failed, skipped, dryRun };
}

export async function handlePaymentReminderRequest(request: Request, slot: PaymentReminderSlot) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return Response.json({ ok: false, error: "Cron is not configured" }, { status: 503 });
  if (request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  if (process.env.PAYMENT_REMINDERS_ENABLED?.trim() !== "true") {
    return Response.json({ ok: true, slot, disabled: true }, { headers: { "cache-control": "no-store" } });
  }

  try {
    const dryRun = new URL(request.url).searchParams.get("dry") === "1";
    const result = await sendPaymentReminders(slot, { dryRun });
    return Response.json(
      { ok: result.failed === 0, slot, ...result },
      { status: result.failed === 0 ? 200 : 502, headers: { "cache-control": "no-store" } },
    );
  } catch (caught) {
    console.error(`Payment reminder ${slot} run failed`, caught);
    return Response.json({ ok: false, slot, error: "Payment reminder run failed" }, { status: 500 });
  }
}
