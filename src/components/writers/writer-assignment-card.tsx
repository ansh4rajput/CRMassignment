import { Link } from "@tanstack/react-router";
import { ArrowRight, Calendar, MessageCircle, UserRound, WholeWord } from "lucide-react";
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
      className="card-soft block p-4 transition-colors hover:border-primary/35 hover:bg-accent/30 sm:p-5"
    >
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center">
        <div className="min-w-0 flex-1">
          <div className="truncate text-base font-semibold">{assignment.title}</div>
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted-foreground">
            {assignment.client_name && (
              <span className="inline-flex items-center gap-1.5">
                <UserRound className="size-3.5" />
                {assignment.client_name}
              </span>
            )}
            <span className="inline-flex items-center gap-1.5">
              <Calendar className="size-3.5" />
              Due {formatDate(assignment.deadline)}
            </span>
            {assignment.word_count != null && (
              <span className="inline-flex items-center gap-1.5">
                <WholeWord className="size-3.5" />
                {assignment.word_count.toLocaleString()} words
                {assignment.assessment_type && (
                  <span className="capitalize">· {assignment.assessment_type}</span>
                )}
              </span>
            )}
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <StatusBadge status={assignment.status} />
          <PriorityBadge priority={assignment.priority} />
          {assignment.unread_count > 0 && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-primary px-2.5 py-1 text-xs font-semibold text-primary-foreground">
              <MessageCircle className="size-3.5" />
              {assignment.unread_count > 99 ? "99+" : assignment.unread_count} unread
            </span>
          )}
          <ArrowRight className="ml-auto size-4 text-muted-foreground lg:ml-2" />
        </div>
      </div>
    </Link>
  );
}
