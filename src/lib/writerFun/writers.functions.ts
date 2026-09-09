import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { WriterDetail, WriterRow, WriterStatus } from "@/lib/writerFun/writers.types";

const writerStatusSchema = z.enum(["active", "disabled"]);

async function serverDeps() {
  const [{ supabase }, { requireStaffUser }, auth, writerAuth, notifications] = await Promise.all([
    import("@/lib/supabase.server"),
    import("@/lib/auth-middleware.server"),
    import("@/lib/auth.server"),
    import("@/lib/writerFun/writer-auth.server"),
    import("@/lib/email-notifications.server"),
  ]);
  return { supabase, requireStaffUser, auth, writerAuth, notifications };
}

export function writerPortalUrl(token: string): string {
  if (typeof window === "undefined") return `/writer/${token}`;
  return `${window.location.origin}/writer/${token}`;
}

export const listWriters = createServerFn({ method: "GET" }).handler(
  async (): Promise<WriterRow[]> => {
    const { supabase, requireStaffUser } = await serverDeps();
    await requireStaffUser();

    const { data: writers, error } = await supabase
      .from("writers")
      .select("id, writer_code, name, email, status, created_at, updated_at")
      .order("created_at", { ascending: false });
    if (error) {
      console.error("Writer creation failed", {
        code: error.code,
        message: error.message,
        details: error.details,
        hint: error.hint,
      });

      throw new Error(`Failed to create writer: ${error.message}`);
    }

    const writerIds = (writers ?? []).map((writer) => writer.id);
    const { data: assignments, error: assignmentError } = writerIds.length
      ? await supabase
          .from("assignments")
          .select("assigned_writer_id")
          .in("assigned_writer_id", writerIds)
      : { data: [], error: null };
    if (assignmentError) throw assignmentError;

    const counts = new Map<string, number>();
    for (const assignment of assignments ?? []) {
      if (!assignment.assigned_writer_id) continue;
      counts.set(
        assignment.assigned_writer_id,
        (counts.get(assignment.assigned_writer_id) ?? 0) + 1,
      );
    }

    return (writers ?? []).map((writer) => ({
      ...writer,
      status: writer.status as WriterStatus,
      assignment_count: counts.get(writer.id) ?? 0,
    }));
  },
);

export const createWriter = createServerFn({ method: "POST" })
  .validator(
    z.object({
      name: z.string().trim().min(2).max(120),
      email: z.string().trim().email().max(200),
      accessPassword: z.string().min(6).max(128),
    }),
  )
  .handler(async ({ data }) => {
    const { supabase, requireStaffUser, auth, writerAuth, notifications } = await serverDeps();

    await requireStaffUser();

    const email = data.email.trim().toLowerCase();

    const { data: existing, error: existingError } = await supabase
      .from("writers")
      .select("id")
      .eq("email", email)
      .maybeSingle();

    if (existingError) {
      console.error("Writer email lookup failed", {
        code: existingError.code,
        message: existingError.message,
        details: existingError.details,
        hint: existingError.hint,
      });

      throw new Error(`Unable to check writer email: ${existingError.message}`);
    }

    if (existing) {
      throw new Error("A writer with this email already exists");
    }

    const { rawToken, tokenHash } = writerAuth.createWriterPortalToken();

    const passwordHash = await auth.hashPassword(data.accessPassword);

    const { data: writer, error } = await supabase
      .from("writers")
      .insert({
        name: data.name.trim(),
        email,
        portal_token_hash: tokenHash,
        portal_token_value: rawToken,
        portal_password_hash: passwordHash,
        status: "active",
      })
      .select("id, writer_code, name, email, status, created_at, updated_at")
      .single();

    if (error) {
      console.error("Writer creation failed", {
        code: error.code,
        message: error.message,
        details: error.details,
        hint: error.hint,
      });

      throw new Error(`Failed to create writer: ${error.message}`);
    }

    const emailSent = await notifications.notifyWriterWelcome({
      writerId: writer.id,
      name: writer.name,
      email: writer.email,
      portalToken: rawToken,
      accessPassword: data.accessPassword,
    });

    return {
      writer: {
        ...writer,
        status: writer.status as WriterStatus,
        assignment_count: 0,
      } satisfies WriterRow,
      portalToken: rawToken,
      emailSent,
    };
  });

export const getWriterById = createServerFn({ method: "GET" })
  .validator(z.object({ id: z.string().uuid() }))
  .handler(async ({ data }): Promise<WriterDetail> => {
    const { supabase, requireStaffUser } = await serverDeps();
    await requireStaffUser();

    const { data: writer, error } = await supabase
      .from("writers")
      .select("id, writer_code, name, email, status, portal_token_value, created_at, updated_at")
      .eq("id", data.id)
      .maybeSingle();
    if (error) {
      console.error("Writer creation failed", {
        code: error.code,
        message: error.message,
        details: error.details,
        hint: error.hint,
      });

      throw new Error(`Failed to create writer: ${error.message}`);
    }
    if (!writer) throw new Error("Writer not found");

    const { data: assignments, error: assignmentsError } = await supabase
      .from("assignments")
      .select("id, title, status, priority, deadline, created_at, client_id")
      .eq("assigned_writer_id", writer.id)
      .order("created_at", { ascending: false });
    if (assignmentsError) throw assignmentsError;

    const clientIds = [...new Set((assignments ?? []).map((item) => item.client_id))];
    const { data: clients, error: clientsError } = clientIds.length
      ? await supabase.from("clients").select("id, name").in("id", clientIds)
      : { data: [], error: null };
    if (clientsError) throw clientsError;

    const clientNames = new Map((clients ?? []).map((client) => [client.id, client.name]));

    return {
      ...writer,
      portalToken: writer.portal_token_value ?? null,
      status: writer.status as WriterStatus,
      assignment_count: assignments?.length ?? 0,
      assignments: (assignments ?? []).map((assignment) => ({
        id: assignment.id,
        title: assignment.title,
        status: assignment.status,
        priority: assignment.priority,
        deadline: assignment.deadline,
        created_at: assignment.created_at,
        client_name: clientNames.get(assignment.client_id) ?? null,
        admin_unread_count: 0,
        client_unread_count: 0,
        unread_count: 0,
      })),
    };
  });

export const updateWriter = createServerFn({ method: "POST" })
  .validator(
    z.object({
      id: z.string().uuid(),
      name: z.string().trim().min(2).max(120),
      email: z.string().trim().email().max(200),
      status: writerStatusSchema,
    }),
  )
  .handler(async ({ data }) => {
    const { supabase, requireStaffUser } = await serverDeps();
    await requireStaffUser();

    const email = data.email.trim().toLowerCase();
    const { data: existing, error: existingError } = await supabase
      .from("writers")
      .select("id")
      .eq("email", email)
      .neq("id", data.id)
      .maybeSingle();

    if (existingError) {
      throw new Error(`Unable to check writer email: ${existingError.message}`);
    }

    if (existing) throw new Error("A writer with this email already exists");

    const { error } = await supabase
      .from("writers")
      .update({ name: data.name.trim(), email, status: data.status })
      .eq("id", data.id);
    if (error) {
      console.error("Writer creation failed", {
        code: error.code,
        message: error.message,
        details: error.details,
        hint: error.hint,
      });

      throw new Error(`Failed to create writer: ${error.message}`);
    }

    if (data.status === "disabled") {
      await supabase.from("writer_portal_sessions").delete().eq("writer_id", data.id);
    }

    return { ok: true };
  });

export const setWriterStatus = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.string().uuid(), status: writerStatusSchema }))
  .handler(async ({ data }) => {
    const { supabase, requireStaffUser } = await serverDeps();
    await requireStaffUser();

    const { error } = await supabase
      .from("writers")
      .update({ status: data.status })
      .eq("id", data.id);
    if (error) {
      console.error("Writer creation failed", {
        code: error.code,
        message: error.message,
        details: error.details,
        hint: error.hint,
      });

      throw new Error(`Failed to create writer: ${error.message}`);
    }

    if (data.status === "disabled") {
      await supabase.from("writer_portal_sessions").delete().eq("writer_id", data.id);
    }

    return { ok: true };
  });

export const deleteWriter = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.string().uuid() }))
  .handler(async ({ data }) => {
    const { supabase, requireStaffUser } = await serverDeps();
    await requireStaffUser();

    /*
     * Writer history is now part of the assignment handoff system.
     *
     * Do not hard-delete any Writer who has:
     * - assignment history,
     * - private Writer Chat history, or
     * - a currently assigned assignment.
     *
     * Deleting such a Writer could remove historical context that a
     * future Writer needs to see during a handoff. Disable them instead.
     */
    const [
      { count: historyCount, error: historyError },
      { count: messageCount, error: messageError },
      { count: currentAssignmentCount, error: assignmentError },
    ] = await Promise.all([
      supabase
        .from("writer_assignment_history")
        .select("id", { count: "exact", head: true })
        .eq("writer_id", data.id),

      supabase
        .from("assignment_writer_messages")
        .select("id", { count: "exact", head: true })
        .eq("writer_id", data.id),

      supabase
        .from("assignments")
        .select("id", { count: "exact", head: true })
        .eq("assigned_writer_id", data.id),
    ]);

    if (historyError) throw historyError;
    if (messageError) throw messageError;
    if (assignmentError) throw assignmentError;

    const hasHistory =
      (historyCount ?? 0) > 0 || (messageCount ?? 0) > 0 || (currentAssignmentCount ?? 0) > 0;

    if (hasHistory) {
      throw new Error(
        "This Writer has assignment history and cannot be permanently deleted. Disable the Writer instead so previous conversations and handoff records remain available.",
      );
    }

    const { data: deletedWriter, error } = await supabase
      .from("writers")
      .delete()
      .eq("id", data.id)
      .select("id")
      .maybeSingle();

    if (error) {
      console.error("Writer deletion failed", {
        code: error.code,
        message: error.message,
        details: error.details,
        hint: error.hint,
      });

      throw new Error(`Failed to delete writer: ${error.message}`);
    }

    if (!deletedWriter) throw new Error("Writer not found");

    return { ok: true };
  });

export const regenerateWriterPortalLink = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.string().uuid() }))
  .handler(async ({ data }) => {
    const { supabase, requireStaffUser, writerAuth, notifications } = await serverDeps();
    await requireStaffUser();

    const { rawToken, tokenHash } = writerAuth.createWriterPortalToken();
    const { data: writer, error } = await supabase
      .from("writers")
      .update({
        portal_token_hash: tokenHash,
        portal_token_value: rawToken,
      })
      .eq("id", data.id)
      .select("id, name, email")
      .maybeSingle();
    if (error) {
      console.error("Writer portal link regeneration failed", {
        code: error.code,
        message: error.message,
        details: error.details,
        hint: error.hint,
      });

      throw new Error(`Failed to regenerate writer portal link: ${error.message}`);
    }
    if (!writer) throw new Error("Writer not found");

    await supabase.from("writer_portal_sessions").delete().eq("writer_id", data.id);

    // Rotating the token kills the old link and every session, so the writer
    // is stranded until they are told the new one.
    const emailSent = await notifications.notifyWriterLinkRegenerated({
      writerId: writer.id,
      name: writer.name,
      email: writer.email,
      portalToken: rawToken,
    });

    return { portalToken: rawToken, emailSent };
  });

export const resetWriterAccessPassword = createServerFn({ method: "POST" })
  .validator(
    z.object({
      id: z.string().uuid(),
      accessPassword: z.string().min(6).max(128),
    }),
  )
  .handler(async ({ data }) => {
    const { supabase, requireStaffUser, auth, notifications } = await serverDeps();
    await requireStaffUser();

    const passwordHash = await auth.hashPassword(data.accessPassword);
    const { data: writer, error } = await supabase
      .from("writers")
      .update({ portal_password_hash: passwordHash })
      .eq("id", data.id)
      .select("id, name, email, portal_token_value")
      .maybeSingle();
    if (error) {
      console.error("Writer password reset failed", {
        code: error.code,
        message: error.message,
        details: error.details,
        hint: error.hint,
      });

      throw new Error(`Failed to reset writer password: ${error.message}`);
    }
    if (!writer) throw new Error("Writer not found");

    await supabase.from("writer_portal_sessions").delete().eq("writer_id", data.id);

    // The plaintext password exists only here — without this email the writer
    // has no way to learn the new one.
    const emailSent = await notifications.notifyWriterPasswordReset({
      writerId: writer.id,
      name: writer.name,
      email: writer.email,
      portalToken: writer.portal_token_value,
      accessPassword: data.accessPassword,
    });

    return { ok: true, emailSent };
  });
