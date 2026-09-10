import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, RefreshCw, UserMinus, UserPlus } from "lucide-react";
import { toast } from "sonner";
import {
  assignWriterToAssignment,
  getAssignmentWriterAccess,
  removeWriterFromAssignment,
} from "@/lib/writerFun/writer-assignments.functions";
import { WriterHandoffDialog } from "@/components/writers/writer-handoff-dialog";
import { WriterContributionHistory } from "@/components/writers/writer-contribution-history";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatBytes } from "@/lib/format";
import { invalidateAssignmentDashboards } from "@/lib/dashboard-invalidation";

const PRIORITIES = ["low", "normal", "high", "urgent"] as const;

const ASSESSMENT_TYPES = [
  { value: "dissertation", label: "Dissertation" },
  { value: "ppt", label: "PPT" },
  { value: "poster", label: "Poster" },
  { value: "other", label: "Other" },
] as const;

export function WriterAccessPanel({ assignmentId }: { assignmentId: string }) {
  const queryClient = useQueryClient();

  const getAccess = useServerFn(getAssignmentWriterAccess);
  const assignWriter = useServerFn(assignWriterToAssignment);
  const removeWriter = useServerFn(removeWriterFromAssignment);

  const [writerId, setWriterId] = useState("");
  const [priority, setPriority] =
    useState<(typeof PRIORITIES)[number]>("normal");
  const [fileIds, setFileIds] = useState<string[]>([]);
  const [wordCount, setWordCount] = useState("");
  const [assessmentType, setAssessmentType] =
    useState<(typeof ASSESSMENT_TYPES)[number]["value"]>("other");
  const [saving, setSaving] = useState(false);
  const [handoffOpen, setHandoffOpen] = useState(false);

  const { data, isLoading, refetch } = useQuery({
    queryKey: ["assignment-writer-access", assignmentId],
    queryFn: () =>
      getAccess({
        data: {
          assignmentId,
        },
      }),
  });

  useEffect(() => {
    if (!data) return;

    setWriterId(data.assigned_writer_id ?? "");
    setPriority(data.priority as (typeof PRIORITIES)[number]);

    setFileIds(
      data.files
        .filter((file) => file.assigned_to_writer)
        .map((file) => file.id),
    );

    setWordCount(data.word_count?.toString() ?? "");
    setAssessmentType(data.assessment_type ?? "other");
  }, [data]);

  const currentWriter = data?.writers.find(
    (writer) => writer.id === data.assigned_writer_id,
  );

  const selectedWriter = data?.writers.find(
    (writer) => writer.id === writerId,
  );

  const isReassignment =
    Boolean(data?.assigned_writer_id) &&
    writerId !== data?.assigned_writer_id;

  const saveButtonLabel = !data?.assigned_writer_id
    ? "Assign Writer"
    : isReassignment
      ? "Reassign Writer"
      : "Save Changes";

  function parsedWordCount() {
    if (!wordCount.trim()) return null;
    return Number(wordCount);
  }

  function changeWriter(nextWriterId: string) {
    if (!data) {
      setWriterId(nextWriterId);
      return;
    }

    setWriterId(nextWriterId);

    // When Admin selects a different Writer, all available files are selected
    // by default. Admin can deselect any or all before starting the handoff.
    if (
      data.assigned_writer_id &&
      nextWriterId !== data.assigned_writer_id
    ) {
      setFileIds(data.files.map((file) => file.id));
      return;
    }

    // If Admin switches back to the current Writer, restore that Writer's real
    // current file access instead of keeping the temporary "select all" state.
    if (nextWriterId === data.assigned_writer_id) {
      setFileIds(
        data.files
          .filter((file) => file.assigned_to_writer)
          .map((file) => file.id),
      );
    }
  }

  async function refreshAfterWriterChange() {
    await Promise.all([
      refetch(),

      queryClient.invalidateQueries({
        queryKey: ["assignment", assignmentId],
      }),

      queryClient.invalidateQueries({
        queryKey: ["assignment-writer-messages", assignmentId],
      }),

      queryClient.invalidateQueries({
        queryKey: ["writer-contribution-history", assignmentId],
      }),

      queryClient.invalidateQueries({
        queryKey: ["staff-message-inbox"],
      }),

      queryClient.invalidateQueries({
        queryKey: ["writers"],
      }),

      invalidateAssignmentDashboards(queryClient),
    ]);
  }

  async function save() {
    if (!data) return;

    if (!writerId) {
      toast.error("Select a Writer");
      return;
    }

    const parsed = parsedWordCount();

    if (parsed !== null && (!Number.isInteger(parsed) || parsed <= 0)) {
      toast.error("Enter a valid word count");
      return;
    }

    if (isReassignment) {
      if (!currentWriter) {
        toast.error("Current Writer information is unavailable");
        return;
      }

      setHandoffOpen(true);
      return;
    }

    setSaving(true);

    try {
      await assignWriter({
        data: {
          assignmentId,
          writerId,
          priority,
          wordCount: parsed,
          assessmentType,
          fileIds,
        },
      });

      if (!data.assigned_writer_id) {
        toast.success(
          `${selectedWriter?.name ?? "Writer"} assigned successfully`,
        );
      } else {
        toast.success("Writer access updated");
      }

      await refreshAfterWriterChange();
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Failed to save Writer access",
      );
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    const confirmed = window.confirm(
      "Remove this Writer from the assignment and revoke all approved documents?",
    );

    if (!confirmed) return;

    setSaving(true);

    try {
      await removeWriter({
        data: {
          assignmentId,
        },
      });

      toast.success("Writer removed from assignment");
      await refreshAfterWriterChange();
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Failed to remove Writer",
      );
    } finally {
      setSaving(false);
    }
  }

  if (isLoading || !data) {
    return (
      <div className="card-soft grid min-h-32 place-items-center p-5">
        <Loader2 className="size-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <>
      <div className="card-soft space-y-5 p-5">
        <div>
          <h2 className="text-sm font-semibold">Writer access</h2>

          <p className="mt-1 text-xs text-muted-foreground">
            Assign a Writer, manage their documents and create a structured
            handoff whenever the Writer changes.
          </p>
        </div>

        {data.assigned_writer_id ? (
          <div className="rounded-xl border border-primary/20 bg-primary/5 p-4">
            <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Currently assigned
            </div>

            <div className="mt-1 font-semibold">
              {currentWriter?.writer_code ?? "Writer"} ·{" "}
              {currentWriter?.name ??
                data.assigned_writer_name ??
                "Unknown Writer"}
            </div>

            <p className="mt-1 text-xs text-muted-foreground">
              Select another Writer below to start a handoff.
            </p>
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-border p-4">
            <div className="text-sm font-medium">
              Current Writer: Unassigned
            </div>

            <p className="mt-1 text-xs text-muted-foreground">
              Select a Writer below and click Assign Writer.
            </p>
          </div>
        )}

        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-2">
            <Label>Writer</Label>

            <Select
              value={writerId || undefined}
              onValueChange={changeWriter}
            >
              <SelectTrigger className="h-11 rounded-xl">
                <SelectValue placeholder="Select a Writer" />
              </SelectTrigger>

              <SelectContent>
                {data.writers.map((writer) => (
                  <SelectItem key={writer.id} value={writer.id}>
                    {writer.writer_code} · {writer.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label>Priority</Label>

            <Select
              value={priority}
              onValueChange={(value) =>
                setPriority(value as (typeof PRIORITIES)[number])
              }
            >
              <SelectTrigger className="h-11 rounded-xl capitalize">
                <SelectValue />
              </SelectTrigger>

              <SelectContent>
                {PRIORITIES.map((item) => (
                  <SelectItem
                    key={item}
                    value={item}
                    className="capitalize"
                  >
                    {item}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="writer-word-count">
              Estimated words (optional)
            </Label>

            <Input
              id="writer-word-count"
              type="number"
              min={1}
              step={1}
              value={wordCount}
              onChange={(event) => setWordCount(event.target.value)}
              placeholder="e.g. 2500"
              className="h-11 rounded-xl"
            />
          </div>

          <div className="space-y-2">
            <Label>Assessment type</Label>

            <Select
              value={assessmentType}
              onValueChange={(value) =>
                setAssessmentType(value as typeof assessmentType)
              }
            >
              <SelectTrigger className="h-11 rounded-xl">
                <SelectValue />
              </SelectTrigger>

              <SelectContent>
                {ASSESSMENT_TYPES.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <WriterContributionHistory assignmentId={assignmentId} />

        <div className="space-y-2">
          <div>
            <Label>Documents available to the Writer</Label>

            {isReassignment && data.files.length > 0 && (
              <p className="mt-1 text-xs text-muted-foreground">
                All available documents were selected automatically for the new
                Writer. Deselect anything you do not want to send.
              </p>
            )}
          </div>

          {data.files.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border p-5 text-sm text-muted-foreground">
              No assignment files are available yet. You can still assign or
              reassign the assessment without selecting files.
            </div>
          ) : (
            <div className="max-h-72 divide-y divide-border overflow-y-auto rounded-xl border border-border">
              {data.files.map((file) => {
                const checked = fileIds.includes(file.id);

                return (
                  <label
                    key={file.id}
                    className="flex cursor-pointer items-center gap-3 px-4 py-3"
                  >
                    <Checkbox
                      checked={checked}
                      onCheckedChange={(next) => {
                        setFileIds((current) =>
                          next
                            ? [...new Set([...current, file.id])]
                            : current.filter((id) => id !== file.id),
                        );
                      }}
                    />

                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium">
                        {file.file_name}
                      </div>

                      <div className="text-xs text-muted-foreground">
                        {formatBytes(file.file_size)} · uploaded by{" "}
                        {file.uploader_name}
                      </div>
                    </div>
                  </label>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            onClick={() => void save()}
            disabled={saving || !writerId}
            className="rounded-full"
          >
            {saving ? (
              <Loader2 className="mr-2 size-4 animate-spin" />
            ) : isReassignment ? (
              <RefreshCw className="mr-2 size-4" />
            ) : (
              <UserPlus className="mr-2 size-4" />
            )}

            {saveButtonLabel}
          </Button>

          {data.assigned_writer_id && (
            <Button
              type="button"
              variant="outline"
              onClick={() => void remove()}
              disabled={saving}
              className="rounded-full"
            >
              <UserMinus className="mr-2 size-4" />
              Remove Writer
            </Button>
          )}
        </div>
      </div>

      {currentWriter && (
        <WriterHandoffDialog
          open={handoffOpen}
          onOpenChange={setHandoffOpen}
          assignmentId={assignmentId}
          currentWriter={currentWriter}
          writers={data.writers}
          initialWriterId={isReassignment ? writerId : undefined}
          priority={priority}
          wordCount={parsedWordCount()}
          assessmentType={assessmentType}
          fileIds={fileIds}
          files={data.files}
          onCompleted={refreshAfterWriterChange}
        />
      )}
    </>
  );
}
