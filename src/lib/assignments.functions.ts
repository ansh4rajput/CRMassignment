import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { ClientRow } from "@/lib/clients.functions";
import type { supabase as SupabaseAdminClient } from "@/lib/supabase.server";
import { CURRENCIES, formatPrice, type CurrencyCode } from "@/lib/format";
import {
  CHAT_MESSAGE_EDIT_WINDOW_MS,
  MAX_CHAT_MESSAGE_CHARACTERS,
  isWithinChatMessageEditWindow,
} from "@/lib/chat-limits";

const currencySchema = z.enum(CURRENCIES.map((c) => c.code) as [CurrencyCode, ...CurrencyCode[]]);

function isFutureDeadline(value: string) {
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) && timestamp > Date.now();
}

const futureDeadlineSchema = z
  .string()
  .datetime()
  .refine(isFutureDeadline, "Due date must be in the future");

export interface AssignmentRow {
  id: string;
  client_id: string;
  title: string;
  description: string | null;
  price: number | null;
  currency: CurrencyCode;
  deadline: string | null;
  status: string;
  priority: string;
  assigned_staff: string | null;
  assigned_writer_id: string | null;
  word_count: number | null;
  assessment_type: "dissertation" | "ppt" | "poster" | "other";
  word_count_updated_at: string | null;
  internal_notes: string | null;
  progress: number;
  created_at: string;
  updated_at: string;
  client_chat_visible_to_writer: boolean;
}

export interface ClientAssignmentRow extends AssignmentRow {
  writer_name: string | null;
  writer_code: string | null;
}

export interface ChatAttachmentRow {
  id: string;
  file_name: string;
  file_size: number;
  mime_type: string | null;
}

export interface MessageRow {
  id: string;
  assignment_id: string | null;
  client_id: string | null;
  sender_type: "staff" | "client";
  sender_name: string;
  body: string | null;
  file_id: string | null;
  visible_to_writer: boolean;
  created_at: string;
  delivered_at: string | null;
  read_at: string | null;
  writer_seen_at?: string | null;
  reply_to_message_id: string | null;
  deleted_at: string | null;
  deleted_by_type: "staff" | "client" | "writer" | null;
  edited_at: string | null;
  /** @deprecated use `attachments` */
  attachment?: ChatAttachmentRow | null;
  attachments?: ChatAttachmentRow[];
}

export interface TimelineEventRow {
  id: string;
  assignment_id: string;
  event_type: string;
  description: string;
  actor_type: string | null;
  actor_name: string | null;
  visibility: string;
  created_at: string;
}

export interface FileRow {
  id: string;
  assignment_id: string;
  uploader_type: "staff" | "client" | "writer";
  uploader_name: string;
  uploaded_by_writer_id: string | null;
  file_name: string;
  storage_path: string;
  file_size: number;
  mime_type: string | null;
  visibility: string;
  created_at: string;
  submission_type: "draft" | "revision" | "final" | null;
  reported_word_count: number | null;
  verified_word_count: number | null;
  counts_toward_completed_total: boolean;
  word_count_verified_at: string | null;
  /** Set on a marks-screenshot row to link it to the submission it documents. */
  related_submission_id: string | null;
}

export interface PaymentRow {
  id: string;
  assignment_id: string;
  amount: number;
  note: string | null;
  recorded_by: string;
  created_at: string;
}

async function serverDeps() {
  const [{ supabase }, { requireStaffUser }, storage, notifications] = await Promise.all([
    import("@/lib/supabase.server"),
    import("@/lib/auth-middleware.server"),
    import("@/lib/storage.server"),
    import("@/lib/email-notifications.server"),
  ]);
  return { supabase, requireStaffUser, storage, notifications };
}

// Shared context fetched for any assignment email that needs client details.
async function assignmentEmailContext(
  supabase: typeof SupabaseAdminClient,
  assignmentId: string,
): Promise<{
  assignmentTitle: string;
  currency: CurrencyCode;
  clientName: string;
  clientEmail: string | null;
  clientToken: string;
} | null> {
  const { data } = await supabase
    .from("assignments")
    .select("title, currency, clients(name, email, client_token)")
    .eq("id", assignmentId)
    .maybeSingle();
  if (!data) return null;
  const client = data.clients as unknown as {
    name: string;
    email: string | null;
    client_token: string;
  } | null;
  if (!client) return null;
  return {
    assignmentTitle: data.title as string,
    currency: (data.currency as CurrencyCode) ?? "USD",
    clientName: client.name,
    clientEmail: client.email,
    clientToken: client.client_token,
  };
}

// Alias kept for payment callers which only use the currency fields.
const paymentEmailContext = assignmentEmailContext;

export async function withPaymentTotals<T extends AssignmentRow>(
  supabase: typeof SupabaseAdminClient,
  assignments: T[],
) {
  const assignmentIds = assignments.map((a) => a.id);
  const { data: payments } =
    assignmentIds.length > 0
      ? await supabase
          .from("payments")
          .select("assignment_id, amount")
          .in("assignment_id", assignmentIds)
      : { data: [] as { assignment_id: string; amount: number }[] };

  const paidByAssignment = new Map<string, number>();
  for (const p of payments ?? []) {
    paidByAssignment.set(
      p.assignment_id,
      (paidByAssignment.get(p.assignment_id) ?? 0) + Number(p.amount),
    );
  }

  return assignments.map((a) => {
    const paidAmount = paidByAssignment.get(a.id) ?? 0;
    return {
      ...a,
      paidAmount,
      remainingDue: a.price != null ? Math.max(a.price - paidAmount, 0) : null,
    };
  });
}

const STATUS_PROGRESS: Record<string, number> = {
  pending: 10,
  in_progress: 40,
  draft_ready: 70,
  revision: 85,
  completed: 100,
  cancelled: 0,
};

const STATUS_LABEL: Record<string, string> = {
  pending: "Open",
  in_progress: "In Progress",
  draft_ready: "In Checking",
  revision: "Revision",
  completed: "Completed",
  cancelled: "Cancelled",
};

export const getAssignmentDetail = createServerFn({ method: "GET" })
  .validator(z.object({ id: z.string() }))
  .handler(async ({ data }) => {
    const { supabase, requireStaffUser } = await serverDeps();
    await requireStaffUser();
    const { data: assignment } = await supabase
      .from("assignments")
      .select("*")
      .eq("id", data.id)
      .maybeSingle();
    if (!assignment) throw new Error("Assignment not found");
    const { data: client } = await supabase
      .from("clients")
      .select("*")
      .eq("id", assignment.client_id)
      .maybeSingle();
    return { ...assignment, clients: client as ClientRow };
  });

export const listClientAssignments = createServerFn({ method: "GET" })
  .validator(z.object({ clientId: z.string() }))
  .handler(async ({ data }) => {
    const { supabase, requireStaffUser } = await serverDeps();
    await requireStaffUser();
    const { data: assignments, error } = await supabase
      .from("assignments")
      .select("*")
      .eq("client_id", data.clientId)
      .order("created_at", { ascending: false });
    if (error) throw error;

    const assignmentRows = assignments as AssignmentRow[];
    const writerIds = [
      ...new Set(
        assignmentRows
          .map((assignment) => assignment.assigned_writer_id)
          .filter((writerId): writerId is string => Boolean(writerId)),
      ),
    ];
    const { data: writers, error: writersError } =
      writerIds.length > 0
        ? await supabase.from("writers").select("id, name, writer_code").in("id", writerIds)
        : { data: [], error: null };
    if (writersError) throw writersError;

    const writersById = new Map((writers ?? []).map((writer) => [writer.id, writer]));

    return assignmentRows.map((assignment): ClientAssignmentRow => {
      const writer = assignment.assigned_writer_id
        ? writersById.get(assignment.assigned_writer_id)
        : null;

      return {
        ...assignment,
        writer_name: writer?.name ?? null,
        writer_code: writer?.writer_code ?? null,
      };
    });
  });

export const createAssignment = createServerFn({ method: "POST" })
  .validator(
    z.object({
      clientId: z.string(),
      clientName: z.string(),
      title: z.string().trim().min(1),
      description: z.string().trim().nullable(),
      price: z.number().nullable(),
      currency: currencySchema,
      deadline: z.string().datetime(),
      status: z.string(),
      priority: z.string(),
      assignedStaff: z.string().trim().nullable(),
      writerId: z.string().uuid().nullable(),
      wordCount: z.number().int().positive().max(10_000_000).nullable(),
      internalNotes: z.string().trim().nullable(),
    }),
  )
  .handler(async ({ data }) => {
    const { supabase, requireStaffUser } = await serverDeps();
    const staffUser = await requireStaffUser();

    const { data: writer, error: writerError } = data.writerId
      ? await supabase
          .from("writers")
          .select("id, name, status, writer_code")
          .eq("id", data.writerId)
          .maybeSingle()
      : { data: null, error: null };
    if (writerError) throw writerError;
    if (data.writerId && (!writer || writer.status !== "active")) {
      throw new Error("Select an active writer");
    }

    const { data: assignment, error } = await supabase
      .from("assignments")
      .insert({
        client_id: data.clientId,
        title: data.title,
        description: data.description,
        price: data.price,
        currency: data.currency,
        deadline: data.deadline,
        status: data.status,
        priority: data.priority,
        assigned_staff: writer?.name ?? data.assignedStaff,
        assigned_writer_id: writer?.id ?? null,
        word_count: data.wordCount,
        word_count_updated_at: data.wordCount ? new Date().toISOString() : null,
        internal_notes: data.internalNotes,
        progress: STATUS_PROGRESS[data.status] ?? 0,
      })
      .select("id")
      .single();
    if (error) throw error;

    if (writer) {
      const { error: historyError } = await supabase.from("writer_assignment_history").insert({
        assignment_id: assignment.id,
        writer_id: writer.id,
        word_count: data.wordCount,
        assigned_by_staff_id: staffUser.id,
      });
      if (historyError) throw historyError;
    }

    await supabase.from("timeline_events").insert({
      assignment_id: assignment.id,
      event_type: "created",
      description: writer
        ? `Assignment created for ${data.clientName} and assigned to ${writer.writer_code}${data.wordCount ? ` (${data.wordCount.toLocaleString()} estimated words)` : ""}`
        : `Assignment created for ${data.clientName}`,
      actor_type: "staff",
      actor_name: data.assignedStaff || staffUser.name,
      visibility: "shared",
    });

    if (writer) {
      const { notifyWriter } = await import("@/lib/push-notifications.server");
      await notifyWriter(writer.id, assignment.id, {
        title: "New assignment",
        body: `You were assigned: ${data.title}`,
        tag: `writer-assignment-${assignment.id}`,
        category: "assignment",
      });
    }

    return { id: assignment.id };
  });

export const updateAssignment = createServerFn({ method: "POST" })
  .validator(
    z.object({
      id: z.string(),
      title: z.string().trim().min(1),
      description: z.string().trim().nullable(),
      price: z.number().nullable(),
      currency: currencySchema,
      deadline: z.string().datetime().nullable(),
      status: z.string(),
      priority: z.string(),
      wordCount: z.number().int().positive().max(10_000_000).nullable(),
      assessmentType: z.enum(["dissertation", "ppt", "poster", "other"]),
      internalNotes: z.string().trim().nullable(),
    }),
  )
  .handler(async ({ data }) => {
    const { supabase, requireStaffUser, notifications } = await serverDeps();
    const staffUser = await requireStaffUser();

    const { data: current, error: currentError } = await supabase
      .from("assignments")
      .select("status, word_count")
      .eq("id", data.id)
      .maybeSingle();
    if (currentError) throw currentError;
    if (!current) throw new Error("Assignment not found");

    const statusChanged = current.status !== data.status;
    const wordCountChanged = (current.word_count ?? null) !== data.wordCount;

    const { error } = await supabase
      .from("assignments")
      .update({
        title: data.title,
        description: data.description,
        price: data.price,
        currency: data.currency,
        deadline: data.deadline,
        status: data.status,
        priority: data.priority,
        word_count: data.wordCount,
        assessment_type: data.assessmentType,
        word_count_updated_at: wordCountChanged
          ? data.wordCount
            ? new Date().toISOString()
            : null
          : undefined,
        internal_notes: data.internalNotes,
        progress: STATUS_PROGRESS[data.status] ?? 0,
      })
      .eq("id", data.id);
    if (error) throw error;

    await supabase.from("timeline_events").insert({
      assignment_id: data.id,
      event_type: statusChanged
        ? data.status === "completed"
          ? "completed"
          : "status_changed"
        : "assignment_updated",
      description: statusChanged
        ? `Status changed to ${STATUS_LABEL[data.status] ?? data.status}`
        : `Assignment details updated by ${staffUser.name}`,
      actor_type: "staff",
      actor_name: staffUser.name,
      visibility: statusChanged ? "shared" : "internal",
    });

    if (statusChanged) {
      const context = await assignmentEmailContext(supabase, data.id);
      if (context) {
        await notifications.notifyAssignmentStatusChanged({
          assignmentId: data.id,
          clientName: context.clientName,
          clientEmail: context.clientEmail,
          clientToken: context.clientToken,
          assignmentTitle: context.assignmentTitle,
          statusLabel: STATUS_LABEL[data.status] ?? data.status,
        });
      }
    }

    return { ok: true };
  });

export const updateAssignmentTitle = createServerFn({ method: "POST" })
  .validator(
    z.object({
      id: z.string(),
      title: z.string().trim().min(1, "Assignment name is required").max(200),
    }),
  )
  .handler(async ({ data }) => {
    const { supabase, requireStaffUser } = await serverDeps();
    const staffUser = await requireStaffUser();

    const { data: current, error: currentError } = await supabase
      .from("assignments")
      .select("id, title")
      .eq("id", data.id)
      .maybeSingle();

    if (currentError) throw currentError;
    if (!current) throw new Error("Assignment not found");
    if (current.title === data.title) return { title: current.title };

    const { data: assignment, error } = await supabase
      .from("assignments")
      .update({ title: data.title })
      .eq("id", data.id)
      .select("title")
      .single();

    if (error) throw error;

    await supabase.from("timeline_events").insert({
      assignment_id: data.id,
      event_type: "assignment_title_changed",
      description: `Assignment renamed from "${current.title}" to "${assignment.title}"`,
      actor_type: "staff",
      actor_name: staffUser.name,
      visibility: "shared",
    });

    return { title: assignment.title };
  });

export const updateAssignmentDeadline = createServerFn({ method: "POST" })
  .validator(
    z.object({
      id: z.string(),
      deadline: futureDeadlineSchema,
    }),
  )
  .handler(async ({ data }) => {
    const { supabase, requireStaffUser } = await serverDeps();
    const staffUser = await requireStaffUser();
    if (!isFutureDeadline(data.deadline)) {
      throw new Error("Due date must be in the future");
    }

    const { data: assignment, error } = await supabase
      .from("assignments")
      .update({ deadline: data.deadline })
      .eq("id", data.id)
      .select("deadline")
      .maybeSingle();
    if (error) throw error;
    if (!assignment) throw new Error("Assignment not found");

    await supabase.from("timeline_events").insert({
      assignment_id: data.id,
      event_type: "deadline_changed",
      description: "Assignment due date was updated",
      actor_type: "staff",
      actor_name: staffUser.name,
      visibility: "shared",
    });

    return { deadline: assignment.deadline };
  });

export const updateAssignmentPrice = createServerFn({ method: "POST" })
  .validator(
    z.object({
      id: z.string(),
      price: z.number().positive().nullable(),
      currency: currencySchema,
    }),
  )
  .handler(async ({ data }) => {
    const { supabase, requireStaffUser } = await serverDeps();
    const staffUser = await requireStaffUser();

    const { data: assignment, error } = await supabase
      .from("assignments")
      .update({ price: data.price, currency: data.currency })
      .eq("id", data.id)
      .select("price, currency")
      .maybeSingle();
    if (error) throw error;
    if (!assignment) throw new Error("Assignment not found");

    await supabase.from("timeline_events").insert({
      assignment_id: data.id,
      event_type: "price_changed",
      description: `${staffUser.name} updated the total price to ${data.price != null ? formatPrice(data.price, data.currency) : "not set"}`,
      actor_type: "staff",
      actor_name: staffUser.name,
      visibility: "shared",
    });

    return { price: assignment.price, currency: assignment.currency as CurrencyCode };
  });

export const updateAssignmentStatus = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.string(), status: z.string() }))
  .handler(async ({ data }) => {
    const { supabase, requireStaffUser, notifications } = await serverDeps();
    const staffUser = await requireStaffUser();
    const { data: assignment } = await supabase
      .from("assignments")
      .select("progress")
      .eq("id", data.id)
      .maybeSingle();
    if (!assignment) throw new Error("Assignment not found");
    const progress = STATUS_PROGRESS[data.status] ?? assignment.progress;

    const { error } = await supabase
      .from("assignments")
      .update({ status: data.status, progress })
      .eq("id", data.id);
    if (error) throw error;

    await supabase.from("timeline_events").insert({
      assignment_id: data.id,
      event_type: data.status === "completed" ? "completed" : "status_changed",
      description: `Status changed to ${STATUS_LABEL[data.status] ?? data.status}`,
      actor_type: "staff",
      actor_name: staffUser.name,
      visibility: "shared",
    });

    const context = await assignmentEmailContext(supabase, data.id);
    if (context) {
      await notifications.notifyAssignmentStatusChanged({
        assignmentId: data.id,
        clientName: context.clientName,
        clientEmail: context.clientEmail,
        clientToken: context.clientToken,
        assignmentTitle: context.assignmentTitle,
        statusLabel: STATUS_LABEL[data.status] ?? data.status,
      });
    }

    return { ok: true };
  });

export const updateAssignmentNotes = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.string(), internalNotes: z.string() }))
  .handler(async ({ data }) => {
    const { supabase, requireStaffUser } = await serverDeps();
    await requireStaffUser();
    const { error } = await supabase
      .from("assignments")
      .update({ internal_notes: data.internalNotes })
      .eq("id", data.id);
    if (error) throw error;
    return { ok: true };
  });

export const updateClientChatWriterVisibility = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.string(), visible: z.boolean() }))
  .handler(async ({ data }) => {
    const { supabase, requireStaffUser } = await serverDeps();
    await requireStaffUser();
    const { error } = await supabase
      .from("assignments")
      .update({ client_chat_visible_to_writer: data.visible })
      .eq("id", data.id);
    if (error) throw error;
    return { ok: true };
  });

export const deleteAssignment = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.string() }))
  .handler(async ({ data }) => {
    const { supabase, requireStaffUser, storage } = await serverDeps();
    await requireStaffUser();
    const { data: files } = await supabase
      .from("files")
      .select("storage_path")
      .eq("assignment_id", data.id);
    const { error } = await supabase.from("assignments").delete().eq("id", data.id);
    if (error) throw error;
    await storage.deleteFiles((files ?? []).map((f) => f.storage_path));
    return { ok: true };
  });

export const getMessages = createServerFn({ method: "GET" })
  .validator(z.object({ assignmentId: z.string() }))
  .handler(async ({ data }) => {
    const { supabase, requireStaffUser } = await serverDeps();
    await requireStaffUser();
    const { data: messages, error } = await supabase
      .from("messages")
      .select("*")
      .eq("assignment_id", data.assignmentId)
      .order("created_at");
    if (error) throw error;

    // Staff is the recipient of client-sent messages: mark them delivered now that staff has fetched them.
    const undeliveredIds = (messages ?? [])
      .filter((m) => m.sender_type === "client" && !m.delivered_at)
      .map((m) => m.id);
    if (undeliveredIds.length > 0) {
      const now = new Date().toISOString();
      await supabase.from("messages").update({ delivered_at: now }).in("id", undeliveredIds);
      for (const message of messages ?? []) {
        if (undeliveredIds.includes(message.id)) message.delivered_at = now;
      }
    }

    const messageIds = (messages ?? []).map((m) => m.id);
    const legacyFileIds = (messages ?? [])
      .map((message) => message.file_id)
      .filter((fileId): fileId is string => Boolean(fileId));

    const [{ data: legacyFiles }, { data: junctionRows }] = await Promise.all([
      legacyFileIds.length
        ? supabase
            .from("files")
            .select("id, file_name, file_size, mime_type")
            .in("id", legacyFileIds)
        : Promise.resolve({ data: [] as ChatAttachmentRow[] }),
      messageIds.length
        ? supabase
            .from("message_files")
            .select("message_id, files(id, file_name, file_size, mime_type)")
            .in("message_id", messageIds)
        : Promise.resolve({
            data: [] as { message_id: string; files: ChatAttachmentRow | null }[],
          }),
    ]);

    const legacyFileMap = new Map((legacyFiles ?? []).map((file) => [file.id, file]));
    const extraByMessageId = new Map<string, ChatAttachmentRow[]>();
    for (const row of junctionRows ?? []) {
      if (!row.files) continue;
      const list = extraByMessageId.get(row.message_id) ?? [];
      list.push(row.files as unknown as ChatAttachmentRow);
      extraByMessageId.set(row.message_id, list);
    }

    return (messages ?? []).map((message) => {
      const legacy = message.file_id ? legacyFileMap.get(message.file_id) : undefined;
      const attachments = [
        ...(legacy ? [legacy] : []),
        ...(extraByMessageId.get(message.id) ?? []),
      ];
      return {
        ...message,
        attachment: legacy ?? null,
        attachments,
      };
    }) as MessageRow[];
  });

export const markClientChatMessagesRead = createServerFn({ method: "POST" })
  .validator(z.object({ assignmentId: z.string(), messageIds: z.array(z.string().uuid()) }))
  .handler(async ({ data }) => {
    const { supabase, requireStaffUser } = await serverDeps();
    await requireStaffUser();
    if (data.messageIds.length === 0) return { ok: true };
    const { error } = await supabase
      .from("messages")
      .update({ read_at: new Date().toISOString() })
      .eq("assignment_id", data.assignmentId)
      .eq("sender_type", "client")
      .is("read_at", null)
      .in("id", data.messageIds);
    if (error) throw error;
    return { ok: true };
  });

export const updateMessageWriterVisibility = createServerFn({
  method: "POST",
})
  .validator(
    z.object({
      assignmentId: z.string().uuid(),
      messageId: z.string().uuid(),
      visibleToWriter: z.boolean(),
    }),
  )
  .handler(async ({ data }) => {
    const { supabase, requireStaffUser } = await serverDeps();

    // Only authenticated staff may change message visibility.
    const staffUser = await requireStaffUser();

    const { data: updatedMessage, error } = await supabase
      .from("messages")
      .update({
        visible_to_writer: data.visibleToWriter,
      })
      .eq("id", data.messageId)
      .eq("assignment_id", data.assignmentId)
      .select("id")
      .maybeSingle();

    if (error) throw error;

    if (!updatedMessage) {
      throw new Error("Message not found");
    }

    // Optional internal audit record.
    const { error: timelineError } = await supabase.from("timeline_events").insert({
      assignment_id: data.assignmentId,
      event_type: data.visibleToWriter ? "message_shown_to_writer" : "message_hidden_from_writer",
      description: data.visibleToWriter
        ? `${staffUser.name} made a chat message visible to the writer`
        : `${staffUser.name} hid a chat message from the writer`,
      actor_type: "staff",
      actor_name: staffUser.name,
      visibility: "internal",
    });

    if (timelineError) {
      console.error("Could not record message visibility timeline event:", timelineError);
    }

    return {
      ok: true,
      visibleToWriter: data.visibleToWriter,
    };
  });

export const sendStaffMessage = createServerFn({ method: "POST" })
  .validator(
    z
      .object({
        assignmentId: z.string().uuid(),
        body: z.string().trim().max(MAX_CHAT_MESSAGE_CHARACTERS).default(""),
        fileIds: z.array(z.string().uuid()).default([]),
        replyToMessageId: z.string().uuid().nullable().default(null),
      })
      .refine((value) => value.body.length > 0 || value.fileIds.length > 0, {
        message: "Write a message or attach a document",
      }),
  )
  .handler(async ({ data }) => {
    const { supabase, requireStaffUser, notifications } = await serverDeps();
    const staffUser = await requireStaffUser();

    const previousVisibilities: { id: string; visibility: string }[] = [];
    let sharedFileName: string | null = null;

    if (data.replyToMessageId) {
      const { data: replyTarget, error: replyError } = await supabase
        .from("messages")
        .select("id, deleted_at")
        .eq("id", data.replyToMessageId)
        .eq("assignment_id", data.assignmentId)
        .maybeSingle();
      if (replyError) throw replyError;
      if (!replyTarget || replyTarget.deleted_at) {
        throw new Error("The message you are replying to is no longer available");
      }
    }

    if (data.fileIds.length > 0) {
      const { data: files, error: fileError } = await supabase
        .from("files")
        .select("id, file_name, visibility")
        .in("id", data.fileIds)
        .eq("assignment_id", data.assignmentId);
      if (fileError) throw fileError;
      if ((files ?? []).length !== data.fileIds.length) {
        throw new Error("One or more selected files do not belong to this assignment");
      }

      sharedFileName = files![0].file_name;
      for (const file of files!) {
        previousVisibilities.push({ id: file.id, visibility: file.visibility });
        if (file.visibility !== "shared") {
          const { error: visibilityError } = await supabase
            .from("files")
            .update({ visibility: "shared" })
            .eq("id", file.id);
          if (visibilityError) throw visibilityError;
        }
      }
    }

    const { data: message, error } = await supabase
      .from("messages")
      .insert({
        assignment_id: data.assignmentId,
        sender_type: "staff",
        sender_name: staffUser.name,
        body: data.body || null,
        file_id: data.fileIds[0] ?? null,
        reply_to_message_id: data.replyToMessageId,
      })
      .select("id")
      .single();
    if (error) {
      for (const prev of previousVisibilities) {
        if (prev.visibility !== "shared") {
          await supabase.from("files").update({ visibility: prev.visibility }).eq("id", prev.id);
        }
      }
      throw error;
    }

    if (data.fileIds.length > 1) {
      const { error: junctionError } = await supabase
        .from("message_files")
        .insert(
          data.fileIds.slice(1).map((fileId) => ({ message_id: message.id, file_id: fileId })),
        );
      if (junctionError) throw junctionError;
    }

    await supabase.from("timeline_events").insert({
      assignment_id: data.assignmentId,
      event_type: data.fileIds.length > 0 ? "file_shared" : "message",
      description:
        data.fileIds.length > 0
          ? `${staffUser.name} shared ${data.fileIds.length > 1 ? `${data.fileIds.length} files` : (sharedFileName ?? "a file")} with the client`
          : `${staffUser.name} sent a message`,
      actor_type: "staff",
      actor_name: staffUser.name,
      visibility: "shared",
    });

    const msgContext = await assignmentEmailContext(supabase, data.assignmentId);
    if (msgContext) {
      await notifications.notifyNewStaffMessage({
        assignmentId: data.assignmentId,
        clientName: msgContext.clientName,
        clientEmail: msgContext.clientEmail,
        clientToken: msgContext.clientToken,
        assignmentTitle: msgContext.assignmentTitle,
      });
    }

    const { data: pushAssignment } = await supabase
      .from("assignments")
      .select("client_id")
      .eq("id", data.assignmentId)
      .maybeSingle();
    if (pushAssignment) {
      const { notificationPreview, notifyClient } = await import("@/lib/push-notifications.server");
      await notifyClient(pushAssignment.client_id, data.assignmentId, {
        title: `New message from ${staffUser.name}`,
        body: notificationPreview(
          data.body,
          data.fileIds.length > 0 ? "A new file was shared with you" : "Open the assignment chat",
        ),
        tag: `client-message-${data.assignmentId}`,
        category: data.fileIds.length > 0 ? "file" : "admin_message",
      });
    }
    return { ok: true };
  });

export const deleteStaffMessage = createServerFn({ method: "POST" })
  .validator(z.object({ assignmentId: z.string().uuid(), messageId: z.string().uuid() }))
  .handler(async ({ data }) => {
    const { supabase, requireStaffUser } = await serverDeps();
    const staff = await requireStaffUser();
    const { data: message, error: lookupError } = await supabase
      .from("messages")
      .select("id, sender_type, deleted_at")
      .eq("id", data.messageId)
      .eq("assignment_id", data.assignmentId)
      .maybeSingle();
    if (lookupError) throw lookupError;
    if (!message) throw new Error("Message not found");
    if (message.sender_type !== "staff") throw new Error("You can delete only staff messages");
    if (message.deleted_at) return { ok: true };

    const { error } = await supabase
      .from("messages")
      .update({ body: null, deleted_at: new Date().toISOString(), deleted_by_type: "staff" })
      .eq("id", data.messageId)
      .eq("assignment_id", data.assignmentId)
      .eq("sender_type", "staff")
      .is("deleted_at", null);
    if (error) throw error;

    await supabase.from("timeline_events").insert({
      assignment_id: data.assignmentId,
      event_type: "message_deleted",
      description: `${staff.name} deleted a message for everyone`,
      actor_type: "staff",
      actor_name: staff.name,
      visibility: "internal",
    });
    return { ok: true };
  });

export const editStaffMessage = createServerFn({ method: "POST" })
  .validator(
    z.object({
      assignmentId: z.string().uuid(),
      messageId: z.string().uuid(),
      body: z.string().trim().min(1).max(MAX_CHAT_MESSAGE_CHARACTERS),
    }),
  )
  .handler(async ({ data }) => {
    const { supabase, requireStaffUser } = await serverDeps();
    const staff = await requireStaffUser();
    const { data: message, error: lookupError } = await supabase
      .from("messages")
      .select("id, sender_type, deleted_at, created_at")
      .eq("id", data.messageId)
      .eq("assignment_id", data.assignmentId)
      .maybeSingle();
    if (lookupError) throw lookupError;
    if (!message) throw new Error("Message not found");
    if (message.sender_type !== "staff") throw new Error("You can edit only staff messages");
    if (message.deleted_at) throw new Error("Deleted messages cannot be edited");
    if (!isWithinChatMessageEditWindow(message.created_at)) {
      throw new Error("Messages can only be edited within 5 minutes of sending");
    }

    const editCutoff = new Date(Date.now() - CHAT_MESSAGE_EDIT_WINDOW_MS).toISOString();
    const { data: updated, error } = await supabase
      .from("messages")
      .update({ body: data.body, edited_at: new Date().toISOString() })
      .eq("id", data.messageId)
      .eq("assignment_id", data.assignmentId)
      .eq("sender_type", "staff")
      .is("deleted_at", null)
      .gte("created_at", editCutoff)
      .select("id")
      .maybeSingle();
    if (error) throw error;
    if (!updated) throw new Error("The 5-minute editing window has expired");

    await supabase.from("timeline_events").insert({
      assignment_id: data.assignmentId,
      event_type: "message_edited",
      description: `${staff.name} edited a client chat message`,
      actor_type: "staff",
      actor_name: staff.name,
      visibility: "internal",
    });
    return { ok: true };
  });

export const getTimeline = createServerFn({ method: "GET" })
  .validator(z.object({ assignmentId: z.string() }))
  .handler(async ({ data }) => {
    const { supabase, requireStaffUser } = await serverDeps();
    await requireStaffUser();
    const { data: timeline, error } = await supabase
      .from("timeline_events")
      .select("*")
      .eq("assignment_id", data.assignmentId)
      .order("created_at");
    if (error) throw error;
    return timeline as TimelineEventRow[];
  });

export const getAssignmentFiles = createServerFn({ method: "GET" })
  .validator(z.object({ assignmentId: z.string() }))
  .handler(async ({ data }) => {
    const { supabase, requireStaffUser } = await serverDeps();
    await requireStaffUser();
    const { data: files, error } = await supabase
      .from("files")
      .select("*")
      .eq("assignment_id", data.assignmentId)
      .order("created_at", { ascending: false });
    if (error) throw error;
    return files as FileRow[];
  });

export const deleteAssignmentFile = createServerFn({ method: "POST" })
  .validator(z.object({ fileId: z.string() }))
  .handler(async ({ data }) => {
    const { supabase, requireStaffUser, storage } = await serverDeps();
    await requireStaffUser();
    const { data: file } = await supabase
      .from("files")
      .select("storage_path")
      .eq("id", data.fileId)
      .maybeSingle();
    if (!file) throw new Error("File not found");
    const { error } = await supabase.from("files").delete().eq("id", data.fileId);
    if (error) throw error;
    await storage.deleteFiles([file.storage_path]);
    return { ok: true };
  });

export const getStaffFileDownloadUrl = createServerFn({ method: "POST" })
  .validator(z.object({ fileId: z.string(), inline: z.boolean().optional() }))
  .handler(async ({ data }) => {
    const { supabase, requireStaffUser, storage } = await serverDeps();
    await requireStaffUser();
    const { data: file } = await supabase
      .from("files")
      .select("storage_path, file_name")
      .eq("id", data.fileId)
      .maybeSingle();
    if (!file) throw new Error("File not found");
    // Passing a file name sets a `download` content-disposition, which makes the
    // browser save the file instead of rendering it. Omit it for inline use (<img>).
    const url = await storage.getSignedDownloadUrl(
      file.storage_path,
      600,
      data.inline ? undefined : file.file_name,
    );
    return { url };
  });

/**
 * Batched inline URLs for chat image thumbnails. One round trip for every image in
 * a conversation, rather than one request per attachment.
 */
export const getStaffFileInlineUrls = createServerFn({ method: "POST" })
  .validator(z.object({ fileIds: z.array(z.string()).max(100) }))
  .handler(async ({ data }) => {
    const { supabase, requireStaffUser, storage } = await serverDeps();
    await requireStaffUser();
    if (data.fileIds.length === 0) return { urls: {} as Record<string, string> };

    const { data: files, error } = await supabase
      .from("files")
      .select("id, storage_path")
      .in("id", data.fileIds);
    if (error) throw error;

    const urls: Record<string, string> = {};
    await Promise.all(
      (files ?? []).map(async (file) => {
        try {
          urls[file.id] = await storage.getSignedDownloadUrl(file.storage_path, 600);
        } catch {
          // A single unreadable file shouldn't blank out every other thumbnail.
        }
      }),
    );
    return { urls };
  });

export const getAssignmentPayments = createServerFn({ method: "GET" })
  .validator(z.object({ assignmentId: z.string() }))
  .handler(async ({ data }) => {
    const { supabase, requireStaffUser } = await serverDeps();
    await requireStaffUser();
    const { data: payments, error } = await supabase
      .from("payments")
      .select("*")
      .eq("assignment_id", data.assignmentId)
      .order("created_at", { ascending: false });
    if (error) throw error;
    return payments as PaymentRow[];
  });

export const recordPayment = createServerFn({ method: "POST" })
  .validator(
    z.object({
      assignmentId: z.string(),
      amount: z.number().positive(),
      note: z.string().trim().nullable(),
    }),
  )
  .handler(async ({ data }) => {
    const { supabase, requireStaffUser, notifications } = await serverDeps();
    const staffUser = await requireStaffUser();
    const { error } = await supabase.from("payments").insert({
      assignment_id: data.assignmentId,
      amount: data.amount,
      note: data.note,
      recorded_by: staffUser.name,
    });
    if (error) throw error;

    const context = await paymentEmailContext(supabase, data.assignmentId);
    const amountLabel = formatPrice(data.amount, context?.currency);

    await supabase.from("timeline_events").insert({
      assignment_id: data.assignmentId,
      event_type: "payment_recorded",
      description: `${staffUser.name} recorded a payment of ${amountLabel}`,
      actor_type: "staff",
      actor_name: staffUser.name,
      visibility: "shared",
    });

    const emailSent = context
      ? await notifications.notifyPaymentChange({
          kind: "recorded",
          assignmentId: data.assignmentId,
          clientName: context.clientName,
          clientEmail: context.clientEmail,
          assignmentTitle: context.assignmentTitle,
          amount: data.amount,
          currency: context.currency,
          note: data.note,
        })
      : false;
    return { ok: true, emailSent };
  });

export const updatePayment = createServerFn({ method: "POST" })
  .validator(
    z.object({
      id: z.string(),
      amount: z.number().positive(),
      note: z.string().trim().nullable(),
    }),
  )
  .handler(async ({ data }) => {
    const { supabase, requireStaffUser, notifications } = await serverDeps();
    const staffUser = await requireStaffUser();
    const { data: payment, error: lookupError } = await supabase
      .from("payments")
      .select("assignment_id")
      .eq("id", data.id)
      .maybeSingle();
    if (lookupError) throw lookupError;
    if (!payment) throw new Error("Payment not found");

    const { error } = await supabase
      .from("payments")
      .update({ amount: data.amount, note: data.note })
      .eq("id", data.id);
    if (error) throw error;

    const context = await paymentEmailContext(supabase, payment.assignment_id);
    const amountLabel = formatPrice(data.amount, context?.currency);

    await supabase.from("timeline_events").insert({
      assignment_id: payment.assignment_id,
      event_type: "payment_updated",
      description: `${staffUser.name} updated a payment to ${amountLabel}`,
      actor_type: "staff",
      actor_name: staffUser.name,
      visibility: "shared",
    });

    const emailSent = context
      ? await notifications.notifyPaymentChange({
          kind: "updated",
          assignmentId: payment.assignment_id,
          clientName: context.clientName,
          clientEmail: context.clientEmail,
          assignmentTitle: context.assignmentTitle,
          amount: data.amount,
          currency: context.currency,
          note: data.note,
        })
      : false;
    return { ok: true, emailSent };
  });

export const deletePayment = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.string() }))
  .handler(async ({ data }) => {
    const { supabase, requireStaffUser } = await serverDeps();
    await requireStaffUser();
    const { error } = await supabase.from("payments").delete().eq("id", data.id);
    if (error) throw error;
    return { ok: true };
  });
