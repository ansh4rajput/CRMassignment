import { ArrowDownUp } from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { AssignmentDashboardRow, AssignmentSort } from "../assignment-dashboard.types";
import { AssignmentMobileCard, AssignmentTableRow } from "./assignment-table-row";

type WriterOption = { id: string; name: string; writerCode: string };

export function AssignmentTable({
  rows,
  total,
  sort,
  onSortChange,
  onDownload,
  writers,
  onQuickAssign,
  onMoveToDelivery,
  showMoveToDelivery,
}: {
  rows: AssignmentDashboardRow[];
  total: number;
  sort: AssignmentSort;
  onSortChange: (sort: AssignmentSort) => void;
  onDownload: (fileId: string) => Promise<void>;
  writers?: WriterOption[];
  onQuickAssign?: (assignmentId: string, writerId: string) => Promise<void>;
  onMoveToDelivery?: (assignmentId: string) => Promise<void>;
  showMoveToDelivery?: boolean;
}) {
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3 md:px-5">
        <div className="text-sm font-semibold">
          {total} Assignment{total === 1 ? "" : "s"}
        </div>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <ArrowDownUp className="size-3.5" /> Sort by
          <Select value={sort} onValueChange={(value) => onSortChange(value as AssignmentSort)}>
            <SelectTrigger className="h-8 w-40 border-0 shadow-none">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="newest">Newest first</SelectItem>
              <SelectItem value="oldest">Oldest first</SelectItem>
              <SelectItem value="deadline_soonest">Deadline soonest</SelectItem>
              <SelectItem value="deadline_latest">Deadline latest</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="hidden overflow-x-auto lg:block">
        <table className="w-full min-w-[1320px] text-left">
          <thead className="bg-muted/35 text-[11px] uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="px-5 py-3 font-medium">Assignment name</th>
              <th className="px-4 py-3 font-medium">File</th>
              <th className="px-4 py-3 font-medium">Client</th>
              <th className="px-4 py-3 font-medium">Writer</th>
              <th className="px-4 py-3 font-medium">Deadline</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 font-medium">Upload date</th>
              <th className="px-3 py-3 text-right font-medium">Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <AssignmentTableRow
                key={row.id}
                row={row}
                onDownload={onDownload}
                writers={writers}
                onQuickAssign={onQuickAssign}
                onMoveToDelivery={onMoveToDelivery}
                showMoveToDelivery={showMoveToDelivery}
              />
            ))}
          </tbody>
        </table>
      </div>

      <div className="lg:hidden">
        {rows.map((row) => (
          <AssignmentMobileCard
            key={row.id}
            row={row}
            onDownload={onDownload}
            writers={writers}
            onQuickAssign={onQuickAssign}
            onMoveToDelivery={onMoveToDelivery}
            showMoveToDelivery={showMoveToDelivery}
          />
        ))}
      </div>
    </>
  );
}
