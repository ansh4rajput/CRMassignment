import {
  useMemo,
  useState,
} from "react";

import {
  createFileRoute,
  Link,
} from "@tanstack/react-router";

import {
  useQuery,
} from "@tanstack/react-query";

import {
  useServerFn,
} from "@tanstack/react-start";

import {
  BadgeCheck,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  FileCheck2,
  Loader2,
  LoaderCircle,
  LockKeyhole,
  WholeWord,
} from "lucide-react";

import {
  toast,
} from "sonner";

import {
  WriterShell,
} from "@/components/writers/writer-shell";

import {
  WriterWordCountDialog,
  type WriterWordCountView,
} from "@/components/writers/writer-word-count-dialog";

import {
  Button,
} from "@/components/ui/button";

import {
  Input,
} from "@/components/ui/input";

import {
  StatusBadge,
} from "@/components/status-badge";

import {
  getWriterPortalHome,
  getWriterWordCountReport,
  logoutWriterPortal,
} from "@/lib/writerFun/writer-portal.functions";

import type {
  AssessmentType,
} from "@/lib/writerFun/writers.types";

import {
  cn,
} from "@/lib/utils";

export const Route = createFileRoute(
  "/writer/$token/word-count",
)({
  ssr: false,

  head: () => ({
    meta: [
      {
        title: "My Word Count — Writer Portal",
      },
      {
        name: "robots",
        content: "noindex, nofollow",
      },
    ],
  }),

  component: WriterWordCountPage,
});

const TYPE_LABELS: Record<
  AssessmentType,
  string
> = {
  dissertation: "Dissertation",
  ppt: "PPT",
  poster: "Poster",
  other: "Other",
};

function currentMonth() {
  const now = new Date();

  return `${now.getFullYear()}-${String(
    now.getMonth() + 1,
  ).padStart(2, "0")}`;
}

function shiftMonth(
  month: string,
  amount: number,
) {
  const [year, monthNumber] = month
    .split("-")
    .map(Number);

  const date = new Date(
    year,
    monthNumber - 1 + amount,
    1,
  );

  return `${date.getFullYear()}-${String(
    date.getMonth() + 1,
  ).padStart(2, "0")}`;
}

function monthLabel(month: string) {
  return new Intl.DateTimeFormat(
    undefined,
    {
      month: "long",
      year: "numeric",
    },
  ).format(
    new Date(
      `${month}-01T12:00:00`,
    ),
  );
}

function WriterWordCountPage() {
  const { token } = Route.useParams();

  const [month, setMonth] =
    useState(currentMonth);

  const [selectedView, setSelectedView] =
    useState<WriterWordCountView | null>(
      null,
    );

  const homeFn =
    useServerFn(getWriterPortalHome);

  const reportFn =
    useServerFn(getWriterWordCountReport);

  const logout =
    useServerFn(logoutWriterPortal);

  const home = useQuery({
    queryKey: [
      "writer-portal",
      token,
    ],

    queryFn: () =>
      homeFn({
        data: {
          token,
        },
      }),

    retry: false,
  });

  const report = useQuery({
    queryKey: [
      "writer-word-count",
      token,
      month,
    ],

    queryFn: () =>
      reportFn({
        data: {
          token,
          month,
        },
      }),

    enabled: Boolean(
      home.data &&
        !home.data.locked,
    ),

    refetchOnWindowFocus: "always",

    refetchInterval: 60_000,
  });

  const completionPercent =
    useMemo(() => {
      if (
        !report.data ||
        report.data.assignedWords <= 0
      ) {
        return 0;
      }

      return Math.min(
        100,
        Math.round(
          (report.data.completedWords /
            report.data.assignedWords) *
            100,
        ),
      );
    }, [report.data]);

  if (home.isLoading) {
    return (
      <div className="grid min-h-screen place-items-center">
        <Loader2 className="size-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (
    home.error ||
    !home.data
  ) {
    return (
      <div className="grid min-h-screen place-items-center px-4">
        <div className="card-soft max-w-md p-8 text-center">
          <LockKeyhole className="mx-auto size-6 text-destructive" />

          <h1 className="mt-4 text-xl font-semibold">
            Writer link unavailable
          </h1>

          <p className="mt-2 text-sm text-muted-foreground">
            This writer link is invalid or disabled.
          </p>
        </div>
      </div>
    );
  }

  if (home.data.locked) {
    return (
      <div className="grid min-h-screen place-items-center px-4">
        <div className="card-soft max-w-md p-8 text-center">
          <LockKeyhole className="mx-auto size-6 text-muted-foreground" />

          <h1 className="mt-4 text-xl font-semibold">
            Writer portal is locked
          </h1>

          <p className="mt-2 text-sm text-muted-foreground">
            Unlock your portal before viewing your monthly
            word count.
          </p>

          <Button
            asChild
            className="mt-5 rounded-full"
          >
            <Link
              to="/writer/$token"
              params={{
                token,
              }}
            >
              Go to portal
            </Link>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <WriterShell
      token={token}
      writerName={
        home.data.writer.name
      }
      writerCode={
        home.data.writer.writer_code
      }
      onLock={async () => {
        await logout();

        toast.success(
          "Writer portal locked",
        );

        window.location.href =
          `/writer/${token}`;
      }}
    >
      <div className="space-y-7">
        {/* PAGE HEADER */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-sm font-medium text-primary">
              {
                home.data.writer
                  .writer_code
              }
            </p>

            <h1 className="mt-1 text-3xl font-semibold tracking-tight">
              My Word Count
            </h1>

            <p className="mt-2 text-sm text-muted-foreground">
              Your monthly assigned, tracked, and completed
              word-count summary.
            </p>
          </div>

          {/* Month control */}
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="icon"
              className="rounded-xl transition-all duration-200 hover:-translate-x-0.5 hover:border-primary/40"
              onClick={() =>
                setMonth(
                  shiftMonth(
                    month,
                    -1,
                  ),
                )
              }
            >
              <ChevronLeft className="size-4" />
            </Button>

            <Input
              type="month"
              value={month}
              onChange={(event) =>
                event.target.value &&
                setMonth(
                  event.target.value,
                )
              }
              className="w-44 rounded-xl border-border bg-card/50"
              aria-label="Reporting month"
            />

            <Button
              variant="outline"
              size="icon"
              className="rounded-xl transition-all duration-200 hover:translate-x-0.5 hover:border-primary/40"
              onClick={() =>
                setMonth(
                  shiftMonth(
                    month,
                    1,
                  ),
                )
              }
            >
              <ChevronRight className="size-4" />
            </Button>
          </div>
        </div>

        {report.isError ? (
          <div className="rounded-2xl border border-destructive/25 bg-destructive/5 p-10 text-center text-sm text-destructive">
            Your word-count report could not be loaded.
          </div>
        ) : report.isLoading ||
          !report.data ? (
          <div className="grid min-h-48 place-items-center">
            <Loader2 className="size-5 animate-spin text-muted-foreground" />
          </div>
        ) : (
          <>
            {/* SUMMARY CARDS */}
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
              <SummaryCard
                label={`${monthLabel(
                  month,
                )} total`}
                description="All assigned words"
                value={
                  report.data
                    .assignedWords
                }
                icon={WholeWord}
                view="total"
                active={
                  selectedView ===
                  "total"
                }
                color="primary"
                onClick={() =>
                  setSelectedView(
                    "total",
                  )
                }
              />

              <SummaryCard
                label="Completed words"
                description="Verified official work"
                value={
                  report.data
                    .completedWords
                }
                icon={BadgeCheck}
                view="completed"
                active={
                  selectedView ===
                  "completed"
                }
                color="success"
                onClick={() =>
                  setSelectedView(
                    "completed",
                  )
                }
              />

              <SummaryCard
                label="Monthly work recorded"
                description="Actual progress this month"
                value={
                  report.data
                    .monthlyTrackedWords
                }
                icon={FileCheck2}
                view="monthlyProgress"
                active={
                  selectedView ===
                  "monthlyProgress"
                }
                color="info"
                onClick={() =>
                  setSelectedView(
                    "monthlyProgress",
                  )
                }
              />

              <SummaryCard
                label="In progress"
                description="Words still remaining"
                value={
                  report.data
                    .inProgressWords
                }
                icon={LoaderCircle}
                view="inProgress"
                active={
                  selectedView ===
                  "inProgress"
                }
                color="warning"
                onClick={() =>
                  setSelectedView(
                    "inProgress",
                  )
                }
              />

              <SummaryCard
                label="Assessments"
                description="View type breakdown"
                value={
                  report.data
                    .assessmentCount
                }
                icon={ClipboardList}
                view="assessments"
                active={
                  selectedView ===
                  "assessments"
                }
                color="info"
                words={false}
                onClick={() =>
                  setSelectedView(
                    "assessments",
                  )
                }
              />
            </div>

            {/* MONTHLY PROGRESS */}
            <section className="group relative overflow-hidden rounded-2xl border border-border bg-card/40 p-5 shadow-sm transition-all duration-200 hover:border-success/30 hover:shadow-md">
              <div className="absolute inset-x-0 top-0 h-[2px] origin-left scale-x-50 bg-success transition-transform duration-500 group-hover:scale-x-100" />

              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                <div>
                  <div className="flex items-center gap-2">
                    <FileCheck2 className="size-4 text-success" />

                    <h2 className="font-semibold">
                      Monthly completion
                    </h2>
                  </div>

                  <p className="mt-1 text-xs text-muted-foreground">
                    Completed verified words compared with
                    the month's assigned words.
                  </p>
                </div>

                <div className="text-left sm:text-right">
                  <div className="text-2xl font-semibold">
                    {
                      completionPercent
                    }
                    %
                  </div>

                  <div className="text-xs text-muted-foreground">
                    completed
                  </div>
                </div>
              </div>

              <div className="mt-4 h-2.5 overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-success transition-all duration-700 ease-out"
                  style={{
                    width: `${completionPercent}%`,
                  }}
                />
              </div>

              <div className="mt-2 flex justify-between text-xs text-muted-foreground">
                <span>
                  {report.data.completedWords.toLocaleString()}{" "}
                  completed
                </span>

                <span>
                  {report.data.assignedWords.toLocaleString()}{" "}
                  assigned
                </span>
              </div>
            </section>

            {/* MONTHLY TRACKED WORK */}
            <section className="group relative overflow-hidden rounded-2xl border border-border bg-card/40 shadow-sm transition-all duration-200 hover:border-info/25 hover:shadow-md">
              <div className="absolute inset-x-0 top-0 h-[2px] origin-left scale-x-50 bg-info transition-transform duration-300 group-hover:scale-x-100" />

              <header className="border-b border-border px-5 py-5">
                <h2 className="font-semibold">
                  Monthly work recorded
                </h2>

                <p className="mt-1 text-xs text-muted-foreground">
                  Actual assignment sections recorded for {monthLabel(month)}. These words are
                  separate from assigned targets and verified completed words.
                </p>
              </header>

              {report.data.monthlyProgress.length === 0 ? (
                <div className="p-10 text-center text-sm text-muted-foreground">
                  No monthly progress was recorded in {monthLabel(month)}.
                </div>
              ) : (
                <div className="space-y-3 p-3 sm:p-4">
                  {report.data.monthlyProgress.map((progress) => {
                    const content = (
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div className="min-w-0">
                          <div className="font-medium">
                            {progress.assignmentTitle}
                          </div>

                          <div className="mt-1 text-xs text-muted-foreground">
                            {progress.section} · {TYPE_LABELS[progress.assessmentType]}
                            {!progress.canAccessAssignment ? " · Historical contribution" : ""}
                          </div>
                        </div>

                        <div className="flex shrink-0 flex-wrap items-center gap-2">
                          <span className="font-semibold">
                            {progress.words.toLocaleString()} words
                          </span>

                          <span className="rounded-full border border-border bg-muted/30 px-2.5 py-1 text-xs capitalize">
                            {progress.status}
                          </span>

                          {progress.canAccessAssignment ? (
                            <ChevronRight className="size-4 text-muted-foreground" />
                          ) : null}
                        </div>
                      </div>
                    );
                    const className =
                      "block rounded-xl border border-border bg-background/60 px-4 py-4 shadow-sm transition-all duration-200";

                    return progress.canAccessAssignment ? (
                      <Link
                        key={progress.id}
                        to="/writer/$token/assignment/$aid"
                        params={{
                          token,
                          aid: progress.assignmentId,
                        }}
                        className={`${className} hover:-translate-y-0.5 hover:border-info/35 hover:bg-accent/20 hover:shadow-md`}
                      >
                        {content}
                      </Link>
                    ) : (
                      <div key={progress.id} className={className}>
                        {content}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* ASSESSMENT BREAKDOWN */}
            <section className="group relative overflow-hidden rounded-2xl border border-border bg-card/40 shadow-sm transition-all duration-200 hover:border-primary/25 hover:shadow-md">
              <div className="absolute inset-x-0 top-0 h-[2px] origin-left scale-x-50 bg-primary transition-transform duration-300 group-hover:scale-x-100" />

              <header className="flex flex-col justify-between gap-3 border-b border-border px-5 py-5 sm:flex-row sm:items-center">
                <div>
                  <h2 className="font-semibold">
                    Assessment breakdown
                  </h2>

                  <p className="mt-1 text-xs text-muted-foreground">
                    Word counts shown here are the latest
                    targets set by your administrator.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    setSelectedView(
                      "assessments",
                    )
                  }
                  className="w-fit rounded-full border border-border bg-background px-3 py-1.5 text-xs font-medium transition-all duration-200 hover:border-primary/40 hover:bg-accent"
                >
                  View breakdown
                </button>
              </header>

              {report.data.assignments
                .length === 0 ? (
                <div className="p-12 text-center text-sm text-muted-foreground">
                  No assessments were assigned in{" "}
                  {monthLabel(month)}.
                </div>
              ) : (
                <div className="space-y-3 p-3 sm:p-4">
                  {report.data.assignments.map(
                    (
                      assignment,
                    ) => (
                      <Link
                        key={
                          assignment.id
                        }
                        to="/writer/$token/assignment/$aid"
                        params={{
                          token,
                          aid: assignment.id,
                        }}
                        className="group/row flex flex-col gap-3 rounded-xl border border-border bg-background/60 px-4 py-4 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/35 hover:bg-accent/20 hover:shadow-md sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="min-w-0">
                          <div className="font-medium transition-colors group-hover/row:text-primary">
                            {
                              assignment.title
                            }
                          </div>

                          <div className="mt-1 text-xs text-muted-foreground">
                            {assignment.clientName ??
                              "Client"}
                            {" · "}
                            {
                              TYPE_LABELS[
                                assignment
                                  .assessmentType
                              ]
                            }
                            {" · "}
                            assigned{" "}
                            {new Date(
                              assignment.assignedAt,
                            ).toLocaleDateString()}
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-2">
                          <span className="font-semibold">
                            {assignment.wordCount.toLocaleString()}{" "}
                            words
                          </span>

                          <StatusBadge
                            status={
                              assignment.status
                            }
                          />

                          <ChevronRight className="size-4 text-muted-foreground transition-transform duration-200 group-hover/row:translate-x-0.5" />
                        </div>
                      </Link>
                    ),
                  )}
                </div>
              )}
            </section>

            {/* FILE BY FILE */}
            <section className="group relative overflow-hidden rounded-2xl border border-border bg-card/40 shadow-sm transition-all duration-200 hover:border-info/25 hover:shadow-md">
              <div className="absolute inset-x-0 top-0 h-[2px] origin-left scale-x-50 bg-info transition-transform duration-300 group-hover:scale-x-100" />

              <header className="border-b border-border px-5 py-5">
                <h2 className="font-semibold">
                  File-by-file word counts
                </h2>

                <p className="mt-1 text-xs text-muted-foreground">
                  Drafts and revisions remain visible, but
                  only the file marked official by an
                  administrator contributes to completed
                  words.
                </p>
              </header>

              {report.data.submissions
                .length === 0 ? (
                <div className="p-10 text-center text-sm text-muted-foreground">
                  No submissions were uploaded or verified
                  in {monthLabel(month)}.
                </div>
              ) : (
                <div className="space-y-3 p-3 sm:p-4">
                  {report.data.submissions.map(
                    (file) => (
                      <Link
                        key={
                          file.fileId
                        }
                        to="/writer/$token/assignment/$aid"
                        params={{
                          token,
                          aid: file.assignmentId,
                        }}
                        className="group/file flex flex-col gap-3 rounded-xl border border-border bg-background/60 px-4 py-4 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-info/35 hover:bg-accent/20 hover:shadow-md sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="min-w-0">
                          <div className="truncate font-medium">
                            {
                              file.fileName
                            }
                          </div>

                          <div className="mt-1 text-xs text-muted-foreground">
                            {
                              file.assignmentTitle
                            }
                            {" · "}

                            <span className="capitalize">
                              {
                                file.submissionType
                              }
                            </span>

                            {" · "}
                            uploaded{" "}
                            {new Date(
                              file.uploadedAt,
                            ).toLocaleDateString()}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 text-sm">
                          <span className="rounded-full border border-border bg-muted/30 px-2.5 py-1 text-xs">
                            Reported{" "}
                            {file.reportedWords.toLocaleString()}
                          </span>

                          {file.verifiedWords ==
                          null ? (
                            <span className="rounded-full border border-warning/30 bg-warning/10 px-2.5 py-1 text-xs font-medium">
                              Awaiting verification
                            </span>
                          ) : (
                            <span
                              className={cn(
                                "rounded-full border px-2.5 py-1 text-xs font-medium",

                                file.countsTowardCompletedTotal
                                  ? "border-success/30 bg-success/10 text-success"
                                  : "border-info/30 bg-info/10 text-info",
                              )}
                            >
                              Verified{" "}
                              {file.verifiedWords.toLocaleString()}

                              {file.countsTowardCompletedTotal
                                ? " · official"
                                : ""}
                            </span>
                          )}

                          <ChevronRight className="size-4 text-muted-foreground transition-transform duration-200 group-hover/file:translate-x-0.5" />
                        </div>
                      </Link>
                    ),
                  )}
                </div>
              )}
            </section>

            {/* CLICKABLE CARD POPUP */}
            <WriterWordCountDialog
              open={
                selectedView !== null
              }
              view={
                selectedView ??
                "total"
              }
              token={token}
              month={
                monthLabel(month)
              }
              report={report.data}
              onClose={() =>
                setSelectedView(
                  null,
                )
              }
            />
          </>
        )}
      </div>
    </WriterShell>
  );
}

function SummaryCard({
  label,
  description,
  value,
  icon: Icon,
  active,
  color,
  words = true,
  onClick,
}: {
  label: string;
  description: string;
  value: number;
  icon: typeof WholeWord;
  view: WriterWordCountView;
  active: boolean;
  color:
    | "primary"
    | "success"
    | "warning"
    | "info";
  words?: boolean;
  onClick: () => void;
}) {
  const styles = {
    primary: {
      border:
        "border-primary/25 hover:border-primary/55",
      background:
        "bg-primary/[0.025] hover:bg-primary/[0.055]",
      icon:
        "bg-primary/10 text-primary",
      line: "bg-primary",
    },

    success: {
      border:
        "border-success/25 hover:border-success/55",
      background:
        "bg-success/[0.02] hover:bg-success/[0.05]",
      icon:
        "bg-success/10 text-success",
      line: "bg-success",
    },

    warning: {
      border:
        "border-warning/30 hover:border-warning/60",
      background:
        "bg-warning/[0.025] hover:bg-warning/[0.06]",
      icon:
        "bg-warning/15 text-warning",
      line: "bg-warning",
    },

    info: {
      border:
        "border-info/25 hover:border-info/55",
      background:
        "bg-info/[0.02] hover:bg-info/[0.05]",
      icon:
        "bg-info/10 text-info",
      line: "bg-info",
    },
  }[color];

  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "group relative min-h-[145px] overflow-hidden rounded-2xl border p-5 text-left shadow-sm",
        "transition-all duration-200 ease-out",
        "hover:-translate-y-1 hover:shadow-lg",
        "active:translate-y-0 active:scale-[0.985]",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
        styles.border,
        styles.background,

        active &&
          "ring-2 ring-ring/30 ring-offset-2 ring-offset-background",
      )}
    >
      <div
        className={cn(
          "absolute inset-x-0 top-0 h-[2px] origin-left scale-x-0 transition-transform duration-300 group-hover:scale-x-100",
          styles.line,
          active &&
            "scale-x-100",
        )}
      />

      <div className="flex items-start justify-between gap-2">
        <div
          className={cn(
            "grid size-9 place-items-center rounded-xl transition-transform duration-200 group-hover:scale-110",
            styles.icon,
          )}
        >
          <Icon className="size-4" />
        </div>

        <span className="translate-x-1 text-[11px] text-muted-foreground opacity-0 transition-all duration-200 group-hover:translate-x-0 group-hover:opacity-100">
          View details
        </span>
      </div>

      <div className="mt-4 text-2xl font-semibold tracking-tight">
        {value.toLocaleString()}

        {words && (
          <span className="ml-1 text-sm font-normal text-muted-foreground">
            words
          </span>
        )}
      </div>

      <div className="mt-1 text-sm font-medium">
        {label}
      </div>

      <div className="mt-1 text-xs text-muted-foreground">
        {description}
      </div>
    </button>
  );
}
