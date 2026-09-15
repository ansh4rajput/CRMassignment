import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { MAX_CHAT_MESSAGE_CHARACTERS } from "@/lib/chat-limits";

export const PARTNER_SUPPORT_CATEGORIES = [
  "incorrect_payment",
  "incorrect_commission",
  "client_information",
  "assignment_update",
  "payout_issue",
  "other",
] as const;

export type PartnerSupportCategory = (typeof PARTNER_SUPPORT_CATEGORIES)[number];

export interface PartnerSupportMessage {
  id: string;
  senderType: "partner" | "staff";
  senderName: string;
  category: PartnerSupportCategory | null;
  clientName: string | null;
  assignmentId: string | null;
  assignmentTitle: string | null;
  body: string;
  readAt: string | null;
  createdAt: string;
  attachments: Array<{
    id: string;
    fileName: string;
    fileSize: number;
    mimeType: string | null;
    downloadUrl: string;
  }>;
}

export interface PartnerSupportContext {
  partner: { id: string; name: string; code: string; email: string | null };
  clients: Array<{
    id: string;
    name: string;
    assignments: Array<{ id: string }>;
  }>;
  messages: PartnerSupportMessage[];
  unreadCount: number;
}

const tokenSchema = z.string().trim().min(20).max(200);
const messageSchema = z.object({
  body: z.string().trim().min(1).max(MAX_CHAT_MESSAGE_CHARACTERS),
  category: z.enum(PARTNER_SUPPORT_CATEGORIES).nullable().default(null),
  clientId: z.string().uuid().nullable().default(null),
  assignmentId: z.string().uuid().nullable().default(null),
  attachmentIds: z.array(z.string().uuid()).max(10).default([]),
});

type PartnerRecord = {
  id: string;
  name: string;
  email: string | null;
  partner_code: string;
};

export async function requirePartnerAccess(token: string): Promise<PartnerRecord> {
  const { supabase } = await import("@/lib/supabase.server");
  const { data, error } = await supabase
    .from("commission_partners")
    .select("id, name, email, partner_code")
    .eq("access_token", token)
    .eq("is_active", true)
    .maybeSingle();

  if (error) throw error;
  if (!data) throw new Error("This Commission Partner link is invalid or disabled");

  return data as PartnerRecord;
}

async function loadMessages(partnerId: string): Promise<PartnerSupportMessage[]> {
  const { supabase } = await import("@/lib/supabase.server");
  const { data, error } = await supabase
    .from("partner_support_messages")
    .select(
      "id, sender_type, sender_name, category, body, read_at, created_at, assignment_id, clients(name), assignments(title), partner_support_attachments(id, file_name, file_size, mime_type, storage_path)",
    )
    .eq("partner_id", partnerId)
    .order("created_at", { ascending: true })
    .limit(300);

  if (error) throw error;

  const storage = await import("@/lib/storage.server");

  return Promise.all(
    (data ?? []).map(async (message) => ({
      id: message.id,
      senderType: message.sender_type as "partner" | "staff",
      senderName: message.sender_name,
      category: message.category as PartnerSupportCategory | null,
      clientName: (message.clients as unknown as { name: string } | null)?.name ?? null,
      assignmentId: message.assignment_id,
      assignmentTitle: (message.assignments as unknown as { title: string } | null)?.title ?? null,
      body: message.body,
      readAt: message.read_at,
      createdAt: message.created_at,
      attachments: await Promise.all(
        (
          (message.partner_support_attachments as unknown as Array<{
            id: string;
            file_name: string;
            file_size: number;
            mime_type: string | null;
            storage_path: string;
          }>) ?? []
        ).map(async (attachment) => ({
          id: attachment.id,
          fileName: attachment.file_name,
          fileSize: attachment.file_size,
          mimeType: attachment.mime_type,
          downloadUrl: await storage.getSignedDownloadUrl(
            attachment.storage_path,
            600,
            attachment.file_name,
          ),
        })),
      ),
    })),
  );
}

async function attachFiles(partnerId: string, messageId: string, attachmentIds: string[]) {
  if (attachmentIds.length === 0) return;

  const { supabase } = await import("@/lib/supabase.server");
  const { data, error } = await supabase
    .from("partner_support_attachments")
    .update({ message_id: messageId })
    .in("id", attachmentIds)
    .eq("partner_id", partnerId)
    .is("message_id", null)
    .select("id");

  if (error) throw error;
  if ((data ?? []).length !== attachmentIds.length) {
    throw new Error("One or more support attachments are invalid or already used");
  }
}

async function excludedPartnerAssignmentIds(
  partnerId: string,
  assignmentIds: string[],
): Promise<Set<string>> {
  if (assignmentIds.length === 0) return new Set();

  const { supabase } = await import("@/lib/supabase.server");
  const { data, error } = await supabase
    .from("commission_partner_assignment_settings")
    .select("assignment_id, is_included")
    .eq("partner_id", partnerId)
    .in("assignment_id", assignmentIds);

  if (error) throw error;

  return new Set(
    (data ?? [])
      .filter((setting) => setting.is_included === false)
      .map((setting) => setting.assignment_id),
  );
}

async function verifyPartnerContext(
  partnerId: string,
  clientId: string | null,
  assignmentId: string | null,
) {
  const { supabase } = await import("@/lib/supabase.server");

  if (!clientId && assignmentId) throw new Error("Select the related client first");
  if (!clientId) return;

  const { data: link, error: linkError } = await supabase
    .from("commission_partner_clients")
    .select("client_id")
    .eq("partner_id", partnerId)
    .eq("client_id", clientId)
    .maybeSingle();

  if (linkError) throw linkError;
  if (!link) throw new Error("That client is not assigned to this partner");

  if (!assignmentId) return;

  const { data: assignment, error: assignmentError } = await supabase
    .from("assignments")
    .select("id, status")
    .eq("id", assignmentId)
    .eq("client_id", clientId)
    .maybeSingle();

  if (assignmentError) throw assignmentError;
  if (!assignment || assignment.status === "cancelled") {
    throw new Error("That assignment does not belong to the selected client");
  }

  const { data: setting, error: settingError } = await supabase
    .from("commission_partner_assignment_settings")
    .select("is_included")
    .eq("partner_id", partnerId)
    .eq("assignment_id", assignmentId)
    .maybeSingle();

  if (settingError) throw settingError;
  if (setting?.is_included === false) {
    throw new Error("That assignment is no longer included in this partner portfolio");
  }
}

async function notifyStaffBestEffort(partner: PartnerRecord, body: string) {
  try {
    const { notificationPreview, notifyStaff } = await import("@/lib/push-notifications.server");
    await notifyStaff({
      title: `Support message from ${partner.name}`,
      body: notificationPreview(body, "New Commission Partner support message"),
      url: `/partner-support/${partner.id}`,
      tag: `partner-support-${partner.id}`,
      category: "partner_message",
    });
  } catch (error) {
    // The support message is already safely stored. A push-notification failure
    // must never make the partner believe that the message itself failed.
    console.error("Partner support message saved, but staff notification failed", error);
  }
}

async function notifyPartnerBestEffort(partnerId: string, token: string, body: string) {
  try {
    const { notificationPreview, notifyPartner } = await import("@/lib/push-notifications.server");
    await notifyPartner(partnerId, token, {
      title: "Admin replied to your support request",
      body: notificationPreview(body, "You have a new Admin response"),
      tag: `partner-support-${partnerId}`,
      category: "admin_message",
    });
  } catch (error) {
    // The Admin reply is already stored. Push delivery is secondary and should
    // not turn a successful message write into a failed server-function call.
    console.error("Admin support reply saved, but partner notification failed", error);
  }
}

export const getPartnerSupport = createServerFn({ method: "GET" })
  .validator(z.object({ token: tokenSchema }))
  .handler(async ({ data }): Promise<PartnerSupportContext> => {
    const { supabase } = await import("@/lib/supabase.server");
    const partner = await requirePartnerAccess(data.token);

    const [linksResult, messages] = await Promise.all([
      supabase
        .from("commission_partner_clients")
        .select("client_id, clients(id, name)")
        .eq("partner_id", partner.id),
      loadMessages(partner.id),
    ]);

    const { data: links, error: linksError } = linksResult;

    if (linksError) throw linksError;

    const clients = (links ?? []).flatMap((link) => {
      const client = link.clients as unknown as { id: string; name: string } | null;
      return client ? [client] : [];
    });

    const clientIds = clients.map((client) => client.id);
    const { data: assignments, error: assignmentsError } = clientIds.length
      ? await supabase
          .from("assignments")
          .select("id, client_id")
          .in("client_id", clientIds)
          .neq("status", "cancelled")
          .order("created_at", { ascending: false })
      : { data: [], error: null };

    if (assignmentsError) throw assignmentsError;

    const assignmentRows = assignments ?? [];
    const excludedIds = await excludedPartnerAssignmentIds(
      partner.id,
      assignmentRows.map((assignment) => assignment.id),
    );
    const visibleAssignments = assignmentRows.filter(
      (assignment) => !excludedIds.has(assignment.id),
    );

    const supportMessages = messages.map((message) => ({
      ...message,
      assignmentTitle: null,
    }));

    return {
      partner: {
        id: partner.id,
        name: partner.name,
        code: partner.partner_code,
        email: partner.email,
      },
      clients: clients.map((client) => ({
        ...client,
        assignments: visibleAssignments
          .filter((assignment) => assignment.client_id === client.id)
          .map((assignment) => ({ id: assignment.id })),
      })),
      messages: supportMessages,
      unreadCount: supportMessages.filter(
        (message) => message.senderType === "staff" && !message.readAt,
      ).length,
    };
  });

export const sendPartnerSupportMessage = createServerFn({ method: "POST" })
  .validator(messageSchema.extend({ token: tokenSchema }))
  .handler(async ({ data }) => {
    const { supabase } = await import("@/lib/supabase.server");
    const partner = await requirePartnerAccess(data.token);

    await verifyPartnerContext(partner.id, data.clientId, data.assignmentId);

    const { data: message, error } = await supabase
      .from("partner_support_messages")
      .insert({
        partner_id: partner.id,
        sender_type: "partner",
        sender_name: partner.name,
        category: data.category,
        client_id: data.clientId,
        assignment_id: data.assignmentId,
        body: data.body,
      })
      .select("id")
      .single();

    if (error) throw error;

    await attachFiles(partner.id, message.id, data.attachmentIds);
    await notifyStaffBestEffort(partner, data.body);

    return { ok: true, messageId: message.id };
  });

export const markPartnerMessagesRead = createServerFn({ method: "POST" })
  .validator(z.object({ token: tokenSchema }))
  .handler(async ({ data }) => {
    const { supabase } = await import("@/lib/supabase.server");
    const partner = await requirePartnerAccess(data.token);

    const { error } = await supabase
      .from("partner_support_messages")
      .update({ read_at: new Date().toISOString() })
      .eq("partner_id", partner.id)
      .eq("sender_type", "staff")
      .is("read_at", null);

    if (error) throw error;
    return { ok: true };
  });

export const getStaffPartnerSupport = createServerFn({ method: "GET" })
  .validator(z.object({ partnerId: z.string().uuid() }))
  .handler(async ({ data }) => {
    const [{ supabase }, { requireStaffUser }] = await Promise.all([
      import("@/lib/supabase.server"),
      import("@/lib/auth-middleware.server"),
    ]);

    await requireStaffUser();

    const { data: partner, error } = await supabase
      .from("commission_partners")
      .select("id, name, email, partner_code, is_active")
      .eq("id", data.partnerId)
      .maybeSingle();

    if (error) throw error;
    if (!partner) throw new Error("Commission Partner not found");

    return { partner, messages: await loadMessages(data.partnerId) };
  });

export const sendStaffPartnerSupportMessage = createServerFn({ method: "POST" })
  .validator(
    messageSchema
      .pick({ body: true, attachmentIds: true })
      .extend({ partnerId: z.string().uuid() }),
  )
  .handler(async ({ data }) => {
    const [{ supabase }, { requireStaffUser }] = await Promise.all([
      import("@/lib/supabase.server"),
      import("@/lib/auth-middleware.server"),
    ]);

    const staff = await requireStaffUser();
    const { data: partner, error: partnerError } = await supabase
      .from("commission_partners")
      .select("id, access_token")
      .eq("id", data.partnerId)
      .eq("is_active", true)
      .maybeSingle();

    if (partnerError) throw partnerError;
    if (!partner) throw new Error("Commission Partner not found or disabled");

    const { data: message, error } = await supabase
      .from("partner_support_messages")
      .insert({
        partner_id: partner.id,
        sender_type: "staff",
        sender_name: staff.name,
        body: data.body,
      })
      .select("id")
      .single();

    if (error) throw error;

    await attachFiles(partner.id, message.id, data.attachmentIds);
    await notifyPartnerBestEffort(partner.id, partner.access_token, data.body);

    return { ok: true, messageId: message.id };
  });

export const markStaffPartnerMessagesRead = createServerFn({ method: "POST" })
  .validator(z.object({ partnerId: z.string().uuid() }))
  .handler(async ({ data }) => {
    const [{ supabase }, { requireStaffUser }] = await Promise.all([
      import("@/lib/supabase.server"),
      import("@/lib/auth-middleware.server"),
    ]);

    await requireStaffUser();

    const { error } = await supabase
      .from("partner_support_messages")
      .update({ read_at: new Date().toISOString() })
      .eq("partner_id", data.partnerId)
      .eq("sender_type", "partner")
      .is("read_at", null);

    if (error) throw error;
    return { ok: true };
  });
