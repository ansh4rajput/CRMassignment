import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import {
  getDueTodayStats,
  getOverdueStats,
} from "@/features/assignment-dashboard/assignment-dashboard.functions";
import { AssignmentListDialog } from "./assignment-list-dialog";
import {
  AlertCircle,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  CircleDollarSign,
  Clock3,
  FileUp,
  Filter,
  ListTodo,
  MessageSquare,
  RefreshCw,
  SlidersHorizontal,
  UserRound,
  Trophy,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/status-badge";
import { formatDate, formatPrice, formatRelative, STATUS_LABEL } from "@/lib/format";
import { cn } from "@/lib/utils";
import { getAdminWordCountReport } from "@/lib/word-count.functions";
import { parseAssignmentDashboardSearch } from "@/features/assignment-dashboard/assignment-dashboard.filters";
import {
  getAdminDashboardActivity,
  getAdminDashboardDeadlines,
  getAdminDashboardFilterOptions,
  getAdminDashboardOverview,
  getAdminDashboardPayments,
  getAdminDashboardWorkload,
  getAdminRecentOverdueAssignments,
  getAdminToBeContinuedAssignments,
} from "../admin-dashboard.functions";
import type { DashboardSearch, ReportingPeriod } from "../admin-dashboard.types";
import { useAdminDashboardFilters } from "../hooks/use-admin-dashboard-filters";
import {
  ActivityFilterSheet,
  DeadlineFilterSheet,
  PaymentFilterSheet,
  WorkloadFilterSheet,
} from "./dashboard-filter-forms";
import { GlobalSearchBar } from "./global-search-bar";
import { MessageInboxMenu } from "@/components/message-inbox-menu";
import { ThemeMenu } from "@/components/theme-menu";
import { UpcomingDeadlinesList } from "./upcoming-deadlines-list";
import { OverdueAssignmentsList } from "./overdue-assignments-list";
import { StorageUsageIndicators } from "./storage-usage-indicators";
import { RecentCrmActivity } from "@/features/crm-admin/components/crm-admin-pages";

type Drawer = "deadlines" | "payments" | "activity" | "workload" | null;
const periodLabels: Record<ReportingPeriod, string> = {
  today: "Today",
  this_week: "This week",
  this_month: "This month",
  last_30_days: "Last 30 days",
  this_year: "This year",
  custom: "Custom range",
};

function dashboardMonth() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

function moveDashboardMonth(month: string, amount: number) {
  const [year, monthNumber] = month.split("-").map(Number);
  const value = new Date(year, monthNumber - 1 + amount, 1);
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}`;
}

function Widget({
  title,
  count,
  filters,
  active,
  onFilter,
  children,
  className,
}: {
  title: string;
  count?: number;
  filters?: number;
  active?: boolean;
  onFilter?: () => void;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      className={cn("card-soft overflow-hidden", active && "ring-2 ring-primary/70", className)}
    >
      <header className="flex h-12 items-center justify-between border-b px-4">
        <div className="flex items-center gap-2 text-sm font-semibold">
          {title}
          {count != null && (
            <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
              {count}
            </span>
          )}
        </div>
        {onFilter && (
          <Button variant="ghost" size="sm" className="h-8 gap-1.5" onClick={onFilter}>
            <Filter className="size-3.5" />
            {filters ? (
              <span className="grid size-5 place-items-center rounded-full bg-primary text-[10px] text-primary-foreground">
                {filters}
              </span>
            ) : (
              <span className="hidden sm:inline">Filter</span>
            )}
          </Button>
        )}
      </header>
      {children}
    </section>
  );
}

function LoadingRows() {
  return (
    <div className="space-y-3 p-4">
      {[1, 2, 3, 4].map((x) => (
        <Skeleton key={x} className="h-7 w-full" />
      ))}
    </div>
  );
}
function Empty({ text }: { text: string }) {
  return (
    <div className="grid min-h-36 place-items-center p-6 text-center text-sm text-muted-foreground">
      {text}
    </div>
  );
}
function FilterCount({ values }: { values: boolean[] }) {
  return values.filter(Boolean).length;
}

export function AdminDashboardPage() {
  const navigate = useNavigate();
  const { filters, update } = useAdminDashboardFilters();
  const [drawer, setDrawer] = useState<Drawer>(null);
  const [rankingMonth, setRankingMonth] = useState(dashboardMonth);
  const [rankingMetric, setRankingMetric] = useState<"completed" | "assigned" | "monthly">(
    "completed",
  );
  const [activeModal, setActiveModal] = useState<"active" | "due-today" | "overdue" | null>(null);
  const timezoneOffsetMinutes = new Date().getTimezoneOffset();
  const overviewFn = useServerFn(getAdminDashboardOverview),
    deadlinesFn = useServerFn(getAdminDashboardDeadlines),
    paymentsFn = useServerFn(getAdminDashboardPayments),
    activityFn = useServerFn(getAdminDashboardActivity),
    workloadFn = useServerFn(getAdminDashboardWorkload),
    optionsFn = useServerFn(getAdminDashboardFilterOptions),
    wordCountFn = useServerFn(getAdminWordCountReport),
    recentOverdueFn = useServerFn(getAdminRecentOverdueAssignments),
    toBeContinuedFn = useServerFn(getAdminToBeContinuedAssignments),
    dueTodayStatsFn = useServerFn(getDueTodayStats),
    overdueStatsFn = useServerFn(getOverdueStats);
  const period = {
    period: filters.period,
    periodFrom: filters.periodFrom,
    periodTo: filters.periodTo,
    timezoneOffsetMinutes,
  };
  const overview = useQuery({
    queryKey: ["admin-dashboard", "overview", period],
    queryFn: () => overviewFn({ data: period }),
    placeholderData: keepPreviousData,
  });
  const dueTodayStats = useQuery({
    queryKey: ["admin-dashboard", "due-today-stats", timezoneOffsetMinutes],
    queryFn: () => dueTodayStatsFn({ data: { timezoneOffsetMinutes } }),
    enabled: activeModal === "due-today",
  });
  const overdueStats = useQuery({
    queryKey: ["admin-dashboard", "overdue-stats", timezoneOffsetMinutes],
    queryFn: () => overdueStatsFn({ data: { timezoneOffsetMinutes } }),
    enabled: activeModal === "overdue",
  });
  const recentOverdue = useQuery({
    queryKey: ["admin-dashboard", "recent-overdue", timezoneOffsetMinutes],
    queryFn: () => recentOverdueFn({ data: { timezoneOffsetMinutes } }),
  });
  const toBeContinued = useQuery({
    queryKey: ["admin-dashboard", "to-be-continued"],
    queryFn: () => toBeContinuedFn(),
  });
  const deadlineInput = {
    deadlineScope: filters.deadlineScope,
    deadlinePriority: filters.deadlinePriority,
    deadlineWriterId: filters.deadlineWriterId,
    deadlineClientId: filters.deadlineClientId,
    deadlineStatus: filters.deadlineStatus,
    deadlineSort: filters.deadlineSort,
    timezoneOffsetMinutes,
  };
  const deadlines = useQuery({
    queryKey: ["admin-dashboard", "deadlines", deadlineInput],
    queryFn: () => deadlinesFn({ data: deadlineInput }),
    placeholderData: keepPreviousData,
  });
  const paymentInput = {
    ...period,
    paymentStatus: filters.paymentStatus,
    paymentClientId: filters.paymentClientId,
    paymentFrom: filters.paymentFrom,
    paymentTo: filters.paymentTo,
    paymentMin: filters.paymentMin,
    paymentMax: filters.paymentMax,
    paymentSort: filters.paymentSort,
    paymentAssignmentStatus: filters.paymentAssignmentStatus,
  };
  const payments = useQuery({
    queryKey: ["admin-dashboard", "payments", paymentInput],
    queryFn: () => paymentsFn({ data: paymentInput }),
    placeholderData: keepPreviousData,
  });
  const activityInput = {
    ...period,
    activityTypes: filters.activityTypes,
    activityActor: filters.activityActor,
    activityFrom: filters.activityFrom,
    activityTo: filters.activityTo,
    activitySearch: filters.activitySearch,
    activityClientId: filters.activityClientId,
    activitySort: filters.activitySort,
  };
  const activity = useQuery({
    queryKey: ["admin-dashboard", "activity", activityInput],
    queryFn: () => activityFn({ data: activityInput }),
    placeholderData: keepPreviousData,
  });
  const workloadInput = {
    workloadWriterId: filters.workloadWriterId,
    workloadStatus: filters.workloadStatus,
    workloadDueThisWeek: filters.workloadDueThisWeek,
    workloadMinActive: filters.workloadMinActive,
    workloadMaxActive: filters.workloadMaxActive,
    workloadSort: filters.workloadSort,
    timezoneOffsetMinutes,
  };
  const workload = useQuery({
    queryKey: ["admin-dashboard", "workload", workloadInput],
    queryFn: () => workloadFn({ data: workloadInput }),
    placeholderData: keepPreviousData,
  });
  const options = useQuery({
    queryKey: ["admin-dashboard", "options"],
    queryFn: () => optionsFn(),
    staleTime: 300000,
  });
  const wordCount = useQuery({
    queryKey: ["admin-dashboard", "word-count-ranking", rankingMonth],
    queryFn: () => wordCountFn({ data: { month: rankingMonth } }),
    refetchOnWindowFocus: "always",
  });
  const wordCountRanking = [...(wordCount.data?.writers ?? [])]
    .filter(
      (writer) =>
        writer.assignedWords > 0 || writer.completedWords > 0 || writer.monthlyTrackedWords > 0,
    )
    .sort((a, b) => {
      const aValue =
        rankingMetric === "completed"
          ? a.completedWords
          : rankingMetric === "monthly"
            ? a.monthlyTrackedWords
            : a.assignedWords;
      const bValue =
        rankingMetric === "completed"
          ? b.completedWords
          : rankingMetric === "monthly"
            ? b.monthlyTrackedWords
            : b.assignedWords;
      return bValue - aValue;
    })
    .slice(0, 5);

  const deadlineCount = FilterCount({
    values: [
      filters.deadlineScope !== "upcoming",
      !!filters.deadlinePriority,
      !!filters.deadlineWriterId,
      !!filters.deadlineClientId,
      !!filters.deadlineStatus,
      filters.deadlineSort !== "nearest",
    ],
  });
  const paymentCount = FilterCount({
    values: [
      filters.paymentStatus !== "all",
      !!filters.paymentClientId,
      !!filters.paymentFrom || !!filters.paymentTo,
      filters.paymentMin != null || filters.paymentMax != null,
      filters.paymentSort !== "highest",
      !!filters.paymentAssignmentStatus,
    ],
  });
  const activityCount = FilterCount({
    values: [
      filters.activityTypes !== "message,payment,file,status,writer",
      filters.activityActor !== "all",
      !!filters.activityFrom || !!filters.activityTo,
      !!filters.activitySearch,
      !!filters.activityClientId,
      filters.activitySort !== "latest",
    ],
  });
  const workloadCount = FilterCount({
    values: [
      !!filters.workloadWriterId,
      filters.workloadStatus !== "all",
      filters.workloadDueThisWeek,
      filters.workloadMinActive !== 0 || filters.workloadMaxActive != null,
      filters.workloadSort !== "most_active",
    ],
  });
  const maxStatus = Math.max(1, ...(overview.data?.statuses.map((x) => x.count) ?? [1]));

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">Dashboard</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Overview of your assignment operations.
          </p>
        </div>
        <div className="flex flex-col items-end gap-2 self-end">
          <StorageUsageIndicators />
          <div className="flex items-center gap-2">
            <ReportingPeriodPicker filters={filters} onChange={update} />
            <MessageInboxMenu />
            <ThemeMenu />
          </div>
        </div>
      </div>
      <GlobalSearchBar />
      <div className="flex justify-end"><Button variant="outline" size="sm" asChild><Link to="/assignments" search={parseAssignmentDashboardSearch({view:"board"})}>Open assignment board</Link></Button></div>
      {overview.isError && (
        <div className="flex items-center gap-2 rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
          <AlertCircle className="size-4" />
          Dashboard data could not be loaded.
          <Button variant="ghost" size="sm" onClick={() => void overview.refetch()}>
            <RefreshCw className="size-3.5" />
            Retry
          </Button>
        </div>
      )}
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Kpi
          icon={ListTodo}
          tone="blue"
          label="Active assignments"
          value={overview.data?.active}
          note={`${overview.data?.createdInPeriod ?? 0} created ${periodLabels[filters.period].toLowerCase()}`}
          loading={overview.isLoading}
          onClick={() => setActiveModal("active")}
        />
        <Kpi
          icon={CalendarDays}
          tone="orange"
          label="Due today"
          value={overview.data?.dueToday}
          note={`${overview.data?.urgentToday ?? 0} urgent`}
          loading={overview.isLoading}
          onClick={() => setActiveModal("due-today")}
        />
        <Kpi
          icon={Clock3}
          tone="red"
          label="Overdue"
          value={overview.data?.overdue}
          note={
            overview.data?.oldestOverdueDays
              ? `Oldest: ${overview.data.oldestOverdueDays} days`
              : "Nothing overdue"
          }
          loading={overview.isLoading}
          onClick={() => setActiveModal("overdue")}
        />
        <Kpi
          icon={CircleDollarSign}
          tone="green"
          label="Outstanding payment"
          value={
            overview.data
              ? overview.data.outstandingByCurrency.length === 1
                ? formatPrice(
                    overview.data.outstandingByCurrency[0].amount,
                    overview.data.outstandingByCurrency[0].currency,
                  )
                : overview.data.outstandingByCurrency.length > 1
                  ? `${overview.data.outstandingByCurrency.length} currencies`
                  : formatPrice(0)
              : undefined
          }
          note={`Across ${overview.data?.outstandingAssignments ?? 0} assignments`}
          loading={overview.isLoading}
          onClick={() => void navigate({ to: "/payments" })}
        />
      </div>
      <div className="grid gap-5 xl:grid-cols-2">
        <Widget title="Overdue & past-deadline history" count={recentOverdue.data?.total}>
          {recentOverdue.isLoading ? (
            <LoadingRows />
          ) : !recentOverdue.data?.items.length ? (
            <Empty text="There are no assignments with past deadlines." />
          ) : (
            <OverdueAssignmentsList
              items={recentOverdue.data.items}
              onViewAll={() => setActiveModal("overdue")}
            />
          )}
        </Widget>
        <Widget
          title="Upcoming deadlines"
          count={deadlines.data?.length}
          filters={deadlineCount}
          active={drawer === "deadlines"}
          onFilter={() => setDrawer("deadlines")}
        >
          {deadlines.isLoading ? (
            <LoadingRows />
          ) : !deadlines.data?.length ? (
            <Empty text="No deadlines match these filters." />
          ) : (
            <UpcomingDeadlinesList items={deadlines.data} />
          )}
        </Widget>
        <Widget title="To be continued" count={toBeContinued.data?.length}>
          {toBeContinued.isLoading ? (
            <LoadingRows />
          ) : !toBeContinued.data?.length ? (
            <Empty text="No assignments are marked To be continued." />
          ) : (
            <div className="max-h-[300px] divide-y overflow-y-auto overscroll-contain">
              {toBeContinued.data.map((item) => (
                <Link
                  key={item.assignmentId}
                  to="/assignments/$id"
                  params={{ id: item.assignmentId }}
                  className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 text-xs transition-colors [contain-intrinsic-size:auto_52px] [content-visibility:auto] hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                >
                  <div className="min-w-0">
                    <div className="truncate font-medium">{item.title}</div>
                    <div className="truncate text-[10px] text-muted-foreground">
                      {item.clientName} · {item.writerName ?? "Unassigned"}
                    </div>
                  </div>
                  <div className="text-right text-[10px] text-muted-foreground">
                    {item.deadline ? (
                      <>
                        <span className="block">Due</span>
                        <span className="font-medium text-foreground">
                          {formatDate(item.deadline, { month: "short", day: "numeric" })}
                        </span>
                      </>
                    ) : (
                      "No deadline"
                    )}
                  </div>
                </Link>
              ))}
            </div>
          )}
        </Widget>
        <Widget title="Assignment status breakdown">
          {overview.isLoading ? (
            <LoadingRows />
          ) : (
            <div className="space-y-3 p-4">
              {overview.data?.statuses.map((item) => (
                <Link
                  key={item.status}
                  to="/assignments"
                  search={parseAssignmentDashboardSearch({ status: item.status })}
                  aria-label={`View ${STATUS_LABEL[item.status] ?? item.status} assignments`}
                  className="grid grid-cols-[110px_1fr_28px_38px] items-center gap-2 rounded-md px-1 py-1 text-xs transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span>{STATUS_LABEL[item.status] ?? item.status}</span>
                  <Progress value={(item.count / maxStatus) * 100} className="h-1.5" />
                  <span className="text-right font-medium">{item.count}</span>
                  <span className="text-right text-muted-foreground">{item.percentage}%</span>
                </Link>
              ))}
            </div>
          )}
        </Widget>
        <Widget
          title="Payment overview"
          filters={paymentCount}
          active={drawer === "payments"}
          onFilter={() => setDrawer("payments")}
        >
          {payments.isLoading ? (
            <LoadingRows />
          ) : !payments.data ? (
            <Empty text="No payment data available." />
          ) : (
            <>
              <div className="grid grid-cols-2 border-b sm:grid-cols-4">
                {[
                  ["Total value", formatPrice(payments.data.totalValue)],
                  ["Collected", formatPrice(payments.data.collectedInPeriod)],
                  ["Outstanding", formatPrice(payments.data.outstanding)],
                  ["Collection rate", `${payments.data.collectionRate}%`],
                ].map(([a, b]) => (
                  <div key={a} className="border-r p-3 text-center last:border-0">
                    <div className="text-[10px] text-muted-foreground">{a}</div>
                    <div className="text-sm font-semibold">{b}</div>
                  </div>
                ))}
              </div>
              <div className="divide-y">
                {payments.data.items.slice(0, 5).map((item) => (
                  <Link
                    key={item.assignmentId}
                    to="/assignments/$id"
                    params={{ id: item.assignmentId }}
                    className="grid grid-cols-[1fr_auto] px-4 py-2 text-xs hover:bg-muted/50"
                  >
                    <span className="truncate">
                      {item.title} ·{" "}
                      <span className="text-muted-foreground">{item.clientName}</span>
                    </span>
                    <span className="font-medium text-destructive">
                      {formatPrice(item.outstanding, item.currency)}
                    </span>
                  </Link>
                ))}
              </div>
            </>
          )}
        </Widget>
        <Widget
          title="Recent activity"
          count={activity.data?.length}
          filters={activityCount}
          active={drawer === "activity"}
          onFilter={() => setDrawer("activity")}
        >
          {activity.isLoading ? (
            <LoadingRows />
          ) : !activity.data?.length ? (
            <Empty text="No activity matches these filters." />
          ) : (
            <div className="divide-y">
              {activity.data.map((item) => (
                <Link
                  key={item.id}
                  to="/assignments/$id"
                  params={{ id: item.assignmentId }}
                  className="grid grid-cols-[auto_1fr_auto] items-center gap-3 px-4 py-2 text-xs hover:bg-muted/50"
                >
                  <ActivityIcon group={item.group} />
                  <div className="min-w-0">
                    <div className="truncate">{item.description}</div>
                    <div className="truncate font-medium text-primary">{item.assignmentTitle}</div>
                  </div>
                  <span className="text-muted-foreground">{formatRelative(item.createdAt)}</span>
                </Link>
              ))}
            </div>
          )}
        </Widget>
        <Widget
          title="Writer workload"
          count={workload.data?.length}
          filters={workloadCount}
          active={drawer === "workload"}
          onFilter={() => setDrawer("workload")}
        >
          {workload.isLoading ? (
            <LoadingRows />
          ) : !workload.data?.length ? (
            <Empty text="No writers match these filters." />
          ) : (
            <div className="divide-y">
              {workload.data.map((item) => (
                <Link
                  key={item.writerId}
                  to="/writers/$id"
                  params={{ id: item.writerId }}
                  className="grid grid-cols-[1fr_52px_52px_90px] items-center gap-2 px-4 py-2.5 text-xs hover:bg-muted/50"
                >
                  <div className="min-w-0">
                    <div className="truncate font-medium">{item.writerName}</div>
                    <div className="text-muted-foreground">{item.writerCode}</div>
                  </div>
                  <div className="text-center">
                    <b>{item.activeAssignments}</b>
                    <span className="block text-[10px] text-muted-foreground">Active</span>
                  </div>
                  <div className="text-center">
                    <b>{item.dueThisWeek}</b>
                    <span className="block text-[10px] text-muted-foreground">Due</span>
                  </div>
                  <WorkloadBadge value={item.workload} />
                </Link>
              ))}
            </div>
          )}
        </Widget>
        <Widget title="Monthly writer leaderboard" count={wordCountRanking.length}>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2">
            <div className="flex items-center gap-1">
              <Button
                variant="ghost"
                size="icon"
                className="size-8"
                onClick={() => setRankingMonth(moveDashboardMonth(rankingMonth, -1))}
              >
                <ChevronLeft className="size-3.5" />
              </Button>
              <Input
                type="month"
                value={rankingMonth}
                onChange={(event) => event.target.value && setRankingMonth(event.target.value)}
                className="h-8 w-36 text-xs"
                aria-label="Leaderboard month"
              />
              <Button
                variant="ghost"
                size="icon"
                className="size-8"
                onClick={() => setRankingMonth(moveDashboardMonth(rankingMonth, 1))}
              >
                <ChevronRight className="size-3.5" />
              </Button>
            </div>
            <select
              value={rankingMetric}
              onChange={(event) => setRankingMetric(event.target.value as typeof rankingMetric)}
              className="h-8 rounded-lg border border-input bg-background px-2 text-xs"
              aria-label="Leaderboard metric"
            >
              <option value="completed">Completed words</option>
              <option value="assigned">Assigned words</option>
              <option value="monthly">Monthly progress</option>
            </select>
          </div>
          {wordCount.isLoading ? (
            <LoadingRows />
          ) : !wordCountRanking.length ? (
            <Empty text="No word-count activity for this month." />
          ) : (
            <>
              <div className="divide-y">
                {wordCountRanking.map((writer, index) => {
                  const value =
                    rankingMetric === "completed"
                      ? writer.completedWords
                      : rankingMetric === "monthly"
                        ? writer.monthlyTrackedWords
                        : writer.assignedWords;
                  const breakdown = [
                    writer.breakdown.dissertation
                      ? `${writer.breakdown.dissertation} Dissertation`
                      : "",
                    writer.breakdown.ppt ? `${writer.breakdown.ppt} PPT` : "",
                    writer.breakdown.poster ? `${writer.breakdown.poster} Poster` : "",
                  ]
                    .filter(Boolean)
                    .join(" · ");
                  return (
                    <Link
                      key={writer.writerId}
                      to="/writers/$id"
                      params={{ id: writer.writerId }}
                      className="grid grid-cols-[36px_1fr_auto] items-center gap-2 px-4 py-2.5 text-xs hover:bg-muted/50"
                    >
                      <span className="font-semibold">
                        {index < 3 ? ["🥇", "🥈", "🥉"][index] : `#${index + 1}`}
                      </span>
                      <div className="min-w-0">
                        <div className="truncate font-medium">{writer.writerName}</div>
                        <div className="truncate text-[10px] text-muted-foreground">
                          {writer.assessmentCount} assessments
                          {breakdown ? ` · ${breakdown}` : ""}
                        </div>
                      </div>
                      <div className="text-right font-semibold">
                        {value.toLocaleString()}
                        <span className="block text-[10px] font-normal text-muted-foreground">
                          words
                        </span>
                      </div>
                    </Link>
                  );
                })}
              </div>
              <div className="border-t p-3 text-center">
                <Button asChild variant="outline" size="sm">
                  <Link to="/word-count">
                    <Trophy className="mr-2 size-3.5" /> View full ranking
                  </Link>
                </Button>
              </div>
            </>
          )}
        </Widget>
      </div>
      <DeadlineFilterSheet
        open={drawer === "deadlines"}
        onOpenChange={(v) => setDrawer(v ? "deadlines" : null)}
        filters={filters}
        options={options.data}
        onApply={update}
      />
      <PaymentFilterSheet
        open={drawer === "payments"}
        onOpenChange={(v) => setDrawer(v ? "payments" : null)}
        filters={filters}
        options={options.data}
        onApply={update}
      />
      <RecentCrmActivity />
      <ActivityFilterSheet
        open={drawer === "activity"}
        onOpenChange={(v) => setDrawer(v ? "activity" : null)}
        filters={filters}
        options={options.data}
        onApply={update}
      />
      <WorkloadFilterSheet
        open={drawer === "workload"}
        onOpenChange={(v) => setDrawer(v ? "workload" : null)}
        filters={filters}
        options={options.data}
        onApply={update}
      />

      <AssignmentListDialog
        open={activeModal === "active"}
        onClose={() => setActiveModal(null)}
        icon={ListTodo}
        title="Active Assignments"
        description="Assignments currently being worked on."
        initialFilters={{ activeOnly: true }}
        stats={[
          { label: "Active", value: overview.data?.active ?? 0 },
          { label: "Due Today", value: overview.data?.dueToday ?? 0 },
          { label: "Overdue", value: overview.data?.overdue ?? 0 },
          { label: "Outstanding", value: formatPrice(overview.data?.outstanding ?? 0) },
        ]}
      />
      <AssignmentListDialog
        open={activeModal === "due-today"}
        onClose={() => setActiveModal(null)}
        icon={CalendarDays}
        title="Due Today"
        description="Assignments scheduled for completion today."
        initialFilters={{ deadline: "today" }}
        stats={[
          { label: "Due Today", value: overview.data?.dueToday ?? 0 },
          { label: "Urgent", value: overview.data?.urgentToday ?? 0 },
          { label: "Unassigned", value: dueTodayStats.data?.unassigned ?? 0 },
        ]}
      />
      <AssignmentListDialog
        open={activeModal === "overdue"}
        onClose={() => setActiveModal(null)}
        icon={Clock3}
        title="Overdue & Past-Deadline History"
        description="Current overdue assignments and all assignments with past deadlines."
        initialFilters={{
          deadline: "past_deadline_history",
          sort: "deadline_latest",
          pageSize: 50,
        }}
        showFilters={false}
        stats={[
          { label: "Overdue", value: overview.data?.overdue ?? 0 },
          {
            label: "Oldest overdue",
            value: overview.data?.oldestOverdueDays
              ? `${overview.data.oldestOverdueDays} days`
              : "0 days",
          },
          { label: "Urgent", value: overdueStats.data?.urgent ?? 0 },
          { label: "Outstanding", value: formatPrice(overdueStats.data?.outstanding ?? 0) },
        ]}
      />
    </div>
  );
}

function Kpi({
  icon: Icon,
  tone,
  label,
  value,
  note,
  loading,
  onClick,
}: {
  icon: typeof ListTodo;
  tone: "blue" | "orange" | "red" | "green";
  label: string;
  value: string | number | undefined;
  note: string;
  loading: boolean;
  onClick?: () => void;
}) {
  const cls = {
    blue: "bg-blue-500/10 text-blue-600",
    orange: "bg-orange-500/10 text-orange-600",
    red: "bg-red-500/10 text-red-600",
    green: "bg-emerald-500/10 text-emerald-600",
  }[tone];
  return (
    <div
      className={cn(
        "card-soft flex items-center gap-3 p-4",
        onClick && "cursor-pointer transition-shadow hover:shadow-[var(--shadow-elevated)]",
      )}
      onClick={onClick}
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={
        onClick
          ? (event) => {
              if (event.key === "Enter") onClick();
            }
          : undefined
      }
    >
      <div className={cn("grid size-11 shrink-0 place-items-center rounded-full", cls)}>
        <Icon className="size-5" />
      </div>
      <div className="min-w-0">
        <div className="truncate text-xs text-muted-foreground">{label}</div>
        {loading ? (
          <Skeleton className="my-1 h-7 w-16" />
        ) : (
          <div className="truncate text-xl font-semibold md:text-2xl">{value ?? 0}</div>
        )}
        <div className="truncate text-[11px] text-muted-foreground">{note}</div>
      </div>
    </div>
  );
}
function ActivityIcon({ group }: { group: string }) {
  const map = {
    message: MessageSquare,
    payment: CircleDollarSign,
    file: FileUp,
    status: RefreshCw,
    writer: UserRound,
  };
  const Icon = map[group as keyof typeof map] ?? AlertCircle;
  return (
    <div className="grid size-7 place-items-center rounded-full bg-primary/10 text-primary">
      <Icon className="size-3.5" />
    </div>
  );
}
function WorkloadBadge({ value }: { value: string }) {
  return (
    <span
      className={cn(
        "rounded-full px-2 py-1 text-center text-[10px] font-medium capitalize",
        value === "available" && "bg-emerald-500/10 text-emerald-700",
        value === "moderate" && "bg-blue-500/10 text-blue-700",
        value === "busy" && "bg-orange-500/10 text-orange-700",
        value === "overloaded" && "bg-red-500/10 text-red-700",
      )}
    >
      {value}
    </span>
  );
}
function ReportingPeriodPicker({
  filters,
  onChange,
}: {
  filters: DashboardSearch;
  onChange: (v: Partial<DashboardSearch>) => void;
}) {
  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState(filters.periodFrom ?? "");
  const [to, setTo] = useState(filters.periodTo ?? "");
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" className="justify-between rounded-xl">
          <CalendarDays className="size-4" />
          {filters.period === "custom" && filters.periodFrom
            ? `${filters.periodFrom} – ${filters.periodTo ?? "Today"}`
            : periodLabels[filters.period]}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 p-2">
        <div className="space-y-1">
          {(
            ["today", "this_week", "this_month", "last_30_days", "this_year"] as ReportingPeriod[]
          ).map((p) => (
            <Button
              key={p}
              variant={filters.period === p ? "secondary" : "ghost"}
              className="w-full justify-start"
              onClick={() => {
                onChange({ period: p, periodFrom: null, periodTo: null });
                setOpen(false);
              }}
            >
              {periodLabels[p]}
            </Button>
          ))}
        </div>
        <div className="mt-2 space-y-2 border-t p-2">
          <div className="text-xs font-medium">Custom range</div>
          <div className="grid grid-cols-2 gap-2">
            <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
            <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </div>
          <Button
            size="sm"
            className="w-full"
            disabled={!from || !to}
            onClick={() => {
              onChange({ period: "custom", periodFrom: from, periodTo: to });
              setOpen(false);
            }}
          >
            Apply range
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
