import { useNavigate } from "@tanstack/react-router";
import { CalendarClock, UserRound } from "lucide-react";
import { StatusBadge, PriorityBadge } from "@/components/status-badge";
import { Checkbox } from "@/components/ui/checkbox";
import { formatDate, formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { AssignmentDashboardRow } from "../assignment-dashboard.types";
import { AssignmentActionsMenu } from "./assignment-actions-menu";
import { AssignmentFileCell } from "./assignment-file-cell";

function deadlineMeta(deadline: string | null) {
  if (!deadline) return { label: "No deadline", className: "text-muted-foreground" };
  const target = new Date(deadline);
  const today = new Date();
  target.setHours(0, 0, 0, 0);
  today.setHours(0, 0, 0, 0);
  const days = Math.round((target.getTime() - today.getTime()) / 86_400_000);
  if (days < 0) return { label: `${Math.abs(days)}d overdue`, className: "text-destructive" };
  if (days === 0) return { label: "Today", className: "text-destructive" };
  if (days === 1) return { label: "Tomorrow", className: "text-warning-foreground" };
  return { label: `In ${days} days`, className: "text-info" };
}

type WriterOption = { id: string; name: string; writerCode: string };

type Props = {
  row: AssignmentDashboardRow;
  onDownload: (fileId: string) => Promise<void>;
  writers?: WriterOption[];
  onQuickAssign?: (assignmentId: string, writerId: string) => Promise<void>;
  selected?: boolean;
  onToggleSelect?: (id: string) => void;
};

export function AssignmentTableRow({
  row,
  onDownload,
  writers,
  onQuickAssign,
  selected,
  onToggleSelect,
}: Props) {
  const navigate = useNavigate();
  const due = deadlineMeta(row.deadline);
  return (
    <tr
      tabIndex={0}
      className="cursor-pointer border-t border-border transition-colors hover:bg-accent/35 focus:bg-accent/35 focus:outline-none"
      onClick={() => void navigate({ to: "/assignments/$id", params: { id: row.id } })}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          void navigate({ to: "/assignments/$id", params: { id: row.id } });
        }
      }}
    >
      {onToggleSelect && (
        <td className="px-4 py-3.5" onClick={(event) => event.stopPropagation()}>
          <Checkbox
            checked={selected}
            onCheckedChange={() => onToggleSelect(row.id)}
            aria-label={`Select ${row.title}`}
          />
        </td>
      )}
      <td className="px-4 py-3.5 xl:px-5">
        <div className="max-w-56 truncate text-sm font-semibold" title={row.title}>
          {row.title}
        </div>
        <div className="mt-1">
          <PriorityBadge priority={row.priority} />
        </div>
      </td>
      <td className="px-4 py-3.5">
        <AssignmentFileCell row={row} onDownload={onDownload} />
      </td>
      <td className="px-4 py-3.5 text-sm">
        <div className="max-w-36 truncate">{row.client.name}</div>
      </td>
      <td className="px-4 py-3.5 text-sm">
        {row.writer ? (
          <div>
            <div className="max-w-32 truncate">{row.writer.name}</div>
            <div className="text-[11px] text-muted-foreground">{row.writer.writerCode}</div>
          </div>
        ) : (
          <span className="text-xs text-muted-foreground">Unassigned</span>
        )}
      </td>
      <td className="px-4 py-3.5 text-sm">
        <div>{formatDate(row.deadline)}</div>
        <div className={cn("mt-0.5 text-xs font-medium", due.className)}>{due.label}</div>
      </td>
      <td className="px-4 py-3.5">
        <StatusBadge status={row.status} />
      </td>
      <td className="px-4 py-3.5 text-xs text-muted-foreground">
        {row.latestFile ? formatDateTime(row.latestFile.uploadedAt) : "—"}
      </td>
      <td className="px-3 py-3.5 text-right">
        <AssignmentActionsMenu
          row={row}
          onDownload={onDownload}
          writers={writers}
          onQuickAssign={onQuickAssign}
        />
      </td>
    </tr>
  );
}

export function AssignmentMobileCard({
  row,
  onDownload,
  writers,
  onQuickAssign,
  selected,
  onToggleSelect,
}: Props) {
  const navigate = useNavigate();
  const due = deadlineMeta(row.deadline);
  return (
    <article
      className="space-y-4 border-t border-border p-4 first:border-t-0"
      onClick={() => void navigate({ to: "/assignments/$id", params: { id: row.id } })}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          {onToggleSelect && (
            <div
              className="pt-0.5"
              onClick={(event) => event.stopPropagation()}
            >
              <Checkbox
                checked={selected}
                onCheckedChange={() => onToggleSelect(row.id)}
                aria-label={`Select ${row.title}`}
              />
            </div>
          )}
          <div className="min-w-0">
            <h3 className="truncate text-sm font-semibold">{row.title}</h3>
            <div className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
              <UserRound className="size-3" /> {row.client.name}
              <span>·</span> {row.writer?.name ?? "Unassigned"}
            </div>
          </div>
        </div>
        <AssignmentActionsMenu
          row={row}
          onDownload={onDownload}
          writers={writers}
          onQuickAssign={onQuickAssign}
        />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge status={row.status} />
        <PriorityBadge priority={row.priority} />
        <span className={cn("inline-flex items-center gap-1 text-xs font-medium", due.className)}>
          <CalendarClock className="size-3.5" /> {formatDate(row.deadline)} · {due.label}
        </span>
      </div>
      <div onClick={(event) => event.stopPropagation()}>
        <AssignmentFileCell row={row} onDownload={onDownload} />
      </div>
    </article>
  );
}
