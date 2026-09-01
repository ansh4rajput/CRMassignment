import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  Check,
  CheckCheck,
  Download,
  Eye,
  EyeOff,
  FileText,
  Loader2,
  Paperclip,
  Send,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { formatBytes, formatDateTime, groupByDay } from "@/lib/format";
import { useFilePreview } from "@/hooks/use-file-preview";
import { FilePreviewDialog } from "@/components/file-preview-dialog";
import { previewType } from "@/lib/preview-type";
import { MAX_CHAT_FILE_SIZE, MAX_CHAT_MESSAGE_CHARACTERS } from "@/lib/chat-limits";

export type ChatAttachment = {
  id: string;
  file_name: string;
  file_size: number;
  mime_type: string | null;
  prompt_checked?: boolean | null;
  ai_content_removed?: boolean | null;
  properties_removed?: boolean | null;
  figures_sourced?: boolean | null;
};

function complianceBadges(attachment: ChatAttachment) {
  const items: Array<{ label: string; ok: boolean | null | undefined }> = [
    { label: "Prompt checked", ok: attachment.prompt_checked },
    { label: "AI removed", ok: attachment.ai_content_removed },
    { label: "Properties removed", ok: attachment.properties_removed },
    { label: "Figures sourced", ok: attachment.figures_sourced },
  ];
  if (items.every((item) => item.ok == null)) return null;
  return items;
}

export type ChatAttachmentSelection =
  { kind: "existing"; attachment: ChatAttachment } | { kind: "local"; file: File };

export type ChatMessage = {
  id: string;
  assignment_id: string;
  sender_type: "staff" | "client" | "writer";
  sender_name: string;
  body: string | null;
  file_id?: string | null;
  visible_to_writer?: boolean;
  delivered_at?: string | null;
  read_at?: string | null;
  /** @deprecated use `attachments` */
  attachment?: ChatAttachment | null;
  attachments?: ChatAttachment[];
  created_at: string;
};

function MessageTicks({ message }: { message: ChatMessage }) {
  if (message.read_at) {
    return <CheckCheck className="size-3.5 text-sky-400" />;
  }
  if (message.delivered_at) {
    return <CheckCheck className="size-3.5" />;
  }
  return <Check className="size-3.5" />;
}

export function ChatPanel({
  me,
  send,
  initialMessages,
  refetch,
  uploadAttachment,
  onSetWriterVisibility,
  onPreviewAttachment,
  onDownloadAttachment,
  showImageThumbnails = false,
  attachmentImageUrls,
  attachmentSelections,
  onAttachmentSelectionsChange,
  onRequestAttachment,
  onMessagesRead,
  beforeSend,
}: {
  me: { type: "staff" | "client" | "writer"; name: string };
  send: (body: string, fileIds?: string[]) => Promise<void>;
  initialMessages: ChatMessage[];
  refetch?: () => void;
  uploadAttachment?: (file: File) => Promise<ChatAttachment>;
  onSetWriterVisibility?: (messageId: string, visibleToWriter: boolean) => Promise<void>;
  onPreviewAttachment?: (attachment: ChatAttachment) => Promise<string>;
  onDownloadAttachment?: (attachment: ChatAttachment) => Promise<void> | void;
  /** Render image attachments as inline thumbnails instead of file rows. */
  showImageThumbnails?: boolean;
  /** Signed inline URLs keyed by file id, used only when `showImageThumbnails` is set. */
  attachmentImageUrls?: Record<string, string>;
  attachmentSelections?: ChatAttachmentSelection[];
  onAttachmentSelectionsChange?: (selections: ChatAttachmentSelection[]) => void;
  onRequestAttachment?: () => void;
  onMessagesRead?: (messageIds: string[]) => void;
  /** Called before uploading any locally-selected files in a send batch; abort the send if it resolves false. */
  beforeSend?: (localFileCount: number) => Promise<boolean>;
}) {
  const [messages, setMessages] = useState<ChatMessage[]>(initialMessages);
  const [text, setText] = useState("");
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [sending, setSending] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [visibilityUpdatingId, setVisibilityUpdatingId] = useState<string | null>(null);
  const controlledAttachment = onAttachmentSelectionsChange !== undefined;
  const activeSelections: ChatAttachmentSelection[] = controlledAttachment
    ? (attachmentSelections ?? [])
    : selectedFiles.map((file) => ({ kind: "local", file }) satisfies ChatAttachmentSelection);
  const { preview, openPreview, closePreview } = useFilePreview<ChatAttachment>(
    onPreviewAttachment ?? (() => Promise.reject(new Error("Preview unavailable"))),
  );

  useEffect(() => {
    setMessages(initialMessages);
  }, [initialMessages]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages]);

  useLayoutEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    const maximumHeight = 192;
    textarea.style.height = "auto";
    textarea.style.height = `${Math.max(44, Math.min(textarea.scrollHeight, maximumHeight))}px`;
    textarea.style.overflowY = textarea.scrollHeight > maximumHeight ? "auto" : "hidden";
  }, [text]);

  // Read receipts: observe incoming, unread message bubbles and report them once they're actually visible.
  const pendingReadIds = useRef<Set<string>>(new Set());
  const readDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const observerRef = useRef<IntersectionObserver | null>(null);

  useEffect(() => {
    if (!onMessagesRead) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const id = entry.target.getAttribute("data-message-id");
          if (!id) continue;
          pendingReadIds.current.add(id);
          observer.unobserve(entry.target);
        }
        if (pendingReadIds.current.size > 0) {
          if (readDebounceRef.current) clearTimeout(readDebounceRef.current);
          readDebounceRef.current = setTimeout(() => {
            const ids = [...pendingReadIds.current];
            pendingReadIds.current.clear();
            onMessagesRead(ids);
          }, 500);
        }
      },
      { threshold: 0.6 },
    );
    observerRef.current = observer;
    return () => {
      observer.disconnect();
      if (readDebounceRef.current) clearTimeout(readDebounceRef.current);
    };
  }, [onMessagesRead]);

  useEffect(() => {
    const observer = observerRef.current;
    const container = scrollRef.current;
    if (!observer || !container) return;
    const elements = container.querySelectorAll<HTMLElement>('[data-needs-read="true"]');
    elements.forEach((el) => observer.observe(el));
    return () => elements.forEach((el) => observer.unobserve(el));
  }, [messages]);

  async function onSend() {
    const body = text.trim();
    if (!body && activeSelections.length === 0) return;

    const localFileCount = activeSelections.filter(
      (selection) => selection.kind === "local",
    ).length;
    if (localFileCount > 0 && beforeSend) {
      const proceed = await beforeSend(localFileCount);
      if (!proceed) return;
    }

    setSending(true);
    try {
      const attachments: ChatAttachment[] = [];
      for (const selection of activeSelections) {
        if (selection.kind === "existing") {
          attachments.push(selection.attachment);
        } else {
          if (!uploadAttachment) throw new Error("Document upload is unavailable");
          attachments.push(await uploadAttachment(selection.file));
        }
      }

      const fallbackBody =
        attachments.length === 0
          ? ""
          : attachments.length === 1
            ? `Shared a document: ${attachments[0].file_name}`
            : `Shared ${attachments.length} documents`;

      await send(
        body || fallbackBody,
        attachments.length > 0 ? attachments.map((a) => a.id) : undefined,
      );
      setText("");
      setSelectedFiles([]);
      onAttachmentSelectionsChange?.([]);
      refetch?.();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to send");
    } finally {
      setSending(false);
    }
  }

  function addLocalFile(file: File) {
    if (file.size === 0) {
      toast.error(`${file.name} is empty`);
      return;
    }
    if (file.size > MAX_CHAT_FILE_SIZE) {
      toast.error(`${file.name} exceeds the 500 MB chat upload limit`);
      return;
    }
    if (controlledAttachment) {
      onAttachmentSelectionsChange?.([
        ...activeSelections,
        { kind: "local", file } satisfies ChatAttachmentSelection,
      ]);
    } else {
      setSelectedFiles((prev) => [...prev, file]);
    }
  }

  function handlePaste(event: React.ClipboardEvent<HTMLTextAreaElement>) {
    const item = Array.from(event.clipboardData.items).find((i) => i.type.startsWith("image/"));
    const file = item?.getAsFile();
    if (!file) return;
    event.preventDefault();
    addLocalFile(file);
  }

  function removeSelection(index: number) {
    if (controlledAttachment) {
      onAttachmentSelectionsChange?.(activeSelections.filter((_, i) => i !== index));
    } else {
      setSelectedFiles((prev) => prev.filter((_, i) => i !== index));
    }
  }

  const groups = groupByDay(messages);

  async function changeWriterVisibility(message: ChatMessage) {
    if (!onSetWriterVisibility) return;

    const currentlyVisible = message.visible_to_writer !== false;
    const nextVisibility = !currentlyVisible;

    setVisibilityUpdatingId(message.id);

    try {
      await onSetWriterVisibility(message.id, nextVisibility);

      toast.success(
        nextVisibility ? "Message is now visible to the writer" : "Message hidden from the writer",
      );

      refetch?.();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update message visibility");
    } finally {
      setVisibilityUpdatingId(null);
    }
  }

  return (
    <div className="card-soft flex h-[70vh] flex-col overflow-hidden md:h-[600px]">
      <div
        ref={scrollRef}
        className="flex-1 space-y-4 overflow-y-auto bg-muted/20 px-4 py-4 md:px-6"
      >
        {messages.length === 0 && (
          <div className="grid h-full place-items-center text-sm text-muted-foreground">
            No messages yet — say hi 👋
          </div>
        )}
        {groups.map((group) => (
          <div key={group.label} className="space-y-3">
            <div className="flex justify-center">
              <span className="rounded-full bg-background px-3 py-1 text-[11px] font-medium text-muted-foreground shadow-[var(--shadow-soft)]">
                {group.label}
              </span>
            </div>
            {group.items.map((message) => {
              const mine = message.sender_type === me.type;
              const visibleToWriter = message.visible_to_writer !== false;
              const changingVisibility = visibilityUpdatingId === message.id;
              const attachments =
                message.attachments ?? (message.attachment ? [message.attachment] : []);
              const needsRead = !mine && !message.read_at;
              return (
                <div
                  key={message.id}
                  data-message-id={message.id}
                  data-needs-read={needsRead ? "true" : "false"}
                  className={cn("flex", mine ? "justify-end" : "justify-start")}
                >
                  <div
                    className={cn(
                      "max-w-[82%] rounded-2xl px-3.5 py-2 text-sm leading-relaxed shadow-[var(--shadow-soft)]",
                      mine
                        ? "rounded-br-md bg-primary text-primary-foreground"
                        : "rounded-bl-md bg-background text-foreground",
                      onSetWriterVisibility &&
                        !visibleToWriter &&
                        "opacity-60 ring-1 ring-inset ring-dashed ring-amber-500/60",
                    )}
                  >
                    {!mine && (
                      <div className="mb-0.5 text-[11px] font-medium text-muted-foreground">
                        {message.sender_name}
                      </div>
                    )}
                    {message.body && (
                      <div className="whitespace-pre-wrap break-words">{message.body}</div>
                    )}
                    {attachments.map((attachment) => {
                      const asThumbnail =
                        showImageThumbnails &&
                        previewType(attachment.file_name, attachment.mime_type) === "image";
                      const thumbnailUrl = asThumbnail
                        ? attachmentImageUrls?.[attachment.id]
                        : undefined;

                      if (asThumbnail) {
                        return (
                          <button
                            key={attachment.id}
                            type="button"
                            onClick={() => onPreviewAttachment && openPreview(attachment)}
                            title={attachment.file_name}
                            className={cn(
                              "mt-2 block overflow-hidden rounded-xl border",
                              mine ? "border-primary-foreground/20" : "border-border",
                              onPreviewAttachment && "cursor-zoom-in hover:opacity-90",
                            )}
                          >
                            {thumbnailUrl ? (
                              <img
                                src={thumbnailUrl}
                                alt={attachment.file_name}
                                loading="lazy"
                                className="max-h-44 w-auto max-w-full object-cover"
                              />
                            ) : (
                              /* URLs are fetched separately, so show a placeholder rather
                                 than a broken image while that query is in flight. */
                              <div className="flex h-28 w-44 items-center justify-center bg-muted/40">
                                <Loader2 className="size-4 animate-spin text-muted-foreground" />
                              </div>
                            )}
                          </button>
                        );
                      }

                      return (
                        <div
                          key={attachment.id}
                          className={cn(
                            "mt-2 flex items-center gap-3 rounded-xl border p-3",
                            mine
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
                            {complianceBadges(attachment) && (
                              <div className="mt-1 flex flex-wrap gap-1">
                                {complianceBadges(attachment)!.map((item) => (
                                  <span
                                    key={item.label}
                                    className={cn(
                                      "rounded-full px-1.5 py-0.5 text-[9px] font-medium",
                                      item.ok
                                        ? "bg-emerald-500/20 text-emerald-700"
                                        : "bg-black/10 text-current opacity-70",
                                    )}
                                  >
                                    {item.ok ? "✓" : "✗"} {item.label}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                          <div className="flex shrink-0 gap-1">
                            {onPreviewAttachment && (
                              <button
                                type="button"
                                onClick={() => openPreview(attachment)}
                                className="rounded-full p-1.5 hover:bg-black/10"
                                title="Preview"
                              >
                                <Eye className="size-4" />
                              </button>
                            )}
                            {onDownloadAttachment && (
                              <button
                                type="button"
                                onClick={() => onDownloadAttachment(attachment)}
                                className="rounded-full p-1.5 hover:bg-black/10"
                                title="Download"
                              >
                                <Download className="size-4" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                    <div className="mt-1.5 flex flex-wrap items-center justify-end gap-2">
                      {onSetWriterVisibility && (
                        <button
                          type="button"
                          disabled={changingVisibility}
                          onClick={() => changeWriterVisibility(message)}
                          title={
                            visibleToWriter
                              ? "Hide this message from the writer"
                              : "Show this message to the writer"
                          }
                          className={cn(
                            "inline-flex items-center gap-1 rounded-full px-2 py-1 text-[10px] font-medium transition",
                            "hover:bg-black/10 disabled:cursor-not-allowed disabled:opacity-50",
                            mine
                              ? "text-primary-foreground/80"
                              : visibleToWriter
                                ? "text-muted-foreground"
                                : "text-amber-700",
                          )}
                        >
                          {changingVisibility ? (
                            <Loader2 className="size-3 animate-spin" />
                          ) : visibleToWriter ? (
                            <Eye className="size-3" />
                          ) : (
                            <EyeOff className="size-3" />
                          )}

                          <span>
                            {visibleToWriter ? "Visible to writer" : "Hidden from writer"}
                          </span>
                        </button>
                      )}

                      <span
                        className={cn(
                          "flex items-center gap-1 text-[10px]",
                          mine ? "text-primary-foreground/70" : "text-muted-foreground",
                        )}
                      >
                        {formatDateTime(message.created_at)}
                        {mine && <MessageTicks message={message} />}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ))}
      </div>

      <div className="border-t border-border bg-background p-3">
        {!controlledAttachment && (
          <input
            ref={fileInputRef}
            type="file"
            multiple
            className="hidden"
            onChange={(event) => {
              const files = Array.from(event.target.files ?? []);
              event.target.value = "";
              for (const file of files) addLocalFile(file);
            }}
          />
        )}

        {activeSelections.length > 0 && (
          <div className="mb-2 space-y-1.5">
            {activeSelections.map((selection, index) => (
              <div
                key={index}
                className="flex items-center gap-2 rounded-xl border border-border bg-muted/40 px-3 py-2 text-xs"
              >
                <FileText className="size-4 shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">
                    {selection.kind === "existing"
                      ? selection.attachment.file_name
                      : selection.file.name}
                  </div>
                  <div className="text-[10px] text-muted-foreground">
                    {selection.kind === "existing"
                      ? "Existing assignment file"
                      : "From your computer"}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => removeSelection(index)}
                  className="text-muted-foreground hover:text-foreground"
                >
                  <X className="size-4" />
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="flex items-end gap-2">
          {(uploadAttachment || onRequestAttachment) && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-11 shrink-0 rounded-full"
              disabled={sending}
              onClick={() =>
                onRequestAttachment ? onRequestAttachment() : fileInputRef.current?.click()
              }
            >
              <Paperclip className="size-4" />
              <span className="sr-only">Attach documents</span>
            </Button>
          )}
          <Textarea
            ref={textareaRef}
            value={text}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                onSend();
              }
            }}
            onPaste={uploadAttachment || onRequestAttachment ? handlePaste : undefined}
            placeholder="Type a message…"
            rows={1}
            maxLength={MAX_CHAT_MESSAGE_CHARACTERS}
            className="max-h-48 min-h-[44px] resize-none overflow-y-hidden rounded-2xl"
          />
          <Button
            onClick={onSend}
            disabled={sending || (!text.trim() && activeSelections.length === 0)}
            size="icon"
            className="size-11 shrink-0 rounded-full"
          >
            {sending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
          </Button>
        </div>
      </div>

      <FilePreviewDialog
        preview={preview}
        onClose={closePreview}
        onRetry={openPreview}
        onDownload={onDownloadAttachment}
      />
    </div>
  );
}
