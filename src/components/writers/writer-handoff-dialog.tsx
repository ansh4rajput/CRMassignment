import { useEffect, useMemo, useState } from "react";

import { useServerFn } from "@tanstack/react-start";

import { ArrowRight, Check, Loader2, Plus, X } from "lucide-react";

import { toast } from "sonner";

import { reassignWriterWithHandoff } from "@/lib/writerFun/writer-handoffs.functions";

import type { AssessmentType, WriterOption } from "@/lib/writerFun/writers.types";

import { Button } from "@/components/ui/button";

import { Checkbox } from "@/components/ui/checkbox";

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

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import { Textarea } from "@/components/ui/textarea";

export type WriterHandoffPriority = "low" | "normal" | "high" | "urgent";

type WriterHandoffDialogProps = {
  open: boolean;

  onOpenChange: (open: boolean) => void;

  assignmentId: string;

  currentWriter: WriterOption;

  writers: WriterOption[];

  initialWriterId?: string;

  priority: WriterHandoffPriority;

  wordCount: number | null;

  assessmentType: AssessmentType;

  fileIds: string[];

  onCompleted?: () => Promise<void> | void;
};

function WorkTagEditor({
  label,
  description,
  items,
  onChange,
  placeholder,
}: {
  label: string;
  description: string;
  items: string[];
  onChange: (items: string[]) => void;
  placeholder: string;
}) {
  const [input, setInput] = useState("");

  function addItem() {
    const value = input.trim();

    if (!value) {
      return;
    }

    if (items.some((item) => item.toLowerCase() === value.toLowerCase())) {
      setInput("");
      return;
    }

    onChange([...items, value]);

    setInput("");
  }

  return (
    <div className="space-y-3 rounded-xl border border-border p-4">
      <div>
        <Label>{label}</Label>

        <p className="mt-1 text-xs text-muted-foreground">{description}</p>
      </div>

      {items.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {items.map((item) => (
            <span
              key={item}
              className="inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1.5 text-xs font-medium"
            >
              {item}

              <button
                type="button"
                onClick={() => onChange(items.filter((candidate) => candidate !== item))}
                className="rounded-full text-muted-foreground hover:text-foreground"
                aria-label={`Remove ${item}`}
              >
                <X className="size-3" />
              </button>
            </span>
          ))}
        </div>
      )}

      <div className="flex gap-2">
        <Input
          value={input}
          onChange={(event) => setInput(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              addItem();
            }
          }}
          placeholder={placeholder}
          className="h-10 rounded-xl"
        />

        <Button
          type="button"
          variant="outline"
          size="icon"
          className="shrink-0 rounded-xl"
          onClick={addItem}
        >
          <Plus className="size-4" />
        </Button>
      </div>
    </div>
  );
}

export function WriterHandoffDialog({
  open,
  onOpenChange,
  assignmentId,
  currentWriter,
  writers,
  initialWriterId,
  priority,
  wordCount,
  assessmentType,
  fileIds,
  onCompleted,
}: WriterHandoffDialogProps) {
  const reassign = useServerFn(reassignWriterWithHandoff);

  const [newWriterId, setNewWriterId] = useState("");

  const [completedWork, setCompletedWork] = useState<string[]>([]);

  const [assignedWork, setAssignedWork] = useState<string[]>([]);

  const [handoffNote, setHandoffNote] = useState("");

  const [sharePreviousChat, setSharePreviousChat] = useState(true);

  const [sharePreviousFiles, setSharePreviousFiles] = useState(true);

  const [saving, setSaving] = useState(false);

  const availableWriters = useMemo(
    () => writers.filter((writer) => writer.id !== currentWriter.id),
    [writers, currentWriter.id],
  );

  const newWriter = availableWriters.find((writer) => writer.id === newWriterId);

  useEffect(() => {
    if (!open) {
      return;
    }

    const validInitial =
      initialWriterId &&
      initialWriterId !== currentWriter.id &&
      availableWriters.some((writer) => writer.id === initialWriterId)
        ? initialWriterId
        : "";

    setNewWriterId(validInitial);

    setCompletedWork([]);
    setAssignedWork([]);
    setHandoffNote("");

    setSharePreviousChat(true);

    setSharePreviousFiles(true);
  }, [open, initialWriterId, currentWriter.id, availableWriters]);

  function insertWriterMention() {
    if (!newWriter) {
      return;
    }

    const mention = `@${newWriter.name}`;

    setHandoffNote((current) => {
      if (current.includes(mention)) {
        return current;
      }

      if (!current.trim()) {
        return `${mention} `;
      }

      return `${mention} ${current}`;
    });
  }

  async function submit() {
    if (!newWriter) {
      toast.error("Select a new Writer");
      return;
    }

    setSaving(true);

    try {
      await reassign({
        data: {
          assignmentId,

          fromWriterId: currentWriter.id,

          toWriterId: newWriter.id,

          priority,

          wordCount,

          assessmentType,

          fileIds,

          handoffNote: handoffNote.trim() ? handoffNote.trim() : null,

          completedWork,

          assignedWork,

          sharePreviousChat,

          sharePreviousFiles: sharePreviousChat && sharePreviousFiles,
        },
      });

      toast.success(`Assignment handed over to ${newWriter.name}`);

      onOpenChange(false);

      await onCompleted?.();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to reassign Writer");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!saving) {
          onOpenChange(nextOpen);
        }
      }}
    >
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Reassign Writer</DialogTitle>

          <DialogDescription>
            Transfer this assignment to another Writer and create a clear handoff. The previous
            conversation remains preserved.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5 py-2">
          {/* From → To */}
          <div className="grid items-center gap-3 md:grid-cols-[1fr_auto_1fr]">
            <div className="rounded-xl border border-border bg-muted/30 p-4">
              <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                Current Writer
              </div>

              <div className="mt-2 font-semibold">
                {currentWriter.writer_code} · {currentWriter.name}
              </div>
            </div>

            <ArrowRight className="mx-auto hidden size-5 text-muted-foreground md:block" />

            <div className="space-y-2">
              <Label>New Writer</Label>

              <Select value={newWriterId || undefined} onValueChange={setNewWriterId}>
                <SelectTrigger className="h-12 rounded-xl">
                  <SelectValue placeholder="Select a Writer" />
                </SelectTrigger>

                <SelectContent>
                  {availableWriters.map((writer) => (
                    <SelectItem key={writer.id} value={writer.id}>
                      {writer.writer_code} · {writer.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Work */}
          <div className="grid gap-4 md:grid-cols-2">
            <WorkTagEditor
              label="Work completed by previous Writer"
              description={`Record what ${currentWriter.name} has already finished.`}
              items={completedWork}
              onChange={setCompletedWork}
              placeholder="e.g. Proposal"
            />

            <WorkTagEditor
              label="Work for new Writer"
              description={
                newWriter
                  ? `Tell ${newWriter.name} what needs to be done next.`
                  : "Specify what the new Writer should work on."
              }
              items={assignedWork}
              onChange={setAssignedWork}
              placeholder="e.g. Literature Review"
            />
          </div>

          {/* Note */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <Label htmlFor="writer-handoff-note">Handoff note (optional)</Label>

                <p className="mt-1 text-xs text-muted-foreground">
                  This note is shown at the top of the new Writer&apos;s Admin Chat.
                </p>
              </div>

              {newWriter && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="rounded-full"
                  onClick={insertWriterMention}
                >
                  @{newWriter.name}
                </Button>
              )}
            </div>

            <Textarea
              id="writer-handoff-note"
              value={handoffNote}
              onChange={(event) => setHandoffNote(event.target.value)}
              rows={5}
              maxLength={4000}
              placeholder={
                newWriter
                  ? `@${newWriter.name} continue from the work completed by ${currentWriter.name}...`
                  : "Add instructions for the new Writer..."
              }
              className="rounded-xl"
            />

            <div className="text-right text-[11px] text-muted-foreground">
              {handoffNote.length}
              /4000
            </div>
          </div>

          {/* Permissions */}
          <div className="space-y-3 rounded-xl border border-border bg-muted/20 p-4">
            <div>
              <div className="font-medium">Previous Writer history</div>

              <p className="mt-1 text-xs text-muted-foreground">
                The previous chat appears inside the same Admin Chat screen and is read-only.
              </p>
            </div>

            <label className="flex cursor-pointer items-start gap-3">
              <Checkbox
                checked={sharePreviousChat}
                onCheckedChange={(checked) => {
                  const enabled = checked === true;

                  setSharePreviousChat(enabled);

                  if (!enabled) {
                    setSharePreviousFiles(false);
                  }
                }}
                className="mt-0.5"
              />

              <div>
                <div className="text-sm font-medium">Share previous Writer conversation</div>

                <div className="text-xs text-muted-foreground">
                  New Writer can open previous conversations but cannot reply, edit or delete them.
                </div>
              </div>
            </label>

            <label className="flex cursor-pointer items-start gap-3">
              <Checkbox
                checked={sharePreviousFiles}
                disabled={!sharePreviousChat}
                onCheckedChange={(checked) => setSharePreviousFiles(checked === true)}
                className="mt-0.5"
              />

              <div>
                <div className="text-sm font-medium">
                  Allow preview/download of previous chat files
                </div>

                <div className="text-xs text-muted-foreground">
                  Historical attachments remain read-only and are never treated as the new
                  Writer&apos;s submissions.
                </div>
              </div>
            </label>
          </div>

          {newWriter && (
            <div className="rounded-xl border border-primary/20 bg-primary/5 p-4">
              <div className="flex items-start gap-3">
                <div className="grid size-8 shrink-0 place-items-center rounded-full bg-primary/15 text-primary">
                  <Check className="size-4" />
                </div>

                <div>
                  <div className="text-sm font-semibold">Handoff preview</div>

                  <p className="mt-1 text-xs text-muted-foreground">
                    {newWriter.name} will become the active Writer. {currentWriter.name}
                    &apos;s assignment access will end, while the historical conversation remains
                    preserved.
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={saving}
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>

          <Button type="button" disabled={saving || !newWriter} onClick={() => void submit()}>
            {saving ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <ArrowRight className="size-4" />
            )}
            Reassign Writer
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
