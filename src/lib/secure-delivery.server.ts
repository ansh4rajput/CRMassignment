import { supabase } from "./supabase.server";
import { requireStaffUser } from "./auth-middleware.server";
import { requireClient } from "./portal.functions";
import {
  availablePreviewPages,
  automaticPreviewPlan,
  canPreviewDeliveryPage,
  MAX_DELIVERY_BYTES,
  requireDownloadableDeliveryFile,
  type DeliveryFileFormat,
  type SecureDelivery,
  type SecureDeliveryFile,
  type SecureDeliveryPdf,
} from "./secure-delivery";

export const DELIVERY_BUCKET = "secure-chat-deliveries";
const metadataColumns =
  "message_id, file_name, page_count, preview_pages, preview_mode, paid, approved, secure_chat_delivery_files(id, position, file_name, format, page_count)";
const bucket = () => supabase.storage.from(DELIVERY_BUCKET);

type DeliveryRow = Pick<SecureDelivery, "message_id" | "paid" | "approved"> & {
  file_name: string | null;
  page_count: number | null;
  preview_pages: number[] | null;
  preview_mode: SecureDeliveryPdf["preview_mode"] | null;
  secure_chat_delivery_files: {
    id: string;
    position: number;
    file_name: string;
    format: DeliveryFileFormat;
    page_count: number | null;
  }[];
};

function toDelivery(row: DeliveryRow): SecureDelivery {
  const files = row.secure_chat_delivery_files
    .sort((a, b) => a.position - b.position)
    .map(({ id, file_name, format, page_count }): SecureDeliveryFile => {
      if (format !== "pdf") return { id, file_name, format };
      if (page_count === null) throw new Error("Invalid delivery metadata");
      return {
        id,
        file_name,
        format,
        page_count,
        preview_mode: "automatic_30",
        preview_pages: automaticPreviewPlan(page_count).map(({ page }) => page),
      };
    });
  if (row.file_name && row.page_count && row.preview_pages && row.preview_mode) {
    const legacy: SecureDeliveryFile = {
      id: row.message_id,
      file_name: row.file_name,
      format: "pdf",
      page_count: row.page_count,
      preview_pages: row.preview_pages,
      preview_mode: row.preview_mode,
    };
    files.unshift({ ...legacy, preview_pages: availablePreviewPages(legacy) });
  }
  return { message_id: row.message_id, paid: row.paid, approved: row.approved, files };
}

export function stagingPath(
  staffId: string,
  assignmentId: string,
  uploadId: string,
  format: DeliveryFileFormat,
) {
  return `staging/${staffId}/${assignmentId}/${uploadId}.${format}`;
}
function deliveryFolder(messageId: string, fileId: string) {
  return fileId === messageId ? `deliveries/${messageId}` : `deliveries/${messageId}/${fileId}`;
}
export function originalPath(messageId: string, fileId: string, format: DeliveryFileFormat) {
  return `${deliveryFolder(messageId, fileId)}/original.${format}`;
}
export function previewPath(messageId: string, fileId: string, page: number) {
  return `${deliveryFolder(messageId, fileId)}/preview-${page}.jpg`;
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
    for (const row of data ?? []) map.set(row.message_id, toDelivery(row as DeliveryRow));
  }
  return map;
}

export async function requireDeliveryAssignment(assignmentId: string, token?: string) {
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

export async function requireDelivery(assignmentId: string, messageId: string, token?: string) {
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
  return { delivery: toDelivery(data as DeliveryRow), staff };
}

export async function prepareDeliveryUpload(assignmentId: string, format: DeliveryFileFormat) {
  const staff = await requireDeliveryAssignment(assignmentId);
  if (!staff) throw new Error("Unauthorized");
  const uploadId = crypto.randomUUID();
  const { data, error } = await bucket().createSignedUploadUrl(
    stagingPath(staff.id, assignmentId, uploadId, format),
    { upsert: false },
  );
  if (error) throw error;
  return { uploadId, signedUrl: data.signedUrl };
}

export async function readStagedDelivery(
  staffId: string,
  assignmentId: string,
  uploadId: string,
  format: DeliveryFileFormat,
) {
  const path = stagingPath(staffId, assignmentId, uploadId, format);
  const { data: info, error: infoError } = await bucket().info(path);
  if (infoError || !info || !info.size || info.size > MAX_DELIVERY_BYTES)
    throw new Error("File missing or larger than 20 MB.");
  const { data, error } = await bucket().download(path);
  if (error || !data || !data.size || data.size > MAX_DELIVERY_BYTES)
    throw new Error("File missing or larger than 20 MB.");
  return { path, bytes: Buffer.from(await data.arrayBuffer()) };
}

export async function uploadDeliveryObject(path: string, bytes: Buffer, contentType: string) {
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
  fileId: string,
  page: number,
  token?: string,
) {
  const { delivery } = await requireDelivery(assignmentId, messageId, token);
  const file = delivery.files.find((entry) => entry.id === fileId);
  if (file?.format !== "pdf" || !canPreviewDeliveryPage(file, page))
    throw new Error("Page is not available for preview");
  const { data, error } = await bucket().createSignedUrl(
    previewPath(messageId, file.id, page),
    120,
  );
  if (error) throw error;
  return { url: data.signedUrl };
}

export async function getDeliveryOriginalUrl(
  assignmentId: string,
  messageId: string,
  fileId: string,
  token?: string,
  disposition: "download" | "inline" = "download",
) {
  const { delivery, staff } = await requireDelivery(assignmentId, messageId, token);
  const file = requireDownloadableDeliveryFile(delivery, fileId, !!staff, disposition);
  const { data, error } = await bucket().createSignedUrl(
    originalPath(messageId, file.id, file.format),
    60,
    disposition === "download" ? { download: file.file_name } : undefined,
  );
  if (error) throw error;
  return { url: data.signedUrl };
}
