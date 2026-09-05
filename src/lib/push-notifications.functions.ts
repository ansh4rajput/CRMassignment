import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const roleSchema = z.enum(["staff", "client", "writer", "partner"]);
const identitySchema = z.object({
  role: roleSchema,
  token: z.string().optional(),
});

export interface PushHistoryItem {
  id: string;
  title: string;
  body: string;
  url: string;
  category:
    | "client_message"
    | "writer_message"
    | "partner_message"
    | "admin_message"
    | "assignment"
    | "file"
    | "test";
  createdAt: string;
}

async function requirePushIdentity(role: z.infer<typeof roleSchema>, token?: string) {
  if (role === "staff") {
    const { requireStaffUser } = await import("@/lib/auth-middleware.server");
    const user = await requireStaffUser();
    return { recipientType: role, recipientId: user.id };
  }

  if (!token) throw new Error("Portal token is required");

  if (role === "client") {
    const { requireClient } = await import("@/lib/portal.functions");
    const { client } = await requireClient(token);
    return { recipientType: role, recipientId: client.id };
  }

  if (role === "writer") {
    const { requireWriterPortalAccess } = await import("@/lib/writerFun/writer-portal.functions");
    const writer = await requireWriterPortalAccess(token);
    return { recipientType: role, recipientId: writer.id };
  }

  const { requirePartnerAccess } =
    await import("@/features/partner-support/partner-support.functions");
  const partner = await requirePartnerAccess(token);
  return { recipientType: role, recipientId: partner.id };
}

export const getPushConfiguration = createServerFn({ method: "GET" })
  .validator(identitySchema)
  .handler(async ({ data }) => {
    await requirePushIdentity(data.role, data.token);
    const { getPublicVapidKey } = await import("@/lib/push-notifications.server");
    const publicKey = getPublicVapidKey();
    return { configured: Boolean(publicKey), publicKey };
  });

export const savePushSubscription = createServerFn({ method: "POST" })
  .validator(
    identitySchema.extend({
      endpoint: z.string().url().max(4096),
      p256dh: z.string().min(1).max(1024),
      auth: z.string().min(1).max(1024),
      userAgent: z.string().max(1024).optional(),
    }),
  )
  .handler(async ({ data }) => {
    const identity = await requirePushIdentity(data.role, data.token);
    const { supabase } = await import("@/lib/supabase.server");
    const { error } = await supabase.from("push_subscriptions").upsert(
      {
        recipient_type: identity.recipientType,
        recipient_id: identity.recipientId,
        endpoint: data.endpoint,
        p256dh: data.p256dh,
        auth: data.auth,
        user_agent: data.userAgent ?? null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "endpoint" },
    );
    if (error) throw error;
    return { ok: true };
  });

export const removePushSubscription = createServerFn({ method: "POST" })
  .validator(identitySchema.extend({ endpoint: z.string().url().max(4096) }))
  .handler(async ({ data }) => {
    const identity = await requirePushIdentity(data.role, data.token);
    const { supabase } = await import("@/lib/supabase.server");
    const { error } = await supabase
      .from("push_subscriptions")
      .delete()
      .eq("endpoint", data.endpoint)
      .eq("recipient_type", identity.recipientType)
      .eq("recipient_id", identity.recipientId);
    if (error) throw error;
    return { ok: true };
  });

export const getPushNotificationHistory = createServerFn({ method: "GET" })
  .validator(identitySchema)
  .handler(async ({ data }): Promise<PushHistoryItem[]> => {
    const identity = await requirePushIdentity(data.role, data.token);
    const { supabase } = await import("@/lib/supabase.server");
    const { data: notifications, error } = await supabase
      .from("push_notifications")
      .select("id, title, body, url, category, created_at")
      .eq("recipient_type", identity.recipientType)
      .eq("recipient_id", identity.recipientId)
      .order("created_at", { ascending: false })
      .limit(30);
    if (error) throw error;

    return (notifications ?? []).map((notification) => ({
      id: notification.id,
      title: notification.title,
      body: notification.body,
      url: notification.url,
      category: notification.category as PushHistoryItem["category"],
      createdAt: notification.created_at,
    }));
  });

export const sendTestPushNotification = createServerFn({ method: "POST" })
  .validator(identitySchema)
  .handler(async ({ data }) => {
    const identity = await requirePushIdentity(data.role, data.token);
    const { sendPushNotification } = await import("@/lib/push-notifications.server");
    await sendPushNotification({
      recipientType: identity.recipientType,
      recipientId: identity.recipientId,
      payload: {
        title: "Notifications enabled",
        body: "You’ll receive alerts for new messages, assignments, and files.",
        url:
          data.role === "staff"
            ? "/dashboard"
            : data.role === "partner"
              ? `/partner/${encodeURIComponent(data.token ?? "")}/contact-admin`
              : "/",
        tag: "notification-test",
        category: "test",
      },
    });
    return { ok: true };
  });
