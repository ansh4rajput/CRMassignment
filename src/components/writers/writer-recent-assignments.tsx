import { Link } from "@tanstack/react-router";
import type {
  WriterAssignmentSummary,
} from "@/lib/writerFun/writers.types";
import { WriterAssignmentCard } from "@/components/writers/writer-assignment-card";

export function WriterRecentAssignments({
  token,
  assignments,
}: {
  token: string;
  assignments: WriterAssignmentSummary[];
}) {
  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">
            Recent assignments
          </h2>
          <p className="text-sm text-muted-foreground">
            Your most recently assigned work.
          </p>
        </div>

        <Link
          to="/writer/$token/assignments"
          params={{ token }}
          className="text-sm font-medium hover:underline"
        >
          View all
        </Link>
      </div>

      {assignments.length === 0 ? (
        <div className="card-soft p-10 text-center text-sm text-muted-foreground">
          No assignments are currently assigned to you.
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {assignments.map((assignment) => (
            <WriterAssignmentCard
              key={assignment.id}
              token={token}
              assignment={assignment}
            />
          ))}
        </div>
      )}
    </section>
  );
}