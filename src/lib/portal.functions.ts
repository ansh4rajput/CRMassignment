import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { ClientRow } from "@/lib/clients.functions";
import type { AssignmentRow, MessageRow, FileRow, TimelineEventRow } from "@/lib/assignments.functions";

async function serverDeps() {
  const [{ supabase }, storage] = await Promise.all([
    import("@/lib/supabase.server"),
    import("@/lib/storage.server"),
  ]);
  return { supabase, storage };
}

async function requireClient(token: string) {
  const { supabase } = await serverDeps();
  const { data: client } = await supabase.from("clients").select("*").eq("client_token", token).maybeSingle();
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
    return { client, assignments: assignments as AssignmentRow[] };
  });

export const getClientAssignment = createServerFn({ method: "GET" })
  .validator(z.object({ token: z.string(), assignmentId: z.string() }))
  .handler(async ({ data }) => {
    const { supabase, client, assignment } = await requireAssignment(data.token, data.assignmentId);
    const [{ data: messages }, { data: files }, { data: timeline }] = await Promise.all([
      supabase.from("messages").select("*").eq("assignment_id", assignment.id).order("created_at"),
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
    ]);
    return {
      client,
      assignment,
      messages: messages as MessageRow[],
      files: files as FileRow[],
      timeline: timeline as TimelineEventRow[],
    };
  });

export const clientSendMessage = createServerFn({ method: "POST" })
  .validator(z.object({ token: z.string(), assignmentId: z.string(), body: z.string().trim().min(1).max(4000) }))
  .handler(async ({ data }) => {
    const { supabase, client, assignment } = await requireAssignment(data.token, data.assignmentId);
    const { error } = await supabase
      .from("messages")
      .insert({ assignment_id: assignment.id, sender_type: "client", sender_name: client.name, body: data.body });
    if (error) throw error;
    await supabase.from("timeline_events").insert({
      assignment_id: assignment.id,
      event_type: "message",
      description: `${client.name} sent a message`,
      actor_type: "client",
      actor_name: client.name,
      visibility: "shared",
    });
    return { ok: true };
  });

// General (assignment-less) chat thread between the client and staff.
export const getClientPortalMessages = createServerFn({ method: "GET" })
  .validator(z.object({ token: z.string().min(6) }))
  .handler(async ({ data }) => {
    const { supabase, client } = await requireClient(data.token);
    const { data: messages, error } = await supabase
      .from("messages")
      .select("*")
      .eq("client_id", client.id)
      .order("created_at");
    if (error) throw error;
    return messages as MessageRow[];
  });

export const sendClientPortalMessage = createServerFn({ method: "POST" })
  .validator(z.object({ token: z.string().min(6), body: z.string().trim().min(1).max(4000) }))
  .handler(async ({ data }) => {
    const { supabase, client } = await requireClient(data.token);
    const { error } = await supabase
      .from("messages")
      .insert({ client_id: client.id, sender_type: "client", sender_name: client.name, body: data.body });
    if (error) throw error;
    return { ok: true };
  });

export const clientGetFileUrl = createServerFn({ method: "POST" })
  .validator(z.object({ token: z.string(), fileId: z.string() }))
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
    const url = await storage.getSignedDownloadUrl(file.storage_path);
    return { url, name: file.file_name };
  });
