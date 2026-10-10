import { Link } from "@tanstack/react-router";
import { AlertTriangle, ArrowRight, CircleCheck, CircleX } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { formatDate, STATUS_LABEL } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { DeadlineItem } from "../admin-dashboard.types";

const OVERDUE_CRITICAL_MS = 48 * 60 * 60 * 1000;

function overdueLabel(deadline: string, now: number) {
  const elapsedMinutes = Math.max(1, Math.floor((now - new Date(deadline).getTime()) / 60_000));
  const days = Math.floor(elapsedMinutes / 1_440);
  const hours = Math.floor((elapsedMinutes % 1_440) / 60);
  const minutes = elapsedMinutes % 60;
  if (days > 0) return `${days}d ${hours}h overdue`;
  if (hours > 0) return `${hours}h ${minutes}m overdue`;
  return `${minutes}m overdue`;
}

export function OverdueAssignmentsList({
  items,
  onViewAll,
}: {
  items: DeadlineItem[];
  onViewAll: () => void;
}) {
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <>
      <div className="max-h-44 divide-y overflow-y-auto overscroll-contain [scrollbar-gutter:stable] [scrollbar-width:thin] [-webkit-overflow-scrolling:touch]">
        {items.map((item) => {
          const isCompleted = item.status === "completed";
          const isCancelled = item.status === "cancelled";
          const isHistorical = isCompleted || isCancelled;
          const elapsed =
            now != null && item.deadline ? now - new Date(item.deadline).getTime() : 0;
          const critical = !isHistorical && elapsed > OVERDUE_CRITICAL_MS;
          const label = isHistorical
            ? (STATUS_LABEL[item.status] ?? item.status)
            : now != null && item.deadline
              ? overdueLabel(item.deadline, now)
              : null;

          return (
            <Link
              key={item.assignmentId}
              to="/assignments/$id"
              params={{ id: item.assignmentId }}
              className={cn(
                "grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 text-xs transition-colors",
                isCompleted &&
                  "bg-emerald-500/10 text-emerald-950 hover:bg-emerald-500/15 dark:text-emerald-50",
                isCancelled && "bg-muted/60 text-muted-foreground hover:bg-muted",
                !isHistorical &&
                  !critical &&
                  "bg-orange-500/15 text-orange-950 hover:bg-orange-500/25 dark:bg-orange-400/20 dark:text-orange-50 dark:hover:bg-orange-400/30",
                !isHistorical &&
                  critical &&
                  "bg-red-600 text-white hover:bg-red-700 dark:bg-red-700 dark:text-white dark:hover:bg-red-600",
              )}
            >
              {isCompleted ? (
                <CircleCheck className="size-4" aria-hidden="true" />
              ) : isCancelled ? (
                <CircleX className="size-4" aria-hidden="true" />
              ) : (
                <AlertTriangle className="size-4" aria-hidden="true" />
              )}
              <div className="min-w-0">
                <div className="truncate font-semibold">{item.title}</div>
                <div
                  className={cn(
                    "truncate",
                    !isHistorical && critical
                      ? "text-white/85"
                      : !isHistorical
                        ? "text-orange-800 dark:text-orange-100"
                        : undefined,
                  )}
                >
                  {item.clientName} · {item.writerName ?? "Unassigned"}
                </div>
              </div>
              <div className="text-right">
                <div className="font-semibold tabular-nums">{label ?? "Overdue"}</div>
                <div
                  className={cn(
                    !isHistorical && critical
                      ? "text-white/85"
                      : !isHistorical
                        ? "text-orange-800 dark:text-orange-100"
                        : undefined,
                  )}
                >
                  Due {formatDate(item.deadline, { month: "short", day: "numeric" })}
                </div>
              </div>
            </Link>
          );
        })}
      </div>
      <div className="border-t p-3 text-center">
        <Button variant="outline" size="sm" onClick={onViewAll}>
          View all history <ArrowRight className="size-3.5" />
        </Button>
      </div>
    </>
  );
}
