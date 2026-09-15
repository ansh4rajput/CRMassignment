import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  AlertCircle,
  CalendarDays,
  CalendarClock,
  CalendarPlus2,
  CheckCircle2,
  CircleDollarSign,
  ExternalLink,
  Loader2,
  Pencil,
  RefreshCw,
  Search,
  Trash2,
  WalletCards,
} from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { getAdminOutstandingPayments } from "../admin-dashboard.functions";
import type { OutstandingPaymentItem } from "../admin-dashboard.types";
import { recordPayment } from "@/lib/assignments.functions";
import {
  cancelPaymentScheduleItem,
  createPaymentScheduleItem,
  getAdminUpcomingPayments,
  getPaymentScheduleAssignments,
  recordScheduledPayment,
  updatePaymentScheduleItem,
  type UpcomingPaymentItem,
} from "@/lib/payment-schedule.functions";
import {
  getAdminPaymentWorkspace,
  type CompletedPaymentItem,
  type PaymentLedgerAssignment,
  type PaymentLedgerStatus,
} from "@/lib/payment-workspace.functions";
import { formatDate, formatPrice, STATUS_LABEL, type CurrencyCode } from "@/lib/format";

type WorkspaceView = "all" | "outstanding" | "upcoming" | "completed";
type OutstandingStatusFilter = "all" | "unpaid" | "partial";
type UpcomingPaymentFilter = "all" | "unpaid" | "partial";
type UpcomingTimeFilter = "all" | "overdue" | "today" | "next_7" | "next_30" | "next_60";

function deadlineLabel(deadline: string | null) {
  if (!deadline) return "No deadline";
  const date = new Date(deadline);
  const days = Math.ceil(Math.abs(date.getTime() - Date.now()) / 86_400_000);
  if (date.getTime() < Date.now()) {
    return `Overdue by ${Math.max(days, 1)} day${days === 1 ? "" : "s"}`;
  }
  return `Due in ${Math.max(days, 1)} day${days === 1 ? "" : "s"}`;
}

function dateOnly(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day);
}

function formatPaymentDate(value: string) {
  return dateOnly(value).toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function matchesSelectedMonth(value: string | null, selectedMonth: string) {
  return selectedMonth === "all" || Boolean(value?.startsWith(selectedMonth));
}

function daysFromToday(value: string) {
  const today = new Date();
  const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((dateOnly(value).getTime() - todayStart.getTime()) / 86_400_000);
}

function expectedDateLabel(item: UpcomingPaymentItem) {
  const days = daysFromToday(item.dueDate);

  if (item.timingStatus === "overdue") {
    const overdueDays = Math.max(Math.abs(days), 1);
    return `${overdueDays} day${overdueDays === 1 ? "" : "s"} overdue`;
  }

  if (item.timingStatus === "due_today") return "Due today";
  if (days === 1) return "Due tomorrow";
  return `Due in ${Math.max(days, 1)} days`;
}

function PaymentSummaryCards({
  items,
}: {
  items: Array<{
    currency: CurrencyCode;
    total: number;
    collected: number;
    remaining: number;
    upcoming: number;
    collectionRate: number;
  }>;
}) {
  if (items.length === 0) {
    return (
      <div className="rounded-xl border border-dashed px-4 py-3 text-center text-sm text-muted-foreground">
        No payment totals are available for this month.
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {items.map((item) => (
        <div key={item.currency} className="card-soft p-3.5">
          <div className="flex items-center justify-between gap-3">
            <div className="font-semibold">{item.currency}</div>
            <div className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-xs font-semibold text-emerald-600">
              {item.collectionRate}% collected
            </div>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
            <SummaryValue label="Total value" value={formatPrice(item.total, item.currency)} />
            <SummaryValue
              label="Collected"
              value={formatPrice(item.collected, item.currency)}
              className="text-emerald-600"
            />
            <SummaryValue
              label="Remaining"
              value={formatPrice(item.remaining, item.currency)}
              className="text-destructive"
            />
            <SummaryValue
              label="Upcoming"
              value={formatPrice(item.upcoming, item.currency)}
              className="text-primary"
            />
          </div>
        </div>
      ))}
    </div>
  );
}

function SummaryValue({
  label,
  value,
  className,
}: {
  label: string;
  value: string;
  className?: string;
}) {
  return (
    <div>
      <div className="text-muted-foreground">{label}</div>
      <div className={cn("mt-0.5 font-semibold text-foreground", className)}>{value}</div>
    </div>
  );
}

function PaymentWorkspaceTab({
  active,
  label,
  count,
  onClick,
}: {
  active: boolean;
  label: string;
  count: number;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      style={active ? { animation: "payment-tab-pop 220ms cubic-bezier(.2,.8,.2,1)" } : undefined}
      className={cn(
        "relative flex min-h-12 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition-all duration-200",
        active
          ? "z-10 scale-[1.015] bg-primary text-primary-foreground shadow-lg opacity-100 blur-none"
          : "scale-[0.985] text-muted-foreground opacity-45 blur-[0.35px] hover:scale-100 hover:opacity-80 hover:blur-none",
      )}
    >
      <span>{label}</span>
      <span
        className={cn(
          "grid min-w-6 place-items-center rounded-full px-1.5 py-0.5 text-[11px] font-bold",
          active
            ? "bg-primary-foreground/15 text-primary-foreground"
            : "bg-background text-foreground",
        )}
      >
        {count}
      </span>
      {active && (
        <span className="absolute inset-x-6 -bottom-1 h-0.5 rounded-full bg-primary-foreground/80" />
      )}
    </button>
  );
}

export function OutstandingPaymentsDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const loadOutstandingPayments = useServerFn(getAdminOutstandingPayments);
  const loadUpcomingPayments = useServerFn(getAdminUpcomingPayments);
  const loadPaymentWorkspace = useServerFn(getAdminPaymentWorkspace);

  const [view, setView] = useState<WorkspaceView>("all");
  const [selectedMonth, setSelectedMonth] = useState("all");
  const [outstandingSearch, setOutstandingSearch] = useState("");
  const [outstandingCurrency, setOutstandingCurrency] = useState<"all" | CurrencyCode>("all");
  const [outstandingClient, setOutstandingClient] = useState("all");
  const [outstandingStatus, setOutstandingStatus] = useState<OutstandingStatusFilter>("all");

  const [upcomingSearch, setUpcomingSearch] = useState("");
  const [upcomingCurrency, setUpcomingCurrency] = useState<"all" | CurrencyCode>("all");
  const [upcomingClient, setUpcomingClient] = useState("all");
  const [upcomingPaymentStatus, setUpcomingPaymentStatus] = useState<UpcomingPaymentFilter>("all");
  const [upcomingTime, setUpcomingTime] = useState<UpcomingTimeFilter>("all");

  const [ledgerSearch, setLedgerSearch] = useState("");
  const [ledgerCurrency, setLedgerCurrency] = useState<"all" | CurrencyCode>("all");
  const [ledgerClient, setLedgerClient] = useState("all");
  const [ledgerStatus, setLedgerStatus] = useState<"all" | PaymentLedgerStatus>("all");

  const [recordingOutstanding, setRecordingOutstanding] = useState<OutstandingPaymentItem | null>(
    null,
  );
  const [recordingUpcoming, setRecordingUpcoming] = useState<UpcomingPaymentItem | null>(null);
  const [editingSchedule, setEditingSchedule] = useState<UpcomingPaymentItem | null>(null);
  const [scheduleOpen, setScheduleOpen] = useState(false);

  const timezoneOffsetMinutes = new Date().getTimezoneOffset();

  const outstanding = useQuery({
    queryKey: ["admin-dashboard", "outstanding-payments"],
    queryFn: () => loadOutstandingPayments(),
    enabled: open,
  });

  const upcoming = useQuery({
    queryKey: ["payment-schedule", "upcoming", timezoneOffsetMinutes],
    queryFn: () =>
      loadUpcomingPayments({
        data: { timezoneOffsetMinutes },
      }),
    enabled: open,
  });

  const workspace = useQuery({
    queryKey: ["payment-workspace"],
    queryFn: () => loadPaymentWorkspace(),
    enabled: open,
  });

  const monthAssignments = useMemo(
    () =>
      (workspace.data?.assignments ?? []).filter((item) =>
        matchesSelectedMonth(item.deadline, selectedMonth),
      ),
    [selectedMonth, workspace.data?.assignments],
  );

  const monthCompletedPayments = useMemo(
    () =>
      (workspace.data?.completedPayments ?? []).filter((item) =>
        matchesSelectedMonth(item.receivedAt, selectedMonth),
      ),
    [selectedMonth, workspace.data?.completedPayments],
  );

  const monthUpcomingPayments = useMemo(
    () =>
      (upcoming.data?.items ?? []).filter((item) =>
        matchesSelectedMonth(item.dueDate, selectedMonth),
      ),
    [selectedMonth, upcoming.data?.items],
  );

  const availableMonths = useMemo(() => {
    const months = new Set<string>();
    for (const item of workspace.data?.assignments ?? []) {
      if (item.deadline) months.add(item.deadline.slice(0, 7));
    }
    for (const item of workspace.data?.completedPayments ?? []) {
      months.add(item.receivedAt.slice(0, 7));
    }
    for (const item of upcoming.data?.items ?? []) months.add(item.dueDate.slice(0, 7));
    return [...months].sort((a, b) => b.localeCompare(a));
  }, [upcoming.data?.items, workspace.data?.assignments, workspace.data?.completedPayments]);

  const paymentSummary = useMemo(() => {
    const currencies = new Set<CurrencyCode>();
    for (const item of monthAssignments) currencies.add(item.currency);
    for (const item of monthCompletedPayments) currencies.add(item.currency);
    for (const item of monthUpcomingPayments) currencies.add(item.currency);

    return [...currencies]
      .sort((a, b) => a.localeCompare(b))
      .map((currency) => {
        const assignments = monthAssignments.filter((item) => item.currency === currency);
        const receipts = monthCompletedPayments.filter((item) => item.currency === currency);
        const scheduled = monthUpcomingPayments.filter((item) => item.currency === currency);
        const total = assignments.reduce((sum, item) => sum + (item.total ?? 0), 0);
        const collected = receipts.reduce((sum, item) => sum + item.amount, 0);
        const remaining = assignments.reduce((sum, item) => sum + item.remaining, 0);
        const upcomingAmount = scheduled.reduce((sum, item) => sum + item.remaining, 0);

        return {
          currency,
          total,
          collected,
          remaining,
          upcoming: upcomingAmount,
          collectionRate: total ? Math.min(Math.round((collected / total) * 100), 100) : 0,
        };
      });
  }, [monthAssignments, monthCompletedPayments, monthUpcomingPayments]);

  const outstandingClients = useMemo(
    () => [...new Set(outstanding.data?.items.map((item) => item.clientName) ?? [])].sort(),
    [outstanding.data?.items],
  );

  const upcomingClients = useMemo(
    () => [...new Set(upcoming.data?.items.map((item) => item.clientName) ?? [])].sort(),
    [upcoming.data?.items],
  );

  const filteredOutstanding = useMemo(() => {
    const query = outstandingSearch.trim().toLowerCase();

    return (outstanding.data?.items ?? []).filter((item) => {
      if (!matchesSelectedMonth(item.deadline, selectedMonth)) return false;
      if (outstandingCurrency !== "all" && item.currency !== outstandingCurrency) return false;
      if (outstandingClient !== "all" && item.clientName !== outstandingClient) return false;
      if (outstandingStatus !== "all" && item.paymentStatus !== outstandingStatus) return false;
      if (query && !`${item.title} ${item.clientName}`.toLowerCase().includes(query)) return false;
      return true;
    });
  }, [
    outstandingClient,
    outstandingCurrency,
    outstanding.data?.items,
    outstandingSearch,
    outstandingStatus,
    selectedMonth,
  ]);

  const filteredUpcoming = useMemo(() => {
    const query = upcomingSearch.trim().toLowerCase();

    return monthUpcomingPayments.filter((item) => {
      if (upcomingCurrency !== "all" && item.currency !== upcomingCurrency) return false;
      if (upcomingClient !== "all" && item.clientName !== upcomingClient) return false;
      if (upcomingPaymentStatus !== "all" && item.paymentStatus !== upcomingPaymentStatus) {
        return false;
      }

      if (upcomingTime !== "all") {
        const days = daysFromToday(item.dueDate);

        if (upcomingTime === "overdue" && item.timingStatus !== "overdue") return false;
        if (upcomingTime === "today" && item.timingStatus !== "due_today") return false;
        if (upcomingTime === "next_7" && !(days >= 0 && days <= 7)) return false;
        if (upcomingTime === "next_30" && !(days >= 0 && days <= 30)) return false;
        if (upcomingTime === "next_60" && !(days >= 0 && days <= 60)) return false;
      }

      if (
        query &&
        !`${item.title} ${item.clientName} ${item.note ?? ""}`.toLowerCase().includes(query)
      ) {
        return false;
      }

      return true;
    });
  }, [
    upcomingClient,
    upcomingCurrency,
    monthUpcomingPayments,
    upcomingPaymentStatus,
    upcomingSearch,
    upcomingTime,
  ]);

  const filteredLedgerAssignments = useMemo(() => {
    const query = ledgerSearch.trim().toLowerCase();

    return monthAssignments.filter((item) => {
      if (ledgerCurrency !== "all" && item.currency !== ledgerCurrency) return false;
      if (ledgerClient !== "all" && item.clientName !== ledgerClient) return false;
      if (ledgerStatus !== "all" && item.paymentStatus !== ledgerStatus) return false;
      if (query && !`${item.title} ${item.clientName}`.toLowerCase().includes(query)) return false;
      return true;
    });
  }, [ledgerClient, ledgerCurrency, ledgerSearch, ledgerStatus, monthAssignments]);

  const filteredCompletedPayments = useMemo(() => {
    const query = ledgerSearch.trim().toLowerCase();

    return monthCompletedPayments.filter((item) => {
      if (ledgerCurrency !== "all" && item.currency !== ledgerCurrency) return false;
      if (ledgerClient !== "all" && item.clientName !== ledgerClient) return false;
      if (
        query &&
        !`${item.title} ${item.clientName} ${item.note ?? ""} ${item.recordedBy}`
          .toLowerCase()
          .includes(query)
      ) {
        return false;
      }
      return true;
    });
  }, [ledgerClient, ledgerCurrency, ledgerSearch, monthCompletedPayments]);

  async function refreshAllPayments() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["admin-dashboard"] }),
      queryClient.invalidateQueries({ queryKey: ["payment-schedule"] }),
      queryClient.invalidateQueries({ queryKey: ["payment-workspace"] }),
    ]);
  }

  return (
    <>
      <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
        <DialogContent className="flex h-[88vh] max-h-[900px] w-[96vw] max-w-6xl flex-col overflow-hidden p-5 sm:p-6">
          <style>{`
            @keyframes payment-tab-pop {
              0% { transform: scale(.965); opacity: .72; }
              58% { transform: scale(1.035); opacity: 1; }
              100% { transform: scale(1.015); opacity: 1; }
            }

            @keyframes payment-panel-in-right {
              from { opacity: 0; transform: translateX(14px); }
              to { opacity: 1; transform: translateX(0); }
            }

            @keyframes payment-panel-in-left {
              from { opacity: 0; transform: translateX(-14px); }
              to { opacity: 1; transform: translateX(0); }
            }
          `}</style>

          <div className="shrink-0 space-y-4 pr-8">
            <DialogHeader className="flex-row items-start gap-3 space-y-0">
              <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-emerald-500/10 text-emerald-600">
                <CircleDollarSign className="size-5" />
              </div>
              <div className="min-w-0 text-left">
                <DialogTitle>Payments</DialogTitle>
                <DialogDescription className="mt-1">
                  Review every balance, scheduled collection and received payment in one place.
                </DialogDescription>
              </div>
            </DialogHeader>

            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="grid w-full grid-cols-2 gap-1.5 rounded-2xl border bg-muted/50 p-1.5 sm:grid-cols-4 lg:max-w-2xl">
                <PaymentWorkspaceTab
                  active={view === "all"}
                  label="All"
                  count={monthAssignments.length}
                  onClick={() => setView("all")}
                />
                <PaymentWorkspaceTab
                  active={view === "outstanding"}
                  label="Outstanding"
                  count={monthAssignments.filter((item) => item.remaining > 0).length}
                  onClick={() => setView("outstanding")}
                />
                <PaymentWorkspaceTab
                  active={view === "upcoming"}
                  label="Upcoming"
                  count={monthUpcomingPayments.length}
                  onClick={() => setView("upcoming")}
                />
                <PaymentWorkspaceTab
                  active={view === "completed"}
                  label="Completed"
                  count={monthCompletedPayments.length}
                  onClick={() => setView("completed")}
                />
              </div>

              <Select value={selectedMonth} onValueChange={setSelectedMonth}>
                <SelectTrigger className="w-full shrink-0 sm:w-52">
                  <CalendarDays className="size-4 text-muted-foreground" />
                  <SelectValue placeholder="All months" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All time</SelectItem>
                  {availableMonths.map((month) => (
                    <SelectItem key={month} value={month}>
                      {new Date(`${month}-01T12:00:00`).toLocaleDateString(undefined, {
                        month: "long",
                        year: "numeric",
                      })}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {workspace.isLoading || upcoming.isLoading ? (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {[1, 2, 3].map((item) => (
                  <Skeleton key={item} className="h-28" />
                ))}
              </div>
            ) : (
              <PaymentSummaryCards items={paymentSummary} />
            )}
          </div>

          <div className="min-h-0 flex-1 overflow-hidden">
            <div
              key={view}
              style={{
                animation:
                  view === "all" || view === "outstanding"
                    ? "payment-panel-in-left 190ms ease-out"
                    : "payment-panel-in-right 190ms ease-out",
              }}
              className="flex h-full min-h-0 flex-col gap-4 pt-1"
            >
              {view === "outstanding" ? (
                <>
                  <div>
                    <h2 className="text-lg font-semibold">Outstanding payments</h2>
                    <p className="mt-1 text-sm text-muted-foreground">
                      Unpaid and partially paid assignment balances. Only actual received payments
                      reduce these totals.
                    </p>
                  </div>

                  <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-[minmax(260px,1fr)_170px_220px_170px]">
                    <div className="relative">
                      <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                      <Input
                        value={outstandingSearch}
                        onChange={(event) => setOutstandingSearch(event.target.value)}
                        placeholder="Search assignments or clients..."
                        className="pl-9"
                      />
                    </div>

                    <Select
                      value={outstandingCurrency}
                      onValueChange={(value) =>
                        setOutstandingCurrency(value as "all" | CurrencyCode)
                      }
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="All currencies" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All currencies</SelectItem>
                        {outstanding.data?.currencyTotals.map((total) => (
                          <SelectItem key={total.currency} value={total.currency}>
                            {total.currency}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>

                    <Select value={outstandingClient} onValueChange={setOutstandingClient}>
                      <SelectTrigger>
                        <SelectValue placeholder="All clients" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All clients</SelectItem>
                        {outstandingClients.map((name) => (
                          <SelectItem key={name} value={name}>
                            {name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>

                    <Select
                      value={outstandingStatus}
                      onValueChange={(value) =>
                        setOutstandingStatus(value as OutstandingStatusFilter)
                      }
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="All statuses" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All statuses</SelectItem>
                        <SelectItem value="unpaid">Unpaid</SelectItem>
                        <SelectItem value="partial">Partially paid</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="min-h-0 flex-1 overflow-y-auto rounded-xl border bg-background">
                    {outstanding.isLoading ? (
                      <LoadingTable />
                    ) : outstanding.isError ? (
                      <LoadError
                        title="Unable to load outstanding payments"
                        onRetry={() => void outstanding.refetch()}
                      />
                    ) : filteredOutstanding.length === 0 ? (
                      <EmptyState
                        text={
                          outstanding.data?.items.length
                            ? "No outstanding payments match these filters."
                            : "There are no outstanding payments."
                        }
                      />
                    ) : (
                      <div className="overflow-x-auto">
                        <Table>
                          <TableHeader className="sticky top-0 z-10 bg-background">
                            <TableRow>
                              <TableHead className="min-w-72 pl-5">Assignment</TableHead>
                              <TableHead className="min-w-40">Deadline</TableHead>
                              <TableHead className="text-right">Total</TableHead>
                              <TableHead className="text-right">Paid</TableHead>
                              <TableHead className="text-right">Remaining</TableHead>
                              <TableHead className="pr-5 text-right">Actions</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {filteredOutstanding.map((item) => (
                              <TableRow key={item.assignmentId}>
                                <TableCell className="pl-5">
                                  <div className="max-w-80 truncate font-medium">{item.title}</div>
                                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                                    <span>{item.clientName}</span>
                                    <span>·</span>
                                    <span>{STATUS_LABEL[item.status] ?? item.status}</span>
                                    <Badge
                                      variant="outline"
                                      className={
                                        item.paymentStatus === "partial"
                                          ? "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                                          : "border-destructive/30 bg-destructive/10 text-destructive"
                                      }
                                    >
                                      {item.paymentStatus === "partial"
                                        ? "Partially paid"
                                        : "Unpaid"}
                                    </Badge>
                                  </div>
                                </TableCell>
                                <TableCell>
                                  <div>{formatDate(item.deadline)}</div>
                                  <div className="text-xs text-muted-foreground">
                                    {deadlineLabel(item.deadline)}
                                  </div>
                                </TableCell>
                                <TableCell className="text-right">
                                  {formatPrice(item.price, item.currency)}
                                </TableCell>
                                <TableCell className="text-right text-emerald-600">
                                  {formatPrice(item.paidAmount, item.currency)}
                                </TableCell>
                                <TableCell className="text-right font-semibold text-destructive">
                                  {formatPrice(item.outstanding, item.currency)}
                                </TableCell>
                                <TableCell className="pr-5">
                                  <div className="flex justify-end gap-1">
                                    <Button
                                      variant="outline"
                                      size="sm"
                                      onClick={() => setRecordingOutstanding(item)}
                                    >
                                      Record payment
                                    </Button>
                                    <Button asChild variant="ghost" size="icon">
                                      <Link
                                        to="/assignments/$id"
                                        params={{ id: item.assignmentId }}
                                        search={{ tab: "payments" }}
                                        aria-label={`Open payments for ${item.title}`}
                                      >
                                        <ExternalLink className="size-4" />
                                      </Link>
                                    </Button>
                                  </div>
                                </TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </div>
                    )}
                  </div>

                  <div className="text-xs text-muted-foreground">
                    Showing {filteredOutstanding.length} of {outstanding.data?.items.length ?? 0}{" "}
                    outstanding assignments.
                  </div>
                </>
              ) : view === "upcoming" ? (
                <>
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                    <div>
                      <h2 className="text-lg font-semibold">Upcoming payments</h2>
                      <p className="mt-1 text-sm text-muted-foreground">
                        Expected collection dates, overdue installments and partially received
                        scheduled payments.
                      </p>
                    </div>
                    <Button className="rounded-full" onClick={() => setScheduleOpen(true)}>
                      <CalendarPlus2 className="size-4" />
                      Schedule payment
                    </Button>
                  </div>

                  {!upcoming.isLoading && upcoming.data && (
                    <div className="grid grid-cols-3 gap-3">
                      <MiniStat
                        label="Overdue"
                        value={
                          monthUpcomingPayments.filter((item) => item.timingStatus === "overdue")
                            .length
                        }
                        className="text-destructive"
                      />
                      <MiniStat
                        label="Due today"
                        value={
                          monthUpcomingPayments.filter((item) => item.timingStatus === "due_today")
                            .length
                        }
                        className="text-amber-600"
                      />
                      <MiniStat
                        label="Partial"
                        value={
                          monthUpcomingPayments.filter((item) => item.paymentStatus === "partial")
                            .length
                        }
                        className="text-primary"
                      />
                    </div>
                  )}

                  <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-[minmax(240px,1fr)_150px_190px_160px_160px]">
                    <div className="relative">
                      <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                      <Input
                        value={upcomingSearch}
                        onChange={(event) => setUpcomingSearch(event.target.value)}
                        placeholder="Search payments, assignments or clients..."
                        className="pl-9"
                      />
                    </div>

                    <Select
                      value={upcomingCurrency}
                      onValueChange={(value) => setUpcomingCurrency(value as "all" | CurrencyCode)}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="All currencies" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All currencies</SelectItem>
                        {upcoming.data?.currencyTotals.map((total) => (
                          <SelectItem key={total.currency} value={total.currency}>
                            {total.currency}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>

                    <Select value={upcomingClient} onValueChange={setUpcomingClient}>
                      <SelectTrigger>
                        <SelectValue placeholder="All clients" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All clients</SelectItem>
                        {upcomingClients.map((name) => (
                          <SelectItem key={name} value={name}>
                            {name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>

                    <Select
                      value={upcomingTime}
                      onValueChange={(value) => setUpcomingTime(value as UpcomingTimeFilter)}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="All dates" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All open dates</SelectItem>
                        <SelectItem value="overdue">Overdue</SelectItem>
                        <SelectItem value="today">Due today</SelectItem>
                        <SelectItem value="next_7">Next 7 days</SelectItem>
                        <SelectItem value="next_30">Next 30 days</SelectItem>
                        <SelectItem value="next_60">Next 60 days</SelectItem>
                      </SelectContent>
                    </Select>

                    <Select
                      value={upcomingPaymentStatus}
                      onValueChange={(value) =>
                        setUpcomingPaymentStatus(value as UpcomingPaymentFilter)
                      }
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Payment status" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All statuses</SelectItem>
                        <SelectItem value="unpaid">Unpaid</SelectItem>
                        <SelectItem value="partial">Partial</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="min-h-0 flex-1 overflow-y-auto rounded-xl border bg-background">
                    {upcoming.isLoading ? (
                      <LoadingTable />
                    ) : upcoming.isError ? (
                      <LoadError
                        title="Unable to load upcoming payments"
                        onRetry={() => void upcoming.refetch()}
                      />
                    ) : filteredUpcoming.length === 0 ? (
                      <EmptyState
                        text={
                          upcoming.data?.items.length
                            ? "No upcoming payments match these filters."
                            : "No upcoming payments are scheduled yet."
                        }
                      />
                    ) : (
                      <>
                        <div className="hidden overflow-x-auto md:block">
                          <Table>
                            <TableHeader className="sticky top-0 z-10 bg-background">
                              <TableRow>
                                <TableHead className="min-w-72 pl-5">Assignment</TableHead>
                                <TableHead className="min-w-44">Expected date</TableHead>
                                <TableHead className="text-right">Scheduled</TableHead>
                                <TableHead className="text-right">Received</TableHead>
                                <TableHead className="text-right">Remaining</TableHead>
                                <TableHead>Status</TableHead>
                                <TableHead className="pr-5 text-right">Actions</TableHead>
                              </TableRow>
                            </TableHeader>
                            <TableBody>
                              {filteredUpcoming.map((item) => (
                                <UpcomingDesktopRow
                                  key={item.scheduleId}
                                  item={item}
                                  onRecord={() => setRecordingUpcoming(item)}
                                  onEdit={() => setEditingSchedule(item)}
                                  onCancel={async () => {
                                    if (
                                      !window.confirm(
                                        `Cancel the expected payment of ${formatPrice(
                                          item.remaining,
                                          item.currency,
                                        )} for ${item.title}?`,
                                      )
                                    ) {
                                      return;
                                    }

                                    try {
                                      await cancelPaymentScheduleItem({
                                        data: { scheduleId: item.scheduleId },
                                      });
                                      toast.success("Upcoming payment cancelled");
                                      await refreshAllPayments();
                                    } catch (error) {
                                      toast.error(
                                        error instanceof Error
                                          ? error.message
                                          : "Unable to cancel upcoming payment",
                                      );
                                    }
                                  }}
                                />
                              ))}
                            </TableBody>
                          </Table>
                        </div>

                        <div className="divide-y md:hidden">
                          {filteredUpcoming.map((item) => (
                            <UpcomingMobileCard
                              key={item.scheduleId}
                              item={item}
                              onRecord={() => setRecordingUpcoming(item)}
                              onEdit={() => setEditingSchedule(item)}
                              onCancel={async () => {
                                if (
                                  !window.confirm(`Cancel this expected payment for ${item.title}?`)
                                ) {
                                  return;
                                }

                                try {
                                  await cancelPaymentScheduleItem({
                                    data: { scheduleId: item.scheduleId },
                                  });
                                  toast.success("Upcoming payment cancelled");
                                  await refreshAllPayments();
                                } catch (error) {
                                  toast.error(
                                    error instanceof Error
                                      ? error.message
                                      : "Unable to cancel upcoming payment",
                                  );
                                }
                              }}
                            />
                          ))}
                        </div>
                      </>
                    )}
                  </div>

                  <div className="text-xs text-muted-foreground">
                    Showing {filteredUpcoming.length} of {monthUpcomingPayments.length} open
                    scheduled payments.
                  </div>
                </>
              ) : view === "completed" ? (
                <CompletedPaymentsPanel
                  items={filteredCompletedPayments}
                  totalItems={monthCompletedPayments.length}
                  isLoading={workspace.isLoading}
                  isError={workspace.isError}
                  onRetry={() => void workspace.refetch()}
                  search={ledgerSearch}
                  onSearchChange={setLedgerSearch}
                  currency={ledgerCurrency}
                  onCurrencyChange={setLedgerCurrency}
                  client={ledgerClient}
                  onClientChange={setLedgerClient}
                  currencies={paymentSummary.map((item) => item.currency)}
                  clients={workspace.data?.clients.map((item) => item.name) ?? []}
                />
              ) : (
                <AllPaymentsPanel
                  items={filteredLedgerAssignments}
                  totalItems={monthAssignments.length}
                  isLoading={workspace.isLoading}
                  isError={workspace.isError}
                  onRetry={() => void workspace.refetch()}
                  search={ledgerSearch}
                  onSearchChange={setLedgerSearch}
                  currency={ledgerCurrency}
                  onCurrencyChange={setLedgerCurrency}
                  client={ledgerClient}
                  onClientChange={setLedgerClient}
                  status={ledgerStatus}
                  onStatusChange={setLedgerStatus}
                  currencies={paymentSummary.map((item) => item.currency)}
                  clients={workspace.data?.clients.map((item) => item.name) ?? []}
                  onRecord={(item) =>
                    setRecordingOutstanding({
                      assignmentId: item.assignmentId,
                      title: item.title,
                      clientId: item.clientId,
                      clientName: item.clientName,
                      status: item.assignmentStatus,
                      deadline: item.deadline,
                      price: item.total ?? 0,
                      currency: item.currency,
                      paidAmount: item.paid,
                      outstanding: item.remaining,
                      paymentStatus: item.paymentStatus === "partial" ? "partial" : "unpaid",
                    })
                  }
                />
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <RecordOutstandingPaymentDialog
        item={recordingOutstanding}
        onClose={() => setRecordingOutstanding(null)}
      />

      <RecordScheduledPaymentDialog
        item={recordingUpcoming}
        onClose={() => setRecordingUpcoming(null)}
        onSaved={refreshAllPayments}
      />

      <SchedulePaymentDialog
        open={scheduleOpen}
        onClose={() => setScheduleOpen(false)}
        onSaved={refreshAllPayments}
      />

      <EditScheduleDialog
        item={editingSchedule}
        onClose={() => setEditingSchedule(null)}
        onSaved={refreshAllPayments}
      />
    </>
  );
}

function LedgerFilters({
  search,
  onSearchChange,
  currency,
  onCurrencyChange,
  client,
  onClientChange,
  currencies,
  clients,
  status,
  onStatusChange,
}: {
  search: string;
  onSearchChange: (value: string) => void;
  currency: "all" | CurrencyCode;
  onCurrencyChange: (value: "all" | CurrencyCode) => void;
  client: string;
  onClientChange: (value: string) => void;
  currencies: CurrencyCode[];
  clients: string[];
  status?: "all" | PaymentLedgerStatus;
  onStatusChange?: (value: "all" | PaymentLedgerStatus) => void;
}) {
  const uniqueClients = [...new Set(clients)].sort((a, b) => a.localeCompare(b));
  const uniqueCurrencies = [...new Set(currencies)].sort((a, b) => a.localeCompare(b));

  return (
    <div
      className={cn(
        "grid gap-2 sm:grid-cols-2",
        onStatusChange
          ? "xl:grid-cols-[minmax(260px,1fr)_160px_210px_170px]"
          : "xl:grid-cols-[minmax(260px,1fr)_170px_240px]",
      )}
    >
      <div className="relative">
        <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={search}
          onChange={(event) => onSearchChange(event.target.value)}
          placeholder="Search payments, assignments or clients..."
          className="pl-9"
        />
      </div>

      <Select
        value={currency}
        onValueChange={(value) => onCurrencyChange(value as "all" | CurrencyCode)}
      >
        <SelectTrigger>
          <SelectValue placeholder="All currencies" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All currencies</SelectItem>
          {uniqueCurrencies.map((item) => (
            <SelectItem key={item} value={item}>
              {item}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Select value={client} onValueChange={onClientChange}>
        <SelectTrigger>
          <SelectValue placeholder="All clients" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All clients</SelectItem>
          {uniqueClients.map((item) => (
            <SelectItem key={item} value={item}>
              {item}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      {onStatusChange && (
        <Select
          value={status ?? "all"}
          onValueChange={(value) => onStatusChange(value as "all" | PaymentLedgerStatus)}
        >
          <SelectTrigger>
            <SelectValue placeholder="All statuses" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            <SelectItem value="no_price">Price not decided</SelectItem>
            <SelectItem value="unpaid">Unpaid</SelectItem>
            <SelectItem value="partial">Partially paid</SelectItem>
            <SelectItem value="paid">Paid</SelectItem>
            <SelectItem value="overpaid">Overpaid</SelectItem>
          </SelectContent>
        </Select>
      )}
    </div>
  );
}

function PaymentStatusBadge({ status }: { status: PaymentLedgerStatus }) {
  const label: Record<PaymentLedgerStatus, string> = {
    no_price: "Price not decided",
    unpaid: "Unpaid",
    partial: "Partially paid",
    paid: "Paid",
    overpaid: "Overpaid",
  };
  const style: Record<PaymentLedgerStatus, string> = {
    no_price: "border-slate-500/30 bg-slate-500/10 text-slate-600 dark:text-slate-300",
    unpaid: "border-destructive/30 bg-destructive/10 text-destructive",
    partial: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300",
    paid: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
    overpaid: "border-violet-500/30 bg-violet-500/10 text-violet-700 dark:text-violet-300",
  };

  return (
    <Badge variant="outline" className={style[status]}>
      {label[status]}
    </Badge>
  );
}

function AllPaymentsPanel({
  items,
  totalItems,
  isLoading,
  isError,
  onRetry,
  search,
  onSearchChange,
  currency,
  onCurrencyChange,
  client,
  onClientChange,
  status,
  onStatusChange,
  currencies,
  clients,
  onRecord,
}: {
  items: PaymentLedgerAssignment[];
  totalItems: number;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  search: string;
  onSearchChange: (value: string) => void;
  currency: "all" | CurrencyCode;
  onCurrencyChange: (value: "all" | CurrencyCode) => void;
  client: string;
  onClientChange: (value: string) => void;
  status: "all" | PaymentLedgerStatus;
  onStatusChange: (value: "all" | PaymentLedgerStatus) => void;
  currencies: CurrencyCode[];
  clients: string[];
  onRecord: (item: PaymentLedgerAssignment) => void;
}) {
  return (
    <>
      <div>
        <h2 className="text-lg font-semibold">All assignment payments</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Complete ledger of assignment values, received money and current balances.
        </p>
      </div>

      <LedgerFilters
        search={search}
        onSearchChange={onSearchChange}
        currency={currency}
        onCurrencyChange={onCurrencyChange}
        client={client}
        onClientChange={onClientChange}
        status={status}
        onStatusChange={onStatusChange}
        currencies={currencies}
        clients={clients}
      />

      <div className="min-h-0 flex-1 overflow-y-auto rounded-xl border bg-background">
        {isLoading ? (
          <LoadingTable />
        ) : isError ? (
          <LoadError title="Unable to load the payment ledger" onRetry={onRetry} />
        ) : items.length === 0 ? (
          <EmptyState text="No assignment payments match these filters." />
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader className="sticky top-0 z-10 bg-background">
                <TableRow>
                  <TableHead className="min-w-72 pl-5">Assignment</TableHead>
                  <TableHead className="min-w-36">Deadline</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead className="text-right">Paid</TableHead>
                  <TableHead className="text-right">Remaining</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="pr-5 text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((item) => (
                  <TableRow key={item.assignmentId}>
                    <TableCell className="pl-5">
                      <div className="max-w-80 truncate font-medium">{item.title}</div>
                      <div className="mt-1 text-xs text-muted-foreground">
                        {item.clientName} ·{" "}
                        {STATUS_LABEL[item.assignmentStatus] ?? item.assignmentStatus}
                      </div>
                    </TableCell>
                    <TableCell>{formatDate(item.deadline)}</TableCell>
                    <TableCell className="text-right">
                      {formatPrice(item.total, item.currency)}
                    </TableCell>
                    <TableCell className="text-right text-emerald-600">
                      {formatPrice(item.paid, item.currency)}
                    </TableCell>
                    <TableCell
                      className={cn(
                        "text-right font-semibold",
                        item.remaining > 0 ? "text-destructive" : "text-muted-foreground",
                      )}
                    >
                      {formatPrice(item.remaining, item.currency)}
                    </TableCell>
                    <TableCell>
                      <PaymentStatusBadge status={item.paymentStatus} />
                    </TableCell>
                    <TableCell className="pr-5">
                      <div className="flex justify-end gap-1">
                        {item.remaining > 0 && (
                          <Button variant="outline" size="sm" onClick={() => onRecord(item)}>
                            Record payment
                          </Button>
                        )}
                        <Button asChild variant="ghost" size="icon">
                          <Link
                            to="/assignments/$id"
                            params={{ id: item.assignmentId }}
                            search={{ tab: "payments" }}
                            aria-label={`Open payments for ${item.title}`}
                          >
                            <ExternalLink className="size-4" />
                          </Link>
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </div>

      <div className="text-xs text-muted-foreground">
        Showing {items.length} of {totalItems} assignments.
      </div>
    </>
  );
}

function CompletedPaymentsPanel({
  items,
  totalItems,
  isLoading,
  isError,
  onRetry,
  search,
  onSearchChange,
  currency,
  onCurrencyChange,
  client,
  onClientChange,
  currencies,
  clients,
}: {
  items: CompletedPaymentItem[];
  totalItems: number;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  search: string;
  onSearchChange: (value: string) => void;
  currency: "all" | CurrencyCode;
  onCurrencyChange: (value: "all" | CurrencyCode) => void;
  client: string;
  onClientChange: (value: string) => void;
  currencies: CurrencyCode[];
  clients: string[];
}) {
  return (
    <>
      <div>
        <h2 className="text-lg font-semibold">Completed payments</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Actual payments received during the selected month. Partial receipts are included.
        </p>
      </div>

      <LedgerFilters
        search={search}
        onSearchChange={onSearchChange}
        currency={currency}
        onCurrencyChange={onCurrencyChange}
        client={client}
        onClientChange={onClientChange}
        currencies={currencies}
        clients={clients}
      />

      <div className="min-h-0 flex-1 overflow-y-auto rounded-xl border bg-background">
        {isLoading ? (
          <LoadingTable />
        ) : isError ? (
          <LoadError title="Unable to load completed payments" onRetry={onRetry} />
        ) : items.length === 0 ? (
          <EmptyState text="No completed payments match these filters." />
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader className="sticky top-0 z-10 bg-background">
                <TableRow>
                  <TableHead className="min-w-72 pl-5">Assignment</TableHead>
                  <TableHead className="min-w-40">Received date</TableHead>
                  <TableHead>Recorded by</TableHead>
                  <TableHead className="min-w-52">Note</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead className="pr-5 text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((item) => (
                  <TableRow key={item.paymentId}>
                    <TableCell className="pl-5">
                      <div className="max-w-80 truncate font-medium">{item.title}</div>
                      <div className="mt-1 text-xs text-muted-foreground">{item.clientName}</div>
                    </TableCell>
                    <TableCell>
                      <div>{new Date(item.receivedAt).toLocaleDateString()}</div>
                      <div className="text-xs text-muted-foreground">
                        {new Date(item.receivedAt).toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </div>
                    </TableCell>
                    <TableCell className="text-sm">{item.recordedBy}</TableCell>
                    <TableCell className="max-w-64 truncate text-sm text-muted-foreground">
                      {item.note || "—"}
                    </TableCell>
                    <TableCell className="text-right font-semibold text-emerald-600">
                      {formatPrice(item.amount, item.currency)}
                    </TableCell>
                    <TableCell className="pr-5 text-right">
                      <Button asChild variant="ghost" size="icon">
                        <Link
                          to="/assignments/$id"
                          params={{ id: item.assignmentId }}
                          search={{ tab: "payments" }}
                          aria-label={`Open payments for ${item.title}`}
                        >
                          <ExternalLink className="size-4" />
                        </Link>
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </div>

      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <CheckCircle2 className="size-3.5 text-emerald-600" />
        Showing {items.length} of {totalItems} received payments.
      </div>
    </>
  );
}

function MiniStat({
  label,
  value,
  className,
}: {
  label: string;
  value: number;
  className?: string;
}) {
  return (
    <div className="card-soft p-3 text-center">
      <div className={cn("text-xl font-semibold", className)}>{value}</div>
      <div className="mt-0.5 text-xs text-muted-foreground">{label}</div>
    </div>
  );
}

function LoadingTable() {
  return (
    <div className="space-y-3 p-5">
      {[1, 2, 3, 4, 5, 6].map((item) => (
        <Skeleton key={item} className="h-12 w-full" />
      ))}
    </div>
  );
}

function LoadError({ title, onRetry }: { title: string; onRetry: () => void }) {
  return (
    <div className="grid min-h-72 place-items-center p-8 text-center">
      <div>
        <AlertCircle className="mx-auto size-7 text-destructive" />
        <h3 className="mt-3 font-semibold">{title}</h3>
        <p className="mt-1 text-sm text-muted-foreground">Please try again.</p>
        <Button variant="outline" size="sm" className="mt-4" onClick={onRetry}>
          <RefreshCw className="size-3.5" />
          Retry
        </Button>
      </div>
    </div>
  );
}

function EmptyState({ text }: { text: string }) {
  return (
    <div className="grid min-h-72 place-items-center p-8 text-center">
      <div>
        <WalletCards className="mx-auto size-8 text-muted-foreground/50" />
        <p className="mt-3 text-sm text-muted-foreground">{text}</p>
      </div>
    </div>
  );
}

function TimingBadge({ item }: { item: UpcomingPaymentItem }) {
  if (item.timingStatus === "overdue") {
    return (
      <Badge variant="outline" className="border-destructive/30 bg-destructive/10 text-destructive">
        Overdue
      </Badge>
    );
  }

  if (item.timingStatus === "due_today") {
    return (
      <Badge
        variant="outline"
        className="border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300"
      >
        Due today
      </Badge>
    );
  }

  return (
    <Badge variant="outline" className="border-primary/25 bg-primary/10 text-primary">
      Upcoming
    </Badge>
  );
}

function PaymentStateBadge({ item }: { item: UpcomingPaymentItem }) {
  if (item.paymentStatus === "partial") {
    return (
      <Badge
        variant="outline"
        className="border-violet-500/30 bg-violet-500/10 text-violet-700 dark:text-violet-300"
      >
        Partial
      </Badge>
    );
  }

  return null;
}

function UpcomingDesktopRow({
  item,
  onRecord,
  onEdit,
  onCancel,
}: {
  item: UpcomingPaymentItem;
  onRecord: () => void;
  onEdit: () => void;
  onCancel: () => void;
}) {
  return (
    <TableRow>
      <TableCell className="pl-5">
        <div className="max-w-80 truncate font-medium">{item.title}</div>
        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          <span>{item.clientName}</span>
          <span>·</span>
          <span>{STATUS_LABEL[item.assignmentStatus] ?? item.assignmentStatus}</span>
          {item.note && (
            <>
              <span>·</span>
              <span className="max-w-56 truncate">{item.note}</span>
            </>
          )}
        </div>
      </TableCell>
      <TableCell>
        <div>{formatPaymentDate(item.dueDate)}</div>
        <div
          className={cn(
            "text-xs",
            item.timingStatus === "overdue"
              ? "font-medium text-destructive"
              : "text-muted-foreground",
          )}
        >
          {expectedDateLabel(item)}
        </div>
      </TableCell>
      <TableCell className="text-right">{formatPrice(item.amount, item.currency)}</TableCell>
      <TableCell className="text-right text-emerald-600">
        {formatPrice(item.receivedAmount, item.currency)}
      </TableCell>
      <TableCell className="text-right font-semibold">
        {formatPrice(item.remaining, item.currency)}
      </TableCell>
      <TableCell>
        <div className="flex flex-wrap gap-1">
          <TimingBadge item={item} />
          <PaymentStateBadge item={item} />
        </div>
      </TableCell>
      <TableCell className="pr-5">
        <div className="flex justify-end gap-1">
          <Button variant="outline" size="sm" onClick={onRecord}>
            Record payment
          </Button>
          <Button variant="ghost" size="icon" onClick={onEdit} aria-label="Edit schedule">
            <Pencil className="size-4" />
          </Button>
          <Button variant="ghost" size="icon" onClick={onCancel} aria-label="Cancel schedule">
            <Trash2 className="size-4 text-destructive" />
          </Button>
          <Button asChild variant="ghost" size="icon">
            <Link
              to="/assignments/$id"
              params={{ id: item.assignmentId }}
              search={{ tab: "payments" }}
              aria-label={`Open payments for ${item.title}`}
            >
              <ExternalLink className="size-4" />
            </Link>
          </Button>
        </div>
      </TableCell>
    </TableRow>
  );
}

function UpcomingMobileCard({
  item,
  onRecord,
  onEdit,
  onCancel,
}: {
  item: UpcomingPaymentItem;
  onRecord: () => void;
  onEdit: () => void;
  onCancel: () => void;
}) {
  return (
    <div className="space-y-3 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="truncate font-medium">{item.title}</div>
          <div className="mt-0.5 text-xs text-muted-foreground">{item.clientName}</div>
        </div>
        <div className="flex flex-wrap justify-end gap-1">
          <TimingBadge item={item} />
          <PaymentStateBadge item={item} />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 rounded-xl bg-muted/30 p-3 text-xs">
        <div>
          <div className="text-muted-foreground">Expected</div>
          <div className="mt-0.5 font-medium">{formatPaymentDate(item.dueDate)}</div>
        </div>
        <div className="text-right">
          <div className="text-muted-foreground">Remaining</div>
          <div className="mt-0.5 font-semibold">{formatPrice(item.remaining, item.currency)}</div>
        </div>
        <div>
          <div className="text-muted-foreground">Scheduled</div>
          <div className="mt-0.5">{formatPrice(item.amount, item.currency)}</div>
        </div>
        <div className="text-right">
          <div className="text-muted-foreground">Received</div>
          <div className="mt-0.5 text-emerald-600">
            {formatPrice(item.receivedAmount, item.currency)}
          </div>
        </div>
      </div>

      {item.note && <div className="text-xs text-muted-foreground">{item.note}</div>}

      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={onRecord}>
          Record payment
        </Button>
        <Button size="sm" variant="ghost" onClick={onEdit}>
          <Pencil className="size-3.5" />
          Edit
        </Button>
        <Button size="sm" variant="ghost" onClick={onCancel}>
          <Trash2 className="size-3.5 text-destructive" />
          Cancel
        </Button>
        <Button asChild size="sm" variant="ghost">
          <Link
            to="/assignments/$id"
            params={{ id: item.assignmentId }}
            search={{ tab: "payments" }}
          >
            <ExternalLink className="size-3.5" />
            Open
          </Link>
        </Button>
      </div>
    </div>
  );
}

export function RecordOutstandingPaymentDialog({
  item,
  onClose,
  onSaved,
}: {
  item: OutstandingPaymentItem | null;
  onClose: () => void;
  onSaved?: () => Promise<void>;
}) {
  const savePayment = useServerFn(recordPayment);
  const queryClient = useQueryClient();
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");

  function closeDialog() {
    setAmount("");
    setNote("");
    onClose();
  }

  const mutation = useMutation({
    mutationFn: async () => {
      if (!item) return;

      const parsed = Number(amount);
      if (!Number.isFinite(parsed) || parsed <= 0) {
        throw new Error("Enter a valid payment amount.");
      }

      if (parsed > item.outstanding) {
        throw new Error(`Payment cannot exceed ${formatPrice(item.outstanding, item.currency)}.`);
      }

      await savePayment({
        data: {
          assignmentId: item.assignmentId,
          amount: parsed,
          note: note.trim() || null,
        },
      });
    },
    onSuccess: async () => {
      toast.success("Payment recorded");
      closeDialog();
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["admin-dashboard"] }),
        queryClient.invalidateQueries({ queryKey: ["payment-schedule"] }),
        queryClient.invalidateQueries({ queryKey: ["payment-workspace"] }),
      ]);
      await onSaved?.();
    },
    onError: (error) => {
      toast.error(error instanceof Error ? error.message : "Unable to record payment");
    },
  });

  return (
    <Dialog open={Boolean(item)} onOpenChange={(next) => !next && closeDialog()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Record payment</DialogTitle>
          <DialogDescription>
            {item
              ? `${item.title} · ${formatPrice(item.outstanding, item.currency)} remaining`
              : "Record a client payment."}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="space-y-1.5">
            <label htmlFor="outstanding-payment-amount" className="text-sm font-medium">
              Amount ({item?.currency})
            </label>
            <Input
              id="outstanding-payment-amount"
              type="number"
              min="0.01"
              max={item?.outstanding}
              step="0.01"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              placeholder="0.00"
              autoFocus
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="outstanding-payment-note" className="text-sm font-medium">
              Note (optional)
            </label>
            <Input
              id="outstanding-payment-note"
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="Payment reference or note"
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={closeDialog} disabled={mutation.isPending}>
            Cancel
          </Button>
          <Button onClick={() => mutation.mutate()} disabled={mutation.isPending || !amount}>
            {mutation.isPending && <Loader2 className="size-4 animate-spin" />}
            Record payment
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function SchedulePaymentDialog({
  open,
  onClose,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const loadAssignments = useServerFn(getPaymentScheduleAssignments);
  const createSchedule = useServerFn(createPaymentScheduleItem);
  const [assignmentId, setAssignmentId] = useState("");
  const [amount, setAmount] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [note, setNote] = useState("");

  const options = useQuery({
    queryKey: ["payment-schedule", "assignment-options"],
    queryFn: () => loadAssignments(),
    enabled: open,
  });

  const selected = options.data?.find((item) => item.assignmentId === assignmentId) ?? null;

  function reset() {
    setAssignmentId("");
    setAmount("");
    setDueDate("");
    setNote("");
  }

  function close() {
    reset();
    onClose();
  }

  const mutation = useMutation({
    mutationFn: async () => {
      const parsed = Number(amount);

      if (!assignmentId) throw new Error("Select an assignment");
      if (!Number.isFinite(parsed) || parsed <= 0) throw new Error("Enter a valid amount");
      if (!dueDate) throw new Error("Select an expected payment date");

      if (selected && parsed > selected.availableToSchedule + 0.0001) {
        throw new Error(
          `Only ${formatPrice(selected.availableToSchedule, selected.currency)} is available to schedule`,
        );
      }

      await createSchedule({
        data: {
          assignmentId,
          amount: parsed,
          dueDate,
          note: note.trim() || null,
        },
      });
    },
    onSuccess: async () => {
      toast.success("Upcoming payment scheduled");
      close();
      await onSaved();
    },
    onError: (error) => {
      toast.error(error instanceof Error ? error.message : "Unable to schedule payment");
    },
  });

  return (
    <Dialog open={open} onOpenChange={(next) => !next && !mutation.isPending && close()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Schedule payment</DialogTitle>
          <DialogDescription>
            Add an expected client payment. This does not count as money received.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="space-y-1.5">
            <label className="text-sm font-medium">Assignment</label>
            <Select value={assignmentId || undefined} onValueChange={setAssignmentId}>
              <SelectTrigger>
                <SelectValue placeholder="Select assignment" />
              </SelectTrigger>
              <SelectContent>
                {(options.data ?? [])
                  .filter((item) => item.availableToSchedule > 0)
                  .map((item) => (
                    <SelectItem key={item.assignmentId} value={item.assignmentId}>
                      {item.clientName} · {item.title} ·{" "}
                      {formatPrice(item.availableToSchedule, item.currency)} available
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </div>

          {selected && (
            <div className="grid grid-cols-2 gap-3 rounded-xl border bg-muted/20 p-3 text-xs">
              <div>
                <div className="text-muted-foreground">Outstanding</div>
                <div className="mt-0.5 font-semibold">
                  {formatPrice(selected.outstanding, selected.currency)}
                </div>
              </div>
              <div className="text-right">
                <div className="text-muted-foreground">Available to schedule</div>
                <div className="mt-0.5 font-semibold text-primary">
                  {formatPrice(selected.availableToSchedule, selected.currency)}
                </div>
              </div>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="schedule-payment-amount" className="text-sm font-medium">
                Expected amount {selected ? `(${selected.currency})` : ""}
              </label>
              <Input
                id="schedule-payment-amount"
                type="number"
                min="0.01"
                max={selected?.availableToSchedule}
                step="0.01"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                placeholder="0.00"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="schedule-payment-date" className="text-sm font-medium">
                Expected date
              </label>
              <Input
                id="schedule-payment-date"
                type="date"
                value={dueDate}
                onChange={(event) => setDueDate(event.target.value)}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="schedule-payment-note" className="text-sm font-medium">
              Note (optional)
            </label>
            <Input
              id="schedule-payment-note"
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="e.g. Second installment"
              maxLength={500}
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={close} disabled={mutation.isPending}>
            Cancel
          </Button>
          <Button
            onClick={() => mutation.mutate()}
            disabled={mutation.isPending || !assignmentId || !amount || !dueDate}
          >
            {mutation.isPending ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <CalendarPlus2 className="size-4" />
            )}
            Schedule payment
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function EditScheduleDialog({
  item,
  onClose,
  onSaved,
}: {
  item: UpcomingPaymentItem | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  return (
    <Dialog open={Boolean(item)} onOpenChange={(next) => !next && onClose()}>
      {item && (
        <EditScheduleForm key={item.scheduleId} item={item} onClose={onClose} onSaved={onSaved} />
      )}
    </Dialog>
  );
}

function EditScheduleForm({
  item,
  onClose,
  onSaved,
}: {
  item: UpcomingPaymentItem;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const updateSchedule = useServerFn(updatePaymentScheduleItem);
  const [amount, setAmount] = useState(String(item.amount));
  const [dueDate, setDueDate] = useState(item.dueDate);
  const [note, setNote] = useState(item.note ?? "");

  const mutation = useMutation({
    mutationFn: async () => {
      const parsed = Number(amount);
      if (!Number.isFinite(parsed) || parsed <= 0) throw new Error("Enter a valid amount");
      if (!dueDate) throw new Error("Select an expected date");

      await updateSchedule({
        data: {
          scheduleId: item.scheduleId,
          amount: parsed,
          dueDate,
          note: note.trim() || null,
        },
      });
    },
    onSuccess: async () => {
      toast.success("Upcoming payment updated");
      onClose();
      await onSaved();
    },
    onError: (error) => {
      toast.error(error instanceof Error ? error.message : "Unable to update upcoming payment");
    },
  });

  return (
    <DialogContent className="sm:max-w-lg">
      <DialogHeader>
        <DialogTitle>Edit upcoming payment</DialogTitle>
        <DialogDescription>
          {item.title} · {item.clientName}
        </DialogDescription>
      </DialogHeader>

      <div className="space-y-4 py-2">
        {item.receivedAmount > 0 && (
          <div className="rounded-xl border border-violet-500/20 bg-violet-500/5 p-3 text-sm">
            {formatPrice(item.receivedAmount, item.currency)} has already been received against this
            installment. The scheduled amount cannot be reduced below that.
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label htmlFor="edit-schedule-amount" className="text-sm font-medium">
              Scheduled amount ({item.currency})
            </label>
            <Input
              id="edit-schedule-amount"
              type="number"
              min={Math.max(item.receivedAmount, 0.01)}
              step="0.01"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="edit-schedule-date" className="text-sm font-medium">
              Expected date
            </label>
            <Input
              id="edit-schedule-date"
              type="date"
              value={dueDate}
              onChange={(event) => setDueDate(event.target.value)}
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="edit-schedule-note" className="text-sm font-medium">
            Note (optional)
          </label>
          <Input
            id="edit-schedule-note"
            value={note}
            onChange={(event) => setNote(event.target.value)}
            maxLength={500}
          />
        </div>
      </div>

      <DialogFooter>
        <Button variant="outline" onClick={onClose} disabled={mutation.isPending}>
          Cancel
        </Button>
        <Button
          onClick={() => mutation.mutate()}
          disabled={mutation.isPending || !amount || !dueDate}
        >
          {mutation.isPending && <Loader2 className="size-4 animate-spin" />}
          Save changes
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}

export function RecordScheduledPaymentDialog({
  item,
  onClose,
  onSaved,
}: {
  item: UpcomingPaymentItem | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const savePayment = useServerFn(recordScheduledPayment);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");

  function close() {
    setAmount("");
    setNote("");
    onClose();
  }

  const mutation = useMutation({
    mutationFn: async () => {
      if (!item) return;

      const parsed = Number(amount);
      if (!Number.isFinite(parsed) || parsed <= 0) {
        throw new Error("Enter a valid payment amount");
      }

      if (parsed > item.remaining + 0.0001) {
        throw new Error(`Payment cannot exceed ${formatPrice(item.remaining, item.currency)}`);
      }

      await savePayment({
        data: {
          scheduleId: item.scheduleId,
          amount: parsed,
          note: note.trim() || item.note || null,
        },
      });
    },
    onSuccess: async () => {
      toast.success("Scheduled payment recorded");
      close();
      await onSaved();
    },
    onError: (error) => {
      toast.error(error instanceof Error ? error.message : "Unable to record payment");
    },
  });

  return (
    <Dialog open={Boolean(item)} onOpenChange={(next) => !next && !mutation.isPending && close()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Record scheduled payment</DialogTitle>
          <DialogDescription>
            {item
              ? `${item.title} · ${formatPrice(item.remaining, item.currency)} remaining`
              : "Record payment against the selected installment."}
          </DialogDescription>
        </DialogHeader>

        {item && (
          <div className="space-y-4 py-2">
            <div className="rounded-xl border bg-muted/20 p-3">
              <div className="flex items-center gap-2 text-sm font-medium">
                <CalendarClock className="size-4 text-muted-foreground" />
                {formatPaymentDate(item.dueDate)}
              </div>
              <div className="mt-1 text-xs text-muted-foreground">{expectedDateLabel(item)}</div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="scheduled-payment-amount" className="text-sm font-medium">
                Amount received ({item.currency})
              </label>
              <Input
                id="scheduled-payment-amount"
                type="number"
                min="0.01"
                max={item.remaining}
                step="0.01"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                placeholder="0.00"
                autoFocus
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="scheduled-payment-note" className="text-sm font-medium">
                Note (optional)
              </label>
              <Input
                id="scheduled-payment-note"
                value={note}
                onChange={(event) => setNote(event.target.value)}
                placeholder={item.note ?? "Payment reference or note"}
              />
            </div>
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={close} disabled={mutation.isPending}>
            Cancel
          </Button>
          <Button onClick={() => mutation.mutate()} disabled={mutation.isPending || !amount}>
            {mutation.isPending && <Loader2 className="size-4 animate-spin" />}
            Record payment
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
