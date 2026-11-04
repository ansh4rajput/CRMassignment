import { useEffect, useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ChevronLeft, ChevronRight, Edit3, Loader2, Trophy, WholeWord } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { StatusBadge } from "@/components/status-badge";
import { getAdminWordCountReport, updateAssignmentWordCount } from "@/lib/word-count.functions";
import type {
  AssessmentType,
  WordCountAssignmentItem,
  WriterWordCountSummary,
} from "@/lib/writerFun/writers.types";

export const Route = createFileRoute("/_authenticated/word-count")({
  head: () => ({ meta: [{ title: "Writer Word Count — Assignment CRM" }] }),
  component: WordCountPage,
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

function words(value: number) {
  return `${value.toLocaleString()} words`;
}

function WordCountPage() {
  const [month, setMonth] = useState(currentMonth);
  const [metric, setMetric] = useState<"completed" | "assigned" | "monthly">("completed");
  const [type, setType] = useState<AssessmentType | "all">("all");
  const [selectedWriterId, setSelectedWriterId] = useState<string | null>(null);
  const [editing, setEditing] = useState<WordCountAssignmentItem | null>(null);
  const reportFn = useServerFn(getAdminWordCountReport);
  const report = useQuery({
    queryKey: ["word-count-report", month],
    queryFn: () => reportFn({ data: { month } }),
    refetchOnWindowFocus: "always",
  });

  const ranked = useMemo(() => {
    const summaries = (report.data?.writers ?? []).map((writer) =>
      type === "all" ? writer : filterWriter(writer, type),
    );
    return summaries.sort((a, b) => {
      const aValue =
        metric === "completed"
          ? a.completedWords
          : metric === "monthly"
            ? a.monthlyTrackedWords
            : a.assignedWords;
      const bValue =
        metric === "completed"
          ? b.completedWords
          : metric === "monthly"
            ? b.monthlyTrackedWords
            : b.assignedWords;
      return bValue - aValue || a.writerName.localeCompare(b.writerName);
    });
  }, [metric, report.data?.writers, type]);

  const selectedWriter = ranked.find((writer) => writer.writerId === selectedWriterId) ?? null;
  const totals = ranked.reduce(
    (result, writer) => ({
      words: result.words + writer.assignedWords,
      completed: result.completed + writer.completedWords,
      monthly: result.monthly + writer.monthlyTrackedWords,
      assessments: result.assessments + writer.assessmentCount,
    }),
    { words: 0, completed: 0, monthly: 0, assessments: 0 },
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-sm font-medium text-primary">Monthly reporting</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight md:text-3xl">
            Writer Word Count
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Compare monthly workload, completed words, and assessment types.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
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

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <SummaryCard label={`${monthLabel(month)} assigned`} value={words(totals.words)} />
        <SummaryCard label="Completed words" value={words(totals.completed)} />
        <SummaryCard label="Monthly work recorded" value={words(totals.monthly)} />
        <SummaryCard label="Assessments" value={totals.assessments.toLocaleString()} />
      </div>

      <section className="card-soft overflow-hidden">
        <header className="flex flex-col gap-3 border-b border-border p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <Trophy className="size-4 text-primary" />
            <div>
              <h2 className="text-sm font-semibold">Monthly writer ranking</h2>
              <p className="text-xs text-muted-foreground">
                Ranking is based on the selected metric.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Select value={metric} onValueChange={(value) => setMetric(value as typeof metric)}>
              <SelectTrigger className="w-40 rounded-xl">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="completed">Completed words</SelectItem>
                <SelectItem value="assigned">Assigned words</SelectItem>
                <SelectItem value="monthly">Monthly progress</SelectItem>
              </SelectContent>
            </Select>
            <Select value={type} onValueChange={(value) => setType(value as typeof type)}>
              <SelectTrigger className="w-40 rounded-xl">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All types</SelectItem>
                {Object.entries(TYPE_LABELS).map(([value, label]) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </header>

        {report.isError ? (
          <div className="p-12 text-center text-sm text-destructive">
            The monthly word-count report could not be loaded.
          </div>
        ) : report.isLoading ? (
          <div className="grid min-h-48 place-items-center">
            <Loader2 className="size-5 animate-spin text-muted-foreground" />
          </div>
        ) : ranked.length === 0 ? (
          <div className="p-12 text-center text-sm text-muted-foreground">
            No writer word counts were recorded for {monthLabel(month)}.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[950px] text-left text-sm">
              <thead className="bg-muted/40 text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-3">Rank</th>
                  <th className="px-4 py-3">Writer</th>
                  <th className="px-4 py-3 text-right">Completed</th>
                  <th className="px-4 py-3 text-right">Assigned</th>
                  <th className="px-4 py-3 text-right">Monthly progress</th>
                  <th className="px-4 py-3 text-right">Assessments</th>
                  <th className="px-4 py-3">Work breakdown</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {ranked.map((writer, index) => (
                  <tr key={writer.writerId} className="hover:bg-muted/30">
                    <td className="px-4 py-3 font-semibold">
                      {index < 3 ? ["🥇", "🥈", "🥉"][index] : `#${index + 1}`}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium">{writer.writerName}</div>
                      <div className="text-xs text-muted-foreground">{writer.writerCode}</div>
                    </td>
                    <td className="px-4 py-3 text-right font-medium">
                      {writer.completedWords.toLocaleString()}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {writer.assignedWords.toLocaleString()}
                    </td>
                    <td className="px-4 py-3 text-right font-medium">
                      {writer.monthlyTrackedWords.toLocaleString()}
                    </td>
                    <td className="px-4 py-3 text-right">{writer.assessmentCount}</td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">
                      {breakdownText(writer)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          setSelectedWriterId(
                            selectedWriterId === writer.writerId ? null : writer.writerId,
                          )
                        }
                      >
                        {selectedWriterId === writer.writerId ? "Hide" : "View details"}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {selectedWriter && (
        <section className="card-soft overflow-hidden">
          <header className="border-b border-border px-5 py-4">
            <h2 className="font-semibold">
              {selectedWriter.writerName} · {monthLabel(month)}
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Current allocations count toward totals; reassigned rows show only the previous
              Writer&apos;s recorded contribution.
            </p>
          </header>
          <div className="divide-y divide-border">
            {selectedWriter.assignments.length === 0 ? (
              <div className="px-5 py-4 text-sm text-muted-foreground">
                No new assignment allocation was recorded for this month.
              </div>
            ) : null}
            {selectedWriter.assignments.map((assignment) => (
              <div
                key={`${assignment.id}-${assignment.assignedAt}`}
                className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <Link
                    to="/assignments/$id"
                    params={{ id: assignment.id }}
                    className="font-medium hover:text-primary"
                  >
                    {assignment.title}
                  </Link>
                  <div className="mt-1 text-xs text-muted-foreground">
                    {assignment.clientName ?? "Client"} · {TYPE_LABELS[assignment.assessmentType]} ·{" "}
                    assigned {new Date(assignment.assignedAt).toLocaleDateString()}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-semibold">{words(assignment.wordCount)}</span>
                  {assignment.status === "reassigned" ? (
                    <span className="rounded-full bg-muted px-2.5 py-1 text-xs text-muted-foreground">
                      Reassigned
                    </span>
                  ) : (
                    <StatusBadge status={assignment.status} />
                  )}
                  {assignment.isCurrent && (
                    <Button variant="ghost" size="icon" onClick={() => setEditing(assignment)}>
                      <Edit3 className="size-4" />
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
          <div className="border-t border-border">
            <div className="bg-muted/20 px-5 py-3">
              <h3 className="text-sm font-semibold">Monthly progress recorded</h3>
              <p className="mt-1 text-xs text-muted-foreground">
                Every section is listed separately; totals include all entries for the month.
              </p>
            </div>
            {selectedWriter.monthlyProgress.length === 0 ? (
              <div className="px-5 py-4 text-sm text-muted-foreground">
                No monthly progress was recorded.
              </div>
            ) : (
              <div className="divide-y divide-border">
                {selectedWriter.monthlyProgress.map((progress) => (
                  <div
                    key={progress.id}
                    className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <Link
                        to="/assignments/$id"
                        params={{ id: progress.assignmentId }}
                        className="font-medium hover:text-primary"
                      >
                        {progress.assignmentTitle}
                      </Link>
                      <div className="mt-1 text-xs text-muted-foreground">
                        {progress.section} · {TYPE_LABELS[progress.assessmentType]}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold">{words(progress.words)}</span>
                      <span className="rounded-full bg-muted px-2.5 py-1 text-xs capitalize text-muted-foreground">
                        {progress.status}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      <EditWordCountDialog
        item={editing}
        onClose={() => setEditing(null)}
        onSaved={() => void report.refetch()}
      />
    </div>
  );
}

function filterWriter(writer: WriterWordCountSummary, type: AssessmentType) {
  const assignments = writer.assignments.filter(
    (item) => item.isCurrent && item.status !== "cancelled" && item.assessmentType === type,
  );
  const monthlyProgress = writer.monthlyProgress.filter(
    (progress) => progress.assessmentType === type,
  );
  const assessmentIds = new Set([
    ...assignments.map((assignment) => assignment.id),
    ...monthlyProgress.map((progress) => progress.assignmentId),
  ]);
  return {
    ...writer,
    assignedWords: assignments.reduce((sum, item) => sum + item.wordCount, 0),
    completedWords: writer.completedWordsByType[type],
    monthlyTrackedWords: monthlyProgress.reduce((sum, progress) => sum + progress.words, 0),
    assessmentCount: assessmentIds.size,
    completedCount: assignments.filter((item) => item.status === "completed").length,
    breakdown: {
      dissertation: type === "dissertation" ? assessmentIds.size : 0,
      ppt: type === "ppt" ? assessmentIds.size : 0,
      poster: type === "poster" ? assessmentIds.size : 0,
      other: type === "other" ? assessmentIds.size : 0,
    },
    assignments,
    monthlyProgress,
  };
}

function breakdownText(writer: WriterWordCountSummary) {
  const parts = (Object.keys(TYPE_LABELS) as AssessmentType[])
    .filter((type) => writer.breakdown[type] > 0)
    .map((type) => `${writer.breakdown[type]} ${TYPE_LABELS[type]}`);
  return parts.length ? parts.join(" · ") : "—";
}

function SummaryCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="card-soft p-5">
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <WholeWord className="size-4" /> {label}
      </div>
      <div className="mt-2 text-2xl font-semibold">{value}</div>
    </div>
  );
}

function EditWordCountDialog({
  item,
  onClose,
  onSaved,
}: {
  item: WordCountAssignmentItem | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [wordCount, setWordCount] = useState("");
  const [assessmentType, setAssessmentType] = useState<AssessmentType>("other");
  const [saving, setSaving] = useState(false);
  const queryClient = useQueryClient();
  const update = useServerFn(updateAssignmentWordCount);

  useEffect(() => {
    if (!item) return;
    setWordCount(item.wordCount.toString());
    setAssessmentType(item.assessmentType);
  }, [item]);

  function openChanged(open: boolean) {
    if (!open) onClose();
  }

  return (
    <Dialog open={Boolean(item)} onOpenChange={openChanged}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit word count</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="edit-word-count">Word count</Label>
            <Input
              id="edit-word-count"
              type="number"
              min={1}
              step={1}
              value={wordCount}
              onChange={(event) => setWordCount(event.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label>Assessment type</Label>
            <Select
              value={assessmentType}
              onValueChange={(value) => setAssessmentType(value as AssessmentType)}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(TYPE_LABELS).map(([value, label]) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button
            className="w-full"
            disabled={saving}
            onClick={async () => {
              const parsed = Number(wordCount);
              if (!item || !Number.isInteger(parsed) || parsed <= 0) {
                toast.error("Enter a valid word count");
                return;
              }
              setSaving(true);
              try {
                await update({
                  data: { assignmentId: item.id, wordCount: parsed, assessmentType },
                });
                toast.success("Word count updated");
                await queryClient.invalidateQueries({ queryKey: ["assignment", item.id] });
                onSaved();
                onClose();
              } catch (error) {
                toast.error(error instanceof Error ? error.message : "Unable to update word count");
              } finally {
                setSaving(false);
              }
            }}
          >
            {saving && <Loader2 className="mr-2 size-4 animate-spin" />} Save changes
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
