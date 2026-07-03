import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { ClientRow } from "@/lib/clients.functions";

export interface AssignmentRow {
  id: string;
  client_id: string;
  title: string;
  description: string | null;
  price: number | null;
  deadline: string | null;
  status: string;
  priority: string;
  assigned_staff: string | null;
  internal_notes: string | null;
  progress: number;
  created_at: string;
  updated_at: string;
}

export interface MessageRow {
  id: string;
  assignment_id: string;
  sender_type: "staff" | "client";
  sender_name: string;
  body: string | null;
  file_id: string | null;
  created_at: string;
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
  uploader_type: "staff" | "client";
  uploader_name: string;
  file_name: string;
  storage_path: string;
  file_size: number;
  mime_type: string | null;
  visibility: string;
  created_at: string;
}

async function serverDeps() {
  const [{ db, newId, nowIso }, { requireStaffUser }, storage] = await Promise.all([
    import("@/lib/db.server"),
    import("@/lib/auth-middleware.server"),
    import("@/lib/storage.server"),
  ]);
  return { db, newId, nowIso, requireStaffUser, storage };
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
  pending: "Pending",
  in_progress: "In Progress",
  draft_ready: "Draft Ready",
  revision: "Revision",
  completed: "Completed",
  cancelled: "Cancelled",
};

export const getAssignmentDetail = createServerFn({ method: "GET" })
  .validator(z.object({ id: z.string() }))
  .handler(async ({ data }) => {
    const { db, requireStaffUser } = await serverDeps();
    requireStaffUser();
    const assignment = db.prepare("SELECT * FROM assignments WHERE id = ?").get(data.id) as
      | AssignmentRow
      | undefined;
    if (!assignment) throw new Error("Assignment not found");
    const client = db.prepare("SELECT * FROM clients WHERE id = ?").get(assignment.client_id) as ClientRow;
    return { ...assignment, clients: client };
  });

export const listClientAssignments = createServerFn({ method: "GET" })
  .validator(z.object({ clientId: z.string() }))
  .handler(async ({ data }) => {
    const { db, requireStaffUser } = await serverDeps();
    requireStaffUser();
    return db
      .prepare("SELECT * FROM assignments WHERE client_id = ? ORDER BY created_at DESC")
      .all(data.clientId) as AssignmentRow[];
  });

export const createAssignment = createServerFn({ method: "POST" })
  .validator(
    z.object({
      clientId: z.string(),
      clientName: z.string(),
      title: z.string().trim().min(1),
      description: z.string().trim().nullable(),
      price: z.number().nullable(),
      deadline: z.string().nullable(),
      status: z.string(),
      priority: z.string(),
      assignedStaff: z.string().trim().nullable(),
      internalNotes: z.string().trim().nullable(),
    }),
  )
  .handler(async ({ data }) => {
    const { db, newId, nowIso, requireStaffUser } = await serverDeps();
    const staffUser = requireStaffUser();
    const id = newId();
    const now = nowIso();

    const tx = db.transaction(() => {
      db.prepare(
        `INSERT INTO assignments
           (id, client_id, title, description, price, deadline, status, priority, assigned_staff, internal_notes, progress, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        id,
        data.clientId,
        data.title,
        data.description,
        data.price,
        data.deadline,
        data.status,
        data.priority,
        data.assignedStaff,
        data.internalNotes,
        STATUS_PROGRESS[data.status] ?? 0,
        now,
        now,
      );
      db.prepare(
        `INSERT INTO timeline_events (id, assignment_id, event_type, description, actor_type, actor_name, visibility, created_at)
         VALUES (?, ?, 'created', ?, 'staff', ?, 'shared', ?)`,
      ).run(newId(), id, `Assignment created for ${data.clientName}`, data.assignedStaff || staffUser.name, now);
    });
    tx();

    return { id };
  });

export const updateAssignmentStatus = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.string(), status: z.string() }))
  .handler(async ({ data }) => {
    const { db, newId, nowIso, requireStaffUser } = await serverDeps();
    const staffUser = requireStaffUser();
    const assignment = db.prepare("SELECT progress FROM assignments WHERE id = ?").get(data.id) as
      | { progress: number }
      | undefined;
    if (!assignment) throw new Error("Assignment not found");
    const progress = STATUS_PROGRESS[data.status] ?? assignment.progress;
    const now = nowIso();

    const tx = db.transaction(() => {
      db.prepare("UPDATE assignments SET status = ?, progress = ? WHERE id = ?").run(data.status, progress, data.id);
      db.prepare(
        `INSERT INTO timeline_events (id, assignment_id, event_type, description, actor_type, actor_name, visibility, created_at)
         VALUES (?, ?, ?, ?, 'staff', ?, 'shared', ?)`,
      ).run(
        newId(),
        data.id,
        data.status === "completed" ? "completed" : "status_changed",
        `Status changed to ${STATUS_LABEL[data.status] ?? data.status}`,
        staffUser.name,
        now,
      );
    });
    tx();
    return { ok: true };
  });

export const updateAssignmentNotes = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.string(), internalNotes: z.string() }))
  .handler(async ({ data }) => {
    const { db, requireStaffUser } = await serverDeps();
    requireStaffUser();
    db.prepare("UPDATE assignments SET internal_notes = ? WHERE id = ?").run(data.internalNotes, data.id);
    return { ok: true };
  });

export const deleteAssignment = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.string() }))
  .handler(async ({ data }) => {
    const { db, requireStaffUser, storage } = await serverDeps();
    requireStaffUser();
    const files = db.prepare("SELECT storage_path FROM files WHERE assignment_id = ?").all(data.id) as {
      storage_path: string;
    }[];
    db.prepare("DELETE FROM assignments WHERE id = ?").run(data.id);
    await storage.deleteFiles(files.map((f) => f.storage_path));
    return { ok: true };
  });

export const getMessages = createServerFn({ method: "GET" })
  .validator(z.object({ assignmentId: z.string() }))
  .handler(async ({ data }) => {
    const { db, requireStaffUser } = await serverDeps();
    requireStaffUser();
    return db
      .prepare("SELECT * FROM messages WHERE assignment_id = ? ORDER BY created_at")
      .all(data.assignmentId) as MessageRow[];
  });

export const sendStaffMessage = createServerFn({ method: "POST" })
  .validator(z.object({ assignmentId: z.string(), body: z.string().trim().min(1).max(4000) }))
  .handler(async ({ data }) => {
    const { db, newId, nowIso, requireStaffUser } = await serverDeps();
    const staffUser = requireStaffUser();
    const now = nowIso();
    const tx = db.transaction(() => {
      db.prepare(
        "INSERT INTO messages (id, assignment_id, sender_type, sender_name, body, created_at) VALUES (?, ?, 'staff', ?, ?, ?)",
      ).run(newId(), data.assignmentId, staffUser.name, data.body, now);
      db.prepare(
        `INSERT INTO timeline_events (id, assignment_id, event_type, description, actor_type, actor_name, visibility, created_at)
         VALUES (?, ?, 'message', ?, 'staff', ?, 'internal', ?)`,
      ).run(newId(), data.assignmentId, `${staffUser.name} sent a message`, staffUser.name, now);
    });
    tx();
    return { ok: true };
  });

export const getTimeline = createServerFn({ method: "GET" })
  .validator(z.object({ assignmentId: z.string() }))
  .handler(async ({ data }) => {
    const { db, requireStaffUser } = await serverDeps();
    requireStaffUser();
    return db
      .prepare("SELECT * FROM timeline_events WHERE assignment_id = ? ORDER BY created_at")
      .all(data.assignmentId) as TimelineEventRow[];
  });

export const getAssignmentFiles = createServerFn({ method: "GET" })
  .validator(z.object({ assignmentId: z.string() }))
  .handler(async ({ data }) => {
    const { db, requireStaffUser } = await serverDeps();
    requireStaffUser();
    return db
      .prepare("SELECT * FROM files WHERE assignment_id = ? ORDER BY created_at DESC")
      .all(data.assignmentId) as FileRow[];
  });

export const deleteAssignmentFile = createServerFn({ method: "POST" })
  .validator(z.object({ fileId: z.string() }))
  .handler(async ({ data }) => {
    const { db, requireStaffUser, storage } = await serverDeps();
    requireStaffUser();
    const file = db.prepare("SELECT storage_path FROM files WHERE id = ?").get(data.fileId) as
      | { storage_path: string }
      | undefined;
    if (!file) throw new Error("File not found");
    db.prepare("DELETE FROM files WHERE id = ?").run(data.fileId);
    await storage.deleteFiles([file.storage_path]);
    return { ok: true };
  });

export const getStaffFileDownloadUrl = createServerFn({ method: "POST" })
  .validator(z.object({ fileId: z.string() }))
  .handler(async ({ data }) => {
    const { db, requireStaffUser, storage } = await serverDeps();
    requireStaffUser();
    const file = db.prepare("SELECT id FROM files WHERE id = ?").get(data.fileId);
    if (!file) throw new Error("File not found");
    const token = storage.signDownloadToken(data.fileId);
    return { url: `/api/files/${data.fileId}?token=${encodeURIComponent(token)}` };
  });
