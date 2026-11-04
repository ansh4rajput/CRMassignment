import {
  BadgeCheck,
  ClipboardList,
  FileCheck2,
  LoaderCircle,
  WholeWord,
} from "lucide-react";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

import { StatusBadge } from "@/components/status-badge";

import type {
  AssessmentType,
  WriterWordCountReport,
} from "@/lib/writerFun/writers.types";

import { cn } from "@/lib/utils";

export type WriterWordCountView =
  | "total"
  | "completed"
  | "monthlyProgress"
  | "inProgress"
  | "assessments";

const TYPE_LABELS: Record<AssessmentType, string> = {
  dissertation: "Dissertation",
  ppt: "PPT",
  poster: "Poster",
  other: "Other",
};

const VIEW_CONFIG = {
  total: {
    title: "Assigned Words",
    description:
      "All assessments contributing to your assigned word count for this month.",
    icon: WholeWord,
    iconClassName: "bg-primary/10 text-primary",
    accentClassName: "bg-primary",
  },

  completed: {
    title: "Completed Words",
    description:
      "Verified official submissions contributing to your completed word count.",
    icon: BadgeCheck,
    iconClassName: "bg-success/10 text-success",
    accentClassName: "bg-success",
  },

  monthlyProgress: {
    title: "Monthly Work Recorded",
    description:
      "Actual assignment sections and words recorded for this reporting month.",
    icon: FileCheck2,
    iconClassName: "bg-info/10 text-info",
    accentClassName: "bg-info",
  },

  inProgress: {
    title: "Work In Progress",
    description:
      "Assessments from this monthly report that are still active.",
    icon: LoaderCircle,
    iconClassName: "bg-warning/15 text-warning",
    accentClassName: "bg-warning",
  },

  assessments: {
    title: "Assessment Breakdown",
    description:
      "See how your monthly assessments are distributed by type.",
    icon: ClipboardList,
    iconClassName: "bg-info/10 text-info",
    accentClassName: "bg-info",
  },
} as const;

export function WriterWordCountDialog({
  open,
  view,
  token,
  month,
  report,
  onClose,
}: {
  open: boolean;
  view: WriterWordCountView;
  token: string;
  month: string;
  report: WriterWordCountReport;
  onClose: () => void;
}) {
  const config = VIEW_CONFIG[view];
  const Icon = config.icon;

  const activeAssignments = report.assignments.filter(
    (assignment) => assignment.status !== "cancelled",
  );

  const inProgressAssignments = activeAssignments.filter(
    (assignment) => assignment.status !== "completed",
  );

  const officialCompletedFiles = report.submissions.filter(
    (file) =>
      file.countsTowardCompletedTotal &&
      file.verifiedWords != null,
  );

  const totalValue =
    view === "total"
      ? `${report.assignedWords.toLocaleString()} words`
      : view === "completed"
        ? `${report.completedWords.toLocaleString()} words`
        : view === "monthlyProgress"
          ? `${report.monthlyTrackedWords.toLocaleString()} words`
        : view === "inProgress"
          ? `${report.inProgressWords.toLocaleString()} words`
          : `${report.assessmentCount} assessments`;

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          onClose();
        }
      }}
    >
      <DialogContent className="flex max-h-[88dvh] w-[calc(100vw-2rem)] max-w-3xl flex-col gap-0 overflow-hidden rounded-2xl border-border/80 bg-background p-0 shadow-2xl">
        <div
          className={cn(
            "h-[3px] w-full shrink-0",
            config.accentClassName,
          )}
        />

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

            <div className="min-w-0 text-left">
              <DialogTitle>{config.title}</DialogTitle>

              <DialogDescription className="mt-1">
                {config.description}
              </DialogDescription>

              <div className="mt-3 text-xl font-semibold">
                {totalValue}
              </div>

              <div className="mt-0.5 text-xs text-muted-foreground">
                {month}
              </div>
            </div>
          </div>
        </DialogHeader>

        <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">
          {view === "monthlyProgress" ? (
            <MonthlyProgressList token={token} progress={report.monthlyProgress} />
          ) : view === "completed" ? (
            officialCompletedFiles.length === 0 ? (
              <EmptyState
                icon={FileCheck2}
                message="No official verified submissions contributed to completed words for this month."
              />
            ) : (
              <div className="space-y-3">
                {officialCompletedFiles.map((file) => (
                  <a
                    key={file.fileId}
                    href={`/writer/${token}/assignment/${file.assignmentId}`}
                    className="block rounded-xl border border-border bg-card/50 p-4 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-success/35 hover:bg-success/[0.025] hover:shadow-md"
                  >
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0">
                        <div className="truncate font-medium">
                          {file.fileName}
                        </div>

                        <div className="mt-1 text-xs text-muted-foreground">
                          {file.assignmentTitle}
                          {" · "}
                          <span className="capitalize">
                            {file.submissionType}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold">
                          {file.verifiedWords?.toLocaleString()} words
                        </span>

                        <span className="rounded-full border border-success/30 bg-success/10 px-2.5 py-1 text-xs font-medium text-success">
                          Official
                        </span>
                      </div>
                    </div>
                  </a>
                ))}
              </div>
            )
          ) : view === "assessments" ? (
            <div className="space-y-5">
              <div className="grid gap-3 sm:grid-cols-2">
                {(
                  Object.keys(TYPE_LABELS) as AssessmentType[]
                ).map((type) => {
                  const count = report.breakdown[type];

                  return (
                    <div
                      key={type}
                      className="rounded-xl border border-border bg-card/50 p-4 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-info/35 hover:shadow-md"
                    >
                      <div className="text-sm text-muted-foreground">
                        {TYPE_LABELS[type]}
                      </div>

                      <div className="mt-2 text-2xl font-semibold">
                        {count}
                      </div>

                      <div className="mt-1 text-xs text-muted-foreground">
                        {count === 1
                          ? "assessment"
                          : "assessments"}
                      </div>
                    </div>
                  );
                })}
              </div>

              <AssignmentList
                token={token}
                assignments={activeAssignments}
              />
            </div>
          ) : (
            <AssignmentList
              token={token}
              assignments={
                view === "inProgress"
                  ? inProgressAssignments
                  : activeAssignments
              }
            />
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function MonthlyProgressList({
  token,
  progress,
}: {
  token: string;
  progress: WriterWordCountReport["monthlyProgress"];
}) {
  if (progress.length === 0) {
    return (
      <EmptyState
        icon={FileCheck2}
        message="No monthly assignment progress was recorded for this month."
      />
    );
  }

  return (
    <div className="space-y-3">
      {progress.map((item) => {
        const content = (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <div className="font-medium">{item.assignmentTitle}</div>
              <div className="mt-1 text-xs text-muted-foreground">
                {item.section} · {TYPE_LABELS[item.assessmentType]}
                {!item.canAccessAssignment ? " · Historical contribution" : ""}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold">{item.words.toLocaleString()} words</span>
              <span className="rounded-full border border-border bg-muted/30 px-2.5 py-1 text-xs capitalize">
                {item.status}
              </span>
            </div>
          </div>
        );

        const className =
          "block rounded-xl border border-border bg-card/50 p-4 shadow-sm transition-all duration-200";
        return item.canAccessAssignment ? (
          <a
            key={item.id}
            href={`/writer/${token}/assignment/${item.assignmentId}`}
            className={`${className} hover:-translate-y-0.5 hover:border-info/35 hover:shadow-md`}
          >
            {content}
          </a>
        ) : (
          <div key={item.id} className={className}>
            {content}
          </div>
        );
      })}
    </div>
  );
}

function AssignmentList({
  token,
  assignments,
}: {
  token: string;
  assignments: WriterWordCountReport["assignments"];
}) {
  if (assignments.length === 0) {
    return (
      <EmptyState
        icon={ClipboardList}
        message="No assessments are available for this section."
      />
    );
  }

  return (
    <div className="space-y-3">
      {assignments.map((assignment) => (
        <a
          key={assignment.id}
          href={`/writer/${token}/assignment/${assignment.id}`}
          className="block rounded-xl border border-border bg-card/50 p-4 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/35 hover:bg-accent/20 hover:shadow-md"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <div className="font-medium">
                {assignment.title}
              </div>

              <div className="mt-1 text-xs text-muted-foreground">
                {assignment.clientName ?? "Client"}
                {" · "}
                {TYPE_LABELS[assignment.assessmentType]}
                {" · "}
                assigned{" "}
                {new Date(
                  assignment.assignedAt,
                ).toLocaleDateString()}
              </div>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <span className="font-semibold">
                {assignment.wordCount.toLocaleString()} words
              </span>

              <StatusBadge status={assignment.status} />
            </div>
          </div>
        </a>
      ))}
    </div>
  );
}

function EmptyState({
  icon: Icon,
  message,
}: {
  icon: typeof ClipboardList;
  message: string;
}) {
  return (
    <div className="grid min-h-60 place-items-center rounded-2xl border border-dashed border-border bg-muted/10 p-8 text-center">
      <div>
        <div className="mx-auto grid size-11 place-items-center rounded-xl bg-muted">
          <Icon className="size-5 text-muted-foreground" />
        </div>

        <p className="mx-auto mt-4 max-w-sm text-sm leading-6 text-muted-foreground">
          {message}
        </p>
      </div>
    </div>
  );
}
