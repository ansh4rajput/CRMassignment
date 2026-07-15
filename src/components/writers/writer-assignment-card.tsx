import { Link } from "@tanstack/react-router";
import { ArrowRight, Calendar } from "lucide-react";
import type { WriterAssignmentSummary } from "@/lib/writerFun/writers.types";
import { PriorityBadge, StatusBadge } from "@/components/status-badge";
import { formatDate } from "@/lib/format";

export function WriterAssignmentCard({
  token,
  assignment,
}: {
  token: string;
  assignment: WriterAssignmentSummary;
}) {
  return (
    <Link
      to="/writer/$token/assignment/$aid"
      params={{ token, aid: assignment.id }}
      className="card-soft block p-5 transition-transform hover:-translate-y-0.5"
    >
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="truncate text-base font-semibold">{assignment.title}</div>
          {assignment.client_name && (
            <div className="mt-1 text-xs text-muted-foreground">
              Client: {assignment.client_name}
            </div>
          )}
        </div>
        <ArrowRight className="size-4 shrink-0 text-muted-foreground" />
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <StatusBadge status={assignment.status} />
        <PriorityBadge priority={assignment.priority} />
      </div>
      <div className="mt-4 flex items-center gap-2 text-xs text-muted-foreground">
        <Calendar className="size-3.5" /> Due {formatDate(assignment.deadline)}
      </div>
    </Link>
  );
}
