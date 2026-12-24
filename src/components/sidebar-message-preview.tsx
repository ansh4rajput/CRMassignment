import { useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, Paperclip } from "lucide-react";
import { useEffect, useRef } from "react";
import {
  markStaffInboxMessageRead,
  type StaffInboxMessage,
} from "@/features/message-inbox/message-inbox.functions";
import { formatRelative } from "@/lib/format";
import { cn } from "@/lib/utils";

function MessageTypeBadge({ type }: { type: StaffInboxMessage["type"] }) {
  return (
    <span
      className={cn(
        "rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide",
        type === "writer"
          ? "bg-violet-100 text-violet-700 dark:bg-violet-950 dark:text-violet-300"
          : type === "partner"
            ? "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
            : "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300",
      )}
    >
      {type}
    </span>
  );
}

function MessageRow({
  message,
  onOpen,
}: {
  message: StaffInboxMessage;
  onOpen: (message: StaffInboxMessage) => void;
}) {
  const initials = message.senderName
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();

  return (
    <button
      type="button"
      onClick={() => onOpen(message)}
      className={cn(
        "flex w-full gap-3 border-b px-4 py-3 text-left transition-colors last:border-b-0 hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none",
        !message.readAt && "bg-primary/[0.035]",
      )}
    >
      <span
        className={cn(
          "grid size-9 shrink-0 place-items-center rounded-full text-[11px] font-semibold",
          message.type === "writer"
            ? "bg-violet-100 text-violet-700 dark:bg-violet-950 dark:text-violet-300"
            : message.type === "partner"
              ? "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
              : "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300",
        )}
      >
        {initials || "?"}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-start justify-between gap-2">
          <span className="min-w-0">
            <span className="flex items-center gap-1.5">
              <span className="truncate text-xs font-semibold">{message.senderName}</span>
              <MessageTypeBadge type={message.type} />
            </span>
            <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">
              {message.assignmentTitle}
            </span>
          </span>
          <span className="shrink-0 text-[10px] text-muted-foreground">
            {formatRelative(message.createdAt)}
          </span>
        </span>
        <span className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
          {message.hasAttachment && <Paperclip className="size-3 shrink-0" />}
          <span className="line-clamp-2">
            {message.body || (message.hasAttachment ? "Sent an attachment" : "New message")}
          </span>
          {!message.readAt && (
            <span className="ml-auto size-2 shrink-0 rounded-full bg-primary" aria-label="Unread" />
          )}
        </span>
      </span>
    </button>
  );
}

export function SidebarMessagePreview({
  messages,
  unreadCount,
  isLoading,
  isError,
}: {
  messages: StaffInboxMessage[];
  unreadCount: number;
  isLoading: boolean;
  isError: boolean;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const markRead = useServerFn(markStaffInboxMessageRead);
  const previewRef = useRef<HTMLElement>(null);

  // Keep the hover preview outside the navigation's scrollable layout. An
  // absolutely positioned preview contributes to its parent's scroll extent
  // even while invisible, causing unwanted sidebar scrollbars.
  useEffect(() => {
    const preview = previewRef.current;
    const anchor = preview?.parentElement;
    if (!preview || !anchor) return;

    function positionPreview() {
      if (!preview || !anchor) return;
      const rect = anchor.getBoundingClientRect();
      const height = preview.getBoundingClientRect().height;
      preview.style.left = `${rect.right}px`;
      preview.style.top = `${Math.max(8, Math.min(rect.top, window.innerHeight - height - 8))}px`;
    }

    positionPreview();
    const resizeObserver = new ResizeObserver(positionPreview);
    resizeObserver.observe(anchor);
    resizeObserver.observe(preview);
    window.addEventListener("resize", positionPreview);
    // Capture scroll events from the sidebar as well as the viewport.
    window.addEventListener("scroll", positionPreview, { capture: true, passive: true });
    return () => {
      resizeObserver.disconnect();
      window.removeEventListener("resize", positionPreview);
      window.removeEventListener("scroll", positionPreview, true);
    };
  }, []);

  async function openMessage(message: StaffInboxMessage) {
    if (!message.readAt) {
      try {
        await markRead({
          data: {
            id: message.id,
            assignmentId: message.assignmentId,
            partnerId: message.partnerId,
            type: message.type,
          },
        });
        await queryClient.invalidateQueries({ queryKey: ["staff-message-inbox"] });
      } catch {
        // Continue to the conversation because it also updates its own read receipt.
      }
    }

    if (message.type === "partner" && message.partnerId) {
      await navigate({ to: "/partner-support/$id", params: { id: message.partnerId } });
      return;
    }

    if (message.assignmentId) {
      await navigate({
        to: "/assignments/$id",
        params: { id: message.assignmentId },
        search: { tab: message.type === "client" ? "chat" : "writer-chat" },
      });
    }
  }

  return (
    <section
      ref={previewRef}
      aria-label="Message preview"
      className="pointer-events-none invisible fixed left-[15rem] top-0 z-50 w-96 max-w-[calc(100vw-17rem)] translate-x-1 overflow-hidden rounded-2xl border bg-popover text-popover-foreground opacity-0 shadow-xl transition duration-150 group-hover/messages:pointer-events-auto group-hover/messages:visible group-hover/messages:translate-x-0 group-hover/messages:opacity-100 group-focus-within/messages:pointer-events-auto group-focus-within/messages:visible group-focus-within/messages:translate-x-0 group-focus-within/messages:opacity-100"
    >
      <header className="flex h-12 items-center justify-between border-b px-4">
        <div>
          <h2 className="text-sm font-semibold">Messages</h2>
          <p className="text-[11px] text-muted-foreground">
            {unreadCount > 0 ? `${unreadCount} unread` : "You're all caught up"}
          </p>
        </div>
        {unreadCount > 0 && (
          <span className="rounded-full bg-primary/10 px-2 py-1 text-[10px] font-semibold text-primary">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </header>

      <div className="max-h-[min(24rem,calc(100vh-10rem))] overflow-y-auto">
        {isLoading ? (
          <div className="grid min-h-40 place-items-center">
            <Loader2 className="size-5 animate-spin text-muted-foreground" />
          </div>
        ) : isError ? (
          <div className="grid min-h-40 place-items-center px-6 text-center text-sm text-muted-foreground">
            Messages could not be loaded.
          </div>
        ) : messages.length > 0 ? (
          messages.map((message) => (
            <MessageRow
              key={`${message.type}-${message.id}`}
              message={message}
              onOpen={openMessage}
            />
          ))
        ) : (
          <div className="grid min-h-40 place-items-center px-6 text-center text-sm text-muted-foreground">
            No incoming messages yet.
          </div>
        )}
      </div>

      <Link
        to="/messages"
        className="grid h-12 place-items-center border-t text-xs font-semibold text-primary transition-colors hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none"
      >
        View all messages
      </Link>
    </section>
  );
}
