import { useState } from "react";

import { useQuery } from "@tanstack/react-query";

import { useServerFn } from "@tanstack/react-start";

import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  History,
  Loader2,
  LockKeyhole,
  Target,
} from "lucide-react";

import { Button } from "@/components/ui/button";

import { formatDateTime } from "@/lib/format";

import {
  getWriterHandoffContext,
  getWriterPreviousConversation,
  type WriterHistoricalAttachment,
  type WriterHandoffHistoryItem,
} from "@/lib/writerFun/writer-handoffs.functions";

import { WriterPreviousConversation } from "@/components/writers/writer-previous-conversation";

function PreviousHistoryRow({
  token,
  assignmentId,
  item,
  open,
  onToggle,
  allowFiles,
  onPreview,
  onDownload,
}: {
  token: string;
  assignmentId: string;

  item: WriterHandoffHistoryItem;

  open: boolean;

  onToggle: () => void;

  allowFiles: boolean;

  onPreview: (attachment: WriterHistoricalAttachment) => Promise<string>;

  onDownload: (fileId: string, fileName: string) => Promise<void>;
}) {
  const getConversation = useServerFn(getWriterPreviousConversation);

  const { data, isLoading, error } = useQuery({
    queryKey: ["writer-previous-conversation", token, assignmentId, item.history_id],

    queryFn: () =>
      getConversation({
        data: {
          token,
          assignmentId,
          historyId: item.history_id,
        },
      }),

    enabled: open,

    staleTime: 5 * 60 * 1000,
  });

  return (
    <div className="overflow-hidden rounded-xl border border-border">
      <button
        type="button"
        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/30"
        onClick={onToggle}
      >
        <div className="min-w-0">
          <div className="text-sm font-medium">
            {item.writer.writer_code} · {item.writer.name}
          </div>

          <div className="mt-1 text-xs text-muted-foreground">
            {formatDateTime(item.assigned_at)} → {formatDateTime(item.ended_at)}
            {" · "}
            {item.message_count} message
            {item.message_count === 1 ? "" : "s"}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-1 text-[10px] font-medium text-muted-foreground">
            <LockKeyhole className="size-3" />
            Read only
          </span>

          {open ? (
            <ChevronUp className="size-4 text-muted-foreground" />
          ) : (
            <ChevronDown className="size-4 text-muted-foreground" />
          )}
        </div>
      </button>

      {open && (
        <div className="border-t border-border p-3">
          {isLoading ? (
            <div className="grid min-h-32 place-items-center">
              <Loader2 className="size-5 animate-spin text-muted-foreground" />
            </div>
          ) : error ? (
            <div className="rounded-xl border border-destructive/20 bg-destructive/5 p-4 text-sm text-destructive">
              {error instanceof Error ? error.message : "Unable to load previous conversation"}
            </div>
          ) : data ? (
            <WriterPreviousConversation
              messages={data.messages}
              allowFiles={allowFiles}
              onPreview={onPreview}
              onDownload={onDownload}
            />
          ) : null}
        </div>
      )}
    </div>
  );
}

export function WriterHandoffHistory({
  token,
  assignmentId,
  onPreview,
  onDownload,
}: {
  token: string;

  assignmentId: string;

  onPreview: (attachment: WriterHistoricalAttachment) => Promise<string>;

  onDownload: (fileId: string, fileName: string) => Promise<void>;
}) {
  const getContext = useServerFn(getWriterHandoffContext);

  const [openHistoryId, setOpenHistoryId] = useState<string | null>(null);

  const { data: context, isLoading } = useQuery({
    queryKey: ["writer-handoff-context", token, assignmentId],

    queryFn: () =>
      getContext({
        data: {
          token,
          assignmentId,
        },
      }),

    staleTime: 30_000,
  });

  /*
   * First assignment:
   * no handoff, no extra UI.
   */
  if (isLoading || !context) {
    return null;
  }

  const { handoff, previous_writers: previousWriters } = context;

  return (
    <div className="space-y-3">
      {/* Handoff summary */}
      <div className="overflow-hidden rounded-2xl border border-primary/20 bg-primary/5">
        <div className="flex items-start gap-3 border-b border-primary/10 px-4 py-3.5">
          <div className="grid size-9 shrink-0 place-items-center rounded-full bg-primary/15 text-primary">
            <History className="size-4" />
          </div>

          <div className="min-w-0 flex-1">
            <div className="font-semibold">Assignment handoff</div>

            <div className="mt-1 text-xs text-muted-foreground">
              {handoff.from_writer.writer_code} · {handoff.from_writer.name}
              {" → "}
              {handoff.to_writer.writer_code} · {handoff.to_writer.name}
            </div>

            <div className="mt-1 text-[11px] text-muted-foreground">
              {formatDateTime(handoff.created_at)}
            </div>
          </div>

          <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-primary/20 bg-background/60 px-2 py-1 text-[10px] text-muted-foreground">
            <LockKeyhole className="size-3" />
            History is read only
          </span>
        </div>

        <div className="space-y-4 p-4">
          {handoff.completed_work.length > 0 && (
            <div>
              <div className="mb-2 flex items-center gap-2 text-xs font-semibold">
                <CheckCircle2 className="size-4 text-emerald-500" />
                Completed before you
              </div>

              <div className="flex flex-wrap gap-2">
                {handoff.completed_work.map((item) => (
                  <span
                    key={item}
                    className="rounded-full bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-500"
                  >
                    ✓ {item}
                  </span>
                ))}
              </div>
            </div>
          )}

          {handoff.assigned_work.length > 0 && (
            <div>
              <div className="mb-2 flex items-center gap-2 text-xs font-semibold">
                <Target className="size-4 text-primary" />
                Your work
              </div>

              <div className="flex flex-wrap gap-2">
                {handoff.assigned_work.map((item) => (
                  <span
                    key={item}
                    className="rounded-full bg-primary/10 px-3 py-1.5 text-xs font-medium text-primary"
                  >
                    {item}
                  </span>
                ))}
              </div>
            </div>
          )}

          {handoff.handoff_note && (
            <div className="rounded-xl border border-border bg-background/70 p-3">
              <div className="mb-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                Admin handoff note
              </div>

              <div className="whitespace-pre-wrap break-words text-sm">{handoff.handoff_note}</div>
            </div>
          )}
        </div>
      </div>

      {/* Same Admin Chat screen */}
      {handoff.share_previous_chat && previousWriters.length > 0 && (
        <div className="rounded-2xl border border-border bg-muted/10 p-3">
          <div className="mb-3 flex items-center justify-between gap-3 px-1">
            <div>
              <div className="text-sm font-semibold">Previous Writer conversation</div>

              <div className="mt-0.5 text-xs text-muted-foreground">
                Open only when you need context. You cannot reply to historical messages.
              </div>
            </div>

            <span className="rounded-full bg-muted px-2 py-1 text-[10px] font-medium text-muted-foreground">
              {previousWriters.length} previous
            </span>
          </div>

          <div className="space-y-2">
            {previousWriters.map((item) => (
              <PreviousHistoryRow
                key={item.history_id}
                token={token}
                assignmentId={assignmentId}
                item={item}
                open={openHistoryId === item.history_id}
                onToggle={() =>
                  setOpenHistoryId((current) =>
                    current === item.history_id ? null : item.history_id,
                  )
                }
                allowFiles={handoff.share_previous_files}
                onPreview={onPreview}
                onDownload={onDownload}
              />
            ))}
          </div>
        </div>
      )}

      <div className="flex items-center gap-2 px-1 text-xs text-muted-foreground">
        <div className="h-px flex-1 bg-border" />
        Current conversation
        <div className="h-px flex-1 bg-border" />
      </div>
    </div>
  );
}
