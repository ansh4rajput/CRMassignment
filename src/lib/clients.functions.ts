import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { MessageRow } from "@/lib/assignments.functions";

async function serverDeps() {
  const [{ supabase }, { requireStaffUser }] = await Promise.all([
    import("@/lib/supabase.server"),
    import("@/lib/auth-middleware.server"),
  ]);
  return { supabase, requireStaffUser };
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
  const { supabase, requireStaffUser } = await serverDeps();
  await requireStaffUser();
  const { data, error } = await supabase
    .from("clients")
    .select("*, assignments(count)")
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []).map((c) => ({
    ...c,
    assignment_count: (c.assignments as unknown as { count: number }[])?.[0]?.count ?? 0,
  }));
});

export const getClient = createServerFn({ method: "GET" })
  .validator(z.object({ id: z.string() }))
  .handler(async ({ data }) => {
    const { supabase, requireStaffUser } = await serverDeps();
    await requireStaffUser();
    const { data: client } = await supabase.from("clients").select("*").eq("id", data.id).maybeSingle();
    if (!client) throw new Error("Client not found");
    return client as ClientRow;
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
    const { supabase, requireStaffUser } = await serverDeps();
    await requireStaffUser();
    const clientToken = crypto.randomUUID().replace(/-/g, "");
    const { data: client, error } = await supabase
      .from("clients")
      .insert({ name: data.name, phone: data.phone, email: data.email, client_token: clientToken })
      .select("*")
      .single();
    if (error) throw error;
    return client as ClientRow;
  });

// General (assignment-less) chat thread between staff and a client.
export const getClientMessages = createServerFn({ method: "GET" })
  .validator(z.object({ clientId: z.string() }))
  .handler(async ({ data }) => {
    const { supabase, requireStaffUser } = await serverDeps();
    await requireStaffUser();
    const { data: messages, error } = await supabase
      .from("messages")
      .select("*")
      .eq("client_id", data.clientId)
      .order("created_at");
    if (error) throw error;
    return messages as MessageRow[];
  });

export const sendClientMessage = createServerFn({ method: "POST" })
  .validator(z.object({ clientId: z.string(), body: z.string().trim().min(1).max(4000) }))
  .handler(async ({ data }) => {
    const { supabase, requireStaffUser } = await serverDeps();
    const staffUser = await requireStaffUser();
    const { error } = await supabase
      .from("messages")
      .insert({ client_id: data.clientId, sender_type: "staff", sender_name: staffUser.name, body: data.body });
    if (error) throw error;
    return { ok: true };
  });
