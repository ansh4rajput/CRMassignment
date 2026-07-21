import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

export type WriterConversationAttachment = {
  id: string;
  file_name: string;
  file_size: number;
  mime_type: string | null;
};

export type WriterConversationMessage = {
  id: string;
  assignment_id: string;
  writer_id: string;
  sender_type: "staff" | "writer";
  sender_name: string;
  body: string | null;
  file_id: string | null;
  attachment: WriterConversationAttachment | null;
  created_at: string;
};

async function deps() {
  const [{ supabase }, { requireStaffUser }] = await Promise.all([
    import("@/lib/supabase.server"),
    import("@/lib/auth-middleware.server"),
  ]);
  return { supabase, requireStaffUser };
}

async function attachFiles<T extends { file_id: string | null }>(messages: T[]) {
  const { supabase } = await deps();
  const fileIds = messages
    .map((message) => message.file_id)
    .filter((id): id is string => Boolean(id));
  const { data: files, error } = fileIds.length
    ? await supabase.from("files").select("id, file_name, file_size, mime_type").in("id", fileIds)
    : { data: [], error: null };
  if (error) throw error;
  const fileMap = new Map((files ?? []).map((file) => [file.id, file]));
  return messages.map((message) => ({
    ...message,
    attachment: message.file_id ? (fileMap.get(message.file_id) ?? null) : null,
  }));
}

export const getStaffWriterConversation = createServerFn({ method: "GET" })
  .validator(z.object({ assignmentId: z.string().uuid() }))
  .handler(async ({ data }): Promise<WriterConversationMessage[]> => {
    const { supabase, requireStaffUser } = await deps();
    await requireStaffUser();
    const { data: messages, error } = await supabase
      .from("assignment_writer_messages")
      .select("id, assignment_id, writer_id, sender_type, sender_name, body, file_id, created_at")
      .eq("assignment_id", data.assignmentId)
      .order("created_at");
    if (error) throw error;
    return (await attachFiles(messages ?? [])) as WriterConversationMessage[];
  });

export const sendStaffWriterMessage = createServerFn({ method: "POST" })
  .validator(
    z
      .object({
        assignmentId: z.string().uuid(),
        body: z.string().trim().max(4000),
        fileId: z.string().uuid().nullable().optional(),
      })
      .refine((value) => Boolean(value.body || value.fileId), {
        message: "Write a message or attach a file",
      }),
  )
  .handler(async ({ data }) => {
    const { supabase, requireStaffUser } = await deps();
    const staff = await requireStaffUser();
    const { data: assignment, error: assignmentError } = await supabase
      .from("assignments")
      .select("id, assigned_writer_id")
      .eq("id", data.assignmentId)
      .maybeSingle();
    if (assignmentError) throw assignmentError;
    if (!assignment) throw new Error("Assignment not found");
    if (!assignment.assigned_writer_id)
      throw new Error("Assign a writer before sending a private message");

    if (data.fileId) {
      const { data: file, error: fileError } = await supabase
        .from("files")
        .select("id")
        .eq("id", data.fileId)
        .eq("assignment_id", data.assignmentId)
        .eq("uploader_type", "staff")
        .maybeSingle();
      if (fileError) throw fileError;
      if (!file) throw new Error("Private chat attachment not found");

      const { data: existing, error: accessLookupError } = await supabase
        .from("writer_file_access")
        .select("id")
        .eq("assignment_id", data.assignmentId)
        .eq("writer_id", assignment.assigned_writer_id)
        .eq("file_id", data.fileId)
        .is("revoked_at", null)
        .maybeSingle();
      if (accessLookupError) throw accessLookupError;
      if (!existing) {
        const { error: accessError } = await supabase.from("writer_file_access").insert({
          assignment_id: data.assignmentId,
          writer_id: assignment.assigned_writer_id,
          file_id: data.fileId,
          assigned_by_staff_id: staff.id,
        });
        if (accessError) throw accessError;
      }
    }

    const { error } = await supabase.from("assignment_writer_messages").insert({
      assignment_id: data.assignmentId,
      writer_id: assignment.assigned_writer_id,
      sender_type: "staff",
      sender_id: staff.id,
      sender_name: staff.name,
      body: data.body || null,
      file_id: data.fileId ?? null,
    });
    if (error) throw error;
    await supabase.from("timeline_events").insert({
      assignment_id: data.assignmentId,
      event_type: "writer_message",
      description: `${staff.name} sent a private message to the writer`,
      actor_type: "staff",
      actor_name: staff.name,
      visibility: "internal",
    });
    return { ok: true };
  });
