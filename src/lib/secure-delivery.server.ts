import { supabase } from "./supabase.server";
import { requireStaffUser } from "./auth-middleware.server";
import { requireClient } from "./portal.functions";
import {
  availablePreviewPages,
  canDownloadDelivery,
  canPreviewDeliveryPage,
  MAX_DELIVERY_BYTES,
  type SecureDelivery,
} from "./secure-delivery";

export const DELIVERY_BUCKET = "secure-chat-deliveries";
const metadataColumns =
  "message_id, file_name, page_count, preview_pages, preview_mode, paid, approved";
const bucket = () => supabase.storage.from(DELIVERY_BUCKET);

export function stagingPath(
  staffId: string,
  assignmentId: string,
  uploadId: string,
) {
  return `staging/${staffId}/${assignmentId}/${uploadId}.pdf`;
}
export function originalPath(messageId: string) {
  return `deliveries/${messageId}/original.pdf`;
}
export function previewPath(messageId: string, page: number) {
  return `deliveries/${messageId}/preview-${page}.jpg`;
}

export async function deliveryMetadata(messageIds: string[]) {
  if (!messageIds.length) return new Map<string, SecureDelivery>();
  const map = new Map<string, SecureDelivery>();
  // Stay below PostgREST URL length limits for long conversations.
  for (let i = 0; i < messageIds.length; i += 100) {
    const { data, error } = await supabase
      .from("secure_chat_deliveries")
      .select(metadataColumns)
      .in("message_id", messageIds.slice(i, i + 100));
    if (error) throw error;
    for (const row of data ?? []) {
      const delivery = row as SecureDelivery;
      // Existing DB records may contain the old extra fractional page.
      // Expose only allowed whole-page metadata to both chat interfaces.
      map.set(row.message_id, {
        ...delivery,
        preview_pages: availablePreviewPages(delivery),
      });
    }
  }
  return map;
}

export async function requireDeliveryAssignment(
  assignmentId: string,
  token?: string,
) {
  if (token !== undefined) {
    const { client } = await requireClient(token);
    const { data, error } = await supabase
      .from("assignments")
      .select("id")
      .eq("id", assignmentId)
      .eq("client_id", client.id)
      .maybeSingle();
    if (error || !data) throw new Error("Delivery not found");
    return null;
  }
  const staff = await requireStaffUser();
  const { data, error } = await supabase
    .from("assignments")
    .select("id")
    .eq("id", assignmentId)
    .maybeSingle();
  if (error || !data) throw new Error("Assignment not found");
  return staff;
}

export async function requireDelivery(
  assignmentId: string,
  messageId: string,
  token?: string,
) {
  const staff = await requireDeliveryAssignment(assignmentId, token);
  const { data: message, error: messageError } = await supabase
    .from("messages")
    .select("id")
    .eq("id", messageId)
    .eq("assignment_id", assignmentId)
    .eq("sender_type", "staff")
    .is("deleted_at", null)
    .maybeSingle();
  if (messageError || !message) throw new Error("Delivery not found");
  const { data, error } = await supabase
    .from("secure_chat_deliveries")
    .select(metadataColumns)
    .eq("message_id", messageId)
    .maybeSingle();
  if (error || !data) throw new Error("Delivery not found");
  return { delivery: data as SecureDelivery, staff };
}

export async function prepareDeliveryUpload(assignmentId: string) {
  const staff = await requireDeliveryAssignment(assignmentId);
  if (!staff) throw new Error("Unauthorized");
  const uploadId = crypto.randomUUID();
  const { data, error } = await bucket().createSignedUploadUrl(
    stagingPath(staff.id, assignmentId, uploadId),
    { upsert: false },
  );
  if (error) throw error;
  return { uploadId, signedUrl: data.signedUrl };
}

export async function readStagedDelivery(
  staffId: string,
  assignmentId: string,
  uploadId: string,
) {
  const path = stagingPath(staffId, assignmentId, uploadId);
  const { data: info, error: infoError } = await bucket().info(path);
  if (infoError || !info || !info.size || info.size > MAX_DELIVERY_BYTES)
    throw new Error("PDF missing or too large.");
  const { data, error } = await bucket().download(path);
  if (error || !data || data.size > MAX_DELIVERY_BYTES)
    throw new Error("PDF missing or too large.");
  return { path, bytes: Buffer.from(await data.arrayBuffer()) };
}

export async function uploadDeliveryObject(
  path: string,
  bytes: Buffer,
  contentType: string,
) {
  const { error } = await bucket().upload(path, bytes, {
    contentType,
    cacheControl: "0",
    upsert: false,
  });
  if (error) throw error;
}

export async function removeDeliveryObjects(paths: string[]) {
  if (!paths.length) return;
  const { error } = await bucket().remove(paths);
  if (error) console.error("Secure delivery cleanup failed:", error.message);
}

export async function getDeliveryPreviewUrl(
  assignmentId: string,
  messageId: string,
  page: number,
  token?: string,
) {
  const { delivery } = await requireDelivery(assignmentId, messageId, token);
  if (!canPreviewDeliveryPage(delivery, page))
    throw new Error("Page is not available for preview");
  const { data, error } = await bucket().createSignedUrl(
    previewPath(messageId, page),
    120,
  );
  if (error) throw error;
  return { url: data.signedUrl };
}

export async function getDeliveryOriginalUrl(
  assignmentId: string,
  messageId: string,
  token?: string,
  disposition: "download" | "inline" = "download",
) {
  const { delivery, staff } = await requireDelivery(
    assignmentId,
    messageId,
    token,
  );
  if (!staff && !canDownloadDelivery(delivery))
    throw new Error("Payment and admin approval required");
  const { data, error } = await bucket().createSignedUrl(
    originalPath(messageId),
    60,
    disposition === "download" ? { download: delivery.file_name } : undefined,
  );
  if (error) throw error;
  return { url: data.signedUrl };
}
