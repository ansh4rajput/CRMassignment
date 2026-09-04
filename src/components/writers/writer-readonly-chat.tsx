import { useEffect, useRef } from "react";
import { Download, Eye, FileText } from "lucide-react";
import type { WriterChatAttachment, WriterChatMessage } from "@/lib/writerFun/writers.types";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { formatBytes, formatDateTime, groupByDay } from "@/lib/format";
import { useFilePreview } from "@/hooks/use-file-preview";
import { FilePreviewDialog } from "@/components/file-preview-dialog";

export function WriterReadonlyChat({
  messages,
  onPreview,
  onDownload,
  onMessagesSeen,
}: {
  messages: WriterChatMessage[];
  onPreview: (attachment: WriterChatAttachment) => Promise<string>;
  onDownload: (fileId: string, fileName: string) => Promise<void>;
  onMessagesSeen?: (messageIds: string[]) => void;
}) {
  const groups = groupByDay(messages);
  const scrollRef = useRef<HTMLDivElement>(null);
  const { preview, openPreview, closePreview } = useFilePreview<WriterChatAttachment>(onPreview);

  const pendingSeenIds = useRef<Set<string>>(new Set());
  const seenDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const observerRef = useRef<IntersectionObserver | null>(null);

  useEffect(() => {
    if (!onMessagesSeen) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const id = entry.target.getAttribute("data-message-id");
          if (!id) continue;
          pendingSeenIds.current.add(id);
          observer.unobserve(entry.target);
        }
        if (pendingSeenIds.current.size > 0) {
          if (seenDebounceRef.current) clearTimeout(seenDebounceRef.current);
          seenDebounceRef.current = setTimeout(() => {
            const ids = [...pendingSeenIds.current];
            pendingSeenIds.current.clear();
            onMessagesSeen(ids);
          }, 500);
        }
      },
      { threshold: 0.6 },
    );
    observerRef.current = observer;
    return () => {
      observer.disconnect();
      if (seenDebounceRef.current) clearTimeout(seenDebounceRef.current);
    };
  }, [onMessagesSeen]);

  useEffect(() => {
    const observer = observerRef.current;
    const container = scrollRef.current;
    if (!observer || !container) return;
    const elements = container.querySelectorAll<HTMLElement>('[data-needs-seen="true"]');
    elements.forEach((el) => observer.observe(el));
    return () => elements.forEach((el) => observer.unobserve(el));
  }, [messages]);

  return (
    <div
      ref={scrollRef}
      className="card-soft h-[65vh] overflow-y-auto bg-muted/20 px-4 py-4 md:px-6"
    >
      {messages.length === 0 && (
        <div className="grid h-full place-items-center text-sm text-muted-foreground">
          No chat messages yet.
        </div>
      )}

      <div className="space-y-4">
        {groups.map((group) => (
          <div key={group.label} className="space-y-3">
            <div className="flex justify-center">
              <span className="rounded-full bg-background px-3 py-1 text-[11px] font-medium text-muted-foreground shadow-[var(--shadow-soft)]">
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
                  data-message-id={message.id}
                  data-needs-seen={!message.writer_seen_at ? "true" : "false"}
                  className={cn("flex", fromStaff ? "justify-end" : "justify-start")}
                >
                  <div
                    className={cn(
                      "max-w-[86%] rounded-2xl px-3.5 py-2 text-sm shadow-[var(--shadow-soft)]",
                      fromStaff
                        ? "rounded-br-md bg-primary text-primary-foreground"
                        : "rounded-bl-md bg-background text-foreground",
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
                      <div className="italic opacity-75">This message was deleted.</div>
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
                      </>
                    )}
                    {!message.deleted_at &&
                      (message.attachments ?? (message.attachment ? [message.attachment] : [])).map(
                        (attachment) => (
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
                            <div className="flex shrink-0 gap-1">
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => openPreview(attachment)}
                              >
                                <Eye className="size-4" />
                                <span className="sr-only">Preview</span>
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => onDownload(attachment.id, attachment.file_name)}
                              >
                                <Download className="size-4" />
                                <span className="sr-only">Download</span>
                              </Button>
                            </div>
                          </div>
                        ),
                      )}
                    <div
                      className={cn(
                        "mt-1 text-right text-[10px]",
                        fromStaff ? "text-primary-foreground/70" : "text-muted-foreground",
                      )}
                    >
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
    </div>
  );
}
