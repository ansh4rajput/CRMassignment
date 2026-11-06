import { useMemo } from "react";
import {
  CheckCircle2,
  CirclePause,
  Clock3,
  FolderKanban,
  LoaderCircle,
} from "lucide-react";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

import { WriterAssignmentCard } from "@/components/writers/writer-assignment-card";

import type {
  WriterAssignmentSummary,
} from "@/lib/writerFun/writers.types";

import type {
  WriterDashboardView,
} from "@/components/writers/writer-dashboard-cards";

import { cn } from "@/lib/utils";

const VIEW_CONFIG = {
  total: {
    title: "Total Assignments",

    description:
      "All assignments currently assigned to you.",

    empty:
      "No assignments are currently assigned to you.",

    icon: FolderKanban,

    iconClassName:
      "bg-primary/10 text-primary",

    accentClassName:
      "bg-primary",

    countClassName:
      "border-primary/25 bg-primary/10 text-primary",
  },

  open: {
    title: "Open Assignments",

    description:
      "Assignments that are waiting for you to start.",

    empty:
      "You do not currently have any open assignments.",

    icon: Clock3,

    iconClassName:
      "bg-warning/15 text-warning",

    accentClassName:
      "bg-warning",

    countClassName:
      "border-warning/30 bg-warning/10",
  },

  inProgress: {
    title: "In Progress",

    description:
      "Assignments that are currently being worked on.",

    empty:
      "You do not currently have any assignments in progress.",

    icon: LoaderCircle,

    iconClassName:
      "bg-destructive/10 text-destructive",

    accentClassName:
      "bg-destructive",

    countClassName:
      "border-destructive/25 bg-destructive/10 text-destructive",
  },

  toBeContinued: {
    title: "To Be Continued",

    description:
      "Paused assignments that remain assigned to you and can be resumed later.",

    empty:
      "You do not currently have any assignments marked To be continued.",

    icon: CirclePause,

    iconClassName:
      "bg-info/10 text-info",

    accentClassName:
      "bg-info",

    countClassName:
      "border-info/25 bg-info/10 text-info",
  },

  completed: {
    title: "Completed Assignments",

    description:
      "Assignments that have been completed.",

    empty:
      "You do not have any completed assignments yet.",

    icon: CheckCircle2,

    iconClassName:
      "bg-success/10 text-success",

    accentClassName:
      "bg-success",

    countClassName:
      "border-success/25 bg-success/10 text-success",
  },
} as const;

export function WriterAssignmentSummaryDialog({
  open,
  view,
  token,
  assignments,
  onClose,
}: {
  open: boolean;
  view: WriterDashboardView;
  token: string;
  assignments: WriterAssignmentSummary[];
  onClose: () => void;
}) {
  const config = VIEW_CONFIG[view];
  const Icon = config.icon;

  const filteredAssignments = useMemo(() => {
    return assignments.filter((assignment) => {
      /**
       * Cancelled assignments are intentionally excluded from
       * dashboard statistics.
       */
      if (assignment.status === "cancelled") {
        return false;
      }

      if (view === "total") {
        return true;
      }

      if (view === "open") {
        return assignment.status === "pending";
      }

      if (view === "inProgress") {
        return [
          "in_progress",
          "draft_ready",
          "revision",
        ].includes(assignment.status);
      }

      if (view === "toBeContinued") {
        return assignment.status === "to_be_continued";
      }

      if (view === "completed") {
        return assignment.status === "completed";
      }

      return false;
    });
  }, [assignments, view]);

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          onClose();
        }
      }}
    >
      <DialogContent className="flex max-h-[86dvh] w-[calc(100vw-2rem)] max-w-3xl flex-col gap-0 overflow-hidden rounded-2xl border-border/80 bg-background p-0 shadow-2xl">
        {/* Animated/status accent */}
        <div
          className={cn(
            "h-[3px] w-full shrink-0",
            config.accentClassName,
          )}
        />

        {/* Header */}
        <DialogHeader className="border-b border-border px-5 py-5 pr-12 sm:px-6">
          <div className="flex items-start gap-3">
            <div
              className={cn(
                "grid size-11 shrink-0 place-items-center rounded-xl",
                config.iconClassName,
              )}
            >
              <Icon className="size-5" />
            </div>

            <div className="min-w-0 flex-1 text-left">
              <div className="flex flex-wrap items-center gap-2">
                <DialogTitle className="text-lg">
                  {config.title}
                </DialogTitle>

                <span
                  className={cn(
                    "inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-semibold",
                    config.countClassName,
                  )}
                >
                  {filteredAssignments.length}
                  {" "}
                  {filteredAssignments.length === 1
                    ? "assignment"
                    : "assignments"}
                </span>
              </div>

              <DialogDescription className="mt-1">
                {config.description}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        {/* Assignment list */}
        <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">
          {filteredAssignments.length === 0 ? (
            <div className="grid min-h-[280px] place-items-center rounded-2xl border border-dashed border-border bg-muted/15 p-8 text-center">
              <div>
                <div
                  className={cn(
                    "mx-auto grid size-12 place-items-center rounded-xl",
                    config.iconClassName,
                  )}
                >
                  <Icon className="size-5" />
                </div>

                <h3 className="mt-4 font-semibold">
                  Nothing here
                </h3>

                <p className="mx-auto mt-1 max-w-sm text-sm leading-6 text-muted-foreground">
                  {config.empty}
                </p>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredAssignments.map((assignment) => (
                <WriterAssignmentCard
                  key={assignment.id}
                  token={token}
                  assignment={assignment}
                />
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="border-t border-border bg-muted/10 px-5 py-3 text-xs text-muted-foreground">
          Select an assignment to open its complete workspace.
        </div>
      </DialogContent>
    </Dialog>
  );
}
