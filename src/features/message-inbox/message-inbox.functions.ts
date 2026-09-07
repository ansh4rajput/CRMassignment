import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

export const MESSAGE_INBOX_TYPES = ["all", "writer", "client", "partner"] as const;
export type MessageInboxType = (typeof MESSAGE_INBOX_TYPES)[number];

export interface StaffInboxMessage {
  id: string;
  type: Exclude<MessageInboxType, "all">;
  assignmentId: string | null;
  partnerId: string | null;
  assignmentTitle: string;
  senderName: string;
  body: string | null;
  hasAttachment: boolean;
  createdAt: string;
  readAt: string | null;
}

export interface StaffMessageInbox {
  items: StaffInboxMessage[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  unread: {
    all: number;
    writer: number;
    client: number;
    partner: number;
  };
}

const inboxRequestSchema = z.object({
  type: z.enum(MESSAGE_INBOX_TYPES).default("all"),
  search: z.string().trim().max(200).default(""),
  page: z.number().int().positive().default(1),
  pageSize: z.number().int().min(1).max(50).default(10),
});

async function deps() {
  const [{ supabase }, { requireStaffUser }] = await Promise.all([
    import("@/lib/supabase.server"),
    import("@/lib/auth-middleware.server"),
  ]);
  return { supabase, requireStaffUser };
}

type ClientMessageRecord = {
  id: string;
  assignment_id: string;
  sender_name: string;
  body: string | null;
  file_id: string | null;
  read_at: string | null;
  created_at: string;
  deleted_at: string | null;
};

type WriterMessageRecord = ClientMessageRecord;

type PartnerMessageRecord = {
  id: string;
  partner_id: string;
  sender_name: string;
  body: string;
  category: string | null;
  read_at: string | null;
  created_at: string;
};

export const getStaffMessageInbox = createServerFn({ method: "GET" })
  .validator(inboxRequestSchema)
  .handler(async ({ data }): Promise<StaffMessageInbox> => {
    const { supabase, requireStaffUser } = await deps();
    await requireStaffUser();

    const loadClients = data.type === "all" || data.type === "client";
    const loadWriters = data.type === "all" || data.type === "writer";
    const loadPartners = data.type === "all" || data.type === "partner";

    const [
      clientResult,
      writerResult,
      partnerResult,
      unreadClientResult,
      unreadWriterResult,
      unreadPartnerResult,
    ] = await Promise.all([
      loadClients
        ? supabase
            .from("messages")
            .select(
              "id, assignment_id, sender_name, body, file_id, read_at, deleted_at, created_at",
            )
            .eq("sender_type", "client")
            .not("assignment_id", "is", null)
            .order("created_at", { ascending: false })
            .limit(500)
        : Promise.resolve({ data: [] as ClientMessageRecord[], error: null }),
      loadWriters
        ? supabase
            .from("assignment_writer_messages")
            .select(
              "id, assignment_id, sender_name, body, file_id, read_at, deleted_at, created_at",
            )
            .eq("sender_type", "writer")
            .order("created_at", { ascending: false })
            .limit(500)
        : Promise.resolve({ data: [] as WriterMessageRecord[], error: null }),
      loadPartners
        ? supabase
            .from("partner_support_messages")
            .select("id, partner_id, sender_name, body, category, read_at, created_at")
            .eq("sender_type", "partner")
            .order("created_at", { ascending: false })
            .limit(500)
        : Promise.resolve({ data: [] as PartnerMessageRecord[], error: null }),
      supabase
        .from("messages")
        .select("id", { count: "exact", head: true })
        .eq("sender_type", "client")
        .not("assignment_id", "is", null)
        .is("read_at", null)
        .is("deleted_at", null),
      supabase
        .from("assignment_writer_messages")
        .select("id", { count: "exact", head: true })
        .eq("sender_type", "writer")
        .is("read_at", null)
        .is("deleted_at", null),
      supabase
        .from("partner_support_messages")
        .select("id", { count: "exact", head: true })
        .eq("sender_type", "partner")
        .is("read_at", null),
    ]);

    for (const result of [
      clientResult,
      writerResult,
      partnerResult,
      unreadClientResult,
      unreadWriterResult,
      unreadPartnerResult,
    ]) {
      if (result.error) throw result.error;
    }

    const incoming = [
      ...((clientResult.data ?? []) as ClientMessageRecord[]).map((message) => ({
        ...message,
        type: "client" as const,
      })),
      ...((writerResult.data ?? []) as WriterMessageRecord[]).map((message) => ({
        ...message,
        type: "writer" as const,
      })),
    ];

    const assignmentIds = [...new Set(incoming.map((message) => message.assignment_id))];
    const { data: assignments, error: assignmentsError } = assignmentIds.length
      ? await supabase.from("assignments").select("id, title").in("id", assignmentIds)
      : { data: [] as { id: string; title: string }[], error: null };
    if (assignmentsError) throw assignmentsError;

    const assignmentTitles = new Map(
      (assignments ?? []).map((assignment) => [assignment.id, assignment.title]),
    );
    const partnerMessages = (partnerResult.data ?? []) as PartnerMessageRecord[];
    const partnerIds = [...new Set(partnerMessages.map((message) => message.partner_id))];
    const { data: partners, error: partnersError } = partnerIds.length
      ? await supabase.from("commission_partners").select("id, name").in("id", partnerIds)
      : { data: [] as { id: string; name: string }[], error: null };
    if (partnersError) throw partnersError;
    const partnerNames = new Map((partners ?? []).map((partner) => [partner.id, partner.name]));
    const search = data.search.toLocaleLowerCase();
    const filtered = incoming
      .map((message): StaffInboxMessage => ({
        id: message.id,
        type: message.type,
        assignmentId: message.assignment_id,
        partnerId: null,
        assignmentTitle: assignmentTitles.get(message.assignment_id) ?? "Deleted assignment",
        senderName: message.sender_name,
        body: message.deleted_at ? "This message was deleted." : message.body,
        hasAttachment: !message.deleted_at && Boolean(message.file_id),
        createdAt: message.created_at,
        readAt: message.read_at,
      }))
      .concat(
        partnerMessages.map((message): StaffInboxMessage => ({
          id: message.id,
          type: "partner",
          assignmentId: null,
          partnerId: message.partner_id,
          assignmentTitle: message.category
            ? message.category.replaceAll("_", " ")
            : "Partner support",
          senderName: partnerNames.get(message.partner_id) ?? message.sender_name,
          body: message.body,
          hasAttachment: false,
          createdAt: message.created_at,
          readAt: message.read_at,
        })),
      )
      .filter((message) => {
        if (!search) return true;
        return [message.senderName, message.assignmentTitle, message.body ?? ""]
          .join(" ")
          .toLocaleLowerCase()
          .includes(search);
      })
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / data.pageSize));
    const page = Math.min(data.page, totalPages);
    const offset = (page - 1) * data.pageSize;
    const unreadClient = unreadClientResult.count ?? 0;
    const unreadWriter = unreadWriterResult.count ?? 0;
    const unreadPartner = unreadPartnerResult.count ?? 0;

    return {
      items: filtered.slice(offset, offset + data.pageSize),
      page,
      pageSize: data.pageSize,
      total,
      totalPages,
      unread: {
        all: unreadClient + unreadWriter + unreadPartner,
        client: unreadClient,
        writer: unreadWriter,
        partner: unreadPartner,
      },
    };
  });

export const markStaffInboxMessageRead = createServerFn({ method: "POST" })
  .validator(
    z.object({
      id: z.string().uuid(),
      assignmentId: z.string().uuid().nullable(),
      partnerId: z.string().uuid().nullable(),
      type: z.enum(["writer", "client", "partner"]),
    }),
  )
  .handler(async ({ data }) => {
    const { supabase, requireStaffUser } = await deps();
    await requireStaffUser();

    if (data.type === "partner") {
      if (!data.partnerId) throw new Error("Partner is required");
      const { error } = await supabase
        .from("partner_support_messages")
        .update({ read_at: new Date().toISOString() })
        .eq("id", data.id)
        .eq("partner_id", data.partnerId)
        .eq("sender_type", "partner")
        .is("read_at", null);
      if (error) throw error;
      return { ok: true };
    }

    if (!data.assignmentId) throw new Error("Assignment is required");
    const table = data.type === "client" ? "messages" : "assignment_writer_messages";
    const senderType = data.type === "client" ? "client" : "writer";
    const { error } = await supabase
      .from(table)
      .update({ read_at: new Date().toISOString() })
      .eq("id", data.id)
      .eq("assignment_id", data.assignmentId)
      .eq("sender_type", senderType)
      .is("read_at", null);
    if (error) throw error;
    return { ok: true };
  });
