import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type {
  WriterPortalAssignment,
  WriterPortalHome,
  WriterStatus,
} from "@/lib/writerFun/writers.types";

async function serverDeps() {
  const [{ supabase }, storage, auth, writerAuth] = await Promise.all([
    import("@/lib/supabase.server"),
    import("@/lib/storage.server"),
    import("@/lib/auth.server"),
    import("@/lib/writerFun/writer-auth.server"),
  ]);
  return { supabase, storage, auth, writerAuth };
}

async function findWriterByToken(token: string) {
  const { supabase, writerAuth } = await serverDeps();
  const tokenHash = writerAuth.hashWriterPortalToken(token);
  const { data: writer, error } = await supabase
    .from("writers")
    .select("id, writer_code, name, email, status, portal_password_hash, created_at, updated_at")
    .eq("portal_token_hash", tokenHash)
    .maybeSingle();
  if (error) throw error;
  if (!writer || writer.status !== "active") throw new Error("Invalid or disabled writer link");
  return writer;
}

async function requireWriterPortalAccess(token: string) {
  const writer = await findWriterByToken(token);
  if (writer.portal_password_hash) {
    const { writerAuth } = await serverDeps();
    const unlocked = await writerAuth.hasValidWriterPortalSession(writer.id);
    if (!unlocked) throw new Error("Writer portal is locked");
  }
  return writer;
}

export const getWriterPortalHome = createServerFn({ method: "GET" })
  .validator(z.object({ token: z.string().min(20) }))
  .handler(async ({ data }): Promise<WriterPortalHome> => {
    const writer = await findWriterByToken(data.token);
    const { supabase, writerAuth } = await serverDeps();
    const locked = writer.portal_password_hash
      ? !(await writerAuth.hasValidWriterPortalSession(writer.id))
      : false;

    const assignmentResult = locked
      ? {
        data: [],
        error: null,
      }
      : await supabase
        .from("assignments")
        .select(
          "id, title, status, priority, deadline, created_at, client_id",
        )
        .eq(
          "assigned_writer_id",
          writer.id,
        )
        .order("created_at", {
          ascending: false,
        });

    if (assignmentResult.error) {
      throw assignmentResult.error;
    }

    const assignments =
      assignmentResult.data ?? [];

    const clientIds = [...new Set(assignments.map((assignment) => assignment.client_id))];
    const { data: clients } = clientIds.length
      ? await supabase.from("clients").select("id, name").in("id", clientIds)
      : { data: [] as { id: string; name: string }[] };
    const clientNames = new Map((clients ?? []).map((client) => [client.id, client.name]));

    return {
      writer: {
        id: writer.id,
        writer_code: writer.writer_code,
        name: writer.name,
        email: writer.email,
        status: writer.status as WriterStatus,
      },
      locked,
      assignments: assignments.map((assignment) => ({
        id: assignment.id,
        title: assignment.title,
        status: assignment.status,
        priority: assignment.priority,
        deadline: assignment.deadline,
        created_at: assignment.created_at,
        client_name: clientNames.get(assignment.client_id) ?? null,
      })),
    };
  });

export const unlockWriterPortal = createServerFn({ method: "POST" })
  .validator(
    z.object({
      token: z.string().min(20),
      password: z.string().min(1).max(128),
    }),
  )
  .handler(async ({ data }) => {
    const writer = await findWriterByToken(data.token);
    if (!writer.portal_password_hash) return { ok: true };

    const { auth, writerAuth } = await serverDeps();
    const valid = await auth.verifyPassword(writer.portal_password_hash, data.password);
    if (!valid) throw new Error("Incorrect access password");

    await writerAuth.createWriterPortalSession(writer.id);
    return { ok: true };
  });

export const logoutWriterPortal = createServerFn({ method: "POST" }).handler(async () => {
  const { writerAuth } = await serverDeps();
  await writerAuth.clearWriterPortalSession();
  return { ok: true };
});

export const getWriterPortalAssignment = createServerFn({ method: "GET" })
  .validator(
    z.object({
      token: z.string().min(20),
      assignmentId: z.string().uuid(),
    }),
  )
  .handler(async ({ data }): Promise<WriterPortalAssignment> => {
    const writer = await requireWriterPortalAccess(data.token);
    const { supabase } = await serverDeps();

    const { data: assignment, error: assignmentError } = await supabase
      .from("assignments")
      .select("id, client_id, title, description, deadline, status, priority, updated_at")
      .eq("id", data.assignmentId)
      .eq("assigned_writer_id", writer.id)
      .maybeSingle();

    if (!assignment) {
      throw new Error(
        "Assignment not found or no longer assigned to you",
      );
    }

    if (assignmentError) throw assignmentError;
    const [
      { data: client },
      { data: messages, error: messageError },
      { data: access, error: accessError },
    ] = await Promise.all([
      supabase.from("clients").select("name").eq("id", assignment.client_id).maybeSingle(),
      supabase.from("messages").select("id, assignment_id, client_id, sender_type, sender_name, body, file_id, created_at",).eq("assignment_id", assignment.id) .eq("visible_to_writer", true).order("created_at"),
      supabase
        .from("writer_file_access")
        .select("file_id")
        .eq("assignment_id", assignment.id)
        .eq("writer_id", writer.id)
        .is("revoked_at", null),
    ]);
    if (messageError) throw messageError;
    if (accessError) throw accessError;

    const fileIds = (access ?? []).map((item) => item.file_id);
    const { data: files, error: fileError } = fileIds.length
      ? await supabase.from("files").select("*").in("id", fileIds).order("created_at", {
        ascending: false,
      })
      : { data: [], error: null };
    if (fileError) throw fileError;

    const fileMap = new Map((files ?? []).map((file) => [file.id, file]));

    return {
      writer: {
        id: writer.id,
        writer_code: writer.writer_code,
        name: writer.name,
        email: writer.email,
        status: writer.status as WriterStatus,
      },
      assignment: {
        id: assignment.id,
        title: assignment.title,
        description: assignment.description,
        deadline: assignment.deadline,
        status: assignment.status,
        priority: assignment.priority,
        updated_at: assignment.updated_at,
        client_name: client?.name ?? null,
      },
      messages: (messages ?? []).map((message) => {
        const attachment = message.file_id ? fileMap.get(message.file_id) : null;
        return {
          ...message,
          attachment: attachment
            ? {
              id: attachment.id,
              file_name: attachment.file_name,
              file_size: attachment.file_size,
              mime_type: attachment.mime_type,
            }
            : null,
        };
      }),
      files: files ?? [],
    };
  });

export const getWriterFileUrl = createServerFn({ method: "POST" })
  .validator(
    z.object({
      token: z.string().min(20),
      assignmentId: z.string().uuid(),
      fileId: z.string().uuid(),
    }),
  )
  .handler(async ({ data }) => {
    const writer = await requireWriterPortalAccess(data.token);
    const { supabase, storage } = await serverDeps();

    const { data: assignment } = await supabase
      .from("assignments")
      .select("id")
      .eq("id", data.assignmentId)
      .eq("assigned_writer_id", writer.id)
      .maybeSingle();
    if (!assignment) throw new Error("Assignment not found");

    const { data: access } = await supabase
      .from("writer_file_access")
      .select("id")
      .eq("assignment_id", data.assignmentId)
      .eq("writer_id", writer.id)
      .eq("file_id", data.fileId)
      .is("revoked_at", null)
      .maybeSingle();
    if (!access) throw new Error("This file is not assigned to you");

    const { data: file } = await supabase
      .from("files")
      .select("file_name, storage_path")
      .eq("id", data.fileId)
      .eq("assignment_id", data.assignmentId)
      .maybeSingle();
    if (!file) throw new Error("File not found");

    return {
      url: await storage.getSignedDownloadUrl(file.storage_path),
      name: file.file_name,
    };
  });
