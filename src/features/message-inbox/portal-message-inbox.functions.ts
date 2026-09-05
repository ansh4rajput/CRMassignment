import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

export type PortalInboxSource = "staff" | "client";

export interface PortalInboxMessage {
  id: string;
  source: PortalInboxSource;
  assignmentId: string;
  assignmentTitle: string;
  senderName: string;
  body: string | null;
  hasAttachment: boolean;
  createdAt: string;
  readAt: string | null;
}

export interface PortalMessageInbox {
  items: PortalInboxMessage[];
  unreadCount: number;
}

type ClientMessageRecord = {
  id: string;
  assignment_id: string;
  sender_name: string;
  body: string | null;
  file_id: string | null;
  read_at: string | null;
  created_at: string;
};

type WriterSharedMessageRecord = Omit<ClientMessageRecord, "read_at"> & {
  sender_type: "staff" | "client";
  writer_seen_at: string | null;
};

function newestFirst(a: PortalInboxMessage, b: PortalInboxMessage) {
  return Date.parse(b.createdAt) - Date.parse(a.createdAt);
}

export const getClientPortalMessageInbox = createServerFn({ method: "GET" })
  .validator(z.object({ token: z.string().min(6) }))
  .handler(async ({ data }): Promise<PortalMessageInbox> => {
    const [{ requireClient }, { supabase }] = await Promise.all([
      import("@/lib/portal.functions"),
      import("@/lib/supabase.server"),
    ]);
    const { client } = await requireClient(data.token);
    const { data: assignments, error: assignmentsError } = await supabase
      .from("assignments")
      .select("id, title")
      .eq("client_id", client.id);
    if (assignmentsError) throw assignmentsError;

    const assignmentRows = assignments ?? [];
    const assignmentIds = assignmentRows.map((assignment) => assignment.id);
    if (assignmentIds.length === 0) return { items: [], unreadCount: 0 };

    const [messagesResult, unreadResult] = await Promise.all([
      supabase
        .from("messages")
        .select("id, assignment_id, sender_name, body, file_id, read_at, created_at")
        .in("assignment_id", assignmentIds)
        .eq("sender_type", "staff")
        .is("deleted_at", null)
        .order("created_at", { ascending: false })
        .limit(8),
      supabase
        .from("messages")
        .select("id", { count: "exact", head: true })
        .in("assignment_id", assignmentIds)
        .eq("sender_type", "staff")
        .is("read_at", null)
        .is("deleted_at", null),
    ]);
    if (messagesResult.error) throw messagesResult.error;
    if (unreadResult.error) throw unreadResult.error;

    const titles = new Map(assignmentRows.map((assignment) => [assignment.id, assignment.title]));
    return {
      items: ((messagesResult.data ?? []) as ClientMessageRecord[]).map((message) => ({
        id: message.id,
        source: "staff",
        assignmentId: message.assignment_id,
        assignmentTitle: titles.get(message.assignment_id) ?? "Assignment",
        senderName: message.sender_name,
        body: message.body,
        hasAttachment: Boolean(message.file_id),
        createdAt: message.created_at,
        readAt: message.read_at,
      })),
      unreadCount: unreadResult.count ?? 0,
    };
  });

export const markClientPortalInboxMessageRead = createServerFn({ method: "POST" })
  .validator(
    z.object({
      token: z.string().min(6),
      assignmentId: z.string().uuid(),
      messageId: z.string().uuid(),
    }),
  )
  .handler(async ({ data }) => {
    const { requireClient } = await import("@/lib/portal.functions");
    const { supabase, client } = await requireClient(data.token);
    const { data: assignment, error: assignmentError } = await supabase
      .from("assignments")
      .select("id")
      .eq("id", data.assignmentId)
      .eq("client_id", client.id)
      .maybeSingle();
    if (assignmentError) throw assignmentError;
    if (!assignment) throw new Error("Assignment not found");

    const { error } = await supabase
      .from("messages")
      .update({ read_at: new Date().toISOString() })
      .eq("id", data.messageId)
      .eq("assignment_id", assignment.id)
      .eq("sender_type", "staff")
      .is("read_at", null);
    if (error) throw error;
    return { ok: true };
  });

export const getWriterPortalMessageInbox = createServerFn({ method: "GET" })
  .validator(z.object({ token: z.string().min(20) }))
  .handler(async ({ data }): Promise<PortalMessageInbox> => {
    const [{ requireWriterPortalAccess }, { supabase }] = await Promise.all([
      import("@/lib/writerFun/writer-portal.functions"),
      import("@/lib/supabase.server"),
    ]);
    const writer = await requireWriterPortalAccess(data.token);
    const { data: assignments, error: assignmentsError } = await supabase
      .from("assignments")
      .select("id, title, client_chat_visible_to_writer")
      .eq("assigned_writer_id", writer.id);
    if (assignmentsError) throw assignmentsError;

    const assignmentRows = assignments ?? [];
    const assignmentIds = assignmentRows.map((assignment) => assignment.id);
    if (assignmentIds.length === 0) return { items: [], unreadCount: 0 };
    const sharedAssignmentIds = assignmentRows
      .filter((assignment) => assignment.client_chat_visible_to_writer)
      .map((assignment) => assignment.id);

    const [privateResult, sharedResult, privateUnreadResult, sharedUnreadResult] =
      await Promise.all([
        supabase
          .from("assignment_writer_messages")
          .select("id, assignment_id, sender_name, body, file_id, read_at, created_at")
          .eq("writer_id", writer.id)
          .eq("sender_type", "staff")
          .is("deleted_at", null)
          .order("created_at", { ascending: false })
          .limit(8),
        sharedAssignmentIds.length > 0
          ? supabase
              .from("messages")
              .select(
                "id, assignment_id, sender_type, sender_name, body, file_id, writer_seen_at, created_at",
              )
              .in("assignment_id", sharedAssignmentIds)
              .eq("visible_to_writer", true)
              .is("deleted_at", null)
              .order("created_at", { ascending: false })
              .limit(8)
          : Promise.resolve({ data: [] as WriterSharedMessageRecord[], error: null }),
        supabase
          .from("assignment_writer_messages")
          .select("id", { count: "exact", head: true })
          .eq("writer_id", writer.id)
          .eq("sender_type", "staff")
          .is("read_at", null)
          .is("deleted_at", null),
        sharedAssignmentIds.length > 0
          ? supabase
              .from("messages")
              .select("id", { count: "exact", head: true })
              .in("assignment_id", sharedAssignmentIds)
              .eq("visible_to_writer", true)
              .is("writer_seen_at", null)
              .is("deleted_at", null)
          : Promise.resolve({ count: 0, error: null }),
      ]);
    for (const result of [privateResult, sharedResult, privateUnreadResult, sharedUnreadResult]) {
      if (result.error) throw result.error;
    }

    const titles = new Map(assignmentRows.map((assignment) => [assignment.id, assignment.title]));
    const privateItems = ((privateResult.data ?? []) as ClientMessageRecord[]).map(
      (message): PortalInboxMessage => ({
        id: message.id,
        source: "staff",
        assignmentId: message.assignment_id,
        assignmentTitle: titles.get(message.assignment_id) ?? "Assignment",
        senderName: message.sender_name,
        body: message.body,
        hasAttachment: Boolean(message.file_id),
        createdAt: message.created_at,
        readAt: message.read_at,
      }),
    );
    const sharedItems = ((sharedResult.data ?? []) as WriterSharedMessageRecord[]).map(
      (message): PortalInboxMessage => ({
        id: message.id,
        source: "client",
        assignmentId: message.assignment_id,
        assignmentTitle: titles.get(message.assignment_id) ?? "Assignment",
        senderName: message.sender_name,
        body: message.body,
        hasAttachment: Boolean(message.file_id),
        createdAt: message.created_at,
        readAt: message.writer_seen_at,
      }),
    );

    return {
      items: [...privateItems, ...sharedItems].sort(newestFirst).slice(0, 8),
      unreadCount: (privateUnreadResult.count ?? 0) + (sharedUnreadResult.count ?? 0),
    };
  });

export const markWriterPortalInboxMessageRead = createServerFn({ method: "POST" })
  .validator(
    z.object({
      token: z.string().min(20),
      assignmentId: z.string().uuid(),
      messageId: z.string().uuid(),
      source: z.enum(["staff", "client"]),
    }),
  )
  .handler(async ({ data }) => {
    const [{ requireWriterPortalAccess }, { supabase }] = await Promise.all([
      import("@/lib/writerFun/writer-portal.functions"),
      import("@/lib/supabase.server"),
    ]);
    const writer = await requireWriterPortalAccess(data.token);
    const { data: assignment, error: assignmentError } = await supabase
      .from("assignments")
      .select("id, client_chat_visible_to_writer")
      .eq("id", data.assignmentId)
      .eq("assigned_writer_id", writer.id)
      .maybeSingle();
    if (assignmentError) throw assignmentError;
    if (!assignment) throw new Error("Assignment not found or no longer assigned to you");

    if (data.source === "staff") {
      const { error } = await supabase
        .from("assignment_writer_messages")
        .update({ read_at: new Date().toISOString() })
        .eq("id", data.messageId)
        .eq("assignment_id", assignment.id)
        .eq("writer_id", writer.id)
        .eq("sender_type", "staff")
        .is("read_at", null);
      if (error) throw error;
    } else {
      if (!assignment.client_chat_visible_to_writer) {
        throw new Error("Client messages are not available for this assignment");
      }
      const { error } = await supabase
        .from("messages")
        .update({ writer_seen_at: new Date().toISOString() })
        .eq("id", data.messageId)
        .eq("assignment_id", assignment.id)
        .eq("visible_to_writer", true)
        .is("writer_seen_at", null);
      if (error) throw error;
    }
    return { ok: true };
  });
