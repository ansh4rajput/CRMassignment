import {
  CheckCircle2,
  Clock3,
  FolderKanban,
  LoaderCircle,
} from "lucide-react";
import type { WriterDashboardStats } from "@/lib/writerFun/writers.types";

export function WriterDashboardCards({
  stats,
}: {
  stats: WriterDashboardStats;
}) {
  const cards = [
    {
      label: "Total Assignments",
      value: stats.total,
      icon: FolderKanban,
    },
    {
      label: "Pending",
      value: stats.pending,
      icon: Clock3,
    },
    {
      label: "In Progress",
      value: stats.inProgress,
      icon: LoaderCircle,
    },
    {
      label: "Completed",
      value: stats.completed,
      icon: CheckCircle2,
    },
  ];

  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {cards.map((card) => {
        const Icon = card.icon;

        return (
          <div key={card.label} className="card-soft p-5">
            <div className="grid size-9 place-items-center rounded-xl bg-accent">
              <Icon className="size-4" />
            </div>

            <div className="mt-4 text-3xl font-semibold">
              {card.value}
            </div>

            <div className="mt-1 text-sm text-muted-foreground">
              {card.label}
            </div>
          </div>
        );
      })}
    </div>
  );
}