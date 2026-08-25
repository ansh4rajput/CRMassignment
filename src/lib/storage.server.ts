// Server-only file storage — Supabase Storage.
import { supabase, FILES_BUCKET } from "./supabase.server.ts";

export function buildStoragePath(
  assignmentId: string,
  actor: "staff" | "client" | "writer",
  fileName: string,
): string {
  const safe = fileName.replace(/[^a-zA-Z0-9._-]/g, "_");
  return `${assignmentId}/${actor}/${Date.now()}-${safe}`;
}

export async function saveFile(
  storagePath: string,
  data: Buffer | Uint8Array,
  contentType?: string,
): Promise<void> {
  const { error } = await supabase.storage.from(FILES_BUCKET).upload(storagePath, data, {
    contentType: contentType || "application/octet-stream",
    upsert: false,
  });
  if (error) throw error;
}

export async function createSignedUploadUrl(
  storagePath: string,
): Promise<{ signedUrl: string; storagePath: string }> {
  const { data, error } = await supabase.storage
    .from(FILES_BUCKET)
    .createSignedUploadUrl(storagePath, { upsert: false });
  if (error) throw error;
  return { signedUrl: data.signedUrl, storagePath: data.path };
}

export async function getFileInfo(
  storagePath: string,
): Promise<{ size: number | null; contentType: string | null }> {
  const { data, error } = await supabase.storage.from(FILES_BUCKET).info(storagePath);
  if (error) throw error;
  return {
    size: data.size ?? null,
    contentType: data.contentType ?? null,
  };
}

export async function readFile(storagePath: string): Promise<Buffer> {
  const { data, error } = await supabase.storage.from(FILES_BUCKET).download(storagePath);
  if (error) throw error;
  return Buffer.from(await data.arrayBuffer());
}

export async function deleteFiles(storagePaths: string[]): Promise<void> {
  if (storagePaths.length === 0) return;
  const { error } = await supabase.storage.from(FILES_BUCKET).remove(storagePaths);
  if (error) throw error;
}

// Native Supabase signed URL — replaces the custom HMAC token scheme. Downloads
// go straight to Supabase's storage CDN, no local proxy route needed.
export async function getSignedDownloadUrl(
  storagePath: string,
  expiresInSec = 600,
  downloadFileName?: string,
): Promise<string> {
  const { data, error } = await supabase.storage
    .from(FILES_BUCKET)
    .createSignedUrl(
      storagePath,
      expiresInSec,
      downloadFileName ? { download: downloadFileName } : undefined,
    );
  if (error) throw error;
  return data.signedUrl;
}
