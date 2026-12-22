import { SecureDeliveryCard, SecureDeliveryComposer, type DeliveryChatContext } from "@/components/secure-delivery-chat";
import type { SecureDelivery } from "@/lib/secure-delivery";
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
  MoreVertical,
  Paperclip,
  Pencil,
  Reply,
  RotateCcw,
  Send,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { formatBytes, formatDateTime, groupByDay } from "@/lib/format";
import { useFilePreview } from "@/hooks/use-file-preview";
import { FilePreviewDialog } from "@/components/file-preview-dialog";
import { previewType } from "@/lib/preview-type";
import {
  MAX_CHAT_FILE_SIZE,
  MAX_CHAT_MESSAGE_CHARACTERS,
  CHAT_MESSAGE_DELETE_RETENTION_MS,
  isWithinChatMessageEditWindow,
  isWithinChatMessageRestoreWindow,
} from "@/lib/chat-limits";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Drawer,
  DrawerContent,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ConversationActivityStatus } from "@/components/conversation-activity-status";
import {
  useConversationActivity,
  type ConversationActivityConfig,
} from "@/hooks/use-conversation-activity";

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
  reply_to_message_id?: string | null;
  deleted_at?: string | null;
  deleted_by_type?: "staff" | "client" | "writer" | null;
  purge_after?: string | null;
  edited_at?: string | null;
  /** @deprecated use `attachments` */
  attachment?: ChatAttachment | null;
  attachments?: ChatAttachment[];
  secureDelivery?: SecureDelivery;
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
  deleteMessage,
  restoreMessage,
  editMessage,
  conversationActivity,
  secureDeliveryContext,
}: {
  me: { type: "staff" | "client" | "writer"; name: string };
  send: (body: string, fileIds?: string[], replyToMessageId?: string | null) => Promise<void>;
  initialMessages: ChatMessage[];
  refetch?: () => void | Promise<unknown>;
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
  /** Soft-delete one of the current participant's messages for everyone. */
  deleteMessage?: (messageId: string) => Promise<void>;
  /** Restore one of the current participant's deleted messages while its retention window is open. */
  restoreMessage?: (messageId: string) => Promise<void>;
  /** Edit the body of one of the current participant's messages for everyone. */
  editMessage?: (messageId: string, body: string) => Promise<void>;
  /** Secure online/last-active and typing state for this assignment conversation. */
  conversationActivity?: ConversationActivityConfig;
  /** Enabled exclusively for the staff/client assignment conversation. */
  secureDeliveryContext?: DeliveryChatContext;
}) {
  const [messages, setMessages] = useState<ChatMessage[]>(initialMessages);
  const [text, setText] = useState("");
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [sending, setSending] = useState(false);
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [deleteCandidate, setDeleteCandidate] = useState<ChatMessage | null>(null);
  const [editCandidate, setEditCandidate] = useState<ChatMessage | null>(null);
  const [editText, setEditText] = useState("");
  const [editing, setEditing] = useState(false);
  const [editWindowNow, setEditWindowNow] = useState(() => Date.now());
  const [mobileActionMessage, setMobileActionMessage] = useState<ChatMessage | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [restoringMessageId, setRestoringMessageId] = useState<string | null>(null);
  const [swipe, setSwipe] = useState<{ id: string; offset: number } | null>(null);
  const [highlightedMessageId, setHighlightedMessageId] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [visibilityUpdatingId, setVisibilityUpdatingId] = useState<string | null>(null);
  const {
    activity,
    isLoading: activityLoading,
    reportInput,
    stopTyping,
  } = useConversationActivity(conversationActivity);
  const touchGestureRef = useRef<{
    id: string;
    startX: number;
    startY: number;
    offset: number;
    timer: ReturnType<typeof setTimeout>;
  } | null>(null);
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
    const timer = window.setInterval(() => setEditWindowNow(Date.now()), 1_000);
    return () => window.clearInterval(timer);
  }, []);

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

  useEffect(() => {
    const container = scrollRef.current;
    if (!onMessagesRead || !container) return;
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
      { root: container, threshold: 0.1 },
    );
    const elements = container.querySelectorAll<HTMLElement>('[data-needs-read="true"]');
    elements.forEach((element) => observer.observe(element));

    return () => {
      observer.disconnect();
      if (readDebounceRef.current) clearTimeout(readDebounceRef.current);
    };
  }, [messages, onMessagesRead]);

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

    stopTyping();
    setSending(true);
    try {
      const attachments: ChatAttachment[] = [];
      const failedSelections: Array<Extract<ChatAttachmentSelection, { kind: "local" }>> = [];
      for (const selection of activeSelections) {
        if (selection.kind === "existing") {
          attachments.push(selection.attachment);
        } else {
          try {
            if (!uploadAttachment) throw new Error("Document upload is unavailable");
            attachments.push(await uploadAttachment(selection.file));
          } catch (uploadError) {
            failedSelections.push(selection);
            const reason =
              uploadError instanceof Error ? uploadError.message : "File upload failed";
            toast.error(`Could not upload ${selection.file.name}`, { description: reason });
          }
        }
      }

      if (attachments.length === 0 && failedSelections.length > 0) {
        onAttachmentSelectionsChange?.(failedSelections);
        if (!controlledAttachment) {
          setSelectedFiles(failedSelections.map((selection) => selection.file));
        }
        return;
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
        replyTo?.id ?? null,
      );
      setText("");
      setReplyTo(null);
      setSelectedFiles(failedSelections.map((selection) => selection.file));
      onAttachmentSelectionsChange?.(failedSelections);
      if (failedSelections.length > 0) {
        toast.warning(
          `${failedSelections.length} file${failedSelections.length === 1 ? " was" : "s were"} not uploaded and remain selected for retry`,
        );
      }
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
      toast.error(`${file.name} exceeds the 1 GB chat upload limit`);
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

  function messageSummary(message: ChatMessage) {
    if (message.deleted_at) return "Original message was deleted.";
    if (message.body) {
      return message.body.length > 140 ? `${message.body.slice(0, 140)}…` : message.body;
    }
    const attachment = message.attachments?.[0] ?? message.attachment;
    return attachment ? `Document: ${attachment.file_name}` : "Message";
  }

  function startReply(message: ChatMessage) {
    if (message.deleted_at) return;
    setReplyTo(message);
    setMobileActionMessage(null);
    requestAnimationFrame(() => textareaRef.current?.focus());
  }

  function scrollToMessage(messageId: string) {
    const element = document.getElementById(`chat-message-${messageId}`);
    if (!element) return;
    element.scrollIntoView({ behavior: "smooth", block: "center" });
    setHighlightedMessageId(messageId);
    window.setTimeout(() => setHighlightedMessageId(null), 1600);
  }

  function handleTouchStart(event: React.TouchEvent, message: ChatMessage) {
    if (message.deleted_at) return;
    const touch = event.touches[0];
    if (!touch) return;
    if (touchGestureRef.current) clearTimeout(touchGestureRef.current.timer);
    const timer = setTimeout(() => {
      setSwipe(null);
      setMobileActionMessage(message);
    }, 550);
    touchGestureRef.current = {
      id: message.id,
      startX: touch.clientX,
      startY: touch.clientY,
      offset: 0,
      timer,
    };
  }

  function handleTouchMove(event: React.TouchEvent, message: ChatMessage) {
    const gesture = touchGestureRef.current;
    const touch = event.touches[0];
    if (!gesture || gesture.id !== message.id || !touch) return;
    const deltaX = touch.clientX - gesture.startX;
    const deltaY = touch.clientY - gesture.startY;
    if (Math.abs(deltaX) > 8 || Math.abs(deltaY) > 8) clearTimeout(gesture.timer);
    if (deltaX > 0 && Math.abs(deltaX) > Math.abs(deltaY)) {
      gesture.offset = Math.min(deltaX, 88);
      setSwipe({ id: message.id, offset: gesture.offset });
    }
  }

  function handleTouchEnd(message: ChatMessage) {
    const gesture = touchGestureRef.current;
    if (!gesture || gesture.id !== message.id) return;
    clearTimeout(gesture.timer);
    if (gesture.offset >= 60) startReply(message);
    touchGestureRef.current = null;
    setSwipe(null);
  }

  async function confirmDelete() {
    if (!deleteCandidate || !deleteMessage) return;
    setDeleting(true);
    try {
      await deleteMessage(deleteCandidate.id);
      const deletedAt = new Date();
      setMessages((current) =>
        current.map((message) =>
          message.id === deleteCandidate.id
            ? {
                ...message,
                body: null,
                deleted_at: deletedAt.toISOString(),
                deleted_by_type: me.type,
                purge_after: new Date(
                  deletedAt.getTime() + CHAT_MESSAGE_DELETE_RETENTION_MS,
                ).toISOString(),
                attachment: null,
                attachments: [],
              }
            : message,
        ),
      );
      if (replyTo?.id === deleteCandidate.id) setReplyTo(null);
      setDeleteCandidate(null);
      await refetch?.();
      toast.success("Message deleted for everyone");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to delete message");
    } finally {
      setDeleting(false);
    }
  }

  async function restoreDeletedMessage(message: ChatMessage) {
    if (!restoreMessage || !message.deleted_at) return;
    if (!isWithinChatMessageRestoreWindow(message.deleted_at, message.purge_after)) {
      toast.error("The 24-hour restore window has expired");
      return;
    }

    setRestoringMessageId(message.id);
    try {
      await restoreMessage(message.id);
      await refetch?.();
      toast.success("Message restored");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to restore message");
    } finally {
      setRestoringMessageId(null);
    }
  }

  function startEdit(message: ChatMessage) {
    if (!editMessage || message.deleted_at || !message.body) return;
    if (!isWithinChatMessageEditWindow(message.created_at)) {
      toast.error("Messages can only be edited within 5 minutes of sending");
      return;
    }
    setEditCandidate(message);
    setEditText(message.body);
    setMobileActionMessage(null);
  }

  function closeEdit() {
    if (editing) return;
    setEditCandidate(null);
    setEditText("");
  }

  async function confirmEdit() {
    if (!editCandidate || !editMessage) return;
    if (!isWithinChatMessageEditWindow(editCandidate.created_at)) {
      setEditCandidate(null);
      setEditText("");
      toast.error("The 5-minute editing window has expired");
      return;
    }
    const body = editText.trim();
    if (!body) {
      toast.error("Message cannot be empty");
      return;
    }
    if (body.length > MAX_CHAT_MESSAGE_CHARACTERS) {
      toast.error(`Message must be ${MAX_CHAT_MESSAGE_CHARACTERS} characters or fewer`);
      return;
    }
    if (body === editCandidate.body) {
      closeEdit();
      return;
    }

    setEditing(true);
    try {
      await editMessage(editCandidate.id, body);
      const editedAt = new Date().toISOString();
      setMessages((current) =>
        current.map((message) =>
          message.id === editCandidate.id ? { ...message, body, edited_at: editedAt } : message,
        ),
      );
      setEditCandidate(null);
      setEditText("");
      await refetch?.();
      toast.success("Message updated");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to edit message");
    } finally {
      setEditing(false);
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
      {conversationActivity ? (
        <ConversationActivityStatus activity={activity} loading={activityLoading} />
      ) : null}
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
              const canEdit =
                mine &&
                Boolean(editMessage) &&
                Boolean(message.body) &&
                isWithinChatMessageEditWindow(message.created_at, editWindowNow);
              const canRestore =
                mine &&
                Boolean(restoreMessage) &&
                Boolean(message.deleted_at) &&
                message.deleted_by_type === me.type &&
                isWithinChatMessageRestoreWindow(
                  message.deleted_at!,
                  message.purge_after,
                  editWindowNow,
                );
              const visibleToWriter = message.visible_to_writer !== false;
              const changingVisibility = visibilityUpdatingId === message.id;
              const attachments =
                message.attachments ?? (message.attachment ? [message.attachment] : []);
              const needsRead = !mine && !message.read_at && !message.deleted_at;
              const replyTarget = message.reply_to_message_id
                ? messages.find((candidate) => candidate.id === message.reply_to_message_id)
                : null;
              const swipeOffset = swipe?.id === message.id ? swipe.offset : 0;
              return (
                <div
                  key={message.id}
                  id={`chat-message-${message.id}`}
                  data-message-id={message.id}
                  data-needs-read={needsRead ? "true" : "false"}
                  onTouchStart={(event) => handleTouchStart(event, message)}
                  onTouchMove={(event) => handleTouchMove(event, message)}
                  onTouchEnd={() => handleTouchEnd(message)}
                  onTouchCancel={() => handleTouchEnd(message)}
                  className={cn(
                    "group relative flex touch-pan-y items-start gap-1 transition-colors",
                    mine ? "justify-end" : "justify-start",
                    highlightedMessageId === message.id && "rounded-2xl bg-primary/10",
                  )}
                >
                  {swipeOffset > 0 && (
                    <div className="absolute left-1 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-full bg-primary text-primary-foreground md:hidden">
                      <Reply className="size-4" />
                    </div>
                  )}
                  {!message.deleted_at && (
                    <div
                      className={cn(
                        "hidden shrink-0 items-center gap-0.5 self-center opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 md:flex",
                        mine ? "order-first" : "order-last",
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => startReply(message)}
                        className="grid size-8 place-items-center rounded-full text-muted-foreground hover:bg-accent hover:text-foreground"
                        title="Reply"
                        aria-label="Reply to message"
                      >
                        <Reply className="size-4" />
                      </button>
                      {mine && (editMessage || deleteMessage) && (
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <button
                              type="button"
                              className="grid size-8 place-items-center rounded-full text-muted-foreground hover:bg-accent hover:text-foreground"
                              title="Message actions"
                              aria-label="Message actions"
                            >
                              <MoreVertical className="size-4" />
                            </button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align={mine ? "end" : "start"}>
                            {canEdit && (
                              <DropdownMenuItem onSelect={() => startEdit(message)}>
                                <Pencil /> Edit message
                              </DropdownMenuItem>
                            )}
                            {deleteMessage && (
                              <DropdownMenuItem
                                className="text-destructive focus:text-destructive"
                                onSelect={() => setDeleteCandidate(message)}
                              >
                                <Trash2 /> Delete for everyone
                              </DropdownMenuItem>
                            )}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      )}
                    </div>
                  )}
                  <div
                    style={{ transform: `translateX(${swipeOffset}px)` }}
                    className={cn(
                      "max-w-[82%] rounded-2xl px-3.5 py-2 text-sm leading-relaxed shadow-[var(--shadow-soft)] transition-transform",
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
                    {message.deleted_at ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="italic opacity-75">This message was deleted.</span>
                        {canRestore && (
                          <button
                            type="button"
                            disabled={restoringMessageId === message.id}
                            onClick={() => void restoreDeletedMessage(message)}
                            className="inline-flex items-center gap-1 rounded-full bg-black/10 px-2 py-1 text-[11px] font-semibold not-disabled:hover:bg-black/20 disabled:cursor-not-allowed disabled:opacity-60"
                            title="Restore this message before it is permanently deleted"
                          >
                            {restoringMessageId === message.id ? (
                              <Loader2 className="size-3 animate-spin" />
                            ) : (
                              <RotateCcw className="size-3" />
                            )}
                            Undo
                          </button>
                        )}
                      </div>
                    ) : (
                      <>
                        {message.reply_to_message_id && (
                          <button
                            type="button"
                            onClick={() => scrollToMessage(message.reply_to_message_id!)}
                            className={cn(
                              "mb-2 block w-full rounded-lg border-l-2 px-2.5 py-2 text-left text-xs",
                              mine
                                ? "border-primary-foreground/60 bg-primary-foreground/10"
                                : "border-primary bg-muted/60",
                            )}
                          >
                            <span className="block truncate font-semibold">
                              {replyTarget?.sender_name ?? "Original message"}
                            </span>
                            <span className="mt-0.5 block line-clamp-2 opacity-75">
                              {replyTarget
                                ? messageSummary(replyTarget)
                                : "Original message is unavailable."}
                            </span>
                          </button>
                        )}
                        {message.body && (
                          <div className="whitespace-pre-wrap break-words">{message.body}</div>
                        )}
                      </>
                    )}
                    {!message.deleted_at && message.secureDelivery && secureDeliveryContext && (
                      <SecureDeliveryCard delivery={message.secureDelivery} context={secureDeliveryContext} refresh={refetch} isStaff={me.type === "staff"} />
                    )}
                    {!message.deleted_at &&
                      attachments.map((attachment) => {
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
                      {onSetWriterVisibility && !message.deleted_at && !message.secureDelivery && (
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
                        {message.edited_at && <span>Edited ·</span>}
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

      <div className="shrink-0 border-t border-border bg-background p-3">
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

        {replyTo && (
          <div className="mb-2 flex items-start gap-2 rounded-xl border-l-4 border-primary bg-muted/50 px-3 py-2 text-xs">
            <Reply className="mt-0.5 size-4 shrink-0 text-primary" />
            <div className="min-w-0 flex-1">
              <div className="font-semibold text-primary">Replying to {replyTo.sender_name}</div>
              <div className="mt-0.5 line-clamp-2 text-muted-foreground">
                {messageSummary(replyTo)}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setReplyTo(null)}
              className="rounded-full p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
              aria-label="Cancel reply"
            >
              <X className="size-4" />
            </button>
          </div>
        )}

        {activeSelections.length > 0 && (
          <div className="mb-2 space-y-1.5">
            <div className="flex items-center justify-between gap-3 px-1 text-xs">
              <span className="font-medium text-muted-foreground">
                {activeSelections.length} file{activeSelections.length === 1 ? "" : "s"} selected
              </span>
              {activeSelections.length > 1 && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedFiles([]);
                    onAttachmentSelectionsChange?.([]);
                  }}
                  className="font-medium text-destructive hover:underline"
                >
                  Remove all
                </button>
              )}
            </div>
            <div className="max-h-32 space-y-1.5 overflow-y-auto overscroll-contain pr-1">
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
                    className="shrink-0 text-muted-foreground hover:text-foreground"
                    aria-label={`Remove ${
                      selection.kind === "existing"
                        ? selection.attachment.file_name
                        : selection.file.name
                    }`}
                  >
                    <X className="size-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {me.type === "staff" && secureDeliveryContext && (
          <div className="mb-2 flex justify-start">
            <SecureDeliveryComposer key={secureDeliveryContext.assignmentId} assignmentId={secureDeliveryContext.assignmentId} refresh={refetch} />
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
            onChange={(event) => {
              const next = event.target.value;
              setText(next);
              reportInput(Boolean(next.trim()));
            }}
            onBlur={stopTyping}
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

      <Drawer
        open={Boolean(mobileActionMessage)}
        onOpenChange={(open) => !open && setMobileActionMessage(null)}
      >
        <DrawerContent className="md:hidden">
          <DrawerHeader>
            <DrawerTitle>Message actions</DrawerTitle>
          </DrawerHeader>
          <DrawerFooter>
            {mobileActionMessage && (
              <Button
                type="button"
                variant="outline"
                className="justify-start"
                onClick={() => startReply(mobileActionMessage)}
              >
                <Reply className="size-4" /> Reply
              </Button>
            )}
            {mobileActionMessage?.sender_type === me.type &&
              editMessage &&
              mobileActionMessage.body &&
              isWithinChatMessageEditWindow(mobileActionMessage.created_at, editWindowNow) && (
                <Button
                  type="button"
                  variant="outline"
                  className="justify-start"
                  onClick={() => startEdit(mobileActionMessage)}
                >
                  <Pencil className="size-4" /> Edit message
                </Button>
              )}
            {mobileActionMessage?.sender_type === me.type && deleteMessage && (
              <Button
                type="button"
                variant="destructive"
                className="justify-start"
                onClick={() => {
                  setDeleteCandidate(mobileActionMessage);
                  setMobileActionMessage(null);
                }}
              >
                <Trash2 className="size-4" /> Delete for everyone
              </Button>
            )}
            <Button type="button" variant="ghost" onClick={() => setMobileActionMessage(null)}>
              Cancel
            </Button>
          </DrawerFooter>
        </DrawerContent>
      </Drawer>

      <Dialog open={Boolean(editCandidate)} onOpenChange={(open) => !open && closeEdit()}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Edit message</DialogTitle>
            <DialogDescription>
              You can edit a message for 5 minutes after sending it. The update will be visible to
              everyone in this conversation.
            </DialogDescription>
          </DialogHeader>
          <Textarea
            value={editText}
            onChange={(event) => setEditText(event.target.value)}
            maxLength={MAX_CHAT_MESSAGE_CHARACTERS}
            rows={5}
            autoFocus
            onKeyDown={(event) => {
              if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
                event.preventDefault();
                void confirmEdit();
              }
            }}
          />
          <div className="text-right text-xs text-muted-foreground">
            {editText.length}/{MAX_CHAT_MESSAGE_CHARACTERS}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={closeEdit} disabled={editing}>
              Cancel
            </Button>
            <Button
              type="button"
              onClick={() => void confirmEdit()}
              disabled={editing || !editText.trim()}
            >
              {editing && <Loader2 className="size-4 animate-spin" />}
              Save changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={Boolean(deleteCandidate)}
        onOpenChange={(open) => !open && !deleting && setDeleteCandidate(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this message for everyone?</AlertDialogTitle>
            <AlertDialogDescription>
              The message will be replaced with “This message was deleted.” for everyone in this
              conversation.
              {restoreMessage
                ? " You can undo this for 24 hours; after that, it will be permanently deleted."
                : null}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={deleting}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={(event) => {
                event.preventDefault();
                void confirmDelete();
              }}
            >
              {deleting && <Loader2 className="size-4 animate-spin" />}
              Delete for everyone
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
