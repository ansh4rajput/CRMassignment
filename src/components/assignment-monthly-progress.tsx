import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CalendarRange, Loader2, Pencil, Plus, UserRound } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  createAssignmentMonthlyProgress,
  getAssignmentMonthlyProgress,
  updateAssignmentMonthlyProgress,
  type AssignmentMonthlyProgressItem,
  type AssignmentMonthlyProgressResponse,
  type AssignmentProgressStatus,
} from "@/lib/assignment-monthly-progress.functions";
import { cn } from "@/lib/utils";

const STATUS_OPTIONS: Array<{ value: AssignmentProgressStatus; label: string }> = [
  { value: "planned", label: "Planned" },
  { value: "ongoing", label: "Ongoing" },
  { value: "completed", label: "Completed" },
  { value: "delayed", label: "Delayed" },
];

const STATUS_STYLES: Record<AssignmentProgressStatus, string> = {
  planned: "border-sky-500/25 bg-sky-500/10 text-sky-700 dark:text-sky-300",
  ongoing: "border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-300",
  completed: "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  delayed: "border-red-500/25 bg-red-500/10 text-red-700 dark:text-red-300",
};

function currentMonth() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

function formatMonth(month: string) {
  return new Date(`${month}-01T00:00:00`).toLocaleDateString(undefined, {
    month: "long",
    year: "numeric",
  });
}

function statusLabel(status: AssignmentProgressStatus) {
  return STATUS_OPTIONS.find((option) => option.value === status)?.label ?? status;
}

function SummaryValue({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-border bg-muted/20 px-4 py-3">
      <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
        {label}
      </div>
      <div className="mt-1 text-lg font-semibold tabular-nums">{value}</div>
    </div>
  );
}

function MonthlyProgressRow({
  item,
  onEdit,
}: {
  item: AssignmentMonthlyProgressItem;
  onEdit: (item: AssignmentMonthlyProgressItem) => void;
}) {
  return (
    <div className="grid gap-3 px-4 py-4 md:grid-cols-[9rem_minmax(0,1fr)_auto] md:items-center">
      <div>
        <div className="font-semibold">{formatMonth(item.month)}</div>
        <div className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
          <UserRound className="size-3.5" />
          <span className="truncate">
            {item.writerCode} · {item.writerName}
          </span>
        </div>
      </div>

      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <div className="font-medium">{item.sectionTitle}</div>
          <Badge variant="outline" className={cn("rounded-full", STATUS_STYLES[item.status])}>
            {statusLabel(item.status)}
          </Badge>
        </div>
        {item.notes ? (
          <p className="mt-1 line-clamp-2 text-xs leading-5 text-muted-foreground">{item.notes}</p>
        ) : null}
      </div>

      <div className="flex items-center justify-between gap-3 md:justify-end">
        <div className="text-right">
          <div className="font-semibold tabular-nums">
            {item.wordsCompleted.toLocaleString()} words
          </div>
          <div className="text-[11px] text-muted-foreground">completed this update</div>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={() => onEdit(item)}
          aria-label={`Edit ${item.sectionTitle} progress`}
        >
          <Pencil className="size-4" />
        </Button>
      </div>
    </div>
  );
}

export function AssignmentMonthlyProgress({ assignmentId }: { assignmentId: string }) {
  const loadProgress = useServerFn(getAssignmentMonthlyProgress);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<AssignmentMonthlyProgressItem | null>(null);

  const progress = useQuery({
    queryKey: ["assignment-monthly-progress", assignmentId],
    queryFn: () => loadProgress({ data: { assignmentId } }),
  });

  function addProgress() {
    setEditing(null);
    setDialogOpen(true);
  }

  function editProgress(item: AssignmentMonthlyProgressItem) {
    setEditing(item);
    setDialogOpen(true);
  }

  if (progress.isLoading) {
    return (
      <div className="card-soft grid min-h-40 place-items-center p-5">
        <Loader2 className="size-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (progress.isError || !progress.data) {
    return (
      <div className="card-soft p-5 text-sm text-destructive">
        Monthly progress could not be loaded. Apply the latest database migration and try again.
      </div>
    );
  }

  const data = progress.data;

  return (
    <>
      <div className="card-soft overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-border p-5 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <CalendarRange className="size-4 text-primary" />
              <h2 className="text-sm font-semibold">Monthly assignment progress</h2>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              Add each month as the assignment progresses. Every update stays with the Writer who
              completed it.
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            className="shrink-0 rounded-full"
            onClick={addProgress}
            disabled={data.writers.length === 0}
          >
            <Plus className="size-4" />
            Add monthly progress
          </Button>
        </div>

        <div className="space-y-4 p-5">
          <div className="grid gap-3 sm:grid-cols-3">
            <SummaryValue
              label="Assignment target"
              value={
                data.targetWords == null ? "Not set" : `${data.targetWords.toLocaleString()} words`
              }
            />
            <SummaryValue
              label="Tracked progress"
              value={`${data.totalTrackedWords.toLocaleString()} words`}
            />
            <SummaryValue
              label="Remaining"
              value={
                data.remainingWords == null
                  ? "Set a target first"
                  : `${data.remainingWords.toLocaleString()} words`
              }
            />
          </div>

          {data.progressPercentage != null ? (
            <div>
              <div className="mb-2 flex items-center justify-between gap-3 text-xs">
                <span className="text-muted-foreground">Overall tracked progress</span>
                <span className="font-semibold tabular-nums">
                  {Math.round(data.progressPercentage)}%
                </span>
              </div>
              <Progress value={data.progressPercentage} className="h-2" />
            </div>
          ) : null}
        </div>

        {data.items.length ? (
          <div className="divide-y divide-border border-t border-border">
            {data.items.map((item) => (
              <MonthlyProgressRow key={item.id} item={item} onEdit={editProgress} />
            ))}
          </div>
        ) : (
          <div className="border-t border-border px-5 py-10 text-center text-sm text-muted-foreground">
            {data.writers.length
              ? "No monthly progress has been added yet."
              : "Assign a Writer before adding monthly progress."}
          </div>
        )}
      </div>

      <MonthlyProgressDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        assignmentId={assignmentId}
        data={data}
        item={editing}
      />
    </>
  );
}

function MonthlyProgressDialog({
  open,
  onOpenChange,
  assignmentId,
  data,
  item,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  assignmentId: string;
  data: AssignmentMonthlyProgressResponse;
  item: AssignmentMonthlyProgressItem | null;
}) {
  const queryClient = useQueryClient();
  const createProgress = useServerFn(createAssignmentMonthlyProgress);
  const updateProgress = useServerFn(updateAssignmentMonthlyProgress);
  const defaultWriterId = useMemo(
    () => data.writers.find((writer) => writer.isCurrent)?.id ?? data.writers[0]?.id ?? "",
    [data.writers],
  );
  const [month, setMonth] = useState(currentMonth());
  const [writerId, setWriterId] = useState(defaultWriterId);
  const [sectionTitle, setSectionTitle] = useState("");
  const [wordsCompleted, setWordsCompleted] = useState("0");
  const [status, setStatus] = useState<AssignmentProgressStatus>("ongoing");
  const [notes, setNotes] = useState("");

  useEffect(() => {
    if (!open) return;
    setMonth(item?.month ?? currentMonth());
    setWriterId(item?.writerId ?? defaultWriterId);
    setSectionTitle(item?.sectionTitle ?? "");
    setWordsCompleted(String(item?.wordsCompleted ?? 0));
    setStatus(item?.status ?? "ongoing");
    setNotes(item?.notes ?? "");
  }, [defaultWriterId, item, open]);

  const mutation = useMutation({
    mutationFn: async () => {
      const parsedWords = Number(wordsCompleted);
      if (!writerId) throw new Error("Select a Writer");
      if (!sectionTitle.trim()) throw new Error("Enter the chapter or section worked on");
      if (!Number.isInteger(parsedWords) || parsedWords < 0) {
        throw new Error("Words completed must be a whole number of 0 or more");
      }

      const input = {
        assignmentId,
        writerId,
        month,
        sectionTitle: sectionTitle.trim(),
        wordsCompleted: parsedWords,
        status,
        notes: notes.trim() || null,
      };

      if (item) {
        await updateProgress({ data: { ...input, progressId: item.id } });
      } else {
        await createProgress({ data: input });
      }
    },
    onSuccess: async () => {
      toast.success(item ? "Monthly progress updated" : "Monthly progress added");
      onOpenChange(false);
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ["assignment-monthly-progress", assignmentId],
        }),
        queryClient.invalidateQueries({ queryKey: ["assignment-timeline", assignmentId] }),
        queryClient.invalidateQueries({ queryKey: ["word-count-report"] }),
        queryClient.invalidateQueries({ queryKey: ["writer-word-count"] }),
        queryClient.invalidateQueries({
          queryKey: ["admin-dashboard", "word-count-ranking"],
        }),
      ]);
    },
    onError: (error) => {
      toast.error(error instanceof Error ? error.message : "Unable to save monthly progress");
    },
  });

  return (
    <Dialog open={open} onOpenChange={(next) => !mutation.isPending && onOpenChange(next)}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{item ? "Edit monthly progress" : "Add monthly progress"}</DialogTitle>
          <DialogDescription>
            Record the chapter, actual words completed and the Writer responsible for this month.
            This does not overwrite the separate Edit contribution value.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 py-2 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="progress-month">Month</Label>
            <Input
              id="progress-month"
              type="month"
              value={month}
              onChange={(event) => setMonth(event.target.value)}
              className="h-11 rounded-xl"
            />
          </div>

          <div className="space-y-2">
            <Label>Writer responsible</Label>
            <Select value={writerId || undefined} onValueChange={setWriterId}>
              <SelectTrigger className="h-11 rounded-xl">
                <SelectValue placeholder="Select a Writer" />
              </SelectTrigger>
              <SelectContent>
                {data.writers.map((writer) => (
                  <SelectItem key={writer.id} value={writer.id}>
                    {writer.writerCode} · {writer.name}
                    {writer.isCurrent ? " (Current)" : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="progress-section">Chapter or section</Label>
            <Input
              id="progress-section"
              value={sectionTitle}
              maxLength={200}
              onChange={(event) => setSectionTitle(event.target.value)}
              placeholder="e.g. Introduction and Literature Review"
              className="h-11 rounded-xl"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="progress-words">Words completed this update</Label>
            <Input
              id="progress-words"
              type="number"
              min={0}
              step={1}
              value={wordsCompleted}
              onChange={(event) => setWordsCompleted(event.target.value)}
              className="h-11 rounded-xl"
            />
          </div>

          <div className="space-y-2">
            <Label>Status</Label>
            <Select value={status} onValueChange={(value) => setStatus(value as typeof status)}>
              <SelectTrigger className="h-11 rounded-xl">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {STATUS_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="progress-notes">Progress notes (optional)</Label>
            <Textarea
              id="progress-notes"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              rows={5}
              maxLength={4000}
              placeholder="Add details about completed work, feedback or what comes next."
              className="rounded-xl"
            />
            <div className="text-right text-[11px] text-muted-foreground">{notes.length}/4000</div>
          </div>
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={mutation.isPending}
          >
            Cancel
          </Button>
          <Button type="button" onClick={() => mutation.mutate()} disabled={mutation.isPending}>
            {mutation.isPending ? <Loader2 className="size-4 animate-spin" /> : null}
            {item ? "Save progress" : "Add progress"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
