import { useEffect, useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock3,
  FilePenLine,
  Files,
  Loader2,
  LockKeyhole,
  Save,
  ShieldCheck,
  WholeWord,
} from "lucide-react";
import { toast } from "sonner";

import { WriterShell } from "@/components/writers/writer-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatDateTime } from "@/lib/format";
import {
  getWriterPortalHome,
  getWriterReportedWordCounts,
  logoutWriterPortal,
  updateWriterReportedWordCount,
} from "@/lib/writerFun/writer-portal.functions";
import type { WriterReportedWordCountItem } from "@/lib/writerFun/writers.types";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/writer/$token/report-word-count")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Report Word Count — Writer Portal" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: ReportWordCountPage,
});

function currentMonth() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

function shiftMonth(month: string, amount: number) {
  const [year, monthNumber] = month.split("-").map(Number);
  const date = new Date(year, monthNumber - 1 + amount, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function monthLabel(month: string | null) {
  if (!month) return "All months";
  return new Intl.DateTimeFormat(undefined, {
    month: "long",
    year: "numeric",
  }).format(new Date(`${month}-01T12:00:00`));
}

function ReportWordCountPage() {
  const { token } = Route.useParams();
  const queryClient = useQueryClient();
  const homeFn = useServerFn(getWriterPortalHome);
  const reportFn = useServerFn(getWriterReportedWordCounts);
  const updateReportFn = useServerFn(updateWriterReportedWordCount);
  const logout = useServerFn(logoutWriterPortal);
  const [savingFileId, setSavingFileId] = useState<string | null>(null);
  const [month, setMonth] = useState<string | null>(currentMonth);

  const home = useQuery({
    queryKey: ["writer-portal", token],
    queryFn: () => homeFn({ data: { token } }),
    retry: false,
  });

  const report = useQuery({
    queryKey: ["writer-reported-word-counts", token],
    queryFn: () => reportFn({ data: { token } }),
    enabled: Boolean(home.data && !home.data.locked),
  });

  const filteredFiles = useMemo(() => {
    if (!report.data) return [];
    if (!month) return report.data.files;
    return report.data.files.filter((file) => file.uploadedAt.slice(0, 7) === month);
  }, [month, report.data]);

  const filteredSummary = useMemo(
    () => ({
      fileCount: filteredFiles.length,
      reportedWords: filteredFiles.reduce((sum, file) => sum + (file.reportedWords ?? 0), 0),
      verifiedWords: filteredFiles.reduce((sum, file) => sum + (file.verifiedWords ?? 0), 0),
      pendingCount: filteredFiles.filter(
        (file) => file.reportedWords != null && file.verifiedWords == null,
      ).length,
    }),
    [filteredFiles],
  );

  async function saveReportedWords(fileId: string, reportedWordCount: number) {
    setSavingFileId(fileId);
    try {
      await updateReportFn({
        data: {
          token,
          fileId,
          reportedWordCount,
        },
      });
      toast.success("Word count submitted for admin verification");
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ["writer-reported-word-counts", token],
        }),
        queryClient.invalidateQueries({
          queryKey: ["writer-word-count", token],
        }),
      ]);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to report word count");
      throw error;
    } finally {
      setSavingFileId(null);
    }
  }

  if (home.isLoading) {
    return (
      <div className="grid min-h-screen place-items-center">
        <Loader2 className="size-5 animate-spin text-muted-foreground" />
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
            Unlock your portal before reporting a word count.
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
        window.location.href = "/writer/" + token;
      }}
    >
      <div className="space-y-7">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-sm font-medium text-primary">{home.data.writer.writer_code}</p>
            <h1 className="mt-1 text-3xl font-semibold tracking-tight">Report Word Count</h1>
            <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
              Enter the words contained in each submitted file and follow its admin verification
              status.
            </p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="icon"
                disabled={!month}
                onClick={() => month && setMonth(shiftMonth(month, -1))}
                aria-label="Previous month"
              >
                <ChevronLeft className="size-4" />
              </Button>
              <Input
                type="month"
                value={month ?? ""}
                onChange={(event) => event.target.value && setMonth(event.target.value)}
                className="w-44"
                aria-label="Report month"
              />
              <Button
                variant="outline"
                size="icon"
                disabled={!month}
                onClick={() => month && setMonth(shiftMonth(month, 1))}
                aria-label="Next month"
              >
                <ChevronRight className="size-4" />
              </Button>
              <Button
                variant={month == null ? "default" : "outline"}
                onClick={() => setMonth(null)}
              >
                All months
              </Button>
            </div>
            <Button asChild variant="outline" className="rounded-full">
              <Link to="/writer/$token/word-count" params={{ token }}>
                <WholeWord className="size-4" />
                My Word Count
              </Link>
            </Button>
          </div>
        </div>

        {report.isError ? (
          <div className="rounded-2xl border border-destructive/25 bg-destructive/5 p-10 text-center text-sm text-destructive">
            Your submitted files could not be loaded.
          </div>
        ) : report.isLoading || !report.data ? (
          <div className="grid min-h-48 place-items-center">
            <Loader2 className="size-5 animate-spin text-muted-foreground" />
          </div>
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <SummaryCard
                label="Files reported"
                value={filteredSummary.fileCount}
                icon={Files}
                color="primary"
              />
              <SummaryCard
                label="Words reported"
                value={filteredSummary.reportedWords}
                icon={FilePenLine}
                color="info"
              />
              <SummaryCard
                label="Words verified"
                value={filteredSummary.verifiedWords}
                icon={ShieldCheck}
                color="success"
              />
              <SummaryCard
                label="Pending verification"
                value={filteredSummary.pendingCount}
                icon={Clock3}
                color="warning"
              />
            </div>

            <div className="rounded-2xl border border-info/25 bg-info/5 px-4 py-3 text-sm text-muted-foreground">
              Your reported count stays pending until an administrator checks it. Only
              admin-verified final submissions are included in <strong>My Word Count</strong>.
            </div>

            <section className="overflow-hidden rounded-2xl border border-border bg-card/40 shadow-sm">
              <header className="border-b border-border px-5 py-4">
                <h2 className="font-semibold">Submitted file reports</h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  {monthLabel(month)} · Verified entries are locked to preserve the admin-approved
                  record.
                </p>
              </header>

              {filteredFiles.length === 0 ? (
                <div className="grid min-h-56 place-items-center p-8 text-center">
                  <div>
                    <Files className="mx-auto size-8 text-muted-foreground" />
                    <h3 className="mt-3 font-medium">
                      No submitted files for {monthLabel(month).toLowerCase()}
                    </h3>
                    <p className="mt-1 max-w-md text-sm text-muted-foreground">
                      Upload a draft, revision, or final file from an assignment first.
                    </p>
                    <Button asChild variant="outline" className="mt-4">
                      <Link to="/writer/$token/assignments" params={{ token }}>
                        Open My Assignments
                      </Link>
                    </Button>
                  </div>
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-14 pl-5">No.</TableHead>
                      <TableHead>File</TableHead>
                      <TableHead>Assessment</TableHead>
                      <TableHead className="min-w-52">Your word count</TableHead>
                      <TableHead className="min-w-44">Verified by admin</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredFiles.map((file, index) => (
                      <ReportRow
                        key={file.fileId}
                        file={file}
                        number={index + 1}
                        saving={savingFileId === file.fileId}
                        onSave={saveReportedWords}
                      />
                    ))}
                  </TableBody>
                  <TableFooter>
                    <TableRow>
                      <TableCell colSpan={3} className="pl-5">
                        <div className="font-semibold">Total word count</div>
                        <div className="text-xs font-normal text-muted-foreground">
                          {monthLabel(month)} · {filteredSummary.fileCount} files
                        </div>
                      </TableCell>
                      <TableCell>
                        <span className="font-semibold">
                          {filteredSummary.reportedWords.toLocaleString()} words
                        </span>
                        <div className="text-xs font-normal text-muted-foreground">
                          Writer reported
                        </div>
                      </TableCell>
                      <TableCell>
                        <span className="font-semibold text-success">
                          {filteredSummary.verifiedWords.toLocaleString()} words
                        </span>
                        <div className="text-xs font-normal text-muted-foreground">
                          Admin verified
                        </div>
                      </TableCell>
                    </TableRow>
                  </TableFooter>
                </Table>
              )}
            </section>
          </>
        )}
      </div>
    </WriterShell>
  );
}

function ReportRow({
  file,
  number,
  saving,
  onSave,
}: {
  file: WriterReportedWordCountItem;
  number: number;
  saving: boolean;
  onSave: (fileId: string, words: number) => Promise<void>;
}) {
  const [words, setWords] = useState(file.reportedWords?.toString() ?? "");
  const parsedWords = Number(words);
  const valid = Number.isInteger(parsedWords) && parsedWords > 0 && parsedWords <= 10_000_000;
  const changed = valid && parsedWords !== file.reportedWords;

  useEffect(() => {
    setWords(file.reportedWords?.toString() ?? "");
  }, [file.reportedWords]);

  return (
    <TableRow>
      <TableCell className="pl-5 font-medium text-muted-foreground">{number}</TableCell>
      <TableCell>
        <div className="max-w-56 truncate font-medium" title={file.fileName}>
          {file.fileName}
        </div>
        <div className="mt-1 text-xs capitalize text-muted-foreground">
          {file.submissionType} · {formatDateTime(file.uploadedAt)}
        </div>
      </TableCell>
      <TableCell>
        <Link
          to="/writer/$token/assignment/$aid"
          params={{ token: Route.useParams().token, aid: file.assignmentId }}
          className="font-medium hover:underline"
        >
          {file.assignmentTitle}
        </Link>
        {file.clientName && (
          <div className="mt-1 text-xs text-muted-foreground">{file.clientName}</div>
        )}
      </TableCell>
      <TableCell>
        <div className="flex items-center gap-2">
          <Input
            type="number"
            min={1}
            max={10_000_000}
            step={1}
            value={words}
            disabled={!file.canEdit || saving}
            onChange={(event) => setWords(event.target.value)}
            aria-label={"Reported words for " + file.fileName}
            className="w-32"
          />
          {file.canEdit && (
            <Button
              size="sm"
              disabled={!changed || saving}
              onClick={() => onSave(file.fileId, parsedWords)}
            >
              {saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
              {file.reportedWords == null ? "Report" : "Update"}
            </Button>
          )}
        </div>
        {!file.canEdit && file.verifiedWords == null && (
          <p className="mt-1 text-xs text-muted-foreground">Read only</p>
        )}
      </TableCell>
      <TableCell>
        {file.verifiedWords != null ? (
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-success/30 bg-success/10 px-2.5 py-1 text-xs font-medium text-success">
              <CheckCircle2 className="size-3.5" />
              {file.verifiedWords.toLocaleString()} words
            </span>
            {file.verifiedAt && (
              <div className="mt-1.5 text-xs text-muted-foreground">
                {formatDateTime(file.verifiedAt)}
                {file.countsTowardCompletedTotal ? " · Official total" : ""}
              </div>
            )}
          </div>
        ) : file.reportedWords != null ? (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-warning/30 bg-warning/10 px-2.5 py-1 text-xs font-medium">
            <Clock3 className="size-3.5 text-warning" />
            Pending verification
          </span>
        ) : (
          <span className="text-sm text-muted-foreground">Not reported</span>
        )}
      </TableCell>
    </TableRow>
  );
}

function SummaryCard({
  label,
  value,
  icon: Icon,
  color,
}: {
  label: string;
  value: number;
  icon: typeof Files;
  color: "primary" | "info" | "success" | "warning";
}) {
  const styles = {
    primary: "border-primary/25 bg-primary/[0.025] text-primary",
    info: "border-info/25 bg-info/[0.025] text-info",
    success: "border-success/25 bg-success/[0.025] text-success",
    warning: "border-warning/30 bg-warning/[0.025] text-warning",
  }[color];

  return (
    <div className={cn("rounded-2xl border p-5 shadow-sm", styles)}>
      <div className="flex items-center gap-2 text-xs font-medium">
        <Icon className="size-4" />
        {label}
      </div>
      <div className="mt-3 text-2xl font-semibold text-foreground">{value.toLocaleString()}</div>
    </div>
  );
}
