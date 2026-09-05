import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Bell, Loader2, Paperclip } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  getClientPortalMessageInbox,
  getWriterPortalMessageInbox,
  markClientPortalInboxMessageRead,
  markWriterPortalInboxMessageRead,
  type PortalInboxMessage,
} from "@/features/message-inbox/portal-message-inbox.functions";
import { formatRelative } from "@/lib/format";
import { cn } from "@/lib/utils";

function InboxRow({
  message,
  role,
  onOpen,
}: {
  message: PortalInboxMessage;
  role: "client" | "writer";
  onOpen: (message: PortalInboxMessage) => void;
}) {
  const initials = message.senderName
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
  const channel = role === "writer" && message.source === "client" ? "Client chat" : "Admin";

  return (
    <button
      type="button"
      onClick={() => onOpen(message)}
      className={cn(
        "flex w-full gap-3 border-b px-4 py-3 text-left transition-colors last:border-b-0 hover:bg-muted/60",
        !message.readAt && "bg-primary/[0.045]",
      )}
    >
      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-primary/10 text-[11px] font-semibold text-primary">
        {initials || "?"}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-start justify-between gap-2">
          <span className="min-w-0">
            <span className="flex items-center gap-1.5">
              <span className="truncate text-xs font-semibold">{message.senderName}</span>
              <span className="shrink-0 rounded-full bg-muted px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-muted-foreground">
                {channel}
              </span>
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

export function PortalMessageInboxMenu({
  role,
  token,
}: {
  role: "client" | "writer";
  token: string;
}) {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const loadClientInbox = useServerFn(getClientPortalMessageInbox);
  const loadWriterInbox = useServerFn(getWriterPortalMessageInbox);
  const markClientRead = useServerFn(markClientPortalInboxMessageRead);
  const markWriterRead = useServerFn(markWriterPortalInboxMessageRead);
  const queryKey = [role, "portal-message-inbox", token] as const;
  const inbox = useQuery({
    queryKey,
    queryFn: () =>
      role === "client"
        ? loadClientInbox({ data: { token } })
        : loadWriterInbox({ data: { token } }),
    refetchInterval: 15_000,
  });

  async function openMessage(message: PortalInboxMessage) {
    setOpen(false);
    if (!message.readAt) {
      try {
        if (role === "client") {
          await markClientRead({
            data: { token, assignmentId: message.assignmentId, messageId: message.id },
          });
        } else {
          await markWriterRead({
            data: {
              token,
              assignmentId: message.assignmentId,
              messageId: message.id,
              source: message.source,
            },
          });
        }
        await queryClient.invalidateQueries({ queryKey });
      } catch {
        // The destination chat also records visible messages as read.
      }
    }

    if (role === "client") {
      await navigate({
        to: "/client/$token/assignment/$aid",
        params: { token, aid: message.assignmentId },
      });
    } else {
      await navigate({
        to: "/writer/$token/assignment/$aid",
        params: { token, aid: message.assignmentId },
        search: { tab: message.source === "staff" ? "admin-chat" : "chat" },
      });
    }
  }

  const unreadCount = inbox.data?.unreadCount ?? 0;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          size="icon"
          className="relative size-10 rounded-full bg-background shadow-sm"
          aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread messages` : ""}`}
        >
          <Bell className="size-4" />
          {unreadCount > 0 && (
            <span className="absolute -right-1 -top-1 grid min-w-5 place-items-center rounded-full bg-primary px-1 text-[10px] font-semibold leading-5 text-primary-foreground">
              {unreadCount > 99 ? "99+" : unreadCount}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={8}
        className="w-[calc(100vw-2rem)] max-w-[390px] overflow-hidden rounded-2xl p-0 shadow-xl"
      >
        <div className="flex h-12 items-center justify-between border-b px-4">
          <div>
            <div className="text-sm font-semibold">Messages</div>
            <div className="text-[10px] text-muted-foreground">
              {unreadCount > 0 ? `${unreadCount} unread` : "You're all caught up"}
            </div>
          </div>
          <Bell className="size-4 text-muted-foreground" />
        </div>
        <div className="max-h-[420px] overflow-y-auto">
          {inbox.isLoading ? (
            <div className="grid min-h-48 place-items-center">
              <Loader2 className="size-5 animate-spin text-muted-foreground" />
            </div>
          ) : inbox.isError ? (
            <div className="grid min-h-48 place-items-center px-6 text-center text-sm text-muted-foreground">
              Notifications could not be loaded.
            </div>
          ) : inbox.data?.items.length ? (
            inbox.data.items.map((message) => (
              <InboxRow
                key={`${message.source}-${message.id}`}
                message={message}
                role={role}
                onOpen={openMessage}
              />
            ))
          ) : (
            <div className="grid min-h-48 place-items-center px-6 text-center text-sm text-muted-foreground">
              No incoming messages yet.
            </div>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
