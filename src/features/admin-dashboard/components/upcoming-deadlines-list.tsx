import { Link } from "@tanstack/react-router";
import { AlarmClock } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { DeadlineItem } from "../admin-dashboard.types";
import { formatDeadlineCountdown, getDeadlineUrgency } from "../deadline-urgency";

export function UpcomingDeadlinesList({ items }: { items: DeadlineItem[] }) {
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(timer);
  }, []);

  const countdownIds = useMemo(
    () =>
      new Set(
        items
          .filter((item) => item.deadline)
          .sort((a, b) => a.deadline!.localeCompare(b.deadline!))
          .slice(0, 3)
          .map((item) => item.assignmentId),
      ),
    [items],
  );

  return (
    <div className="max-h-44 divide-y overflow-y-auto overscroll-contain [scrollbar-gutter:stable] [scrollbar-width:thin] [-webkit-overflow-scrolling:touch]">
      {items.map((item) => {
        const urgency = now == null ? "normal" : getDeadlineUrgency(item.deadline, now);
        const showCountdown =
          now != null &&
          item.deadline != null &&
          urgency !== "normal" &&
          countdownIds.has(item.assignmentId);
        const countdown = showCountdown ? formatDeadlineCountdown(item.deadline!, now) : null;

        return (
          <Link
            key={item.assignmentId}
            to="/assignments/$id"
            params={{ id: item.assignmentId }}
            className={cn(
              "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 px-4 py-3 text-xs transition-colors",
              urgency === "normal" && "hover:bg-muted/50",
              urgency === "warning" &&
                "bg-amber-500/15 text-amber-950 hover:bg-amber-500/25 dark:bg-amber-400/20 dark:text-amber-50 dark:hover:bg-amber-400/30",
              urgency === "critical" &&
                "bg-red-600 text-white hover:bg-red-700 dark:bg-red-700 dark:text-white dark:hover:bg-red-600",
            )}
          >
            <div className="min-w-0">
              <div className="truncate font-medium">{item.title}</div>
              <div
                className={cn(
                  "truncate text-muted-foreground",
                  urgency === "warning" && "text-amber-800 dark:text-amber-100",
                  urgency === "critical" && "text-white/85",
                )}
              >
                {item.clientName} · {item.writerName ?? "Unassigned"}
              </div>
            </div>
            <div className="flex min-w-28 items-center justify-end gap-3 text-right">
              {countdown && (
                <div
                  className={cn(
                    "flex items-center gap-1.5 rounded-full px-2.5 py-1 font-semibold tabular-nums",
                    urgency === "warning" &&
                      "bg-amber-500/20 text-amber-950 dark:bg-amber-950/40 dark:text-amber-50",
                    urgency === "critical" && "bg-black/20 text-white",
                  )}
                  aria-label={`Time remaining: ${countdown}`}
                >
                  <AlarmClock className="size-3.5" aria-hidden="true" />
                  {countdown}
                </div>
              )}
              <div>
                <div className="font-medium">
                  {formatDate(item.deadline, { month: "short", day: "numeric" })}
                </div>
                <div
                  className={cn(
                    "capitalize text-muted-foreground",
                    urgency === "warning" && "text-amber-800 dark:text-amber-100",
                    urgency === "critical" && "text-white/85",
                  )}
                >
                  {item.priority}
                </div>
              </div>
            </div>
          </Link>
        );
      })}
    </div>
  );
}
