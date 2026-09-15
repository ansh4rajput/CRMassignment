import {
  AlertTriangle,
  CheckCircle2,
} from "lucide-react";

import type {
  WriterAssignmentSummary,
} from "@/lib/writerFun/writers.types";

import { WriterAssignmentCard } from "@/components/writers/writer-assignment-card";
import { cn } from "@/lib/utils";

interface AttentionAssignment {
  assignment: WriterAssignmentSummary;
  reasons: string[];
  score: number;
}

function getAttentionItem(
  assignment: WriterAssignmentSummary,
): AttentionAssignment | null {
  if (
    ["completed", "cancelled"].includes(
      assignment.status,
    )
  ) {
    return null;
  }

  const reasons: string[] = [];
  let score = 0;

  const deadlineTime = assignment.deadline
    ? Date.parse(assignment.deadline)
    : Number.NaN;

  const hoursUntilDue = Number.isNaN(deadlineTime)
    ? Number.POSITIVE_INFINITY
    : (deadlineTime - Date.now()) /
      (60 * 60 * 1000);

  if (assignment.status === "revision") {
    reasons.push("Revision requested");
    score += 500;
  }

  if (hoursUntilDue < 0) {
    reasons.push("Overdue");
    score += 400;
  } else if (hoursUntilDue <= 72) {
    reasons.push("Due soon");
    score += 250;
  }

  if (assignment.unread_count > 0) {
    reasons.push(
      `${assignment.unread_count} unread message${
        assignment.unread_count === 1 ? "" : "s"
      }`,
    );

    score +=
      300 +
      Math.min(
        assignment.unread_count,
        99,
      );
  }

  if (assignment.status === "pending") {
    reasons.push("Waiting to start");
    score += 100;
  }

  return reasons.length > 0
    ? {
        assignment,
        reasons,
        score,
      }
    : null;
}

export function WriterNeedsAttention({
  token,
  assignments,
}: {
  token: string;
  assignments: WriterAssignmentSummary[];
}) {
  const attentionItems = assignments
    .map(getAttentionItem)
    .filter(
      (
        item,
      ): item is AttentionAssignment =>
        item !== null,
    )
    .sort(
      (a, b) =>
        b.score - a.score,
    )
    .slice(0, 5);

  const hasAttention =
    attentionItems.length > 0;

  const hasCriticalAttention =
    attentionItems.some(({ reasons }) =>
      reasons.some(
        (reason) =>
          reason === "Overdue" ||
          reason ===
            "Revision requested",
      ),
    );

  return (
    <section
      className={cn(
        "group relative overflow-hidden rounded-2xl border bg-card/40 p-5 shadow-sm",
        "transition-all duration-200 hover:shadow-md sm:p-6",

        hasCriticalAttention
          ? "border-destructive/30 hover:border-destructive/50"
          : hasAttention
            ? "border-warning/30 hover:border-warning/55"
            : "border-success/20 hover:border-success/40",
      )}
    >
      {/* Top status line */}
      <div
        className={cn(
          "absolute inset-x-0 top-0 h-[2px] origin-left scale-x-75 transition-transform duration-300 group-hover:scale-x-100",

          hasCriticalAttention
            ? "bg-destructive"
            : hasAttention
              ? "bg-warning"
              : "bg-success",
        )}
      />

      {/* Header */}
      <div className="flex items-start gap-3">
        <div
          className={cn(
            "grid size-10 shrink-0 place-items-center rounded-xl",

            hasCriticalAttention
              ? "bg-destructive/10 text-destructive"
              : hasAttention
                ? "bg-warning/15 text-warning"
                : "bg-success/10 text-success",
          )}
        >
          {hasAttention ? (
            <AlertTriangle className="size-5" />
          ) : (
            <CheckCircle2 className="size-5" />
          )}
        </div>

        <div>
          <h2 className="text-lg font-semibold">
            Needs attention
          </h2>

          <p className="mt-0.5 text-sm leading-6 text-muted-foreground">
            Revisions, urgent deadlines, unread messages,
            and work waiting to start.
          </p>
        </div>
      </div>

      {/* Content */}
      <div className="mt-5">
        {attentionItems.length === 0 ? (
          <div className="flex items-center gap-3 rounded-xl border border-success/20 bg-success/[0.035] p-4 text-sm">
            <div className="grid size-8 shrink-0 place-items-center rounded-lg bg-success/10">
              <CheckCircle2 className="size-4 text-success" />
            </div>

            <div>
              <div className="font-medium">
                You're all caught up
              </div>

              <div className="mt-0.5 text-xs text-muted-foreground">
                Nothing needs immediate attention.
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {attentionItems.map(
              ({
                assignment,
                reasons,
              }) => (
                <div
                  key={assignment.id}
                  className="space-y-2"
                >
                  <div className="flex flex-wrap gap-2 px-1">
                    {reasons.map(
                      (reason) => {
                        const critical =
                          reason ===
                            "Overdue" ||
                          reason ===
                            "Revision requested";

                        return (
                          <span
                            key={reason}
                            className={cn(
                              "rounded-full border px-2.5 py-1 text-xs font-medium",

                              critical
                                ? "border-destructive/30 bg-destructive/10 text-destructive"
                                : "border-warning/30 bg-warning/10",
                            )}
                          >
                            {reason}
                          </span>
                        );
                      },
                    )}
                  </div>

                  <WriterAssignmentCard
                    token={token}
                    assignment={
                      assignment
                    }
                  />
                </div>
              ),
            )}
          </div>
        )}
      </div>
    </section>
  );
}