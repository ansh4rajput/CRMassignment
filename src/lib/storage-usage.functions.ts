import { createServerFn } from "@tanstack/react-start";

const GIBIBYTE = 1024 ** 3;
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

export const getStorageUsageSummary = createServerFn({ method: "GET" }).handler(
  async (): Promise<StorageUsageSummary> => {
    const [
      { requireStaffUser },
      { getR2StorageUsage },
      { getSupabaseStorageUsage, SUPABASE_STORAGE_ALLOWANCE_BYTES },
    ] = await Promise.all([
      import("@/lib/auth-middleware.server"),
      import("@/lib/r2.server"),
      import("@/lib/supabase-storage-usage.server"),
    ]);
    await requireStaffUser();

    const [supabaseResult, r2Result] = await Promise.allSettled([
      getSupabaseStorageUsage({ fresh: true }),
      getR2StorageUsage(),
    ]);

    return {
      supabase: usageResult({
        provider: "supabase",
        label: "Supabase",
        allowanceBytes: SUPABASE_STORAGE_ALLOWANCE_BYTES,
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
