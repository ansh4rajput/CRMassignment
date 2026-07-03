import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { MessageRow } from "@/lib/assignments.functions";

async function serverDeps() {
  const [{ db, newId, nowIso }, { requireStaffUser }] = await Promise.all([
    import("@/lib/db.server"),
    import("@/lib/auth-middleware.server"),
  ]);
  return { db, newId, nowIso, requireStaffUser };
}

function generateClientToken(): string {
  return crypto.randomUUID().replace(/-/g, "");
}

export interface ClientRow {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  client_token: string;
  status: string;
  created_at: string;
  assignment_count?: number;
}

export const listClients = createServerFn({ method: "GET" }).handler(async (): Promise<ClientRow[]> => {
  const { db, requireStaffUser } = await serverDeps();
  requireStaffUser();
  return db
    .prepare(
      `SELECT c.*, COUNT(a.id) as assignment_count
       FROM clients c LEFT JOIN assignments a ON a.client_id = c.id
       GROUP BY c.id ORDER BY c.created_at DESC`,
    )
    .all() as ClientRow[];
});

export const getClient = createServerFn({ method: "GET" })
  .validator(z.object({ id: z.string() }))
  .handler(async ({ data }) => {
    const { db, requireStaffUser } = await serverDeps();
    requireStaffUser();
    const client = db.prepare("SELECT * FROM clients WHERE id = ?").get(data.id) as ClientRow | undefined;
    if (!client) throw new Error("Client not found");
    return client;
  });

export const createClient = createServerFn({ method: "POST" })
  .validator(
    z.object({
      name: z.string().trim().min(1),
      phone: z.string().trim().min(1),
      email: z.string().trim().email().nullable(),
    }),
  )
  .handler(async ({ data }) => {
    const { db, newId, nowIso, requireStaffUser } = await serverDeps();
    requireStaffUser();
    const id = newId();
    const clientToken = generateClientToken();
    db.prepare(
      "INSERT INTO clients (id, name, phone, email, client_token, status, created_at) VALUES (?, ?, ?, ?, ?, 'active', ?)",
    ).run(id, data.name, data.phone, data.email, clientToken, nowIso());
    return db.prepare("SELECT * FROM clients WHERE id = ?").get(id) as ClientRow;
  });

// General (assignment-less) chat thread between staff and a client.
export const getClientMessages = createServerFn({ method: "GET" })
  .validator(z.object({ clientId: z.string() }))
  .handler(async ({ data }) => {
    const { db, requireStaffUser } = await serverDeps();
    requireStaffUser();
    return db
      .prepare("SELECT * FROM messages WHERE client_id = ? ORDER BY created_at")
      .all(data.clientId) as MessageRow[];
  });

export const sendClientMessage = createServerFn({ method: "POST" })
  .validator(z.object({ clientId: z.string(), body: z.string().trim().min(1).max(4000) }))
  .handler(async ({ data }) => {
    const { db, newId, nowIso, requireStaffUser } = await serverDeps();
    const staffUser = requireStaffUser();
    db.prepare(
      "INSERT INTO messages (id, client_id, sender_type, sender_name, body, created_at) VALUES (?, ?, 'staff', ?, ?, ?)",
    ).run(newId(), data.clientId, staffUser.name, data.body, nowIso());
    return { ok: true };
  });
