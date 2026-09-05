import { AlertTriangle, CheckCircle2 } from "lucide-react";
import type { WriterAssignmentSummary } from "@/lib/writerFun/writers.types";
import { WriterAssignmentCard } from "@/components/writers/writer-assignment-card";

interface AttentionAssignment {
  assignment: WriterAssignmentSummary;
  reasons: string[];
  score: number;
}

function getAttentionItem(assignment: WriterAssignmentSummary): AttentionAssignment | null {
  if (["completed", "cancelled"].includes(assignment.status)) return null;

  const reasons: string[] = [];
  let score = 0;
  const deadlineTime = assignment.deadline ? Date.parse(assignment.deadline) : Number.NaN;
  const hoursUntilDue = Number.isNaN(deadlineTime)
    ? Number.POSITIVE_INFINITY
    : (deadlineTime - Date.now()) / (60 * 60 * 1000);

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
      `${assignment.unread_count} unread message${assignment.unread_count === 1 ? "" : "s"}`,
    );
    score += 300 + Math.min(assignment.unread_count, 99);
  }

  if (assignment.status === "pending") {
    reasons.push("Waiting to start");
    score += 100;
  }

  return reasons.length > 0 ? { assignment, reasons, score } : null;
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
    .filter((item): item is AttentionAssignment => item !== null)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5);

  return (
    <section className="space-y-4">
      <div className="flex items-center gap-3">
        <div className="grid size-10 place-items-center rounded-xl bg-warning/15 text-warning-foreground">
          <AlertTriangle className="size-5" />
        </div>
        <div>
          <h2 className="text-lg font-semibold">Needs attention</h2>
          <p className="text-sm text-muted-foreground">
            Revisions, urgent deadlines, unread messages, and work waiting to start.
          </p>
        </div>
      </div>

      {attentionItems.length === 0 ? (
        <div className="card-soft flex items-center gap-3 p-5 text-sm text-muted-foreground">
          <CheckCircle2 className="size-5 text-success" />
          You&apos;re all caught up. Nothing needs immediate attention.
        </div>
      ) : (
        <div className="space-y-3">
          {attentionItems.map(({ assignment, reasons }) => (
            <div key={assignment.id} className="space-y-2">
              <div className="flex flex-wrap gap-2 px-1">
                {reasons.map((reason) => (
                  <span
                    key={reason}
                    className="rounded-full border border-warning/30 bg-warning/10 px-2.5 py-1 text-xs font-medium"
                  >
                    {reason}
                  </span>
                ))}
              </div>
              <WriterAssignmentCard token={token} assignment={assignment} />
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
