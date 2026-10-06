import { ArrowDownUp, Download, Loader2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
  onExport,
  exporting,
  selectedIds,
  onToggleSelect,
  onToggleSelectAll,
}: {
  rows: AssignmentDashboardRow[];
  total: number;
  sort: AssignmentSort;
  onSortChange: (sort: AssignmentSort) => void;
  onDownload: (fileId: string) => Promise<void>;
  writers?: WriterOption[];
  onQuickAssign?: (assignmentId: string, writerId: string) => Promise<void>;
  onExport?: () => Promise<void>;
  exporting?: boolean;
  selectedIds?: Set<string>;
  onToggleSelect?: (id: string) => void;
  onToggleSelectAll?: () => void;
}) {
  const topScrollRef = useRef<HTMLDivElement>(null);
  const tableScrollRef = useRef<HTMLDivElement>(null);
  const [tableScrollWidth, setTableScrollWidth] = useState(0);
  const [hasHorizontalOverflow, setHasHorizontalOverflow] = useState(false);
  const allSelected =
    selectedIds != null && rows.length > 0 && rows.every((row) => selectedIds.has(row.id));

  useEffect(() => {
    const tableScroller = tableScrollRef.current;
    if (!tableScroller) return;

    const measure = () => {
      setTableScrollWidth(tableScroller.scrollWidth);
      setHasHorizontalOverflow(tableScroller.scrollWidth > tableScroller.clientWidth + 1);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(tableScroller);
    const table = tableScroller.querySelector("table");
    if (table) observer.observe(table);
    measure();

    return () => observer.disconnect();
  }, [rows]);

  useEffect(() => {
    if (topScrollRef.current && tableScrollRef.current) {
      topScrollRef.current.scrollLeft = tableScrollRef.current.scrollLeft;
    }
  }, [tableScrollWidth]);

  function syncHorizontalScroll(source: HTMLDivElement, target: HTMLDivElement | null) {
    if (target && target.scrollLeft !== source.scrollLeft) {
      target.scrollLeft = source.scrollLeft;
    }
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3 md:px-5">
        <div className="text-sm font-semibold">
          {total} Assignment{total === 1 ? "" : "s"}
        </div>
        <div className="flex w-full items-center gap-2 text-xs text-muted-foreground sm:w-auto">
          <ArrowDownUp className="size-3.5" /> Sort by
          <Select value={sort} onValueChange={(value) => onSortChange(value as AssignmentSort)}>
            <SelectTrigger className="h-8 min-w-0 flex-1 border-0 shadow-none sm:w-40 sm:flex-none">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="newest">Newest first</SelectItem>
              <SelectItem value="oldest">Oldest first</SelectItem>
              <SelectItem value="deadline_soonest">Deadline soonest</SelectItem>
              <SelectItem value="deadline_latest">Deadline latest</SelectItem>
            </SelectContent>
          </Select>
          {onExport && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 rounded-full"
              disabled={exporting}
              onClick={onExport}
            >
              {exporting ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Download className="size-3.5" />
              )}
              Export
            </Button>
          )}
        </div>
      </div>

      {hasHorizontalOverflow && (
        <div className="hidden border-b border-border bg-muted/20 px-1 pt-1 lg:block">
          <div
            ref={topScrollRef}
            className="h-4 overflow-x-auto"
            onScroll={(event) => syncHorizontalScroll(event.currentTarget, tableScrollRef.current)}
            aria-label="Scroll assignments table horizontally"
          >
            <div className="h-px" style={{ width: tableScrollWidth }} />
          </div>
        </div>
      )}

      <div
        ref={tableScrollRef}
        className="hidden overflow-x-auto lg:block"
        onScroll={(event) => syncHorizontalScroll(event.currentTarget, topScrollRef.current)}
      >
        <table className="w-full min-w-[1320px] text-left">
          <thead className="bg-muted/35 text-[11px] uppercase tracking-wide text-muted-foreground">
            <tr>
              {onToggleSelectAll && (
                <th className="w-10 px-4 py-3">
                  <Checkbox
                    checked={allSelected}
                    onCheckedChange={onToggleSelectAll}
                    aria-label="Select all"
                  />
                </th>
              )}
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
                selected={selectedIds?.has(row.id)}
                onToggleSelect={onToggleSelect}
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
            selected={selectedIds?.has(row.id)}
            onToggleSelect={onToggleSelect}
          />
        ))}
      </div>
    </>
  );
}
