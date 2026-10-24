import { createServerFn } from "@tanstack/react-start";
import {
  CHAT_MESSAGE_EDIT_WINDOW_MS,
  MAX_CHAT_MESSAGE_CHARACTERS,
  isWithinChatMessageEditWindow,
} from "@/lib/chat-limits";
import { z } from "zod";

export type WriterConversationAttachment = {
  id: string;
  file_name: string;
  file_size: number;
  mime_type: string | null;
  prompt_checked?: boolean | null;
  ai_content_removed?: boolean | null;
  properties_removed?: boolean | null;
  figures_sourced?: boolean | null;
};

export type WriterConversationMessage = {
  id: string;
  assignment_id: string;
  writer_id: string;
  sender_type: "staff" | "writer";
  sender_name: string;
  body: string | null;
  file_id: string | null;
  delivered_at: string | null;
  read_at: string | null;
  reply_to_message_id: string | null;
  deleted_at: string | null;
  deleted_by_type: "staff" | "writer" | null;
  purge_after: string | null;
  edited_at: string | null;
  attachment: WriterConversationAttachment | null;
  attachments: WriterConversationAttachment[];
  created_at: string;
};

async function deps() {
  const [{ supabase }, { requireStaffUser }] = await Promise.all([
    import("@/lib/supabase.server"),
    import("@/lib/auth-middleware.server"),
  ]);
  return { supabase, requireStaffUser };
}

async function attachFiles<
  T extends { id: string; file_id: string | null; body: string | null; deleted_at: string | null },
>(messages: T[]) {
  const { supabase } = await deps();
  const fileIds = messages
    .filter((message) => !message.deleted_at)
    .map((message) => message.file_id)
    .filter((id): id is string => Boolean(id));
  const messageIds = messages.filter((message) => !message.deleted_at).map((message) => message.id);
  const [{ data: files, error }, { data: junctionRows, error: junctionError }] = await Promise.all([
    fileIds.length
      ? supabase
          .from("files")
          .select(
            "id, file_name, file_size, mime_type, prompt_checked, ai_content_removed, properties_removed, figures_sourced",
          )
          .in("id", fileIds)
      : Promise.resolve({ data: [], error: null }),
    messageIds.length
      ? supabase
          .from("writer_message_files")
          .select(
            "message_id, files(id, file_name, file_size, mime_type, prompt_checked, ai_content_removed, properties_removed, figures_sourced)",
          )
          .in("message_id", messageIds)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (error) throw error;
  if (junctionError) throw junctionError;
  const fileMap = new Map((files ?? []).map((file) => [file.id, file]));
  const extraByMessageId = new Map<string, WriterConversationAttachment[]>();
  for (const row of junctionRows ?? []) {
    if (!row.files) continue;
    const list = extraByMessageId.get(row.message_id) ?? [];
    list.push(row.files as unknown as WriterConversationAttachment);
    extraByMessageId.set(row.message_id, list);
  }
  return messages.map((message) => {
    if (message.deleted_at) {
      return {
        ...message,
        body: null,
        file_id: null,
        attachment: null,
        attachments: [],
      };
    }
    const legacy = message.file_id ? (fileMap.get(message.file_id) ?? null) : null;
    return {
      ...message,
      attachment: legacy,
      attachments: [...(legacy ? [legacy] : []), ...(extraByMessageId.get(message.id) ?? [])],
    };
  });
}

export const getStaffWriterConversation = createServerFn({ method: "GET" })
  .validator(z.object({ assignmentId: z.string().uuid() }))
  .handler(async ({ data }): Promise<WriterConversationMessage[]> => {
    const { supabase, requireStaffUser } = await deps();
    await requireStaffUser();
    const { data: messages, error } = await supabase
      .from("assignment_writer_messages")
      .select(
        "id, assignment_id, writer_id, sender_type, sender_name, body, file_id, delivered_at, read_at, reply_to_message_id, deleted_at, deleted_by_type, purge_after, edited_at, created_at",
      )
      .eq("assignment_id", data.assignmentId)
      .order("created_at");
    if (error) throw error;

    // Staff is the recipient of writer-sent messages: mark them delivered now that staff has fetched them.
    const undeliveredIds = (messages ?? [])
      .filter((m) => m.sender_type === "writer" && !m.delivered_at)
      .map((m) => m.id);
    if (undeliveredIds.length > 0) {
      const now = new Date().toISOString();
      await supabase
        .from("assignment_writer_messages")
        .update({ delivered_at: now })
        .in("id", undeliveredIds);
      for (const message of messages ?? []) {
        if (undeliveredIds.includes(message.id)) message.delivered_at = now;
      }
    }

    return (await attachFiles(messages ?? [])) as WriterConversationMessage[];
  });

export const markWriterChatMessagesRead = createServerFn({ method: "POST" })
  .validator(z.object({ assignmentId: z.string().uuid(), messageIds: z.array(z.string().uuid()) }))
  .handler(async ({ data }) => {
    const { supabase, requireStaffUser } = await deps();
    await requireStaffUser();
    if (data.messageIds.length === 0) return { ok: true };
    const { error } = await supabase
      .from("assignment_writer_messages")
      .update({ read_at: new Date().toISOString() })
      .eq("assignment_id", data.assignmentId)
      .eq("sender_type", "writer")
      .is("read_at", null)
      .in("id", data.messageIds);
    if (error) throw error;
    return { ok: true };
  });

export const sendStaffWriterMessage = createServerFn({ method: "POST" })
  .validator(
    z
      .object({
        assignmentId: z.string().uuid(),
        body: z.string().trim().max(MAX_CHAT_MESSAGE_CHARACTERS),
        fileIds: z.array(z.string().uuid()).default([]),
        replyToMessageId: z.string().uuid().nullable().default(null),
      })
      .refine((value) => Boolean(value.body) || value.fileIds.length > 0, {
        message: "Write a message or attach a file",
      }),
  )
  .handler(async ({ data }) => {
    const { supabase, requireStaffUser } = await deps();
    const staff = await requireStaffUser();
    const { data: assignment, error: assignmentError } = await supabase
      .from("assignments")
      .select("id, title, assigned_writer_id")
      .eq("id", data.assignmentId)
      .maybeSingle();
    if (assignmentError) throw assignmentError;
    if (!assignment) throw new Error("Assignment not found");
    if (!assignment.assigned_writer_id)
      throw new Error("Assign a writer before sending a private message");

    if (data.replyToMessageId) {
      const { data: replyTarget, error: replyError } = await supabase
        .from("assignment_writer_messages")
        .select("id, deleted_at")
        .eq("id", data.replyToMessageId)
        .eq("assignment_id", data.assignmentId)
        .eq("writer_id", assignment.assigned_writer_id)
        .maybeSingle();
      if (replyError) throw replyError;
      if (!replyTarget || replyTarget.deleted_at) {
        throw new Error("The message you are replying to is no longer available");
      }
    }

    if (data.fileIds.length > 0) {
      const { data: files, error: fileError } = await supabase
        .from("files")
        .select("id")
        .in("id", data.fileIds)
        .eq("assignment_id", data.assignmentId)
        .eq("uploader_type", "staff");
      if (fileError) throw fileError;
      if ((files ?? []).length !== data.fileIds.length) {
        throw new Error("Private chat attachment not found");
      }

      for (const fileId of data.fileIds) {
        const { data: existing, error: accessLookupError } = await supabase
          .from("writer_file_access")
          .select("id")
          .eq("assignment_id", data.assignmentId)
          .eq("writer_id", assignment.assigned_writer_id)
          .eq("file_id", fileId)
          .is("revoked_at", null)
          .maybeSingle();
        if (accessLookupError) throw accessLookupError;
        if (!existing) {
          const { error: accessError } = await supabase.from("writer_file_access").insert({
            assignment_id: data.assignmentId,
            writer_id: assignment.assigned_writer_id,
            file_id: fileId,
            assigned_by_staff_id: staff.id,
          });
          if (accessError) throw accessError;
        }
      }
    }

    const { data: message, error } = await supabase
      .from("assignment_writer_messages")
      .insert({
        assignment_id: data.assignmentId,
        writer_id: assignment.assigned_writer_id,
        sender_type: "staff",
        sender_id: staff.id,
        sender_name: staff.name,
        body: data.body || null,
        file_id: data.fileIds[0] ?? null,
        reply_to_message_id: data.replyToMessageId,
      })
      .select("id")
      .single();
    if (error) throw error;

    if (data.fileIds.length > 1) {
      const { error: junctionError } = await supabase
        .from("writer_message_files")
        .insert(
          data.fileIds.slice(1).map((fileId) => ({ message_id: message.id, file_id: fileId })),
        );
      if (junctionError) throw junctionError;
    }

    await supabase.from("timeline_events").insert({
      assignment_id: data.assignmentId,
      event_type: "writer_message",
      description: `${staff.name} sent a private message to the writer`,
      actor_type: "staff",
      actor_name: staff.name,
      visibility: "internal",
    });

    const { notificationPreview, notifyWriter } = await import("@/lib/push-notifications.server");
    await notifyWriter(
      assignment.assigned_writer_id,
      data.assignmentId,
      {
        title: `New message from ${staff.name}`,
        body: notificationPreview(
          data.body,
          data.fileIds.length > 0 ? "A new file was shared with you" : assignment.title,
        ),
        tag: `writer-message-${data.assignmentId}`,
        category: data.fileIds.length > 0 ? "file" : "admin_message",
      },
      "admin-chat",
    );
    return { ok: true };
  });

export const deleteStaffWriterMessage = createServerFn({ method: "POST" })
  .validator(z.object({ assignmentId: z.string().uuid(), messageId: z.string().uuid() }))
  .handler(async ({ data }) => {
    const { supabase, requireStaffUser } = await deps();
    const staff = await requireStaffUser();
    const { data: message, error: lookupError } = await supabase
      .from("assignment_writer_messages")
      .select("id, sender_type, deleted_at")
      .eq("id", data.messageId)
      .eq("assignment_id", data.assignmentId)
      .maybeSingle();
    if (lookupError) throw lookupError;
    if (!message) throw new Error("Message not found");
    if (message.sender_type !== "staff") throw new Error("You can delete only staff messages");
    if (message.deleted_at) return { ok: true };

    const { error } = await supabase
      .from("assignment_writer_messages")
      .update({ body: null, deleted_at: new Date().toISOString(), deleted_by_type: "staff" })
      .eq("id", data.messageId)
      .eq("assignment_id", data.assignmentId)
      .eq("sender_type", "staff")
      .is("deleted_at", null);
    if (error) throw error;

    await supabase.from("timeline_events").insert({
      assignment_id: data.assignmentId,
      event_type: "writer_message_deleted",
      description: `${staff.name} deleted a private writer message for everyone`,
      actor_type: "staff",
      actor_name: staff.name,
      visibility: "internal",
    });
    return { ok: true };
  });

export const editStaffWriterMessage = createServerFn({ method: "POST" })
  .validator(
    z.object({
      assignmentId: z.string().uuid(),
      messageId: z.string().uuid(),
      body: z.string().trim().min(1).max(MAX_CHAT_MESSAGE_CHARACTERS),
    }),
  )
  .handler(async ({ data }) => {
    const { supabase, requireStaffUser } = await deps();
    const staff = await requireStaffUser();
    const { data: message, error: lookupError } = await supabase
      .from("assignment_writer_messages")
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
      .from("assignment_writer_messages")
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
      event_type: "writer_message_edited",
      description: `${staff.name} edited a private writer message`,
      actor_type: "staff",
      actor_name: staff.name,
      visibility: "internal",
    });
    return { ok: true };
  });
