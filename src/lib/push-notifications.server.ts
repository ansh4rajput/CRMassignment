import webPush from "web-push";
import { supabase } from "@/lib/supabase.server";

export type PushRecipientType = "staff" | "client" | "writer" | "partner";
export type PushCategory =
  | "client_message"
  | "writer_message"
  | "partner_message"
  | "admin_message"
  | "assignment"
  | "file"
  | "test";

export interface PushPayload {
  title: string;
  body: string;
  url: string;
  tag?: string;
  category: PushCategory;
}

interface SendPushOptions {
  recipientType: PushRecipientType;
  recipientId?: string;
  payload: PushPayload;
}

let vapidConfigured = false;

export function getPublicVapidKey() {
  return process.env.VAPID_PUBLIC_KEY?.trim() ?? "";
}

function configureVapid() {
  if (vapidConfigured) return true;

  const publicKey = getPublicVapidKey();
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  if (!publicKey || !privateKey) return false;

  const subject =
    process.env.VAPID_SUBJECT?.trim() || "mailto:notifications@score.3am-assignments.com";
  webPush.setVapidDetails(subject, publicKey, privateKey);
  vapidConfigured = true;
  return true;
}

export async function sendPushNotification({
  recipientType,
  recipientId,
  payload,
}: SendPushOptions): Promise<void> {
  let recipientIds = recipientId ? [recipientId] : [];
  if (!recipientId && recipientType === "staff") {
    const { data: staffUsers, error: staffError } = await supabase.from("staff_users").select("id");
    if (staffError) console.error("Unable to load notification history recipients", staffError);
    recipientIds = (staffUsers ?? []).map((staff) => staff.id);
  }

  if (recipientIds.length > 0) {
    const { error: historyError } = await supabase.from("push_notifications").insert(
      recipientIds.map((id) => ({
        recipient_type: recipientType,
        recipient_id: id,
        title: payload.title,
        body: payload.body,
        url: payload.url,
        category: payload.category,
      })),
    );
    if (historyError) console.error("Unable to save notification history", historyError);
  }

  if (!configureVapid()) {
    console.warn("Push notification skipped: VAPID keys are not configured");
    return;
  }

  let query = supabase
    .from("push_subscriptions")
    .select("id, endpoint, p256dh, auth")
    .eq("recipient_type", recipientType);

  if (recipientId) query = query.eq("recipient_id", recipientId);

  const { data: subscriptions, error } = await query;
  if (error) {
    console.error("Unable to load push subscriptions", error);
    return;
  }

  await Promise.all(
    (subscriptions ?? []).map(async (subscription) => {
      try {
        await webPush.sendNotification(
          {
            endpoint: subscription.endpoint,
            keys: {
              p256dh: subscription.p256dh,
              auth: subscription.auth,
            },
          },
          JSON.stringify(payload),
          { TTL: 60 * 60, urgency: "high" },
        );
      } catch (pushError) {
        const statusCode =
          typeof pushError === "object" && pushError && "statusCode" in pushError
            ? Number(pushError.statusCode)
            : null;

        if (statusCode === 404 || statusCode === 410) {
          await supabase.from("push_subscriptions").delete().eq("id", subscription.id);
          return;
        }

        console.error("Unable to deliver push notification", pushError);
      }
    }),
  );
}

export async function getClientPushPath(clientId: string, assignmentId: string) {
  const { data } = await supabase
    .from("clients")
    .select("client_token")
    .eq("id", clientId)
    .maybeSingle();
  return data?.client_token
    ? `/client/${encodeURIComponent(data.client_token)}/assignment/${assignmentId}`
    : "/";
}

export async function getWriterPushPath(writerId: string, assignmentId: string, tab?: string) {
  const { data } = await supabase
    .from("writers")
    .select("portal_token_value")
    .eq("id", writerId)
    .maybeSingle();
  if (!data?.portal_token_value) return "/";

  const path = `/writer/${encodeURIComponent(data.portal_token_value)}/assignment/${assignmentId}`;
  return tab ? `${path}?tab=${encodeURIComponent(tab)}` : path;
}

export function notificationPreview(body: string | null | undefined, fallback: string) {
  const clean = body?.replace(/\s+/g, " ").trim();
  if (!clean) return fallback;
  return clean.length > 120 ? `${clean.slice(0, 117)}...` : clean;
}

export async function notifyStaff(payload: PushPayload) {
  await sendPushNotification({ recipientType: "staff", payload });
}

export async function notifyClient(
  clientId: string,
  assignmentId: string,
  payload: Omit<PushPayload, "url">,
) {
  await sendPushNotification({
    recipientType: "client",
    recipientId: clientId,
    payload: {
      ...payload,
      url: await getClientPushPath(clientId, assignmentId),
    },
  });
}

export async function notifyWriter(
  writerId: string,
  assignmentId: string,
  payload: Omit<PushPayload, "url">,
  tab?: string,
) {
  await sendPushNotification({
    recipientType: "writer",
    recipientId: writerId,
    payload: {
      ...payload,
      url: await getWriterPushPath(writerId, assignmentId, tab),
    },
  });
}

export async function notifyPartner(
  partnerId: string,
  accessToken: string,
  payload: Omit<PushPayload, "url">,
) {
  await sendPushNotification({
    recipientType: "partner",
    recipientId: partnerId,
    payload: {
      ...payload,
      url: `/partner/${encodeURIComponent(accessToken)}/contact-admin`,
    },
  });
}
