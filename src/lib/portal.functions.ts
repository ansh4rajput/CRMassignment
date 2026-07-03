import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { ClientRow } from "@/lib/clients.functions";
import type { AssignmentRow, MessageRow, FileRow, TimelineEventRow } from "@/lib/assignments.functions";

async function serverDeps() {
  const [{ db, newId, nowIso }, storage] = await Promise.all([
    import("@/lib/db.server"),
    import("@/lib/storage.server"),
  ]);
  return { db, newId, nowIso, storage };
}

async function requireClient(token: string) {
  const { db } = await serverDeps();
  const client = db.prepare("SELECT * FROM clients WHERE client_token = ?").get(token) as ClientRow | undefined;
  if (!client) throw new Error("Invalid or expired link");
  return { db, client };
}

async function requireAssignment(token: string, assignmentId: string) {
  const { db, client } = await requireClient(token);
  const assignment = db
    .prepare("SELECT * FROM assignments WHERE id = ? AND client_id = ?")
    .get(assignmentId, client.id) as AssignmentRow | undefined;
  if (!assignment) throw new Error("Assignment not found");
  return { db, client, assignment };
}

export const getClientPortal = createServerFn({ method: "GET" })
  .validator(z.object({ token: z.string().min(6) }))
  .handler(async ({ data }) => {
    const { db, client } = await requireClient(data.token);
    const assignments = db
      .prepare("SELECT * FROM assignments WHERE client_id = ? ORDER BY created_at DESC")
      .all(client.id) as AssignmentRow[];
    return { client, assignments };
  });

export const getClientAssignment = createServerFn({ method: "GET" })
  .validator(z.object({ token: z.string(), assignmentId: z.string() }))
  .handler(async ({ data }) => {
    const { db, client, assignment } = await requireAssignment(data.token, data.assignmentId);
    const messages = db
      .prepare("SELECT * FROM messages WHERE assignment_id = ? ORDER BY created_at")
      .all(assignment.id) as MessageRow[];
    const files = db
      .prepare("SELECT * FROM files WHERE assignment_id = ? AND visibility = 'shared' ORDER BY created_at DESC")
      .all(assignment.id) as FileRow[];
    const timeline = db
      .prepare("SELECT * FROM timeline_events WHERE assignment_id = ? AND visibility = 'shared' ORDER BY created_at")
      .all(assignment.id) as TimelineEventRow[];
    return { client, assignment, messages, files, timeline };
  });

export const clientSendMessage = createServerFn({ method: "POST" })
  .validator(z.object({ token: z.string(), assignmentId: z.string(), body: z.string().trim().min(1).max(4000) }))
  .handler(async ({ data }) => {
    const { newId, nowIso } = await serverDeps();
    const { db, client, assignment } = await requireAssignment(data.token, data.assignmentId);
    const now = nowIso();
    const tx = db.transaction(() => {
      db.prepare(
        "INSERT INTO messages (id, assignment_id, sender_type, sender_name, body, created_at) VALUES (?, ?, 'client', ?, ?, ?)",
      ).run(newId(), assignment.id, client.name, data.body, now);
      db.prepare(
        `INSERT INTO timeline_events (id, assignment_id, event_type, description, actor_type, actor_name, visibility, created_at)
         VALUES (?, ?, 'message', ?, 'client', ?, 'shared', ?)`,
      ).run(newId(), assignment.id, `${client.name} sent a message`, client.name, now);
    });
    tx();
    return { ok: true };
  });

// General (assignment-less) chat thread between the client and staff.
export const getClientPortalMessages = createServerFn({ method: "GET" })
  .validator(z.object({ token: z.string().min(6) }))
  .handler(async ({ data }) => {
    const { db, client } = await requireClient(data.token);
    return db
      .prepare("SELECT * FROM messages WHERE client_id = ? ORDER BY created_at")
      .all(client.id) as MessageRow[];
  });

export const sendClientPortalMessage = createServerFn({ method: "POST" })
  .validator(z.object({ token: z.string().min(6), body: z.string().trim().min(1).max(4000) }))
  .handler(async ({ data }) => {
    const { newId, nowIso } = await serverDeps();
    const { db, client } = await requireClient(data.token);
    db.prepare(
      "INSERT INTO messages (id, client_id, sender_type, sender_name, body, created_at) VALUES (?, ?, 'client', ?, ?, ?)",
    ).run(newId(), client.id, client.name, data.body, nowIso());
    return { ok: true };
  });

export const clientGetFileUrl = createServerFn({ method: "POST" })
  .validator(z.object({ token: z.string(), fileId: z.string() }))
  .handler(async ({ data }) => {
    const { db, client } = await requireClient(data.token);
    const { storage } = await serverDeps();
    const file = db
      .prepare(
        `SELECT f.id, f.file_name, f.visibility, a.client_id as owner_client_id
         FROM files f JOIN assignments a ON a.id = f.assignment_id
         WHERE f.id = ?`,
      )
      .get(data.fileId) as { id: string; file_name: string; visibility: string; owner_client_id: string } | undefined;
    const belongs = file && file.owner_client_id === client.id && file.visibility === "shared";
    if (!file || !belongs) throw new Error("Not found");
    const token = storage.signDownloadToken(file.id);
    return { url: `/api/files/${file.id}?token=${encodeURIComponent(token)}`, name: file.file_name };
  });
