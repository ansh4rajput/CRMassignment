// Server-only hybrid file storage.
// Existing paths stay in Supabase. New R2 objects use the "__r2__/" prefix
// inside files.storage_path, so existing database rows need no migration.

import { supabase, FILES_BUCKET } from "./supabase.server.ts";
import {
  createR2SignedDownloadUrl,
  createR2SignedUploadUrl,
  deleteR2Objects,
  getR2ObjectInfo,
  putR2Object,
  readR2Object,
} from "./r2.server.ts";
import { SUPABASE_SAFE_FILE_SIZE } from "./chat-limits.ts";
import {
  getSupabaseStorageUsage,
  invalidateSupabaseStorageUsageCache,
  reserveSupabaseStorageBytes,
  SUPABASE_STORAGE_SWITCH_BYTES,
} from "./supabase-storage-usage.server.ts";

export type StorageProvider = "supabase" | "r2";
export type BrowserUploadMode = "supabase-form" | "raw-put";

const R2_PATH_PREFIX = "__r2__/";

function safeFileName(fileName: string) {
  return fileName.replace(/[^a-zA-Z0-9._-]/g, "_");
}

export function getStorageProvider(storagePath: string): StorageProvider {
  return storagePath.startsWith(R2_PATH_PREFIX) ? "r2" : "supabase";
}

export function getProviderObjectPath(storagePath: string): string {
  return storagePath.startsWith(R2_PATH_PREFIX)
    ? storagePath.slice(R2_PATH_PREFIX.length)
    : storagePath;
}

export async function selectUploadProvider(fileSize: number): Promise<StorageProvider> {
  if (fileSize > SUPABASE_SAFE_FILE_SIZE) return "r2";

  try {
    const { usedBytes } = await getSupabaseStorageUsage();
    const projectedUsage = usedBytes + fileSize;

    if (projectedUsage >= SUPABASE_STORAGE_SWITCH_BYTES) return "r2";

    reserveSupabaseStorageBytes(fileSize);
    return "supabase";
  } catch (error) {
    console.error("Unable to check Supabase storage usage; routing upload to R2:", error);
    return "r2";
  }
}

export function buildStoragePath(
  assignmentId: string,
  actor: "staff" | "client" | "writer",
  fileName: string,
  provider: StorageProvider = "supabase",
): string {
  const safe = safeFileName(fileName);
  const objectPath = `${assignmentId}/${actor}/${Date.now()}-${crypto.randomUUID()}-${safe}`;
  return provider === "r2" ? `${R2_PATH_PREFIX}${objectPath}` : objectPath;
}

export function storagePathBelongsToAssignmentActor(
  storagePath: string,
  assignmentId: string,
  actor: "staff" | "client" | "writer",
): boolean {
  const objectPath = getProviderObjectPath(storagePath);
  return objectPath.startsWith(`${assignmentId}/${actor}/`);
}

export async function saveFile(
  storagePath: string,
  data: Buffer | Uint8Array,
  contentType?: string,
): Promise<void> {
  if (getStorageProvider(storagePath) === "r2") {
    await putR2Object(getProviderObjectPath(storagePath), data, contentType);
    return;
  }

  const { error } = await supabase.storage.from(FILES_BUCKET).upload(storagePath, data, {
    contentType: contentType || "application/octet-stream",
    upsert: false,
  });
  if (error) throw error;
  invalidateSupabaseStorageUsageCache();
}

export async function createSignedUploadUrl(
  storagePath: string,
  contentType?: string | null,
): Promise<{
  signedUrl: string;
  storagePath: string;
  storageProvider: StorageProvider;
  uploadMode: BrowserUploadMode;
}> {
  const storageProvider = getStorageProvider(storagePath);

  if (storageProvider === "r2") {
    const signedUrl = await createR2SignedUploadUrl(
      getProviderObjectPath(storagePath),
      contentType,
    );

    return {
      signedUrl,
      storagePath,
      storageProvider,
      uploadMode: "raw-put",
    };
  }

  const { data, error } = await supabase.storage
    .from(FILES_BUCKET)
    .createSignedUploadUrl(storagePath, { upsert: false });
  if (error) throw error;

  return {
    signedUrl: data.signedUrl,
    storagePath: data.path,
    storageProvider,
    uploadMode: "supabase-form",
  };
}

export async function getFileInfo(
  storagePath: string,
): Promise<{ size: number | null; contentType: string | null }> {
  if (getStorageProvider(storagePath) === "r2") {
    return getR2ObjectInfo(getProviderObjectPath(storagePath));
  }

  const { data, error } = await supabase.storage.from(FILES_BUCKET).info(storagePath);
  if (error) throw error;
  return {
    size: data.size ?? null,
    contentType: data.contentType ?? null,
  };
}

export async function readFile(storagePath: string): Promise<Buffer> {
  if (getStorageProvider(storagePath) === "r2") {
    return readR2Object(getProviderObjectPath(storagePath));
  }

  const { data, error } = await supabase.storage.from(FILES_BUCKET).download(storagePath);
  if (error) throw error;
  return Buffer.from(await data.arrayBuffer());
}

export async function deleteFiles(storagePaths: string[]): Promise<void> {
  if (storagePaths.length === 0) return;

  const supabasePaths: string[] = [];
  const r2Keys: string[] = [];

  for (const storagePath of storagePaths) {
    if (getStorageProvider(storagePath) === "r2") {
      r2Keys.push(getProviderObjectPath(storagePath));
    } else {
      supabasePaths.push(storagePath);
    }
  }

  if (supabasePaths.length > 0) {
    const { error } = await supabase.storage.from(FILES_BUCKET).remove(supabasePaths);
    if (error) throw error;
    invalidateSupabaseStorageUsageCache();
  }

  if (r2Keys.length > 0) {
    await deleteR2Objects(r2Keys);
  }
}

export async function getSignedDownloadUrl(
  storagePath: string,
  expiresInSec = 600,
  downloadFileName?: string,
): Promise<string> {
  if (getStorageProvider(storagePath) === "r2") {
    return createR2SignedDownloadUrl(
      getProviderObjectPath(storagePath),
      expiresInSec,
      downloadFileName,
    );
  }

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
