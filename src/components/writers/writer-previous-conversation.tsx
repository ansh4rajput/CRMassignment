import { Download, Eye, FileText, LockKeyhole } from "lucide-react";

import { Button } from "@/components/ui/button";

import { FilePreviewDialog } from "@/components/file-preview-dialog";

import { useFilePreview } from "@/hooks/use-file-preview";

import { cn } from "@/lib/utils";

import { formatBytes, formatDateTime, groupByDay } from "@/lib/format";

import type {
  WriterHistoricalAttachment,
  WriterHistoricalMessage,
} from "@/lib/writerFun/writer-handoffs.functions";

export function WriterPreviousConversation({
  messages,
  allowFiles,
  onPreview,
  onDownload,
}: {
  messages: WriterHistoricalMessage[];

  allowFiles: boolean;

  onPreview: (attachment: WriterHistoricalAttachment) => Promise<string>;

  onDownload: (fileId: string, fileName: string) => Promise<void>;
}) {
  const groups = groupByDay(messages);

  const { preview, openPreview, closePreview } =
    useFilePreview<WriterHistoricalAttachment>(onPreview);

  if (messages.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">
        No messages were sent during this Writer&apos;s assignment period.
      </div>
    );
  }

  return (
    <>
      <div className="max-h-[52vh] space-y-4 overflow-y-auto rounded-xl border border-border bg-muted/15 p-4">
        {groups.map((group) => (
          <div key={group.label} className="space-y-3">
            <div className="flex justify-center">
              <span className="rounded-full bg-background px-3 py-1 text-[11px] font-medium text-muted-foreground">
                {group.label}
              </span>
            </div>

            {group.items.map((message) => {
              const fromStaff = message.sender_type === "staff";

              const replyTarget = message.reply_to_message_id
                ? messages.find((candidate) => candidate.id === message.reply_to_message_id)
                : null;

              return (
                <div
                  key={message.id}
                  className={cn("flex", fromStaff ? "justify-end" : "justify-start")}
                >
                  <div
                    className={cn(
                      "max-w-[88%] rounded-2xl px-3.5 py-2 text-sm shadow-[var(--shadow-soft)]",
                      fromStaff
                        ? "rounded-br-md bg-primary text-primary-foreground"
                        : "rounded-bl-md border border-border bg-background text-foreground",
                    )}
                  >
                    <div
                      className={cn(
                        "mb-1 text-[11px] font-medium",
                        fromStaff ? "text-primary-foreground/70" : "text-muted-foreground",
                      )}
                    >
                      {message.sender_name}
                    </div>

                    {message.deleted_at ? (
                      <div className="italic opacity-70">This message was deleted.</div>
                    ) : (
                      <>
                        {message.reply_to_message_id && (
                          <div
                            className={cn(
                              "mb-2 rounded-lg border-l-2 px-2.5 py-2 text-xs",
                              fromStaff
                                ? "border-primary-foreground/60 bg-primary-foreground/10"
                                : "border-primary bg-muted/60",
                            )}
                          >
                            <div className="truncate font-semibold">
                              {replyTarget?.sender_name ?? "Original message"}
                            </div>

                            <div className="mt-0.5 line-clamp-2 opacity-75">
                              {replyTarget?.deleted_at
                                ? "Original message was deleted."
                                : replyTarget?.body || "Document"}
                            </div>
                          </div>
                        )}

                        {message.body && (
                          <div className="whitespace-pre-wrap break-words">{message.body}</div>
                        )}

                        {(message.attachments ?? []).map((attachment) => (
                          <div
                            key={attachment.id}
                            className={cn(
                              "mt-2 flex items-center gap-3 rounded-xl border p-3",
                              fromStaff
                                ? "border-primary-foreground/20 bg-primary-foreground/10"
                                : "border-border bg-muted/40",
                            )}
                          >
                            <FileText className="size-5 shrink-0" />

                            <div className="min-w-0 flex-1">
                              <div className="truncate text-xs font-medium">
                                {attachment.file_name}
                              </div>

                              <div className="text-[10px] opacity-70">
                                {formatBytes(attachment.file_size)}
                              </div>
                            </div>

                            {allowFiles ? (
                              <div className="flex shrink-0 gap-1">
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  onClick={() => openPreview(attachment)}
                                >
                                  <Eye className="size-4" />
                                </Button>

                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  onClick={() =>
                                    void onDownload(attachment.id, attachment.file_name)
                                  }
                                >
                                  <Download className="size-4" />
                                </Button>
                              </div>
                            ) : (
                              <LockKeyhole className="size-4 shrink-0 text-muted-foreground" />
                            )}
                          </div>
                        ))}
                      </>
                    )}

                    <div
                      className={cn(
                        "mt-1 flex items-center justify-end gap-1 text-[10px]",
                        fromStaff ? "text-primary-foreground/70" : "text-muted-foreground",
                      )}
                    >
                      {message.edited_at && <span>edited ·</span>}

                      {formatDateTime(message.created_at)}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ))}
      </div>

      <FilePreviewDialog
        preview={preview}
        onClose={closePreview}
        onRetry={openPreview}
        onDownload={(attachment) => onDownload(attachment.id, attachment.file_name)}
      />
    </>
  );
}
