import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CalendarClock, Loader2, Pencil, UserRound } from "lucide-react";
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
import { Textarea } from "@/components/ui/textarea";
import {
  getAssignmentWriterContributionHistory,
  updateWriterContribution,
  type WriterContributionHistoryItem,
} from "@/lib/writerFun/writer-contributions.functions";

function formatHistoryDate(value: string) {
  return new Date(value).toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function WriterContributionCard({
  item,
  onEdit,
}: {
  item: WriterContributionHistoryItem;
  onEdit: (item: WriterContributionHistoryItem) => void;
}) {
  return (
    <div className="flex min-w-0 flex-col rounded-xl border border-border bg-background p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="truncate text-sm font-semibold">{item.writerName}</div>
          <div className="mt-0.5 truncate text-xs text-muted-foreground">
            {item.writerCode}
          </div>
        </div>

        <Badge
          variant="outline"
          className={
            item.isCurrent
              ? "shrink-0 border-primary/25 bg-primary/10 text-primary"
              : "shrink-0"
          }
        >
          {item.isCurrent ? "Current Writer" : "Previous Writer"}
        </Badge>
      </div>

      <div className="mt-5">
        <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
          Contribution
        </div>

        <div className="mt-1 text-lg font-semibold">
          {item.contributedWordCount == null
            ? "Not added"
            : `${item.contributedWordCount.toLocaleString()} words`}
        </div>

        {item.contributionNote && (
          <p className="mt-2 line-clamp-3 text-xs leading-5 text-muted-foreground">
            {item.contributionNote}
          </p>
        )}
      </div>

      <div className="mt-5">
        <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
          <CalendarClock className="size-3.5" />
          {item.isCurrent ? "Working since" : "Worked"}
        </div>

        <div className="mt-1 text-sm">
          {item.isCurrent
            ? formatHistoryDate(item.assignedAt)
            : `${formatHistoryDate(item.assignedAt)} → ${
                item.endedAt ? formatHistoryDate(item.endedAt) : "Present"
              }`}
        </div>
      </div>

      <Button
        type="button"
        variant="outline"
        size="sm"
        className="mt-5 w-full rounded-full"
        onClick={() => onEdit(item)}
      >
        <Pencil className="size-3.5" />
        Edit contribution
      </Button>
    </div>
  );
}

export function WriterContributionHistory({
  assignmentId,
}: {
  assignmentId: string;
}) {
  const getHistory = useServerFn(getAssignmentWriterContributionHistory);
  const [editing, setEditing] = useState<WriterContributionHistoryItem | null>(
    null,
  );

  const history = useQuery({
    queryKey: ["writer-contribution-history", assignmentId],
    queryFn: () =>
      getHistory({
        data: {
          assignmentId,
        },
      }),
  });

  const items = useMemo(() => history.data?.items ?? [], [history.data?.items]);

  if (history.isLoading || !history.data?.showHistory) {
    return null;
  }

  return (
    <>
      <div className="space-y-3">
        <div>
          <div className="flex items-center gap-2">
            <UserRound className="size-4 text-muted-foreground" />
            <h3 className="text-sm font-semibold">Writer contribution history</h3>
          </div>

          <p className="mt-1 text-xs text-muted-foreground">
            Actual contribution details for every Writer who has worked on this
            assessment. Contribution word count and note are optional.
          </p>
        </div>

        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {items.map((item) => (
            <WriterContributionCard
              key={item.historyId}
              item={item}
              onEdit={setEditing}
            />
          ))}
        </div>
      </div>

      <EditWriterContributionDialog
        assignmentId={assignmentId}
        assignmentTitle={history.data.assignmentTitle}
        item={editing}
        onClose={() => setEditing(null)}
      />
    </>
  );
}

function EditWriterContributionDialog({
  assignmentId,
  assignmentTitle,
  item,
  onClose,
}: {
  assignmentId: string;
  assignmentTitle: string;
  item: WriterContributionHistoryItem | null;
  onClose: () => void;
}) {
  return (
    <Dialog open={Boolean(item)} onOpenChange={(open) => !open && onClose()}>
      {item && (
        <EditWriterContributionForm
          key={item.historyId}
          assignmentId={assignmentId}
          assignmentTitle={assignmentTitle}
          item={item}
          onClose={onClose}
        />
      )}
    </Dialog>
  );
}

function EditWriterContributionForm({
  assignmentId,
  assignmentTitle,
  item,
  onClose,
}: {
  assignmentId: string;
  assignmentTitle: string;
  item: WriterContributionHistoryItem;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const updateContribution = useServerFn(updateWriterContribution);

  const [wordCount, setWordCount] = useState(
    item.contributedWordCount == null
      ? ""
      : String(item.contributedWordCount),
  );
  const [note, setNote] = useState(item.contributionNote ?? "");

  const mutation = useMutation({
    mutationFn: async () => {
      const trimmed = wordCount.trim();
      let parsedWordCount: number | null = null;

      if (trimmed) {
        const parsed = Number(trimmed);

        if (!Number.isInteger(parsed) || parsed < 0) {
          throw new Error(
            "Contribution word count must be a whole number of 0 or more",
          );
        }

        parsedWordCount = parsed;
      }

      await updateContribution({
        data: {
          assignmentId,
          historyId: item.historyId,
          contributionWordCount: parsedWordCount,
          contributionNote: note.trim() || null,
        },
      });
    },
    onSuccess: async () => {
      toast.success("Writer contribution updated");
      onClose();

      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ["writer-contribution-history", assignmentId],
        }),
        queryClient.invalidateQueries({
          queryKey: ["assignment-timeline", assignmentId],
        }),
      ]);
    },
    onError: (error) => {
      toast.error(
        error instanceof Error
          ? error.message
          : "Unable to update Writer contribution",
      );
    },
  });

  return (
    <DialogContent className="sm:max-w-lg">
      <DialogHeader>
        <DialogTitle>Edit Writer Contribution</DialogTitle>

        <DialogDescription>
          {item.writerName} · {item.writerCode}
          <br />
          {assignmentTitle}
        </DialogDescription>
      </DialogHeader>

      <div className="space-y-5 py-2">
        <div className="space-y-2">
          <Label htmlFor={`contribution-word-count-${item.historyId}`}>
            Contribution word count (optional)
          </Label>

          <Input
            id={`contribution-word-count-${item.historyId}`}
            type="number"
            min={0}
            step={1}
            value={wordCount}
            onChange={(event) => setWordCount(event.target.value)}
            placeholder="e.g. 850"
            className="h-11 rounded-xl"
          />

          <p className="text-xs text-muted-foreground">
            Leave this blank if the actual contribution has not been confirmed.
          </p>
        </div>

        <div className="space-y-2">
          <Label htmlFor={`contribution-note-${item.historyId}`}>
            What did this Writer complete? (optional)
          </Label>

          <Textarea
            id={`contribution-note-${item.historyId}`}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            rows={6}
            maxLength={4000}
            placeholder="e.g. Completed introduction, literature review and initial supply-chain analysis."
            className="rounded-xl"
          />

          <div className="text-right text-[11px] text-muted-foreground">
            {note.length}/4000
          </div>
        </div>
      </div>

      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          onClick={onClose}
          disabled={mutation.isPending}
        >
          Cancel
        </Button>

        <Button
          type="button"
          onClick={() => mutation.mutate()}
          disabled={mutation.isPending}
        >
          {mutation.isPending && <Loader2 className="size-4 animate-spin" />}
          Save Contribution
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}
