import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect } from "react";
import { AlertCircle, Loader2, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { getStaffFileDownloadUrl, updateAssignmentStatus } from "@/lib/assignments.functions";
import { invalidateAssignmentDashboards } from "@/lib/dashboard-invalidation";
import { quickAssignWriterToAssignment } from "@/lib/writerFun/writer-assignments.functions";
import {
  getAssignmentDashboard,
  getAssignmentFilterOptions,
} from "../assignment-dashboard.functions";
import { useAssignmentDashboardFilters } from "../hooks/use-assignment-dashboard-filters";
import { AssignmentEmptyState } from "./assignment-empty-state";
import { AssignmentFilterBar } from "./assignment-filter-bar";
import { AssignmentPagination } from "./assignment-pagination";
import { AssignmentTable } from "./assignment-table";
import { AssignmentTableSkeleton } from "./assignment-table-skeleton";
import type {
  AssignmentDashboardScope,
  AssignmentPageSize,
  AssignmentSort,
} from "../assignment-dashboard.types";

export function AssignmentDashboardPage({
  scope = "active",
}: {
  scope?: AssignmentDashboardScope;
}) {
  const { filters, update, setDeadline, setDateRange, setYear, setMonth, clear } =
    useAssignmentDashboardFilters();
  const queryClient = useQueryClient();
  const loadDashboard = useServerFn(getAssignmentDashboard);
  const loadOptions = useServerFn(getAssignmentFilterOptions);
  const getDownloadUrl = useServerFn(getStaffFileDownloadUrl);
  const doQuickAssign = useServerFn(quickAssignWriterToAssignment);
  const doUpdateStatus = useServerFn(updateAssignmentStatus);
  const timezoneOffsetMinutes = new Date().getTimezoneOffset();

  const dashboard = useQuery({
    queryKey: ["assignments", "dashboard", scope, filters, timezoneOffsetMinutes],
    queryFn: () => loadDashboard({ data: { ...filters, timezoneOffsetMinutes, scope } }),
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

  async function moveToDelivery(assignmentId: string) {
    await doUpdateStatus({ data: { id: assignmentId, status: "delivered" } });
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

  async function downloadFile(fileId: string) {
    try {
      const { url } = await getDownloadUrl({ data: { fileId } });
      window.open(url, "_blank", "noopener,noreferrer");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to download file");
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">
            {scope === "delivered" ? "Delivery" : "Assignments"}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {scope === "delivered"
              ? "Assignments that have been moved to delivery."
              : "Manage deadlines, writers, clients, and assignment files."}
          </p>
        </div>
        {dashboard.isFetching && !dashboard.isLoading && (
          <div className="hidden items-center gap-2 text-xs text-muted-foreground sm:flex">
            <Loader2 className="size-3.5 animate-spin" /> Updating
          </div>
        )}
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
        hideStatusFilter={scope === "delivered"}
        excludeStatus={scope === "active" ? "delivered" : undefined}
      />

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
            <AssignmentTable
              rows={dashboard.data.items}
              total={dashboard.data.total}
              sort={filters.sort}
              onSortChange={(sort: AssignmentSort) => update({ sort })}
              onDownload={downloadFile}
              writers={options.data?.writers}
              onQuickAssign={quickAssign}
              onMoveToDelivery={scope === "active" ? moveToDelivery : undefined}
              showMoveToDelivery={scope === "active"}
            />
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
    </div>
  );
}
