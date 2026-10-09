import type { ConversationActivity } from "@/lib/chat-presence.functions";
import { formatRelative } from "@/lib/format";
import { cn } from "@/lib/utils";

function TypingDots() {
  return (
    <span className="ml-1 inline-flex items-end gap-0.5" aria-hidden="true">
      {[0, 1, 2].map((dot) => (
        <span
          key={dot}
          className="size-1 animate-bounce rounded-full bg-primary"
          style={{ animationDelay: `${dot * 120}ms` }}
        />
      ))}
    </span>
  );
}

export function ConversationActivityStatus({
  activity,
  loading,
}: {
  activity?: ConversationActivity;
  loading: boolean;
}) {
  const typing = activity?.typing ?? false;
  const online = activity?.online ?? false;
  const name = activity?.name ?? "Contact";

  return (
    <div
      className="flex min-h-10 items-center gap-2 border-b border-border bg-background/80 px-4 py-2 text-xs md:px-6"
      aria-live="polite"
    >
      <span
        className={cn(
          "size-2 shrink-0 rounded-full",
          online ? "bg-emerald-500" : "bg-muted-foreground/40",
        )}
      />
      {loading && !activity ? (
        <span className="text-muted-foreground">Checking activity…</span>
      ) : typing ? (
        <span className="font-medium text-primary">
          {name} is typing
          <TypingDots />
        </span>
      ) : online ? (
        <span>
          <span className="font-medium">{name}</span>
          <span className="text-muted-foreground"> is online</span>
        </span>
      ) : (
        <span>
          <span className="font-medium">{name}</span>
          <span className="text-muted-foreground">
            {activity?.lastActiveAt
              ? ` · Last active ${formatRelative(activity.lastActiveAt)}`
              : " · Offline"}
          </span>
        </span>
      )}
    </div>
  );
}
