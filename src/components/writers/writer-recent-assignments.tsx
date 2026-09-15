import {
  Link,
} from "@tanstack/react-router";

import {
  ArrowRight,
  FolderKanban,
} from "lucide-react";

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
    <section className="group relative overflow-hidden rounded-2xl border border-border bg-card/40 p-5 shadow-sm transition-all duration-200 hover:border-primary/25 hover:shadow-md sm:p-6">
      {/* Animated top border */}
      <div className="absolute inset-x-0 top-0 h-[2px] origin-left scale-x-50 bg-primary transition-transform duration-300 group-hover:scale-x-100" />

      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="flex items-start gap-3">
          <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
            <FolderKanban className="size-5" />
          </div>

          <div>
            <h2 className="text-lg font-semibold">
              Recent assignments
            </h2>

            <p className="mt-0.5 text-sm text-muted-foreground">
              Your most recently assigned work.
            </p>
          </div>
        </div>

        <Link
          to="/writer/$token/assignments"
          params={{
            token,
          }}
          className="group/link inline-flex w-fit items-center gap-2 rounded-full border border-border bg-background px-4 py-2 text-sm font-medium shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/35 hover:bg-accent hover:shadow-md"
        >
          View all

          <ArrowRight className="size-3.5 transition-transform duration-200 group-hover/link:translate-x-0.5" />
        </Link>
      </div>

      {/* Assignments */}
      <div className="mt-5">
        {assignments.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border bg-muted/10 p-10 text-center">
            <div className="mx-auto grid size-11 place-items-center rounded-xl bg-muted">
              <FolderKanban className="size-5 text-muted-foreground" />
            </div>

            <h3 className="mt-4 font-medium">
              No assignments
            </h3>

            <p className="mt-1 text-sm text-muted-foreground">
              No assignments are currently assigned to you.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {assignments.map(
              (assignment) => (
                <WriterAssignmentCard
                  key={assignment.id}
                  token={token}
                  assignment={
                    assignment
                  }
                />
              ),
            )}
          </div>
        )}
      </div>
    </section>
  );
}