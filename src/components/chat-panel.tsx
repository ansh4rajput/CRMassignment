import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Eye, EyeOff, FileText, Loader2, Paperclip, Send, X } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { formatBytes, formatDateTime, groupByDay } from "@/lib/format";

export type ChatAttachment = {
  id: string;
  file_name: string;
  file_size: number;
  mime_type: string | null;
};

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
  attachment?: ChatAttachment | null;
  created_at: string;
};

export function ChatPanel({
  me,
  send,
  initialMessages,
  refetch,
  uploadAttachment,
  onSetWriterVisibility,
  onOpenAttachment,
  attachmentSelection,
  onAttachmentSelectionChange,
  onRequestAttachment,
}: {
  me: { type: "staff" | "client" | "writer"; name: string };
  send: (body: string, fileId?: string) => Promise<void>;
  initialMessages: ChatMessage[];
  refetch?: () => void;
  uploadAttachment?: (file: File) => Promise<ChatAttachment>;
  onSetWriterVisibility?: (messageId: string, visibleToWriter: boolean) => Promise<void>;
  onOpenAttachment?: (attachment: ChatAttachment) => Promise<void> | void;
  attachmentSelection?: ChatAttachmentSelection | null;
  onAttachmentSelectionChange?: (selection: ChatAttachmentSelection | null) => void;
  onRequestAttachment?: () => void;
}) {
  const [messages, setMessages] = useState<ChatMessage[]>(initialMessages);
  const [text, setText] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [sending, setSending] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [visibilityUpdatingId, setVisibilityUpdatingId] = useState<string | null>(null);
  const controlledAttachment = onAttachmentSelectionChange !== undefined;
  const activeSelection = controlledAttachment
    ? (attachmentSelection ?? null)
    : selectedFile
      ? ({ kind: "local", file: selectedFile } satisfies ChatAttachmentSelection)
      : null;

  useEffect(() => {
    setMessages(initialMessages);
  }, [initialMessages]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages]);

  async function onSend() {
    const body = text.trim();
    if (!body && !activeSelection) return;

    setSending(true);
    try {
      let attachment: ChatAttachment | null =
        activeSelection?.kind === "existing" ? activeSelection.attachment : null;
      if (activeSelection?.kind === "local") {
        if (!uploadAttachment) throw new Error("Document upload is unavailable");
        attachment = await uploadAttachment(activeSelection.file);
      }

      await send(
        body || (attachment ? `Shared a document: ${attachment.file_name}` : ""),
        attachment?.id,
      );
      setText("");
      setSelectedFile(null);
      onAttachmentSelectionChange?.(null);
      refetch?.();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to send");
    } finally {
      setSending(false);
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
              return (
                <div
                  key={message.id}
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
                    {message.attachment && (
                      <button
                        type="button"
                        disabled={!onOpenAttachment}
                        onClick={() => onOpenAttachment?.(message.attachment!)}
                        className={cn(
                          "mt-2 flex w-full items-center gap-3 rounded-xl border p-3 text-left",
                          onOpenAttachment && "cursor-pointer hover:bg-black/5",
                          mine
                            ? "border-primary-foreground/20 bg-primary-foreground/10"
                            : "border-border bg-muted/40",
                        )}
                      >
                        <FileText className="size-5 shrink-0" />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-xs font-medium">
                            {message.attachment.file_name}
                          </div>
                          <div className="text-[10px] opacity-70">
                            {formatBytes(message.attachment.file_size)}
                          </div>
                        </div>
                      </button>
                    )}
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
                          "text-[10px]",
                          mine ? "text-primary-foreground/70" : "text-muted-foreground",
                        )}
                      >
                        {formatDateTime(message.created_at)}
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
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0] ?? null;
              event.target.value = "";
              setSelectedFile(file);
            }}
          />
        )}

        {activeSelection && (
          <div className="mb-2 flex items-center gap-2 rounded-xl border border-border bg-muted/40 px-3 py-2 text-xs">
            <FileText className="size-4 shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="truncate font-medium">
                {activeSelection.kind === "existing"
                  ? activeSelection.attachment.file_name
                  : activeSelection.file.name}
              </div>
              <div className="text-[10px] text-muted-foreground">
                {activeSelection.kind === "existing"
                  ? "Existing assignment file"
                  : "From your computer"}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setSelectedFile(null);
                onAttachmentSelectionChange?.(null);
              }}
              className="text-muted-foreground hover:text-foreground"
            >
              <X className="size-4" />
            </button>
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
              <span className="sr-only">Attach document</span>
            </Button>
          )}
          <Textarea
            value={text}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                onSend();
              }
            }}
            placeholder="Type a message…"
            rows={1}
            className="max-h-32 min-h-[44px] resize-none rounded-2xl"
          />
          <Button
            onClick={onSend}
            disabled={sending || (!text.trim() && !activeSelection)}
            size="icon"
            className="size-11 shrink-0 rounded-full"
          >
            {sending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
          </Button>
        </div>
      </div>
    </div>
  );
}
