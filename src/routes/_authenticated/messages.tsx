import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import {
  ChevronLeft,
  ChevronRight,
  Inbox,
  Loader2,
  MessageSquare,
  Paperclip,
  Search,
} from "lucide-react";
import { useDeferredValue, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  getStaffMessageInbox,
  markStaffInboxMessageRead,
  type MessageInboxType,
  type StaffInboxMessage,
} from "@/features/message-inbox/message-inbox.functions";
import { formatDateTime, formatRelative } from "@/lib/format";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/messages")({
  head: () => ({ meta: [{ title: "Messages — Assignment CRM" }] }),
  component: MessagesPage,
});

function TypeBadge({ type }: { type: StaffInboxMessage["type"] }) {
  return (
    <span
      className={cn(
        "rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide",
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

function MessagesPage() {
  const [type, setType] = useState<MessageInboxType>("all");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const deferredSearch = useDeferredValue(search.trim());
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const loadInbox = useServerFn(getStaffMessageInbox);
  const markRead = useServerFn(markStaffInboxMessageRead);
  const inbox = useQuery({
    queryKey: ["staff-message-inbox", "page", type, deferredSearch, page],
    queryFn: () => loadInbox({ data: { type, search: deferredSearch, page, pageSize: 15 } }),
    placeholderData: keepPreviousData,
    refetchInterval: 15_000,
  });

  useEffect(() => setPage(1), [type, deferredSearch]);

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
        // The chat page retries the read receipt when the message becomes visible.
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

  const unread = inbox.data?.unread;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <div className="grid size-10 place-items-center rounded-xl bg-primary/10 text-primary">
              <MessageSquare className="size-5" />
            </div>
            <div>
              <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">Messages</h1>
              <p className="mt-0.5 text-sm text-muted-foreground">
                Incoming conversations from clients, writers, and Commission Partners.
              </p>
            </div>
          </div>
        </div>
        {inbox.isFetching && !inbox.isLoading && (
          <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Loader2 className="size-3.5 animate-spin" /> Updating
          </span>
        )}
      </div>

      <section className="card-soft overflow-hidden">
        <div className="flex flex-col gap-3 border-b p-4 md:flex-row md:items-center md:justify-between">
          <Tabs
            value={type}
            onValueChange={(value) => setType(value as MessageInboxType)}
            className="w-full md:w-auto"
          >
            <TabsList className="grid w-full grid-cols-4 rounded-full md:w-[480px]">
              {(["all", "writer", "client", "partner"] as const).map((item) => {
                const count = unread?.[item] ?? 0;
                return (
                  <TabsTrigger key={item} value={item} className="rounded-full capitalize">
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
          <div className="relative w-full md:max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search sender, assignment, or message"
              className="rounded-full pl-9"
            />
          </div>
        </div>

        <div aria-live="polite">
          {inbox.isLoading ? (
            <div className="grid min-h-80 place-items-center">
              <Loader2 className="size-6 animate-spin text-muted-foreground" />
            </div>
          ) : inbox.isError ? (
            <div className="grid min-h-80 place-items-center px-6 text-center">
              <div>
                <h2 className="font-semibold">Messages could not be loaded</h2>
                <p className="mt-1 text-sm text-muted-foreground">Please refresh and try again.</p>
                <Button
                  variant="outline"
                  size="sm"
                  className="mt-4 rounded-full"
                  onClick={() => void inbox.refetch()}
                >
                  Try again
                </Button>
              </div>
            </div>
          ) : !inbox.data?.items.length ? (
            <div className="grid min-h-80 place-items-center px-6 text-center">
              <div>
                <Inbox className="mx-auto size-8 text-muted-foreground/60" />
                <h2 className="mt-3 font-semibold">No messages found</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  {deferredSearch
                    ? "Try a different search."
                    : `There are no ${type === "all" ? "incoming" : type} messages yet.`}
                </p>
              </div>
            </div>
          ) : (
            <div className="divide-y">
              {inbox.data.items.map((message) => {
                const initials = message.senderName
                  .split(/\s+/)
                  .slice(0, 2)
                  .map((part) => part[0])
                  .join("")
                  .toUpperCase();
                return (
                  <button
                    key={`${message.type}-${message.id}`}
                    type="button"
                    onClick={() => void openMessage(message)}
                    className={cn(
                      "flex w-full gap-3 px-4 py-4 text-left transition-colors hover:bg-muted/50 md:px-5",
                      !message.readAt && "bg-primary/[0.035]",
                    )}
                  >
                    <span
                      className={cn(
                        "grid size-10 shrink-0 place-items-center rounded-full text-xs font-semibold",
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
                      <span className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                        <span className="flex min-w-0 items-center gap-2">
                          <span className="truncate text-sm font-semibold">
                            {message.senderName}
                          </span>
                          <TypeBadge type={message.type} />
                          {!message.readAt && (
                            <span
                              className="size-2 shrink-0 rounded-full bg-primary"
                              aria-label="Unread"
                            />
                          )}
                        </span>
                        <span
                          className="shrink-0 text-[11px] text-muted-foreground"
                          title={formatDateTime(message.createdAt)}
                        >
                          {formatRelative(message.createdAt)}
                        </span>
                      </span>
                      <span className="mt-1 block truncate text-xs font-medium">
                        {message.assignmentTitle}
                      </span>
                      <span className="mt-1 flex items-center gap-1.5 text-sm text-muted-foreground">
                        {message.hasAttachment && <Paperclip className="size-3.5 shrink-0" />}
                        <span className="line-clamp-2">
                          {message.body ||
                            (message.hasAttachment ? "Sent an attachment" : "New message")}
                        </span>
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {inbox.data && inbox.data.total > 0 && (
            <div className="flex flex-col gap-3 border-t px-4 py-3 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
              <span>
                Showing {(inbox.data.page - 1) * inbox.data.pageSize + 1}–
                {Math.min(inbox.data.page * inbox.data.pageSize, inbox.data.total)} of{" "}
                {inbox.data.total}
              </span>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  className="rounded-full"
                  disabled={inbox.data.page <= 1}
                  onClick={() => setPage((value) => Math.max(1, value - 1))}
                >
                  <ChevronLeft className="size-3.5" /> Previous
                </Button>
                <span className="min-w-16 text-center">
                  {inbox.data.page} / {inbox.data.totalPages}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  className="rounded-full"
                  disabled={inbox.data.page >= inbox.data.totalPages}
                  onClick={() => setPage((value) => value + 1)}
                >
                  Next <ChevronRight className="size-3.5" />
                </Button>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
