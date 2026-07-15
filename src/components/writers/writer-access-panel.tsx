import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, UserMinus } from "lucide-react";
import { toast } from "sonner";
import {
  assignWriterToAssignment,
  getAssignmentWriterAccess,
  removeWriterFromAssignment,
} from "@/lib/writerFun/writer-assignments.functions";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatBytes } from "@/lib/format";

const PRIORITIES = ["low", "normal", "high", "urgent"] as const;

export function WriterAccessPanel({ assignmentId }: { assignmentId: string }) {
  const queryClient = useQueryClient();
  const getAccess = useServerFn(getAssignmentWriterAccess);
  const assignWriter = useServerFn(assignWriterToAssignment);
  const removeWriter = useServerFn(removeWriterFromAssignment);
  const [writerId, setWriterId] = useState("");
  const [priority, setPriority] = useState<(typeof PRIORITIES)[number]>("normal");
  const [fileIds, setFileIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const { data, isLoading, refetch } = useQuery({
    queryKey: ["assignment-writer-access", assignmentId],
    queryFn: () => getAccess({ data: { assignmentId } }),
  });

  useEffect(() => {
    if (!data) return;
    setWriterId(data.assigned_writer_id ?? "");
    setPriority(data.priority as (typeof PRIORITIES)[number]);
    setFileIds(data.files.filter((file) => file.assigned_to_writer).map((file) => file.id));
  }, [data]);

  async function save() {
    if (!writerId) {
      toast.error("Select a writer");
      return;
    }

    setSaving(true);
    try {
      await assignWriter({
        data: {
          assignmentId,
          writerId,
          priority,
          fileIds,
        },
      });
      toast.success("Writer access saved");
      await Promise.all([
        refetch(),
        queryClient.invalidateQueries({ queryKey: ["assignment", assignmentId] }),
      ]);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to save writer access");
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!confirm("Remove this writer and revoke all assigned documents?")) return;
    setSaving(true);
    try {
      await removeWriter({ data: { assignmentId } });
      toast.success("Writer removed");
      await Promise.all([
        refetch(),
        queryClient.invalidateQueries({ queryKey: ["assignment", assignmentId] }),
      ]);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to remove writer");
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
        <h2 className="text-sm font-semibold">Writer access</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Assign one writer and choose exactly which documents they can preview or download. New
          files stay hidden until selected here.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-2">
          <Label>Writer</Label>
          <Select value={writerId || undefined} onValueChange={setWriterId}>
            <SelectTrigger className="h-11 rounded-xl">
              <SelectValue placeholder="Select a writer" />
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
            onValueChange={(value) => setPriority(value as (typeof PRIORITIES)[number])}
          >
            <SelectTrigger className="h-11 rounded-xl capitalize">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PRIORITIES.map((item) => (
                <SelectItem key={item} value={item} className="capitalize">
                  {item}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="space-y-2">
        <Label>Documents available to the writer</Label>
        {data.files.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border p-5 text-sm text-muted-foreground">
            No assignment files are available yet.
          </div>
        ) : (
          <div className="max-h-72 divide-y divide-border overflow-y-auto rounded-xl border border-border">
            {data.files.map((file) => {
              const checked = fileIds.includes(file.id);
              return (
                <label key={file.id} className="flex cursor-pointer items-center gap-3 px-4 py-3">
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
                    <div className="truncate text-sm font-medium">{file.file_name}</div>
                    <div className="text-xs text-muted-foreground">
                      {formatBytes(file.file_size)} · uploaded by {file.uploader_name}
                    </div>
                  </div>
                </label>
              );
            })}
          </div>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        <Button onClick={save} disabled={saving || !writerId} className="rounded-full">
          {saving && <Loader2 className="mr-2 size-4 animate-spin" />}
          Save writer access
        </Button>
        {data.assigned_writer_id && (
          <Button variant="outline" onClick={remove} disabled={saving} className="rounded-full">
            <UserMinus className="mr-2 size-4" /> Remove writer
          </Button>
        )}
      </div>
    </div>
  );
}