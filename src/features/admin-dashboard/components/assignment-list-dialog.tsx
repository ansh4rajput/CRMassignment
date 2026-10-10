import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AlertCircle, RefreshCw, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { getStaffFileDownloadUrl } from "@/lib/assignments.functions";
import {
  getAssignmentDashboard,
  getAssignmentFilterOptions,
} from "../../assignment-dashboard/assignment-dashboard.functions";
import { useLocalAssignmentFilters } from "../../assignment-dashboard/hooks/use-local-assignment-filters";
import { AssignmentEmptyState } from "../../assignment-dashboard/components/assignment-empty-state";
import { AssignmentFilterBar } from "../../assignment-dashboard/components/assignment-filter-bar";
import { AssignmentPagination } from "../../assignment-dashboard/components/assignment-pagination";
import { AssignmentTable } from "../../assignment-dashboard/components/assignment-table";
import { AssignmentTableSkeleton } from "../../assignment-dashboard/components/assignment-table-skeleton";
import type {
  AssignmentDashboardFilters,
  AssignmentPageSize,
  AssignmentSort,
} from "../../assignment-dashboard/assignment-dashboard.types";

export type StatCard = { label: string; value: string | number };

export function AssignmentListDialog({
  open,
  onClose,
  icon: Icon,
  title,
  description,
  initialFilters,
  stats,
  showFilters = true,
}: {
  open: boolean;
  onClose: () => void;
  icon: LucideIcon;
  title: string;
  description: string;
  initialFilters: Partial<AssignmentDashboardFilters>;
  stats: StatCard[];
  showFilters?: boolean;
}) {
  const { filters, update, setDeadline, setDateRange, setYear, setMonth, clear } =
    useLocalAssignmentFilters(initialFilters);
  const loadDashboard = useServerFn(getAssignmentDashboard);
  const loadOptions = useServerFn(getAssignmentFilterOptions);
  const getDownloadUrl = useServerFn(getStaffFileDownloadUrl);
  const timezoneOffsetMinutes = new Date().getTimezoneOffset();

  const dashboard = useQuery({
    queryKey: ["assignment-list-dialog", title, filters, timezoneOffsetMinutes],
    queryFn: () => loadDashboard({ data: { ...filters, timezoneOffsetMinutes } }),
    placeholderData: keepPreviousData,
    enabled: open,
  });
  const options = useQuery({
    queryKey: ["assignment-list-dialog", "filter-options"],
    queryFn: () => loadOptions(),
    staleTime: 5 * 60 * 1000,
    enabled: open,
  });

  const hasFilters = Boolean(
    filters.search ||
    filters.deadline !== (initialFilters.deadline ?? "all") ||
    filters.from ||
    filters.to ||
    filters.year ||
    filters.month ||
    filters.status ||
    filters.priority ||
    filters.writerId ||
    filters.clientId,
  );

  async function downloadFile(fileId: string) {
    try {
      const { url } = await getDownloadUrl({ data: { fileId } });
      window.open(url, "_blank", "noopener,noreferrer");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to download file");
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="flex max-h-[90vh] w-[95vw] max-w-5xl flex-col overflow-hidden">
        <DialogHeader className="flex-row items-start gap-3 space-y-0">
          <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent">
            <Icon className="size-5" />
          </div>
          <div className="min-w-0 text-left">
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </div>
        </DialogHeader>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {stats.map((stat) => (
            <div key={stat.label} className="card-soft p-3 text-center">
              <div className="text-lg font-semibold">{stat.value}</div>
              <div className="mt-0.5 text-xs text-muted-foreground">{stat.label}</div>
            </div>
          ))}
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto">
          {showFilters ? (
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
          ) : null}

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
                    {dashboard.error instanceof Error
                      ? dashboard.error.message
                      : "Please try again."}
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
                  onSortChange={(sort: AssignmentSort) => update({ sort }, { preservePage: true })}
                  onDownload={downloadFile}
                  writers={options.data?.writers}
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
      </DialogContent>
    </Dialog>
  );
}
