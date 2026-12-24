import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { ClientRow } from "@/lib/clients.functions";
import type {
  AssignmentRow,
  MessageRow,
  FileRow,
  TimelineEventRow,
} from "@/lib/assignments.functions";
import { withPaymentTotals } from "@/lib/assignments.functions";
import {
  CHAT_MESSAGE_EDIT_WINDOW_MS,
  MAX_CHAT_MESSAGE_CHARACTERS,
  isWithinChatMessageEditWindow,
} from "@/lib/chat-limits";

async function serverDeps() {
  const [{ supabase }, storage] = await Promise.all([
    import("@/lib/supabase.server"),
    import("@/lib/storage.server"),
  ]);
  return { supabase, storage };
}

export async function requireClient(token: string) {
  const { supabase } = await serverDeps();
  const { data: client } = await supabase
    .from("clients")
    .select("*")
    .eq("client_token", token)
    .maybeSingle();
  if (!client) throw new Error("Invalid or expired link");
  return { supabase, client: client as ClientRow };
}

async function requireAssignment(token: string, assignmentId: string) {
  const { supabase, client } = await requireClient(token);
  const { data: assignment } = await supabase
    .from("assignments")
    .select("*")
    .eq("id", assignmentId)
    .eq("client_id", client.id)
    .maybeSingle();
  if (!assignment) throw new Error("Assignment not found");
  return { supabase, client, assignment: assignment as AssignmentRow };
}

export const getClientPortal = createServerFn({ method: "GET" })
  .validator(z.object({ token: z.string().min(6) }))
  .handler(async ({ data }) => {
    const { supabase, client } = await requireClient(data.token);
    const { data: assignments, error } = await supabase
      .from("assignments")
      .select("*")
      .eq("client_id", client.id)
      .order("created_at", { ascending: false });
    if (error) throw error;
    return {
      client,
      assignments: (await withPaymentTotals(supabase, assignments as AssignmentRow[])).map(a => ({ ...a, internal_notes: null, assigned_staff: null })),
    };
  });

export const getClientAssignment = createServerFn({ method: "GET" })
  .validator(z.object({ token: z.string(), assignmentId: z.string() }))
  .handler(async ({ data }) => {
    const { supabase, client, assignment } = await requireAssignment(data.token, data.assignmentId);
    const [{ data: messages }, { data: files }, { data: timeline }, { data: assignedWriter }] =
      await Promise.all([
        supabase
          .from("messages")
          .select("*")
          .eq("assignment_id", assignment.id)
          .order("created_at"),
        supabase
          .from("files")
          .select("*")
          .eq("assignment_id", assignment.id)
          .eq("visibility", "shared")
          .order("created_at", { ascending: false }),
        supabase
          .from("timeline_events")
          .select("*")
          .eq("assignment_id", assignment.id)
          .eq("visibility", "shared")
          .order("created_at"),
        assignment.assigned_writer_id
          ? supabase
              .from("writers")
              .select("writer_code")
              .eq("id", assignment.assigned_writer_id)
              .maybeSingle()
          : Promise.resolve({ data: null as { writer_code: string } | null }),
      ]);
    const writerCode = assignedWriter?.writer_code ?? null;

    // Client is the recipient of staff-sent messages: mark them delivered now that the client has fetched them.
    const undeliveredIds = (messages ?? [])
      .filter((m) => m.sender_type === "staff" && !m.delivered_at)
      .map((m) => m.id);
    if (undeliveredIds.length > 0) {
      const now = new Date().toISOString();
      await supabase.from("messages").update({ delivered_at: now }).in("id", undeliveredIds);
      for (const message of messages ?? []) {
        if (undeliveredIds.includes(message.id)) message.delivered_at = now;
      }
    }

    const [assignmentWithPayments] = await withPaymentTotals(supabase, [assignment]);
    const { assigned_staff: _hiddenWriterName, ...assignmentWithoutWriterName } =
      assignmentWithPayments;
    const visibleFiles = (files ?? []).map((file) =>
      file.uploader_type === "writer" ? { ...file, uploader_name: writerCode ?? "Writer" } : file,
    ) as FileRow[];
    const fileMap = new Map(visibleFiles.map((file) => [file.id, file]));

    const messageIds = (messages ?? []).map((m) => m.id);
    const { data: junctionRows } = messageIds.length
      ? await supabase
          .from("message_files")
          .select("message_id, files!inner(id, file_name, file_size, mime_type, visibility)")
          .in("message_id", messageIds)
          .eq("files.visibility", "shared")
      : { data: [] as { message_id: string; files: FileRow }[] };
    const extraByMessageId = new Map<
      string,
      { id: string; file_name: string; file_size: number; mime_type: string | null }[]
    >();
    for (const row of junctionRows ?? []) {
      if (!row.files) continue;
      const list = extraByMessageId.get(row.message_id) ?? [];
      list.push(
        row.files as unknown as {
          id: string;
          file_name: string;
          file_size: number;
          mime_type: string | null;
        },
      );
      extraByMessageId.set(row.message_id, list);
    }

    const { deliveryMetadata } = await import("./secure-delivery.server");
    const deliveries = await deliveryMetadata(messageIds);
    return {
      client,
      assignment: { ...assignmentWithoutWriterName, internal_notes: null, writer_code: writerCode },
      messages: (messages ?? []).map((message) => {
        const legacy = message.file_id ? fileMap.get(message.file_id) : undefined;
        const legacyAttachment = legacy
          ? {
              id: legacy.id,
              file_name: legacy.file_name,
              file_size: legacy.file_size,
              mime_type: legacy.mime_type,
            }
          : null;
        return {
          ...message,
          attachment: legacyAttachment,
          secureDelivery: message.deleted_at ? undefined : deliveries.get(message.id),
          attachments: [
            ...(legacyAttachment ? [legacyAttachment] : []),
            ...(extraByMessageId.get(message.id) ?? []),
          ],
        };
      }) as MessageRow[],
      files: visibleFiles,
      timeline: timeline as TimelineEventRow[],
    };
  });

export const clientMarkMessagesRead = createServerFn({ method: "POST" })
  .validator(
    z.object({
      token: z.string(),
      assignmentId: z.string(),
      messageIds: z.array(z.string().uuid()),
    }),
  )
  .handler(async ({ data }) => {
    const { supabase } = await requireAssignment(data.token, data.assignmentId);
    if (data.messageIds.length === 0) return { ok: true };
    const { error } = await supabase
      .from("messages")
      .update({ read_at: new Date().toISOString() })
      .eq("assignment_id", data.assignmentId)
      .eq("sender_type", "staff")
      .is("read_at", null)
      .in("id", data.messageIds);
    if (error) throw error;
    return { ok: true };
  });

export const clientSendMessage = createServerFn({ method: "POST" })
  .validator(
    z
      .object({
        token: z.string(),
        assignmentId: z.string(),
        body: z.string().trim().max(MAX_CHAT_MESSAGE_CHARACTERS).default(""),
        fileIds: z.array(z.string().uuid()).default([]),
        replyToMessageId: z.string().uuid().nullable().default(null),
      })
      .refine((value) => value.body.length > 0 || value.fileIds.length > 0, {
        message: "Write a message or attach a document",
      }),
  )
  .handler(async ({ data }) => {
    const { supabase, client, assignment } = await requireAssignment(data.token, data.assignmentId);

    if (data.replyToMessageId) {
      const { data: replyTarget, error: replyError } = await supabase
        .from("messages")
        .select("id, deleted_at")
        .eq("id", data.replyToMessageId)
        .eq("assignment_id", assignment.id)
        .maybeSingle();
      if (replyError) throw replyError;
      if (!replyTarget || replyTarget.deleted_at) {
        throw new Error("The message you are replying to is no longer available");
      }
    }

    if (data.fileIds.length > 0) {
      const { data: files } = await supabase
        .from("files")
        .select("id")
        .in("id", data.fileIds)
        .eq("assignment_id", assignment.id)
        .eq("uploader_type", "client");
      if ((files ?? []).length !== data.fileIds.length) {
        throw new Error("Attached file not found");
      }
    }

    const { data: message, error } = await supabase
      .from("messages")
      .insert({
        assignment_id: assignment.id,
        sender_type: "client",
        sender_name: client.name,
        body: data.body || null,
        file_id: data.fileIds[0] ?? null,
        reply_to_message_id: data.replyToMessageId,
      })
      .select("id")
      .single();
    if (error) throw error;

    if (data.fileIds.length > 1) {
      const { error: junctionError } = await supabase
        .from("message_files")
        .insert(
          data.fileIds.slice(1).map((fileId) => ({ message_id: message.id, file_id: fileId })),
        );
      if (junctionError) throw junctionError;
    }

    await supabase.from("timeline_events").insert({
      assignment_id: assignment.id,
      event_type: "message",
      description:
        data.fileIds.length > 0
          ? `${client.name} sent a message with a document`
          : `${client.name} sent a message`,
      actor_type: "client",
      actor_name: client.name,
      visibility: "shared",
    });

    const { notificationPreview, notifyStaff } = await import("@/lib/push-notifications.server");
    await notifyStaff({
      title: `New client message from ${client.name}`,
      body: notificationPreview(
        data.body,
        data.fileIds.length > 0 ? "The client attached a new document" : assignment.title,
      ),
      url: `/assignments/${assignment.id}?tab=chat`,
      tag: `client-message-${assignment.id}`,
      category: "client_message",
    });
    return { ok: true };
  });

export const clientDeleteMessage = createServerFn({ method: "POST" })
  .validator(
    z.object({
      token: z.string().min(6),
      assignmentId: z.string().uuid(),
      messageId: z.string().uuid(),
    }),
  )
  .handler(async ({ data }) => {
    const { supabase, client, assignment } = await requireAssignment(data.token, data.assignmentId);
    const { data: message, error: lookupError } = await supabase
      .from("messages")
      .select("id, sender_type, deleted_at")
      .eq("id", data.messageId)
      .eq("assignment_id", assignment.id)
      .maybeSingle();
    if (lookupError) throw lookupError;
    if (!message) throw new Error("Message not found");
    if (message.sender_type !== "client") throw new Error("You can delete only your messages");
    if (message.deleted_at) return { ok: true };

    const { error } = await supabase
      .from("messages")
      .update({ body: null, deleted_at: new Date().toISOString(), deleted_by_type: "client" })
      .eq("id", data.messageId)
      .eq("assignment_id", assignment.id)
      .eq("sender_type", "client")
      .is("deleted_at", null);
    if (error) throw error;

    await supabase.from("timeline_events").insert({
      assignment_id: assignment.id,
      event_type: "message_deleted",
      description: `${client.name} deleted a message for everyone`,
      actor_type: "client",
      actor_name: client.name,
      visibility: "internal",
    });
    return { ok: true };
  });

export const clientEditMessage = createServerFn({ method: "POST" })
  .validator(
    z.object({
      token: z.string().min(6),
      assignmentId: z.string().uuid(),
      messageId: z.string().uuid(),
      body: z.string().trim().min(1).max(MAX_CHAT_MESSAGE_CHARACTERS),
    }),
  )
  .handler(async ({ data }) => {
    const { supabase, client, assignment } = await requireAssignment(data.token, data.assignmentId);
    const { data: message, error: lookupError } = await supabase
      .from("messages")
      .select("id, sender_type, deleted_at, created_at")
      .eq("id", data.messageId)
      .eq("assignment_id", assignment.id)
      .maybeSingle();
    if (lookupError) throw lookupError;
    if (!message) throw new Error("Message not found");
    if (message.sender_type !== "client") throw new Error("You can edit only your messages");
    if (message.deleted_at) throw new Error("Deleted messages cannot be edited");
    if (!isWithinChatMessageEditWindow(message.created_at)) {
      throw new Error("Messages can only be edited within 5 minutes of sending");
    }

    const editCutoff = new Date(Date.now() - CHAT_MESSAGE_EDIT_WINDOW_MS).toISOString();
    const { data: updated, error } = await supabase
      .from("messages")
      .update({ body: data.body, edited_at: new Date().toISOString() })
      .eq("id", data.messageId)
      .eq("assignment_id", assignment.id)
      .eq("sender_type", "client")
      .is("deleted_at", null)
      .gte("created_at", editCutoff)
      .select("id")
      .maybeSingle();
    if (error) throw error;
    if (!updated) throw new Error("The 5-minute editing window has expired");

    await supabase.from("timeline_events").insert({
      assignment_id: assignment.id,
      event_type: "message_edited",
      description: `${client.name} edited a message`,
      actor_type: "client",
      actor_name: client.name,
      visibility: "internal",
    });
    return { ok: true };
  });

export const clientGetFileUrl = createServerFn({ method: "POST" })
  .validator(z.object({ token: z.string(), fileId: z.string(), inline: z.boolean().optional() }))
  .handler(async ({ data }) => {
    const { supabase, client } = await requireClient(data.token);
    const { storage } = await serverDeps();
    const { data: file } = await supabase
      .from("files")
      .select("id, file_name, storage_path, visibility, assignments!inner(client_id)")
      .eq("id", data.fileId)
      .maybeSingle();
    const ownerClientId = (file?.assignments as unknown as { client_id: string } | null)?.client_id;
    const belongs = file && ownerClientId === client.id && file.visibility === "shared";
    if (!file || !belongs) throw new Error("Not found");
    // A file name sets a `download` content-disposition, which makes the browser save
    // the file instead of rendering it. Omit it when the caller wants to preview.
    const url = await storage.getSignedDownloadUrl(
      file.storage_path,
      600,
      data.inline ? undefined : file.file_name,
    );
    return { url, name: file.file_name };
  });
