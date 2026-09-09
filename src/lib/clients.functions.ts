import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { MessageRow } from "@/lib/assignments.functions";
import { MAX_CHAT_MESSAGE_CHARACTERS } from "@/lib/chat-limits";

async function serverDeps() {
  const [{ supabase }, { requireStaffUser }, storage, notifications] = await Promise.all([
    import("@/lib/supabase.server"),
    import("@/lib/auth-middleware.server"),
    import("@/lib/storage.server"),
    import("@/lib/email-notifications.server"),
  ]);

  return {
    supabase,
    requireStaffUser,
    storage,
    notifications,
  };
}

export interface ClientCompletedAssignment {
  id: string;
  title: string;
}

export interface ClientRow {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  client_token: string;
  status: string;
  created_at: string;

  /**
   * Total number of assignments belonging to this client.
   * Includes completed and cancelled assignments.
   */
  assignment_count?: number;

  /**
   * Number of assignments with status = completed.
   */
  completed_assignment_count?: number;

  /**
   * Number of assignments grouped by their current status.
   *
   * Example:
   * {
   *   pending: 2,
   *   in_progress: 1,
   *   draft_ready: 1,
   *   revision: 0,
   *   completed: 3,
   *   cancelled: 1
   * }
   */
  assignment_status_counts?: Record<string, number>;

  /**
   * Used by the Completed Assignments tooltip.
   */
  completed_assignments?: ClientCompletedAssignment[];
}

type ClientAssignmentSummaryRow = {
  id: string;
  title: string;
  status: string | null;
};

export const listClients = createServerFn({ method: "GET" }).handler(
  async (): Promise<ClientRow[]> => {
    const { supabase, requireStaffUser } = await serverDeps();

    await requireStaffUser();

    /*
     * One relational request:
     *
     * - load client fields
     * - load assignment id/title/status
     *
     * This avoids doing a separate database request for every client.
     */
    const { data, error } = await supabase
      .from("clients")
      .select("*, assignments(id, title, status)")
      .order("created_at", { ascending: false });

    if (error) throw error;

    return (data ?? []).map((rawClient) => {
      const row = rawClient as typeof rawClient & {
        assignments: ClientAssignmentSummaryRow[] | null;
      };

      const { assignments, ...client } = row;

      const assignmentRows: ClientAssignmentSummaryRow[] = assignments ?? [];

      const statusCounts: Record<string, number> = {};

      for (const assignment of assignmentRows) {
        if (!assignment.status) continue;

        statusCounts[assignment.status] = (statusCounts[assignment.status] ?? 0) + 1;
      }

      const completedAssignments = assignmentRows
        .filter((assignment) => assignment.status === "completed")
        .map((assignment) => ({
          id: assignment.id,
          title: assignment.title,
        }));

      return {
        ...client,

        assignment_count: assignmentRows.length,

        completed_assignment_count: completedAssignments.length,

        assignment_status_counts: statusCounts,

        completed_assignments: completedAssignments,
      } as ClientRow;
    });
  },
);

export const getClient = createServerFn({ method: "GET" })
  .validator(
    z.object({
      id: z.string(),
    }),
  )
  .handler(async ({ data }) => {
    const { supabase, requireStaffUser } = await serverDeps();

    await requireStaffUser();

    const { data: client } = await supabase
      .from("clients")
      .select("*")
      .eq("id", data.id)
      .maybeSingle();

    if (!client) {
      throw new Error("Client not found");
    }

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
    const { supabase, requireStaffUser, notifications } = await serverDeps();

    await requireStaffUser();

    const clientToken = crypto.randomUUID().replace(/-/g, "");

    const { data: client, error } = await supabase
      .from("clients")
      .insert({
        name: data.name,
        phone: data.phone,
        email: data.email,
        client_token: clientToken,
      })
      .select("*")
      .single();

    if (error) throw error;

    const row = client as ClientRow;

    const emailSent = await notifications.notifyClientWelcome({
      clientId: row.id,
      name: row.name,
      email: row.email,
      clientToken: row.client_token,
    });

    return {
      ...row,
      emailSent,
    };
  });

export const updateClient = createServerFn({ method: "POST" })
  .validator(
    z.object({
      id: z.string().uuid(),
      name: z.string().trim().min(1).max(120),
      phone: z.string().trim().min(1).max(50),
      email: z.string().trim().email().max(200).nullable(),
    }),
  )
  .handler(async ({ data }) => {
    const { supabase, requireStaffUser } = await serverDeps();

    await requireStaffUser();

    const { data: client, error } = await supabase
      .from("clients")
      .update({
        name: data.name,
        phone: data.phone,
        email: data.email,
      })
      .eq("id", data.id)
      .select("id")
      .maybeSingle();

    if (error) {
      throw new Error(`Failed to update client: ${error.message}`);
    }

    if (!client) {
      throw new Error("Client not found");
    }

    return {
      ok: true,
    };
  });

export const deleteClient = createServerFn({ method: "POST" })
  .validator(
    z.object({
      id: z.string().uuid(),
    }),
  )
  .handler(async ({ data }) => {
    const { supabase, requireStaffUser, storage } = await serverDeps();

    await requireStaffUser();

    const { data: assignments, error: assignmentError } = await supabase
      .from("assignments")
      .select("id")
      .eq("client_id", data.id);

    if (assignmentError) {
      throw new Error(`Unable to check assignments: ${assignmentError.message}`);
    }

    const assignmentIds = (assignments ?? []).map((assignment) => assignment.id);

    if (assignmentIds.length > 0) {
      const { data: files } = await supabase
        .from("files")
        .select("storage_path")
        .in("assignment_id", assignmentIds);

      const { error: deleteAssignmentsError } = await supabase
        .from("assignments")
        .delete()
        .in("id", assignmentIds);

      if (deleteAssignmentsError) {
        throw new Error(`Failed to delete assignments: ${deleteAssignmentsError.message}`);
      }

      await storage.deleteFiles((files ?? []).map((file) => file.storage_path));
    }

    const { data: client, error } = await supabase
      .from("clients")
      .delete()
      .eq("id", data.id)
      .select("id")
      .maybeSingle();

    if (error) {
      throw new Error(`Failed to delete client: ${error.message}`);
    }

    if (!client) {
      throw new Error("Client not found");
    }

    return {
      ok: true,
    };
  });

/*
 * General assignment-less chat thread between staff and a client.
 */
export const getClientMessages = createServerFn({ method: "GET" })
  .validator(
    z.object({
      clientId: z.string(),
    }),
  )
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
  .validator(
    z.object({
      clientId: z.string(),
      body: z.string().trim().min(1).max(MAX_CHAT_MESSAGE_CHARACTERS),
    }),
  )
  .handler(async ({ data }) => {
    const { supabase, requireStaffUser } = await serverDeps();

    const staffUser = await requireStaffUser();

    const { error } = await supabase.from("messages").insert({
      client_id: data.clientId,
      sender_type: "staff",
      sender_name: staffUser.name,
      body: data.body,
    });

    if (error) throw error;

    return {
      ok: true,
    };
  });
