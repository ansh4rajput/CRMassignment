import { cn } from "@/lib/utils";
import { STATUS_LABEL } from "@/lib/format";

const STATUS_CLS: Record<string, string> = {
  pending:
    "bg-warning/15 text-warning-foreground border-warning/30 [--tw-text-opacity:1] text-[color:var(--color-foreground)]",
  in_progress: "bg-info/15 border-info/30",
  draft_ready: "bg-chart-5/15 border-chart-5/30",
  revision: "bg-warning/15 border-warning/30",
  to_be_continued: "bg-cyan-500/15 border-cyan-500/30 text-cyan-700 dark:text-cyan-300",
  completed: "bg-success/15 border-success/30",
  cancelled: "bg-muted border-border text-muted-foreground",
};

const DOT_CLS: Record<string, string> = {
  pending: "bg-warning",
  in_progress: "bg-info",
  draft_ready: "bg-chart-5",
  revision: "bg-warning",
  to_be_continued: "bg-cyan-500",
  completed: "bg-success",
  cancelled: "bg-muted-foreground",
};

export function StatusBadge({ status, className }: { status: string; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium",
        STATUS_CLS[status] ?? "bg-muted border-border",
        className,
      )}
    >
      <span className={cn("size-1.5 rounded-full", DOT_CLS[status] ?? "bg-muted-foreground")} />
      {STATUS_LABEL[status] ?? status}
    </span>
  );
}

export function PriorityBadge({ priority }: { priority: string }) {
  const map: Record<string, string> = {
    low: "bg-muted text-muted-foreground",
    normal: "bg-secondary text-secondary-foreground",
    high: "bg-warning/15 text-foreground",
    urgent: "bg-destructive/15 text-destructive",
  };
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium capitalize",
        map[priority] ?? map.normal,
      )}
    >
      {priority}
    </span>
  );
}
