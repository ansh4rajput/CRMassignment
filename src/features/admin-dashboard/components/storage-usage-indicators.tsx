import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Cloud, Database, Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { getStorageUsageSummary, type StorageProviderUsage } from "@/lib/storage-usage.functions";
import { cn } from "@/lib/utils";

function formatBytes(bytes: number) {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${Math.round(bytes)} B`;
}

function StorageCard({ usage }: { usage: StorageProviderUsage }) {
  const Icon = usage.provider === "supabase" ? Database : Cloud;
  const warning = usage.percentage >= 80;

  return (
    <div className="w-full min-w-0 rounded-xl border bg-card px-3 py-2 text-card-foreground shadow-sm sm:w-auto sm:min-w-48">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <Icon
            className={cn(
              "size-4 shrink-0",
              usage.provider === "supabase" ? "text-emerald-500" : "text-orange-500",
            )}
          />
          <span className="truncate text-xs font-semibold">{usage.label}</span>
        </div>
        {usage.available ? (
          <span className={cn("text-[11px] font-semibold", warning && "text-destructive")}>
            {usage.percentage}%
          </span>
        ) : (
          <span className="text-[10px] text-muted-foreground">Unavailable</span>
        )}
      </div>

      {usage.available ? (
        <>
          <Progress value={usage.percentage} className="mt-2 h-1.5" />
          <div className="mt-1.5 flex items-center justify-between gap-2 text-[10px]">
            <span className="text-muted-foreground">{formatBytes(usage.usedBytes)} used</span>
            <span className={cn("font-medium", warning ? "text-destructive" : "text-foreground")}>
              {formatBytes(usage.remainingBytes)} left
            </span>
          </div>
        </>
      ) : (
        <p className="mt-2 text-[10px] text-muted-foreground">Storage usage could not be read.</p>
      )}
    </div>
  );
}

export function StorageUsageIndicators() {
  const loadUsage = useServerFn(getStorageUsageSummary);
  const usage = useQuery({
    queryKey: ["admin-storage-usage"],
    queryFn: () => loadUsage(),
    staleTime: 5 * 60_000,
    refetchInterval: 5 * 60_000,
    refetchOnWindowFocus: false,
  });

  if (usage.isLoading) {
    return (
      <div className="flex h-[58px] w-full min-w-0 items-center justify-center rounded-xl border bg-card text-muted-foreground sm:w-auto sm:min-w-48">
        <Loader2 className="size-4 animate-spin" />
        <span className="ml-2 text-xs">Checking storage…</span>
      </div>
    );
  }

  if (!usage.data) {
    return (
      <Button variant="outline" size="sm" onClick={() => void usage.refetch()}>
        <RefreshCw className="size-3.5" /> Storage unavailable
      </Button>
    );
  }

  return (
    <div className="grid w-full grid-cols-1 gap-2 min-[430px]:grid-cols-[1fr_1fr_auto] sm:flex sm:w-auto sm:flex-wrap sm:items-center sm:justify-end">
      <StorageCard usage={usage.data.supabase} />
      <StorageCard usage={usage.data.r2} />
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="size-8"
        aria-label="Refresh storage usage"
        title={`Storage usage updated ${new Date(usage.data.updatedAt).toLocaleTimeString()}`}
        onClick={() => void usage.refetch()}
        disabled={usage.isFetching}
      >
        <RefreshCw className={cn("size-3.5", usage.isFetching && "animate-spin")} />
      </Button>
    </div>
  );
}
