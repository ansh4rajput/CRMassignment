import { CheckCircle2, MessageSquare, Upload, Sparkles, Clock, Circle } from "lucide-react";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

export type TimelineEvent = {
  id: string;
  event_type: string;
  description: string;
  actor_name: string | null;
  actor_type: string | null;
  created_at: string;
};

const ICONS: Record<string, React.ElementType> = {
  created: Sparkles,
  message: MessageSquare,
  file_uploaded: Upload,
  status_changed: Clock,
  completed: CheckCircle2,
};

export function TimelinePanel({ events }: { events: TimelineEvent[] }) {
  if (events.length === 0) {
    return <div className="card-soft p-8 text-center text-sm text-muted-foreground">No activity yet.</div>;
  }
  return (
    <ol className="relative space-y-4 border-l border-border pl-6">
      {events.map((e) => {
        const Icon = ICONS[e.event_type] ?? Circle;
        const done = e.event_type === "completed";
        return (
          <li key={e.id} className="relative">
            <span
              className={cn(
                "absolute -left-[34px] grid size-8 place-items-center rounded-full border border-border bg-background",
                done && "border-success bg-success text-success-foreground",
              )}
            >
              <Icon className="size-4" />
            </span>
            <div className="card-soft p-3.5">
              <div className="text-sm font-medium">{e.description}</div>
              <div className="mt-1 text-xs text-muted-foreground">
                {e.actor_name && <>{e.actor_name} · </>}
                {formatDateTime(e.created_at)}
              </div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
