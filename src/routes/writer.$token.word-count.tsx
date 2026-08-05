import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ChevronLeft, ChevronRight, Loader2, LockKeyhole, WholeWord } from "lucide-react";
import { toast } from "sonner";
import { WriterShell } from "@/components/writers/writer-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { StatusBadge } from "@/components/status-badge";
import {
  getWriterPortalHome,
  getWriterWordCountReport,
  logoutWriterPortal,
} from "@/lib/writerFun/writer-portal.functions";
import type { AssessmentType } from "@/lib/writerFun/writers.types";

export const Route = createFileRoute("/writer/$token/word-count")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "My Word Count — Writer Portal" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: WriterWordCountPage,
});

const TYPE_LABELS: Record<AssessmentType, string> = {
  dissertation: "Dissertation",
  ppt: "PPT",
  poster: "Poster",
  other: "Other",
};

function currentMonth() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

function shiftMonth(month: string, amount: number) {
  const [year, monthNumber] = month.split("-").map(Number);
  const date = new Date(year, monthNumber - 1 + amount, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function monthLabel(month: string) {
  return new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" }).format(
    new Date(`${month}-01T12:00:00`),
  );
}

function WriterWordCountPage() {
  const { token } = Route.useParams();
  const [month, setMonth] = useState(currentMonth);
  const homeFn = useServerFn(getWriterPortalHome);
  const reportFn = useServerFn(getWriterWordCountReport);
  const logout = useServerFn(logoutWriterPortal);
  const home = useQuery({
    queryKey: ["writer-portal", token],
    queryFn: () => homeFn({ data: { token } }),
    retry: false,
  });
  const report = useQuery({
    queryKey: ["writer-word-count", token, month],
    queryFn: () => reportFn({ data: { token, month } }),
    enabled: Boolean(home.data && !home.data.locked),
  });

  if (home.isLoading) {
    return (
      <div className="grid min-h-screen place-items-center">
        <Loader2 className="size-6 animate-spin text-muted-foreground" />
      </div>
    );
  }
  if (home.error || !home.data) {
    return (
      <div className="grid min-h-screen place-items-center px-4">
        <div className="card-soft max-w-md p-8 text-center">
          <LockKeyhole className="mx-auto size-6 text-destructive" />
          <h1 className="mt-4 text-xl font-semibold">Writer link unavailable</h1>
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
          <h1 className="mt-4 text-xl font-semibold">Writer portal is locked</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Unlock your portal before viewing your monthly word count.
          </p>
          <Button asChild className="mt-5 rounded-full">
            <Link to="/writer/$token" params={{ token }}>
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
      writerName={home.data.writer.name}
      writerCode={home.data.writer.writer_code}
      onLock={async () => {
        await logout();
        toast.success("Writer portal locked");
        window.location.href = `/writer/${token}`;
      }}
    >
      <div className="space-y-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-sm font-medium text-primary">{home.data.writer.writer_code}</p>
            <h1 className="mt-1 text-3xl font-semibold tracking-tight">My Word Count</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Your monthly assigned and completed word-count summary.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="icon" onClick={() => setMonth(shiftMonth(month, -1))}>
              <ChevronLeft className="size-4" />
            </Button>
            <Input
              type="month"
              value={month}
              onChange={(event) => event.target.value && setMonth(event.target.value)}
              className="w-44 rounded-xl"
              aria-label="Reporting month"
            />
            <Button variant="outline" size="icon" onClick={() => setMonth(shiftMonth(month, 1))}>
              <ChevronRight className="size-4" />
            </Button>
          </div>
        </div>

        {report.isError ? (
          <div className="card-soft p-10 text-center text-sm text-destructive">
            Your word-count report could not be loaded.
          </div>
        ) : report.isLoading || !report.data ? (
          <div className="grid min-h-48 place-items-center">
            <Loader2 className="size-5 animate-spin text-muted-foreground" />
          </div>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Summary label={`${monthLabel(month)} total`} value={report.data.assignedWords} />
              <Summary label="Completed words" value={report.data.completedWords} />
              <Summary label="In progress" value={report.data.inProgressWords} />
              <Summary label="Assessments" value={report.data.assessmentCount} words={false} />
            </div>

            <section className="card-soft overflow-hidden">
              <header className="border-b border-border px-5 py-4">
                <h2 className="font-semibold">Assessment breakdown</h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  Word counts shown here are the latest targets set by your administrator.
                </p>
              </header>
              {report.data.assignments.length === 0 ? (
                <div className="p-12 text-center text-sm text-muted-foreground">
                  No assessments were assigned in {monthLabel(month)}.
                </div>
              ) : (
                <div className="divide-y divide-border">
                  {report.data.assignments.map((assignment) => (
                    <Link
                      key={assignment.id}
                      to="/writer/$token/assignment/$aid"
                      params={{ token, aid: assignment.id }}
                      className="flex flex-col gap-3 px-5 py-4 hover:bg-muted/30 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div>
                        <div className="font-medium">{assignment.title}</div>
                        <div className="mt-1 text-xs text-muted-foreground">
                          {assignment.clientName ?? "Client"} ·{" "}
                          {TYPE_LABELS[assignment.assessmentType]} · assigned{" "}
                          {new Date(assignment.assignedAt).toLocaleDateString()}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold">
                          {assignment.wordCount.toLocaleString()} words
                        </span>
                        <StatusBadge status={assignment.status} />
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </section>

            <section className="card-soft overflow-hidden">
              <header className="border-b border-border px-5 py-4">
                <h2 className="font-semibold">File-by-file word counts</h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  Drafts and revisions remain visible, but only the file marked official by an
                  administrator contributes to completed words.
                </p>
              </header>
              {report.data.submissions.length === 0 ? (
                <div className="p-10 text-center text-sm text-muted-foreground">
                  No submissions were uploaded or verified in {monthLabel(month)}.
                </div>
              ) : (
                <div className="divide-y divide-border">
                  {report.data.submissions.map((file) => (
                    <Link
                      key={file.fileId}
                      to="/writer/$token/assignment/$aid"
                      params={{ token, aid: file.assignmentId }}
                      className="flex flex-col gap-3 px-5 py-4 hover:bg-muted/30 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0">
                        <div className="truncate font-medium">{file.fileName}</div>
                        <div className="mt-1 text-xs text-muted-foreground">
                          {file.assignmentTitle} ·{" "}
                          <span className="capitalize">{file.submissionType}</span>
                          {" · "}uploaded {new Date(file.uploadedAt).toLocaleDateString()}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-sm">
                        <span>Reported {file.reportedWords.toLocaleString()}</span>
                        {file.verifiedWords == null ? (
                          <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs text-amber-800">
                            Awaiting verification
                          </span>
                        ) : (
                          <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-xs text-emerald-800">
                            Verified {file.verifiedWords.toLocaleString()}
                            {file.countsTowardCompletedTotal ? " · official" : ""}
                          </span>
                        )}
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </WriterShell>
  );
}

function Summary({
  label,
  value,
  words = true,
}: {
  label: string;
  value: number;
  words?: boolean;
}) {
  return (
    <div className="card-soft p-5">
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <WholeWord className="size-4" /> {label}
      </div>
      <div className="mt-2 text-2xl font-semibold">
        {value.toLocaleString()}
        {words && <span className="ml-1 text-sm font-normal text-muted-foreground">words</span>}
      </div>
    </div>
  );
}
