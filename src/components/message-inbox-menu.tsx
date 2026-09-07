import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, MessageSquare, Paperclip } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  getStaffMessageInbox,
  markStaffInboxMessageRead,
  type MessageInboxType,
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

function InboxRow({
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
        "flex w-full gap-3 border-b px-4 py-3 text-left transition-colors last:border-b-0 hover:bg-muted/60",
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

export function MessageInboxMenu() {
  const [open, setOpen] = useState(false);
  const [type, setType] = useState<MessageInboxType>("all");
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const loadInbox = useServerFn(getStaffMessageInbox);
  const markRead = useServerFn(markStaffInboxMessageRead);
  const inbox = useQuery({
    queryKey: ["staff-message-inbox", "menu", type],
    queryFn: () => loadInbox({ data: { type, search: "", page: 1, pageSize: 6 } }),
    refetchInterval: 15_000,
  });
  const unread = inbox.data?.unread;

  async function openMessage(message: StaffInboxMessage) {
    setOpen(false);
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
        // The destination chat performs its own read-receipt update, so navigation
        // should still continue if this eager update fails.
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
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          size="icon"
          className="relative size-10 rounded-full bg-background shadow-sm"
          aria-label={`Messages${unread?.all ? `, ${unread.all} unread` : ""}`}
        >
          <MessageSquare className="size-4" />
          {!!unread?.all && (
            <span className="absolute -right-1 -top-1 grid min-w-5 place-items-center rounded-full bg-primary px-1 text-[10px] font-semibold leading-5 text-primary-foreground">
              {unread.all > 99 ? "99+" : unread.all}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={8}
        className="w-[calc(100vw-2rem)] max-w-[390px] overflow-hidden rounded-2xl p-0 shadow-xl"
      >
        <Tabs value={type} onValueChange={(value) => setType(value as MessageInboxType)}>
          <TabsList className="grid h-12 w-full grid-cols-4 rounded-none border-b bg-background p-0">
            {(["all", "writer", "client", "partner"] as const).map((item) => {
              const count = unread?.[item] ?? 0;
              return (
                <TabsTrigger
                  key={item}
                  value={item}
                  className="h-12 rounded-none border-b-2 border-transparent capitalize data-[state=active]:border-primary data-[state=active]:shadow-none"
                >
                  {item}
                  {count > 0 && (
                    <span className="ml-1.5 rounded-full bg-primary/10 px-1.5 py-0.5 text-[10px] text-primary">
                      {count}
                    </span>
                  )}
                </TabsTrigger>
              );
            })}
          </TabsList>
        </Tabs>

        <div className="max-h-[420px] overflow-y-auto">
          {inbox.isLoading ? (
            <div className="grid min-h-48 place-items-center">
              <Loader2 className="size-5 animate-spin text-muted-foreground" />
            </div>
          ) : inbox.isError ? (
            <div className="grid min-h-48 place-items-center px-6 text-center text-sm text-muted-foreground">
              Messages could not be loaded.
            </div>
          ) : inbox.data?.items.length ? (
            inbox.data.items.map((message) => (
              <InboxRow
                key={`${message.type}-${message.id}`}
                message={message}
                onOpen={openMessage}
              />
            ))
          ) : (
            <div className="grid min-h-48 place-items-center px-6 text-center text-sm text-muted-foreground">
              No {type === "all" ? "incoming" : type} messages yet.
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => {
            setOpen(false);
            void navigate({ to: "/messages" });
          }}
          className="h-12 w-full border-t text-xs font-semibold text-primary transition-colors hover:bg-muted/60"
        >
          View all messages
        </button>
      </PopoverContent>
    </Popover>
  );
}
