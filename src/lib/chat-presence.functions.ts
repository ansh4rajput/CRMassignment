import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const presenceRoleSchema = z.enum(["staff", "client", "writer"]);
const conversationTypeSchema = z.enum(["client", "writer"]);

const identitySchema = z.object({
  role: presenceRoleSchema,
  token: z.string().optional(),
});

const conversationSchema = identitySchema.extend({
  assignmentId: z.string().uuid(),
  conversation: conversationTypeSchema,
});

type PresenceRole = z.infer<typeof presenceRoleSchema>;
type ConversationType = z.infer<typeof conversationTypeSchema>;

interface PresenceActor {
  role: PresenceRole;
  id: string;
  name: string;
}

async function resolveActor(role: PresenceRole, token?: string): Promise<PresenceActor> {
  if (role === "staff") {
    const { requireStaffUser } = await import("@/lib/auth-middleware.server");
    const staff = await requireStaffUser();
    return { role, id: staff.id, name: staff.name || "Admin" };
  }

  if (!token) throw new Error("Portal token is required");

  if (role === "client") {
    const { requireClient } = await import("@/lib/portal.functions");
    const { client } = await requireClient(token);
    return { role, id: client.id, name: client.name };
  }

  const { requireWriterPortalAccess } = await import("@/lib/writerFun/writer-portal.functions");
  const writer = await requireWriterPortalAccess(token);
  return { role, id: writer.id, name: writer.name };
}

async function authorizeConversation(input: {
  role: PresenceRole;
  token?: string;
  assignmentId: string;
  conversation: ConversationType;
}) {
  const actor = await resolveActor(input.role, input.token);
  const { supabase } = await import("@/lib/supabase.server");
  const { data: assignment, error } = await supabase
    .from("assignments")
    .select("id, client_id, assigned_writer_id")
    .eq("id", input.assignmentId)
    .maybeSingle();

  if (error) throw error;
  if (!assignment) throw new Error("Assignment not found");

  if (input.conversation === "client") {
    if (actor.role === "writer") throw new Error("Conversation unavailable");
    if (actor.role === "client" && actor.id !== assignment.client_id) {
      throw new Error("Conversation unavailable");
    }

    if (actor.role === "staff") {
      const { data: client } = await supabase
        .from("clients")
        .select("id, name")
        .eq("id", assignment.client_id)
        .maybeSingle();
      if (!client) throw new Error("Client not found");
      return {
        supabase,
        actor,
        counterpart: { role: "client" as const, id: client.id, name: client.name },
      };
    }

    return {
      supabase,
      actor,
      counterpart: { role: "staff" as const, id: null, name: "Admin" },
    };
  }

  if (actor.role === "client") throw new Error("Conversation unavailable");
  if (!assignment.assigned_writer_id) throw new Error("No writer is assigned");
  if (actor.role === "writer" && actor.id !== assignment.assigned_writer_id) {
    throw new Error("Conversation unavailable");
  }

  if (actor.role === "staff") {
    const { data: writer } = await supabase
      .from("writers")
      .select("id, name")
      .eq("id", assignment.assigned_writer_id)
      .maybeSingle();
    if (!writer) throw new Error("Writer not found");
    return {
      supabase,
      actor,
      counterpart: { role: "writer" as const, id: writer.id, name: writer.name },
    };
  }

  return {
    supabase,
    actor,
    counterpart: { role: "staff" as const, id: null, name: "Admin" },
  };
}

export interface ConversationActivity {
  name: string;
  online: boolean;
  lastActiveAt: string | null;
  typing: boolean;
}

export const recordPresenceHeartbeat = createServerFn({ method: "POST" })
  .validator(identitySchema)
  .handler(async ({ data }) => {
    const actor = await resolveActor(data.role, data.token);
    const { supabase } = await import("@/lib/supabase.server");
    const timestamp = new Date().toISOString();
    const { error } = await supabase.from("crm_presence").upsert(
      {
        participant_type: actor.role,
        participant_id: actor.id,
        display_name: actor.name,
        last_active_at: timestamp,
        updated_at: timestamp,
      },
      { onConflict: "participant_type,participant_id" },
    );
    if (error) throw error;
    return { ok: true };
  });

export const getConversationActivity = createServerFn({ method: "POST" })
  .validator(conversationSchema)
  .handler(async ({ data }): Promise<ConversationActivity> => {
    const { supabase, counterpart } = await authorizeConversation(data);

    let presenceQuery = supabase
      .from("crm_presence")
      .select("last_active_at")
      .eq("participant_type", counterpart.role)
      .order("last_active_at", { ascending: false })
      .limit(1);
    let typingQuery = supabase
      .from("chat_typing")
      .select("participant_id")
      .eq("assignment_id", data.assignmentId)
      .eq("conversation_type", data.conversation)
      .eq("participant_type", counterpart.role)
      .gt("typing_until", new Date().toISOString())
      .limit(1);

    if (counterpart.id) {
      presenceQuery = presenceQuery.eq("participant_id", counterpart.id);
      typingQuery = typingQuery.eq("participant_id", counterpart.id);
    }

    const [{ data: presence, error: presenceError }, { data: typing, error: typingError }] =
      await Promise.all([presenceQuery.maybeSingle(), typingQuery]);

    if (presenceError) throw presenceError;
    if (typingError) throw typingError;

    const lastActiveAt = presence?.last_active_at ?? null;
    const online = lastActiveAt ? Date.now() - new Date(lastActiveAt).getTime() < 45_000 : false;

    return {
      name: counterpart.name,
      online,
      lastActiveAt,
      typing: Boolean(typing?.length),
    };
  });

export const setConversationTyping = createServerFn({ method: "POST" })
  .validator(conversationSchema.extend({ typing: z.boolean() }))
  .handler(async ({ data }) => {
    const { supabase, actor } = await authorizeConversation(data);
    const now = new Date();
    const typingUntil = new Date(now.getTime() + (data.typing ? 6_000 : 0)).toISOString();
    const { error } = await supabase.from("chat_typing").upsert(
      {
        assignment_id: data.assignmentId,
        conversation_type: data.conversation,
        participant_type: actor.role,
        participant_id: actor.id,
        typing_until: typingUntil,
        updated_at: now.toISOString(),
      },
      {
        onConflict: "assignment_id,conversation_type,participant_type,participant_id",
      },
    );
    if (error) throw error;
    return { ok: true };
  });
