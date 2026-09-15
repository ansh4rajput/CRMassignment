import { createServerFn } from "@tanstack/react-start";

const GIBIBYTE = 1024 ** 3;
const SUPABASE_ALLOWANCE_BYTES = GIBIBYTE;
const R2_FREE_ALLOWANCE_BYTES = 10 * GIBIBYTE;

export interface StorageProviderUsage {
  provider: "supabase" | "r2";
  label: string;
  usedBytes: number;
  allowanceBytes: number;
  remainingBytes: number;
  percentage: number;
  objectCount: number;
  available: boolean;
  note: string;
}

export interface StorageUsageSummary {
  supabase: StorageProviderUsage;
  r2: StorageProviderUsage;
  updatedAt: string;
}

function usageResult({
  provider,
  label,
  allowanceBytes,
  note,
  result,
}: {
  provider: StorageProviderUsage["provider"];
  label: string;
  allowanceBytes: number;
  note: string;
  result: PromiseSettledResult<{ usedBytes: number; objectCount: number }>;
}): StorageProviderUsage {
  const available = result.status === "fulfilled";
  const usedBytes = available ? Math.max(0, result.value.usedBytes) : 0;

  return {
    provider,
    label,
    usedBytes,
    allowanceBytes,
    remainingBytes: Math.max(0, allowanceBytes - usedBytes),
    percentage: Math.min(100, Math.round((usedBytes / allowanceBytes) * 1000) / 10),
    objectCount: available ? result.value.objectCount : 0,
    available,
    note,
  };
}

async function getSupabaseStorageUsage(): Promise<{ usedBytes: number; objectCount: number }> {
  const { supabase, FILES_BUCKET } = await import("@/lib/supabase.server");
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

export const getStorageUsageSummary = createServerFn({ method: "GET" }).handler(
  async (): Promise<StorageUsageSummary> => {
    const [{ requireStaffUser }, { getR2StorageUsage }] = await Promise.all([
      import("@/lib/auth-middleware.server"),
      import("@/lib/r2.server"),
    ]);
    await requireStaffUser();

    const [supabaseResult, r2Result] = await Promise.allSettled([
      getSupabaseStorageUsage(),
      getR2StorageUsage(),
    ]);

    return {
      supabase: usageResult({
        provider: "supabase",
        label: "Supabase",
        allowanceBytes: SUPABASE_ALLOWANCE_BYTES,
        note: "1 GB included storage allowance",
        result: supabaseResult,
      }),
      r2: usageResult({
        provider: "r2",
        label: "Cloudflare R2",
        allowanceBytes: R2_FREE_ALLOWANCE_BYTES,
        note: "10 GB-month free allowance estimate",
        result: r2Result,
      }),
      updatedAt: new Date().toISOString(),
    };
  },
);
