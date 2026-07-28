import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  Loader2,
  RefreshCw,
  UserMinus,
  UserPlus,
} from "lucide-react";
import { toast } from "sonner";

import {
  assignWriterToAssignment,
  getAssignmentWriterAccess,
  removeWriterFromAssignment,
} from "@/lib/writerFun/writer-assignments.functions";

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

const PRIORITIES = [
  "low",
  "normal",
  "high",
  "urgent",
] as const;
const ASSESSMENT_TYPES = [
  { value: "dissertation", label: "Dissertation" },
  { value: "ppt", label: "PPT" },
  { value: "poster", label: "Poster" },
  { value: "other", label: "Other" },
] as const;

export function WriterAccessPanel({
  assignmentId,
}: {
  assignmentId: string;
}) {
  const queryClient = useQueryClient();

  const getAccess = useServerFn(
    getAssignmentWriterAccess,
  );

  const assignWriter = useServerFn(
    assignWriterToAssignment,
  );

  const removeWriter = useServerFn(
    removeWriterFromAssignment,
  );

  const [writerId, setWriterId] = useState("");
  const [priority, setPriority] =
    useState<(typeof PRIORITIES)[number]>(
      "normal",
    );
  const [fileIds, setFileIds] = useState<
    string[]
  >([]);
  const [wordCount, setWordCount] = useState("");
  const [assessmentType, setAssessmentType] =
    useState<(typeof ASSESSMENT_TYPES)[number]["value"]>("other");
  const [saving, setSaving] = useState(false);

  const { data, isLoading, refetch } = useQuery({
    queryKey: [
      "assignment-writer-access",
      assignmentId,
    ],

    queryFn: () =>
      getAccess({
        data: {
          assignmentId,
        },
      }),
  });

  useEffect(() => {
    if (!data) return;

    setWriterId(
      data.assigned_writer_id ?? "",
    );

    setPriority(
      data.priority as (typeof PRIORITIES)[number],
    );

    setFileIds(
      data.files
        .filter(
          (file) => file.assigned_to_writer,
        )
        .map((file) => file.id),
    );
    setWordCount(data.word_count?.toString() ?? "");
    setAssessmentType(data.assessment_type ?? "other");
  }, [data]);

  const currentWriter = data?.writers.find(
    (writer) =>
      writer.id === data.assigned_writer_id,
  );

  const selectedWriter = data?.writers.find(
    (writer) => writer.id === writerId,
  );

  const isReassignment =
    Boolean(data?.assigned_writer_id) &&
    writerId !== data?.assigned_writer_id;

  const saveButtonLabel =
    !data?.assigned_writer_id
      ? "Assign Writer"
      : isReassignment
        ? "Reassign Writer"
        : "Save Changes";

  async function save() {
    if (!data) return;

    if (!writerId) {
      toast.error("Select a Writer");
      return;
    }
    const parsedWordCount = Number(wordCount);
    if (!Number.isInteger(parsedWordCount) || parsedWordCount <= 0) {
      toast.error("Enter a valid word count");
      return;
    }

    const initialAssignment =
      !data.assigned_writer_id;

    const reassignment =
      Boolean(data.assigned_writer_id) &&
      data.assigned_writer_id !== writerId;

    if (reassignment) {
      const currentWriterName =
        currentWriter?.name ??
        data.assigned_writer_name ??
        "the current Writer";

      const nextWriterName =
        selectedWriter?.name ??
        "the selected Writer";

      const confirmed = window.confirm(
        `This assignment is already assigned to ${currentWriterName}.\n\n` +
          `Reassign it to ${nextWriterName}?\n\n` +
          `The previous Writer will lose access to the assignment and all approved documents.`,
      );

      if (!confirmed) return;
    }

    setSaving(true);

    try {
      await assignWriter({
        data: {
          assignmentId,
          writerId,
          priority,
          wordCount: parsedWordCount,
          assessmentType,
          fileIds,
        },
      });

      if (initialAssignment) {
        toast.success(
          `${selectedWriter?.name ?? "Writer"} assigned successfully`,
        );
      } else if (reassignment) {
        toast.success(
          `Assignment reassigned to ${selectedWriter?.name ?? "the selected Writer"}`,
        );
      } else {
        toast.success(
          "Writer access updated",
        );
      }

      await Promise.all([
        refetch(),

        queryClient.invalidateQueries({
          queryKey: [
            "assignment",
            assignmentId,
          ],
        }),

        queryClient.invalidateQueries({
          queryKey: ["writers"],
        }),
      ]);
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

      toast.success(
        "Writer removed from assignment",
      );

      await Promise.all([
        refetch(),

        queryClient.invalidateQueries({
          queryKey: [
            "assignment",
            assignmentId,
          ],
        }),

        queryClient.invalidateQueries({
          queryKey: ["writers"],
        }),
      ]);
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
    <div className="card-soft space-y-5 p-5">
      <div>
        <h2 className="text-sm font-semibold">
          Writer access
        </h2>

        <p className="mt-1 text-xs text-muted-foreground">
          Assign one Writer and choose the
          documents they can access. New files
          remain hidden until selected here.
        </p>
      </div>

      {data.assigned_writer_id ? (
        <div className="rounded-xl border border-primary/20 bg-primary/5 p-4">
          <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Currently assigned
          </div>

          <div className="mt-1 font-semibold">
            {currentWriter?.writer_code ??
              "Writer"}{" "}
            ·{" "}
            {currentWriter?.name ??
              data.assigned_writer_name ??
              "Unknown Writer"}
          </div>

          <p className="mt-1 text-xs text-muted-foreground">
            This assignment is already assigned
            to this Writer.
          </p>
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-border p-4">
          <div className="text-sm font-medium">
            Current Writer: Unassigned
          </div>

          <p className="mt-1 text-xs text-muted-foreground">
            Select a Writer below and click
            Assign Writer.
          </p>
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-2">
          <Label>Writer</Label>

          <Select
            value={writerId || undefined}
            onValueChange={setWriterId}
          >
            <SelectTrigger className="h-11 rounded-xl">
              <SelectValue placeholder="Select a Writer" />
            </SelectTrigger>

            <SelectContent>
              {data.writers.map((writer) => (
                <SelectItem
                  key={writer.id}
                  value={writer.id}
                >
                  {writer.writer_code} ·{" "}
                  {writer.name}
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
              setPriority(
                value as (typeof PRIORITIES)[number],
              )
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
          <Label htmlFor="writer-word-count">Word count</Label>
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

      <div className="space-y-2">
        <Label>
          Documents available to the Writer
        </Label>

        {data.files.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border p-5 text-sm text-muted-foreground">
            No assignment files are available
            yet. You can still assign the
            assignment without selecting files.
          </div>
        ) : (
          <div className="max-h-72 divide-y divide-border overflow-y-auto rounded-xl border border-border">
            {data.files.map((file) => {
              const checked = fileIds.includes(
                file.id,
              );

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
                          ? [
                              ...new Set([
                                ...current,
                                file.id,
                              ]),
                            ]
                          : current.filter(
                              (id) =>
                                id !== file.id,
                            ),
                      );
                    }}
                  />

                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium">
                      {file.file_name}
                    </div>

                    <div className="text-xs text-muted-foreground">
                      {formatBytes(
                        file.file_size,
                      )}{" "}
                      · uploaded by{" "}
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
          onClick={save}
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
            onClick={remove}
            disabled={saving}
            className="rounded-full"
          >
            <UserMinus className="mr-2 size-4" />
            Remove Writer
          </Button>
        )}
      </div>
    </div>
  );
}
