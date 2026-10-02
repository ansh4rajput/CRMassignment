import { FILES_BUCKET, supabase } from "@/lib/supabase.server";

export const SUPABASE_STORAGE_ALLOWANCE_BYTES = 1024 ** 3;
export const SUPABASE_STORAGE_SWITCH_PERCENTAGE = 85;
export const SUPABASE_STORAGE_SWITCH_BYTES =
  SUPABASE_STORAGE_ALLOWANCE_BYTES * (SUPABASE_STORAGE_SWITCH_PERCENTAGE / 100);

const USAGE_CACHE_TTL_MS = 30_000;

type SupabaseStorageUsage = {
  usedBytes: number;
  objectCount: number;
};

let cachedUsage: (SupabaseStorageUsage & { expiresAt: number }) | null = null;

async function scanSupabaseStorageUsage(): Promise<SupabaseStorageUsage> {
  const folders = [""];
  const visitedFolders = new Set<string>();
  let usedBytes = 0;
  let objectCount = 0;

  while (folders.length > 0) {
    const folder = folders.shift()!;
    if (visitedFolders.has(folder)) continue;
    visitedFolders.add(folder);

    let offset = 0;
    while (true) {
      const { data, error } = await supabase.storage.from(FILES_BUCKET).list(folder, {
        limit: 1000,
        offset,
        sortBy: { column: "name", order: "asc" },
      });
      if (error) throw error;

      const entries = data ?? [];
      for (const entry of entries) {
        const metadata = entry.metadata as { size?: number | string } | null;
        if (!entry.id && !metadata) {
          folders.push(folder ? `${folder}/${entry.name}` : entry.name);
          continue;
        }

        const size = Number(metadata?.size ?? 0);
        if (Number.isFinite(size) && size > 0) usedBytes += size;
        objectCount += 1;
      }

      if (entries.length < 1000) break;
      offset += entries.length;
    }
  }

  return { usedBytes, objectCount };
}

export async function getSupabaseStorageUsage(options?: {
  fresh?: boolean;
}): Promise<SupabaseStorageUsage> {
  const now = Date.now();
  if (!options?.fresh && cachedUsage && cachedUsage.expiresAt > now) {
    return {
      usedBytes: cachedUsage.usedBytes,
      objectCount: cachedUsage.objectCount,
    };
  }

  const usage = await scanSupabaseStorageUsage();
  cachedUsage = { ...usage, expiresAt: now + USAGE_CACHE_TTL_MS };
  return usage;
}

export function reserveSupabaseStorageBytes(fileSize: number) {
  if (!cachedUsage || cachedUsage.expiresAt <= Date.now()) return;
  cachedUsage.usedBytes += Math.max(0, fileSize);
  cachedUsage.objectCount += 1;
}

export function invalidateSupabaseStorageUsageCache() {
  cachedUsage = null;
}
