import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { AlertCircle, Loader2, RefreshCw, Trash2, TriangleAlert, X, Kanban, Table2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { getStaffFileDownloadUrl, deleteAssignment, updateAssignmentStatus } from "@/lib/assignments.functions";
import { invalidateAssignmentDashboards } from "@/lib/dashboard-invalidation";
import { quickAssignWriterToAssignment } from "@/lib/writerFun/writer-assignments.functions";
import {
  getAssignmentDashboard,
  getAssignmentFilterOptions,
  getAssignmentsExport,
} from "../assignment-dashboard.functions";
import { useAssignmentDashboardFilters } from "../hooks/use-assignment-dashboard-filters";
import { AssignmentEmptyState } from "./assignment-empty-state";
import { AssignmentFilterBar } from "./assignment-filter-bar";
import { AssignmentPagination } from "./assignment-pagination";
import { AssignmentBoard } from "./assignment-board";
import { AssignmentTable } from "./assignment-table";
import { AssignmentTableSkeleton } from "./assignment-table-skeleton";
import type { AssignmentPageSize, AssignmentSort, AssignmentDashboardStatus } from "../assignment-dashboard.types";

export function AssignmentDashboardPage() {
  const { filters, update, setDeadline, setDateRange, setYear, setMonth, clear } =
    useAssignmentDashboardFilters();
  const queryClient = useQueryClient();
  const loadDashboard = useServerFn(getAssignmentDashboard);
  const loadOptions = useServerFn(getAssignmentFilterOptions);
  const getDownloadUrl = useServerFn(getStaffFileDownloadUrl);
  const doQuickAssign = useServerFn(quickAssignWriterToAssignment);
  const doExport = useServerFn(getAssignmentsExport);
  const doDeleteAssignment = useServerFn(deleteAssignment);
  const changeStatus = useServerFn(updateAssignmentStatus);
  const boardView = filters.view === "board";
  async function moveAssignment(id: string, status: AssignmentDashboardStatus) {
    try {
      await changeStatus({data:{id,status}});
      await queryClient.invalidateQueries();
      toast.success("Assignment status updated");
    } catch (error) { toast.error(error instanceof Error ? error.message : "Cannot move assignment"); }
  }
  const [exporting, setExporting] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [isBulkDeleteOpen, setIsBulkDeleteOpen] = useState(false);
  const [isBulkDeleting, setIsBulkDeleting] = useState(false);
  const timezoneOffsetMinutes = new Date().getTimezoneOffset();

  const dashboard = useQuery({
    queryKey: ["assignments", "dashboard", filters, timezoneOffsetMinutes],
    queryFn: () => loadDashboard({ data: { ...filters, timezoneOffsetMinutes } }),
    placeholderData: keepPreviousData,
  });
  const options = useQuery({
    queryKey: ["assignments", "filter-options"],
    queryFn: () => loadOptions(),
    staleTime: 5 * 60 * 1000,
  });

  async function refreshDashboards() {
    await invalidateAssignmentDashboards(queryClient);
  }

  async function quickAssign(assignmentId: string, writerId: string) {
    await doQuickAssign({ data: { assignmentId, writerId } });
    await refreshDashboards();
  }

  const hasFilters = Boolean(
    filters.search ||
    filters.deadline !== "all" ||
    filters.from ||
    filters.to ||
    filters.year ||
    filters.month ||
    filters.status ||
    filters.priority ||
    filters.writerId ||
    filters.clientId,
  );

  useEffect(() => {
    if (
      dashboard.data &&
      dashboard.data.totalPages > 0 &&
      filters.page > dashboard.data.totalPages
    ) {
      update({ page: 1 }, { preservePage: true });
    }
  }, [dashboard.data, filters.page, update]);

  useEffect(() => {
    setSelectedIds(new Set());
  }, [
    filters.page,
    filters.search,
    filters.status,
    filters.priority,
    filters.clientId,
    filters.writerId,
    filters.sort,
  ]);

  function toggleSelected(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleSelectAll() {
    const rows = dashboard.data?.items ?? [];
    setSelectedIds((prev) => {
      const allSelected = rows.length > 0 && rows.every((row) => prev.has(row.id));
      if (allSelected) return new Set();
      return new Set(rows.map((row) => row.id));
    });
  }

  async function bulkDeleteAssignments() {
    setIsBulkDeleting(true);
    const rows = dashboard.data?.items ?? [];
    const targets = rows.filter((row) => selectedIds.has(row.id));
    const succeeded: string[] = [];
    const failed: { title: string; reason: string }[] = [];

    for (const row of targets) {
      try {
        await doDeleteAssignment({ data: { id: row.id } });
        succeeded.push(row.title);
      } catch (err) {
        failed.push({ title: row.title, reason: err instanceof Error ? err.message : "Failed" });
      }
    }

    setIsBulkDeleting(false);
    setIsBulkDeleteOpen(false);
    setSelectedIds(new Set());
    await refreshDashboards();

    if (failed.length === 0) {
      toast.success(`Deleted ${succeeded.length} assignment${succeeded.length === 1 ? "" : "s"}`);
    } else {
      const skippedList = failed.map((f) => `${f.title} (${f.reason})`).join(", ");
      toast.error(`Deleted ${succeeded.length} of ${targets.length}. Skipped: ${skippedList}`);
    }
  }

  async function downloadFile(fileId: string) {
    try {
      const { url } = await getDownloadUrl({ data: { fileId } });
      window.open(url, "_blank", "noopener,noreferrer");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to download file");
    }
  }

  async function exportAssignments() {
    setExporting(true);
    try {
      const { base64, rowCount } = await doExport();
      const binary = atob(base64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      const blob = new Blob([bytes], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `assignments-export-${new Date().toISOString().slice(0, 10)}.xlsx`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      toast.success(`Exported ${rowCount} assignment${rowCount === 1 ? "" : "s"}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Export failed");
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">Assignments</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Manage deadlines, writers, clients, and assignment files.
          </p>
        </div>
        {dashboard.isFetching && !dashboard.isLoading && (
          <div className="hidden items-center gap-2 text-xs text-muted-foreground sm:flex">
            <Loader2 className="size-3.5 animate-spin" /> Updating
          </div>
        )}
      </div>

      <div className="flex gap-1 rounded-lg border bg-card p-1 w-fit" role="group" aria-label="Assignment view">
        <Button size="sm" variant={boardView?"ghost":"default"} onClick={()=>update({view:"table"},{preservePage:true})}><Table2 className="size-4"/>Table</Button>
        <Button size="sm" variant={boardView?"default":"ghost"} onClick={()=>update({view:"board"},{preservePage:true})}><Kanban className="size-4"/>Board</Button>
      </div>
      <AssignmentFilterBar
        filters={filters}
        options={options.data}
        summary={dashboard.data?.summary}
        onUpdate={update}
        onDeadlineChange={setDeadline}
        onDateRangeChange={setDateRange}
        onYearChange={setYear}
        onMonthChange={setMonth}
        onClear={clear}
      />

      {selectedIds.size > 0 && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-muted/40 px-4 py-2.5">
          <span className="text-sm font-medium">{selectedIds.size} selected</span>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => setSelectedIds(new Set())}>
              <X className="size-3.5" /> Clear
            </Button>
            <Button variant="destructive" size="sm" onClick={() => setIsBulkDeleteOpen(true)}>
              <Trash2 className="size-3.5" /> Delete selected
            </Button>
          </div>
        </div>
      )}

      <section className="card-soft overflow-hidden" aria-live="polite">
        {dashboard.isLoading ? (
          <AssignmentTableSkeleton />
        ) : dashboard.isError ? (
          <div className="grid min-h-72 place-items-center p-8 text-center">
            <div>
              <div className="mx-auto grid size-12 place-items-center rounded-2xl bg-destructive/10">
                <AlertCircle className="size-5 text-destructive" />
              </div>
              <h2 className="mt-4 font-semibold">Unable to load assignments</h2>
              <p className="mt-1 max-w-md text-sm text-muted-foreground">
                {dashboard.error instanceof Error ? dashboard.error.message : "Please try again."}
              </p>
              <Button
                variant="outline"
                size="sm"
                className="mt-4 rounded-full"
                onClick={() => void dashboard.refetch()}
              >
                <RefreshCw className="size-3.5" /> Try again
              </Button>
            </div>
          </div>
        ) : !dashboard.data || dashboard.data.items.length === 0 ? (
          <>
            <div className="border-b border-border px-5 py-3 text-sm font-semibold">
              0 Assignments
            </div>
            <AssignmentEmptyState filtered={hasFilters} onClear={clear} />
          </>
        ) : (
          <>
            {boardView ? <AssignmentBoard rows={dashboard.data.items} total={dashboard.data.total} sort={filters.sort} onSortChange={(sort)=>update({sort})} onExport={exportAssignments} exporting={exporting} onMove={moveAssignment} selectedIds={selectedIds} onToggleSelect={toggleSelected} onToggleSelectAll={toggleSelectAll}/> : <AssignmentTable
              rows={dashboard.data.items}
              total={dashboard.data.total}
              sort={filters.sort}
              onSortChange={(sort: AssignmentSort) => update({ sort })}
              onDownload={downloadFile}
              writers={options.data?.writers}
              onQuickAssign={quickAssign}
              onExport={exportAssignments}
              exporting={exporting}
              selectedIds={selectedIds}
              onToggleSelect={toggleSelected}
              onToggleSelectAll={toggleSelectAll}
            />}
            <AssignmentPagination
              page={dashboard.data.page}
              pageSize={dashboard.data.pageSize}
              total={dashboard.data.total}
              totalPages={dashboard.data.totalPages}
              onPageChange={(page) => update({ page }, { preservePage: true })}
              onPageSizeChange={(pageSize: AssignmentPageSize) => update({ pageSize })}
            />
          </>
        )}
      </section>

      <AlertDialog
        open={isBulkDeleteOpen}
        onOpenChange={(open) => !isBulkDeleting && setIsBulkDeleteOpen(open)}
      >
        <AlertDialogContent className="max-w-sm text-center sm:text-center">
          <div className="mx-auto grid size-11 place-items-center rounded-full bg-destructive/10 text-destructive">
            <TriangleAlert className="size-6" />
          </div>
          <AlertDialogHeader className="text-center sm:text-center">
            <AlertDialogTitle>
              Delete {selectedIds.size} assignment{selectedIds.size === 1 ? "" : "s"}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Assignments and related records will move to the Recycle Bin for 30 days.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="sm:justify-center">
            <AlertDialogCancel disabled={isBulkDeleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={isBulkDeleting}
              onClick={(event) => {
                event.preventDefault();
                void bulkDeleteAssignments();
              }}
            >
              {isBulkDeleting && <Loader2 className="mr-2 size-4 animate-spin" />}
              Yes, delete selected
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
