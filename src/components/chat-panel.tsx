import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Send, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { formatDateTime, groupByDay } from "@/lib/format";

export type ChatMessage = {
  id: string;
  assignment_id: string;
  sender_type: "staff" | "client";
  sender_name: string;
  body: string | null;
  created_at: string;
};

export function ChatPanel({
  me,
  send,
  initialMessages,
  refetch,
}: {
  me: { type: "staff" | "client"; name: string };
  send: (body: string) => Promise<void>;
  initialMessages: ChatMessage[];
  refetch?: () => void;
}) {
  const [messages, setMessages] = useState<ChatMessage[]>(initialMessages);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => { setMessages(initialMessages); }, [initialMessages]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages]);

  async function onSend() {
    const body = text.trim();
    if (!body) return;
    setSending(true);
    try {
      await send(body);
      setText("");
      refetch?.();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to send");
    } finally {
      setSending(false);
    }
  }

  const groups = groupByDay(messages);

  return (
    <div className="card-soft flex h-[70vh] flex-col overflow-hidden md:h-[600px]">
      <div ref={scrollRef} className="flex-1 space-y-4 overflow-y-auto bg-muted/20 px-4 py-4 md:px-6">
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
            {group.items.map((m) => {
              const mine = m.sender_type === me.type;
              return (
                <div key={m.id} className={cn("flex", mine ? "justify-end" : "justify-start")}>
                  <div
                    className={cn(
                      "max-w-[78%] rounded-2xl px-3.5 py-2 text-sm leading-relaxed shadow-[var(--shadow-soft)]",
                      mine
                        ? "rounded-br-md bg-primary text-primary-foreground"
                        : "rounded-bl-md bg-background text-foreground",
                    )}
                  >
                    {!mine && (
                      <div className="mb-0.5 text-[11px] font-medium text-muted-foreground">
                        {m.sender_name}
                      </div>
                    )}
                    <div className="whitespace-pre-wrap break-words">{m.body}</div>
                    <div className={cn("mt-1 text-right text-[10px]", mine ? "text-primary-foreground/70" : "text-muted-foreground")}>
                      {formatDateTime(m.created_at)}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ))}
      </div>
      <div className="border-t border-border bg-background p-3">
        <div className="flex items-end gap-2">
          <Textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                onSend();
              }
            }}
            placeholder="Type a message…"
            rows={1}
            className="max-h-32 min-h-[44px] resize-none rounded-2xl"
          />
          <Button onClick={onSend} disabled={sending || !text.trim()} size="icon" className="size-11 shrink-0 rounded-full">
            {sending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
          </Button>
        </div>
      </div>
    </div>
  );
}
