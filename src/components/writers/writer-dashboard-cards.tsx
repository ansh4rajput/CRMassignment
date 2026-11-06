import {
  CheckCircle2,
  CirclePause,
  Clock3,
  FolderKanban,
  LoaderCircle,
} from "lucide-react";

import type { WriterDashboardStats } from "@/lib/writerFun/writers.types";
import { cn } from "@/lib/utils";

export type WriterDashboardView =
  | "total"
  | "open"
  | "inProgress"
  | "toBeContinued"
  | "completed";

export function WriterDashboardCards({
  stats,
  activeView,
  onSelect,
}: {
  stats: WriterDashboardStats;
  activeView: WriterDashboardView | null;
  onSelect: (view: WriterDashboardView) => void;
}) {
  const cards = [
    {
      key: "total" as const,
      label: "Total Assignments",
      description: "View all your assigned work",
      value: stats.total,
      icon: FolderKanban,

      cardClassName:
        "border-primary/25 bg-primary/[0.025] hover:border-primary/55 hover:bg-primary/[0.055]",

      iconClassName:
        "bg-primary/10 text-primary",

      accentClassName:
        "bg-primary",
    },

    {
      key: "open" as const,
      label: "Open",
      description: "Assignments waiting to start",
      value: stats.pending,
      icon: Clock3,

      cardClassName:
        "border-warning/30 bg-warning/[0.025] hover:border-warning/60 hover:bg-warning/[0.06]",

      iconClassName:
        "bg-warning/15 text-warning",

      accentClassName:
        "bg-warning",
    },

    {
      key: "inProgress" as const,
      label: "In Progress",
      description: "Work currently active",
      value: stats.inProgress,
      icon: LoaderCircle,

      cardClassName:
        "border-destructive/25 bg-destructive/[0.02] hover:border-destructive/55 hover:bg-destructive/[0.05]",

      iconClassName:
        "bg-destructive/10 text-destructive",

      accentClassName:
        "bg-destructive",
    },

    {
      key: "toBeContinued" as const,
      label: "To be continued",
      description: "Paused work waiting to resume",
      value: stats.toBeContinued,
      icon: CirclePause,

      cardClassName:
        "border-info/25 bg-info/[0.02] hover:border-info/55 hover:bg-info/[0.05]",

      iconClassName:
        "bg-info/10 text-info",

      accentClassName:
        "bg-info",
    },

    {
      key: "completed" as const,
      label: "Completed",
      description: "Finished assignments",
      value: stats.completed,
      icon: CheckCircle2,

      cardClassName:
        "border-success/25 bg-success/[0.02] hover:border-success/55 hover:bg-success/[0.05]",

      iconClassName:
        "bg-success/10 text-success",

      accentClassName:
        "bg-success",
    },
  ];

  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
      {cards.map((card) => {
        const Icon = card.icon;
        const active = activeView === card.key;

        return (
          <button
            key={card.key}
            type="button"
            onClick={() => onSelect(card.key)}
            aria-label={`View ${card.label}`}
            className={cn(
              "group relative min-h-[150px] overflow-hidden rounded-2xl border p-5 text-left shadow-sm",
              "transition-all duration-200 ease-out",
              "hover:-translate-y-1 hover:shadow-lg",
              "active:translate-y-0 active:scale-[0.985]",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
              card.cardClassName,

              active &&
                "scale-[0.99] ring-2 ring-ring/40 ring-offset-2 ring-offset-background",
            )}
          >
            {/* Animated top border */}
            <span
              className={cn(
                "absolute inset-x-0 top-0 h-[2px]",
                "origin-left scale-x-0 transition-transform duration-300",
                "group-hover:scale-x-100",
                card.accentClassName,
                active && "scale-x-100",
              )}
            />

            <div className="flex items-start justify-between gap-3">
              <div
                className={cn(
                  "grid size-10 place-items-center rounded-xl",
                  "transition-transform duration-200",
                  "group-hover:scale-110",
                  card.iconClassName,
                )}
              >
                <Icon className="size-4.5" />
              </div>

              <span className="translate-x-1 text-[11px] font-medium text-muted-foreground opacity-0 transition-all duration-200 group-hover:translate-x-0 group-hover:opacity-100">
                View details
              </span>
            </div>

            <div className="mt-4 text-3xl font-semibold tracking-tight">
              {card.value}
            </div>

            <div className="mt-1 text-sm font-medium">
              {card.label}
            </div>

            <div className="mt-1 text-xs leading-5 text-muted-foreground">
              {card.description}
            </div>
          </button>
        );
      })}
    </div>
  );
}
