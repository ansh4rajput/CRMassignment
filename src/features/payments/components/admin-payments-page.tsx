import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  AlertCircle,
  BadgeDollarSign,
  BarChart3,
  CalendarDays,
  CalendarPlus2,
  ExternalLink,
  Loader2,
  PieChart as PieChartIcon,
  Search,
  Table2,
  Tags,
} from "lucide-react";
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, XAxis, YAxis } from "recharts";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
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
import {
  EditScheduleDialog,
  RecordOutstandingPaymentDialog,
  RecordScheduledPaymentDialog,
  SchedulePaymentDialog,
} from "@/features/admin-dashboard/components/outstanding-payments-dialog";
import type { OutstandingPaymentItem } from "@/features/admin-dashboard/admin-dashboard.types";
import { updateAssignmentPrice } from "@/lib/assignments.functions";
import {
  cancelPaymentScheduleItem,
  getAdminUpcomingPayments,
  type UpcomingPaymentItem,
} from "@/lib/payment-schedule.functions";
import {
  getAdminPaymentWorkspace,
  type CompletedPaymentItem,
  type PaymentLedgerAssignment,
  type PaymentLedgerStatus,
} from "@/lib/payment-workspace.functions";
import { CURRENCIES, formatDate, formatPrice, STATUS_LABEL, type CurrencyCode } from "@/lib/format";
import { cn } from "@/lib/utils";

type PaymentTab = "all" | "pricing" | "outstanding" | "upcoming" | "settled" | "history";
type PageMode = "table" | "charts";
type ChartKind = "bar" | "pie";

const CHART_CONFIG = {
  total: { label: "Total value", color: "var(--chart-1)" },
  collected: { label: "Collected", color: "var(--chart-2)" },
  remaining: { label: "Remaining", color: "var(--chart-3)" },
  upcoming: { label: "Upcoming", color: "var(--chart-4)" },
} satisfies ChartConfig;

const PIE_COLORS = ["var(--color-collected)", "var(--color-remaining)"];

function matchesMonth(value: string | null, month: string) {
  return month === "all" || Boolean(value?.startsWith(month));
}

function monthLabel(month: string) {
  return new Date(`${month}-01T12:00:00`).toLocaleDateString(undefined, {
    month: "long",
    year: "numeric",
  });
}

function statusLabel(status: PaymentLedgerStatus) {
  return {
    no_price: "Price not decided",
    unpaid: "Unpaid",
    partial: "Partially paid",
    paid: "Settled",
    overpaid: "Overpaid",
  }[status];
}

function paymentBadgeClass(status: PaymentLedgerStatus) {
  return {
    no_price: "border-slate-500/30 bg-slate-500/10 text-slate-600 dark:text-slate-300",
    unpaid: "border-destructive/30 bg-destructive/10 text-destructive",
    partial: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300",
    paid: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
    overpaid: "border-violet-500/30 bg-violet-500/10 text-violet-700 dark:text-violet-300",
  }[status];
}

function toOutstandingItem(item: PaymentLedgerAssignment): OutstandingPaymentItem {
  return {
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
    paymentStatus: item.paid > 0 ? "partial" : "unpaid",
  };
}

export function AdminPaymentsPage() {
  const queryClient = useQueryClient();
  const loadWorkspace = useServerFn(getAdminPaymentWorkspace);
  const loadUpcoming = useServerFn(getAdminUpcomingPayments);
  const timezoneOffsetMinutes = new Date().getTimezoneOffset();

  const [mode, setMode] = useState<PageMode>("table");
  const [tab, setTab] = useState<PaymentTab>("all");
  const [month, setMonth] = useState("all");
  const [search, setSearch] = useState("");
  const [currency, setCurrency] = useState<"all" | CurrencyCode>("all");
  const [client, setClient] = useState("all");
  const [assignmentStatus, setAssignmentStatus] = useState("all");
  const [chartKind, setChartKind] = useState<ChartKind>("bar");
  const [chartCurrency, setChartCurrency] = useState<CurrencyCode>("USD");
  const [recording, setRecording] = useState<OutstandingPaymentItem | null>(null);
  const [recordingSchedule, setRecordingSchedule] = useState<UpcomingPaymentItem | null>(null);
  const [editingSchedule, setEditingSchedule] = useState<UpcomingPaymentItem | null>(null);
  const [pricing, setPricing] = useState<PaymentLedgerAssignment | null>(null);
  const [scheduleOpen, setScheduleOpen] = useState(false);

  const workspace = useQuery({
    queryKey: ["payment-workspace"],
    queryFn: () => loadWorkspace(),
  });
  const upcoming = useQuery({
    queryKey: ["payment-schedule", "upcoming", timezoneOffsetMinutes],
    queryFn: () => loadUpcoming({ data: { timezoneOffsetMinutes } }),
  });

  const assignments = useMemo(
    () => workspace.data?.assignments ?? [],
    [workspace.data?.assignments],
  );
  const receipts = useMemo(
    () => workspace.data?.completedPayments ?? [],
    [workspace.data?.completedPayments],
  );
  const schedules = useMemo(() => upcoming.data?.items ?? [], [upcoming.data?.items]);

  const availableMonths = useMemo(() => {
    const values = new Set<string>();
    for (const item of assignments) if (item.deadline) values.add(item.deadline.slice(0, 7));
    for (const item of receipts) values.add(item.receivedAt.slice(0, 7));
    for (const item of schedules) values.add(item.dueDate.slice(0, 7));
    return [...values].sort((a, b) => b.localeCompare(a));
  }, [assignments, receipts, schedules]);

  const monthAssignments = useMemo(
    () => assignments.filter((item) => matchesMonth(item.deadline, month)),
    [assignments, month],
  );
  const monthReceipts = useMemo(
    () => receipts.filter((item) => matchesMonth(item.receivedAt, month)),
    [month, receipts],
  );
  const monthSchedules = useMemo(
    () => schedules.filter((item) => matchesMonth(item.dueDate, month)),
    [month, schedules],
  );
  const filterCurrencies = [
    ...new Set([
      ...monthAssignments.map((item) => item.currency),
      ...monthReceipts.map((item) => item.currency),
      ...monthSchedules.map((item) => item.currency),
    ]),
  ].sort((a, b) => a.localeCompare(b));

  const commonAssignmentFilter = (item: PaymentLedgerAssignment) => {
    if (currency !== "all" && item.currency !== currency) return false;
    if (client !== "all" && item.clientName !== client) return false;
    if (assignmentStatus !== "all" && item.assignmentStatus !== assignmentStatus) return false;
    if (
      search &&
      !`${item.title} ${item.clientName}`.toLowerCase().includes(search.toLowerCase())
    ) {
      return false;
    }
    return true;
  };

  const visibleAssignments = monthAssignments.filter(commonAssignmentFilter);
  const noPrice = visibleAssignments.filter((item) => item.total == null);
  const outstanding = visibleAssignments.filter(
    (item) => item.total != null && item.remaining > 0 && item.assignmentStatus !== "cancelled",
  );
  const settled = visibleAssignments.filter(
    (item) =>
      item.total != null && item.paid >= item.total && item.assignmentStatus !== "cancelled",
  );
  const visibleSchedules = monthSchedules.filter((item) => {
    if (currency !== "all" && item.currency !== currency) return false;
    if (client !== "all" && item.clientName !== client) return false;
    if (assignmentStatus !== "all" && item.assignmentStatus !== assignmentStatus) return false;
    return (
      !search || `${item.title} ${item.clientName}`.toLowerCase().includes(search.toLowerCase())
    );
  });
  const visibleReceipts = monthReceipts.filter((item) => {
    if (currency !== "all" && item.currency !== currency) return false;
    if (client !== "all" && item.clientName !== client) return false;
    if (assignmentStatus !== "all" && item.assignmentStatus !== assignmentStatus) return false;
    return (
      !search ||
      `${item.title} ${item.clientName} ${item.note ?? ""}`
        .toLowerCase()
        .includes(search.toLowerCase())
    );
  });

  const summaries = (() => {
    const currencies = new Set<CurrencyCode>();
    for (const item of visibleAssignments) currencies.add(item.currency);
    for (const item of visibleReceipts) currencies.add(item.currency);
    for (const item of visibleSchedules) currencies.add(item.currency);

    return [...currencies]
      .sort((a, b) => a.localeCompare(b))
      .map((code) => {
        const priced = visibleAssignments.filter(
          (item) =>
            item.currency === code && item.total != null && item.assignmentStatus !== "cancelled",
        );
        const total = priced.reduce((sum, item) => sum + (item.total ?? 0), 0);
        const balanceCollected = priced.reduce(
          (sum, item) => sum + Math.min(item.paid, item.total ?? 0),
          0,
        );
        const collected = visibleReceipts
          .filter((item) => item.currency === code)
          .reduce((sum, item) => sum + item.amount, 0);
        const remaining = priced.reduce((sum, item) => sum + item.remaining, 0);
        const upcomingAmount = visibleSchedules
          .filter((item) => item.currency === code && item.timingStatus === "upcoming")
          .reduce((sum, item) => sum + item.remaining, 0);

        return {
          currency: code,
          total,
          collected,
          balanceCollected,
          remaining,
          upcoming: upcomingAmount,
          collectionRate: total ? Math.min(Math.round((balanceCollected / total) * 100), 100) : 0,
        };
      });
  })();

  const activeChartCurrency = summaries.some((item) => item.currency === chartCurrency)
    ? chartCurrency
    : summaries[0]?.currency;
  const chartSummary = summaries.find((item) => item.currency === activeChartCurrency);

  const counts: Record<PaymentTab, number> = {
    all: visibleAssignments.length,
    pricing: noPrice.length,
    outstanding: outstanding.length,
    upcoming: visibleSchedules.length,
    settled: settled.length,
    history: visibleReceipts.length,
  };

  async function refreshPayments() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["payment-workspace"] }),
      queryClient.invalidateQueries({ queryKey: ["payment-schedule"] }),
      queryClient.invalidateQueries({ queryKey: ["admin-dashboard"] }),
    ]);
  }

  async function cancelSchedule(item: UpcomingPaymentItem) {
    if (!window.confirm(`Cancel the expected payment for ${item.title}?`)) return;
    try {
      await cancelPaymentScheduleItem({ data: { scheduleId: item.scheduleId } });
      toast.success("Upcoming payment cancelled");
      await refreshPayments();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to cancel payment");
    }
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
        <div>
          <div className="flex items-center gap-2 text-sm font-medium text-primary">
            <BadgeDollarSign className="size-4" /> Financial operations
          </div>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight md:text-3xl">Payments</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Track every assignment value, balance, scheduled collection and received payment.
          </p>
        </div>

        <div className="flex w-full flex-wrap gap-2 xl:w-auto">
          <Select value={month} onValueChange={setMonth}>
            <SelectTrigger className="w-full rounded-xl sm:w-48">
              <CalendarDays className="size-4 text-muted-foreground" />
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All time</SelectItem>
              {availableMonths.map((item) => (
                <SelectItem key={item} value={item}>
                  {monthLabel(item)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <div className="flex w-full rounded-xl border bg-muted/30 p-1 sm:w-auto">
            <ViewButton active={mode === "table"} onClick={() => setMode("table")}>
              <Table2 className="size-4" /> Table
            </ViewButton>
            <ViewButton active={mode === "charts"} onClick={() => setMode("charts")}>
              <BarChart3 className="size-4" /> Graph
            </ViewButton>
          </div>
          <Button className="w-full sm:w-auto" onClick={() => setScheduleOpen(true)}>
            <CalendarPlus2 className="size-4" /> Schedule payment
          </Button>
        </div>
      </header>

      {workspace.isError || upcoming.isError ? (
        <div className="flex items-center gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
          <AlertCircle className="size-5" /> Payment data could not be loaded.
          <Button variant="outline" size="sm" onClick={() => void refreshPayments()}>
            Retry
          </Button>
        </div>
      ) : workspace.isLoading || upcoming.isLoading ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {[1, 2, 3, 4].map((item) => (
            <Skeleton key={item} className="h-32" />
          ))}
        </div>
      ) : (
        <CurrencySummaryCards items={summaries} />
      )}

      <section className="card-soft p-3 sm:p-4">
        <PaymentFilters
          search={search}
          onSearchChange={setSearch}
          currency={currency}
          onCurrencyChange={setCurrency}
          client={client}
          onClientChange={setClient}
          assignmentStatus={assignmentStatus}
          onAssignmentStatusChange={setAssignmentStatus}
          clients={workspace.data?.clients.map((item) => item.name) ?? []}
          currencies={filterCurrencies}
        />
      </section>

      {mode === "charts" ? (
        <PaymentCharts
          summaries={summaries}
          chartKind={chartKind}
          onChartKindChange={setChartKind}
          currency={activeChartCurrency}
          onCurrencyChange={setChartCurrency}
          summary={chartSummary}
        />
      ) : (
        <section className="card-soft overflow-hidden">
          <div className="overflow-x-auto border-b px-2 pt-2">
            <div className="flex min-w-max gap-1">
              {(
                [
                  ["all", "All assignments"],
                  ["pricing", "Needs pricing"],
                  ["outstanding", "Outstanding"],
                  ["upcoming", "Upcoming"],
                  ["settled", "Settled"],
                  ["history", "Payment history"],
                ] as Array<[PaymentTab, string]>
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setTab(value)}
                  className={cn(
                    "flex items-center gap-2 rounded-t-lg border-b-2 px-4 py-3 text-sm font-medium transition-colors",
                    tab === value
                      ? "border-primary text-foreground"
                      : "border-transparent text-muted-foreground hover:text-foreground",
                  )}
                >
                  {label}
                  <span className="rounded-full bg-muted px-2 py-0.5 text-[11px]">
                    {counts[value]}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {workspace.isLoading || upcoming.isLoading ? (
            <LoadingRows />
          ) : tab === "upcoming" ? (
            <UpcomingTable
              items={visibleSchedules}
              onRecord={setRecordingSchedule}
              onEdit={setEditingSchedule}
              onCancel={(item) => void cancelSchedule(item)}
            />
          ) : tab === "history" ? (
            <HistoryTable items={visibleReceipts} />
          ) : (
            <AssignmentPaymentTable
              items={
                tab === "pricing"
                  ? noPrice
                  : tab === "outstanding"
                    ? outstanding
                    : tab === "settled"
                      ? settled
                      : visibleAssignments
              }
              onRecord={(item) => setRecording(toOutstandingItem(item))}
              onSetPrice={setPricing}
            />
          )}
        </section>
      )}

      <RecordOutstandingPaymentDialog
        item={recording}
        onClose={() => setRecording(null)}
        onSaved={refreshPayments}
      />
      <RecordScheduledPaymentDialog
        item={recordingSchedule}
        onClose={() => setRecordingSchedule(null)}
        onSaved={refreshPayments}
      />
      <EditScheduleDialog
        item={editingSchedule}
        onClose={() => setEditingSchedule(null)}
        onSaved={refreshPayments}
      />
      <SchedulePaymentDialog
        open={scheduleOpen}
        onClose={() => setScheduleOpen(false)}
        onSaved={refreshPayments}
      />
      <SetPriceDialog item={pricing} onClose={() => setPricing(null)} onSaved={refreshPayments} />
    </div>
  );
}

function ViewButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors sm:flex-none",
        active ? "bg-background text-foreground shadow-sm" : "text-muted-foreground",
      )}
    >
      {children}
    </button>
  );
}

type Summary = {
  currency: CurrencyCode;
  total: number;
  collected: number;
  balanceCollected: number;
  remaining: number;
  upcoming: number;
  collectionRate: number;
};

function CurrencySummaryCards({ items }: { items: Summary[] }) {
  if (!items.length) {
    return (
      <div className="card-soft p-8 text-center text-sm text-muted-foreground">
        No payment data for this period.
      </div>
    );
  }
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {items.map((item) => (
        <div key={item.currency} className="card-soft p-4">
          <div className="flex items-center justify-between">
            <span className="font-semibold">{item.currency}</span>
            <Badge
              variant="outline"
              className="border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
            >
              {item.collectionRate}% balance collected
            </Badge>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
            <SummaryValue label="Total value" value={formatPrice(item.total, item.currency)} />
            <SummaryValue
              label="Collected in period"
              value={formatPrice(item.collected, item.currency)}
              tone="green"
            />
            <SummaryValue
              label="Remaining"
              value={formatPrice(item.remaining, item.currency)}
              tone="red"
            />
            <SummaryValue
              label="Upcoming"
              value={formatPrice(item.upcoming, item.currency)}
              tone="primary"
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
  tone,
}: {
  label: string;
  value: string;
  tone?: "green" | "red" | "primary";
}) {
  return (
    <div>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div
        className={cn(
          "mt-0.5 font-semibold",
          tone === "green" && "text-emerald-600",
          tone === "red" && "text-destructive",
          tone === "primary" && "text-primary",
        )}
      >
        {value}
      </div>
    </div>
  );
}

function PaymentFilters({
  search,
  onSearchChange,
  currency,
  onCurrencyChange,
  client,
  onClientChange,
  assignmentStatus,
  onAssignmentStatusChange,
  clients,
  currencies,
}: {
  search: string;
  onSearchChange: (value: string) => void;
  currency: "all" | CurrencyCode;
  onCurrencyChange: (value: "all" | CurrencyCode) => void;
  client: string;
  onClientChange: (value: string) => void;
  assignmentStatus: string;
  onAssignmentStatusChange: (value: string) => void;
  clients: string[];
  currencies: CurrencyCode[];
}) {
  return (
    <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-[minmax(280px,1fr)_160px_220px_180px]">
      <div className="relative">
        <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          className="pl-9"
          value={search}
          onChange={(event) => onSearchChange(event.target.value)}
          placeholder="Search assignments or clients..."
        />
      </div>
      <Select
        value={currency}
        onValueChange={(value) => onCurrencyChange(value as "all" | CurrencyCode)}
      >
        <SelectTrigger>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All currencies</SelectItem>
          {[...new Set(currencies)].map((item) => (
            <SelectItem key={item} value={item}>
              {item}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select value={client} onValueChange={onClientChange}>
        <SelectTrigger>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All clients</SelectItem>
          {[...new Set(clients)].sort().map((item) => (
            <SelectItem key={item} value={item}>
              {item}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select value={assignmentStatus} onValueChange={onAssignmentStatusChange}>
        <SelectTrigger>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All assignment statuses</SelectItem>
          {Object.entries(STATUS_LABEL).map(([value, label]) => (
            <SelectItem key={value} value={value}>
              {label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function AssignmentPaymentTable({
  items,
  onRecord,
  onSetPrice,
}: {
  items: PaymentLedgerAssignment[];
  onRecord: (item: PaymentLedgerAssignment) => void;
  onSetPrice: (item: PaymentLedgerAssignment) => void;
}) {
  if (!items.length) return <Empty text="No assignments match this view and its filters." />;
  return (
    <>
      <div className="divide-y divide-border md:hidden">
        {items.map((item) => (
          <article
            key={item.assignmentId}
            className={cn("space-y-3 p-4", item.assignmentStatus === "cancelled" && "opacity-55")}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <Link
                  to="/assignments/$id"
                  params={{ id: item.assignmentId }}
                  search={{ tab: "payments" }}
                  className="line-clamp-2 text-sm font-semibold"
                >
                  {item.title}
                </Link>
                <p className="mt-1 text-xs text-muted-foreground">
                  {item.clientName} · Due {formatDate(item.deadline)}
                </p>
              </div>
              <Badge
                variant="outline"
                className={cn("shrink-0", paymentBadgeClass(item.paymentStatus))}
              >
                {statusLabel(item.paymentStatus)}
              </Badge>
            </div>
            <div className="grid grid-cols-3 gap-2 rounded-xl bg-muted/40 p-3 text-center">
              <SummaryValue
                label="Total"
                value={item.total == null ? "Not set" : formatPrice(item.total, item.currency)}
              />
              <SummaryValue
                label="Paid"
                value={formatPrice(item.paid, item.currency)}
                tone="green"
              />
              <SummaryValue
                label="Remaining"
                value={item.total == null ? "—" : formatPrice(item.remaining, item.currency)}
                tone={item.remaining > 0 ? "red" : undefined}
              />
            </div>
            {item.total == null && item.assignmentStatus === "completed" && (
              <Badge
                variant="outline"
                className="border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300"
              >
                Completed · Pricing required
              </Badge>
            )}
            <div className="flex gap-2">
              {item.total == null && item.assignmentStatus !== "cancelled" ? (
                <Button
                  className="flex-1"
                  size="sm"
                  variant="outline"
                  onClick={() => onSetPrice(item)}
                >
                  <Tags className="size-3.5" /> Set price
                </Button>
              ) : item.remaining > 0 && item.assignmentStatus !== "cancelled" ? (
                <Button
                  className="flex-1"
                  size="sm"
                  variant="outline"
                  onClick={() => onRecord(item)}
                >
                  Record payment
                </Button>
              ) : (
                <Button asChild className="flex-1" size="sm" variant="outline">
                  <Link
                    to="/assignments/$id"
                    params={{ id: item.assignmentId }}
                    search={{ tab: "payments" }}
                  >
                    View assignment
                  </Link>
                </Button>
              )}
              <Button asChild variant="ghost" size="icon" className="shrink-0">
                <Link
                  to="/assignments/$id"
                  params={{ id: item.assignmentId }}
                  search={{ tab: "payments" }}
                  aria-label={`Open ${item.title}`}
                >
                  <ExternalLink className="size-4" />
                </Link>
              </Button>
            </div>
          </article>
        ))}
      </div>
      <div className="hidden overflow-x-auto md:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="min-w-72 pl-5">Assignment</TableHead>
              <TableHead>Deadline</TableHead>
              <TableHead className="text-right">Total</TableHead>
              <TableHead className="text-right">Paid</TableHead>
              <TableHead className="text-right">Remaining</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="pr-5 text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((item) => (
              <TableRow
                key={item.assignmentId}
                className={cn(item.assignmentStatus === "cancelled" && "opacity-55")}
              >
                <TableCell className="pl-5">
                  <div className="max-w-80 truncate font-medium">{item.title}</div>
                  <div className="mt-1 flex flex-wrap gap-1.5 text-xs text-muted-foreground">
                    <span>{item.clientName}</span>
                    <span>·</span>
                    <span>{STATUS_LABEL[item.assignmentStatus] ?? item.assignmentStatus}</span>
                    {item.total == null && item.assignmentStatus === "completed" && (
                      <Badge
                        variant="outline"
                        className="border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                      >
                        Completed · Pricing required
                      </Badge>
                    )}
                  </div>
                </TableCell>
                <TableCell>{formatDate(item.deadline)}</TableCell>
                <TableCell className="text-right">
                  {item.total == null ? (
                    <span className="text-muted-foreground">Not decided</span>
                  ) : (
                    formatPrice(item.total, item.currency)
                  )}
                </TableCell>
                <TableCell className="text-right text-emerald-600">
                  {formatPrice(item.paid, item.currency)}
                </TableCell>
                <TableCell
                  className={cn(
                    "text-right font-semibold",
                    item.remaining > 0 && "text-destructive",
                  )}
                >
                  {item.total == null ? "—" : formatPrice(item.remaining, item.currency)}
                </TableCell>
                <TableCell>
                  <Badge variant="outline" className={paymentBadgeClass(item.paymentStatus)}>
                    {statusLabel(item.paymentStatus)}
                  </Badge>
                </TableCell>
                <TableCell className="pr-5">
                  <div className="flex justify-end gap-1">
                    {item.total == null && item.assignmentStatus !== "cancelled" ? (
                      <Button size="sm" variant="outline" onClick={() => onSetPrice(item)}>
                        <Tags className="size-3.5" /> Set price
                      </Button>
                    ) : item.remaining > 0 && item.assignmentStatus !== "cancelled" ? (
                      <Button size="sm" variant="outline" onClick={() => onRecord(item)}>
                        Record payment
                      </Button>
                    ) : null}
                    <Button asChild variant="ghost" size="icon">
                      <Link
                        to="/assignments/$id"
                        params={{ id: item.assignmentId }}
                        search={{ tab: "payments" }}
                        aria-label={`Open ${item.title}`}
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
    </>
  );
}

function UpcomingTable({
  items,
  onRecord,
  onEdit,
  onCancel,
}: {
  items: UpcomingPaymentItem[];
  onRecord: (item: UpcomingPaymentItem) => void;
  onEdit: (item: UpcomingPaymentItem) => void;
  onCancel: (item: UpcomingPaymentItem) => void;
}) {
  if (!items.length) return <Empty text="No scheduled payments match these filters." />;
  return (
    <>
      <div className="divide-y divide-border md:hidden">
        {items.map((item) => (
          <article key={item.scheduleId} className="space-y-3 p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h3 className="line-clamp-2 text-sm font-semibold">{item.title}</h3>
                <p className="mt-1 text-xs text-muted-foreground">
                  {item.clientName} · Expected {formatDate(item.dueDate)}
                </p>
              </div>
              <Badge
                variant="outline"
                className={cn(
                  "shrink-0",
                  item.timingStatus === "overdue"
                    ? "border-destructive/30 bg-destructive/10 text-destructive"
                    : "border-primary/30 bg-primary/10 text-primary",
                )}
              >
                {item.timingStatus === "overdue"
                  ? "Overdue"
                  : item.timingStatus === "due_today"
                    ? "Due today"
                    : "Upcoming"}
              </Badge>
            </div>
            <div className="grid grid-cols-3 gap-2 rounded-xl bg-muted/40 p-3 text-center">
              <SummaryValue label="Scheduled" value={formatPrice(item.amount, item.currency)} />
              <SummaryValue
                label="Received"
                value={formatPrice(item.receivedAmount, item.currency)}
                tone="green"
              />
              <SummaryValue
                label="Remaining"
                value={formatPrice(item.remaining, item.currency)}
                tone="red"
              />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <Button size="sm" variant="outline" onClick={() => onRecord(item)}>
                Record
              </Button>
              <Button size="sm" variant="outline" onClick={() => onEdit(item)}>
                Edit
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="text-destructive"
                onClick={() => onCancel(item)}
              >
                Cancel
              </Button>
            </div>
          </article>
        ))}
      </div>
      <div className="hidden overflow-x-auto md:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="min-w-72 pl-5">Assignment</TableHead>
              <TableHead>Expected date</TableHead>
              <TableHead className="text-right">Scheduled</TableHead>
              <TableHead className="text-right">Received</TableHead>
              <TableHead className="text-right">Remaining</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="pr-5 text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((item) => (
              <TableRow key={item.scheduleId}>
                <TableCell className="pl-5">
                  <div className="max-w-80 truncate font-medium">{item.title}</div>
                  <div className="mt-1 text-xs text-muted-foreground">{item.clientName}</div>
                </TableCell>
                <TableCell>{formatDate(item.dueDate)}</TableCell>
                <TableCell className="text-right">
                  {formatPrice(item.amount, item.currency)}
                </TableCell>
                <TableCell className="text-right text-emerald-600">
                  {formatPrice(item.receivedAmount, item.currency)}
                </TableCell>
                <TableCell className="text-right font-semibold text-destructive">
                  {formatPrice(item.remaining, item.currency)}
                </TableCell>
                <TableCell>
                  <Badge
                    variant="outline"
                    className={
                      item.timingStatus === "overdue"
                        ? "border-destructive/30 bg-destructive/10 text-destructive"
                        : "border-primary/30 bg-primary/10 text-primary"
                    }
                  >
                    {item.timingStatus === "overdue"
                      ? "Overdue"
                      : item.timingStatus === "due_today"
                        ? "Due today"
                        : "Upcoming"}
                  </Badge>
                </TableCell>
                <TableCell className="pr-5">
                  <div className="flex justify-end gap-1">
                    <Button size="sm" variant="outline" onClick={() => onRecord(item)}>
                      Record
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => onEdit(item)}>
                      Edit
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-destructive"
                      onClick={() => onCancel(item)}
                    >
                      Cancel
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </>
  );
}

function HistoryTable({ items }: { items: CompletedPaymentItem[] }) {
  if (!items.length) return <Empty text="No received payments match these filters." />;
  return (
    <>
      <div className="divide-y divide-border md:hidden">
        {items.map((item) => (
          <article key={item.paymentId} className="space-y-3 p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <Link
                  to="/assignments/$id"
                  params={{ id: item.assignmentId }}
                  search={{ tab: "payments" }}
                  className="line-clamp-2 text-sm font-semibold"
                >
                  {item.title}
                </Link>
                <p className="mt-1 text-xs text-muted-foreground">{item.clientName}</p>
              </div>
              <span className="shrink-0 text-sm font-semibold text-emerald-600">
                {formatPrice(item.amount, item.currency)}
              </span>
            </div>
            <dl className="grid grid-cols-2 gap-3 rounded-xl bg-muted/40 p-3 text-xs">
              <div>
                <dt className="text-muted-foreground">Received</dt>
                <dd className="mt-0.5 font-medium">{formatDate(item.receivedAt)}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Recorded by</dt>
                <dd className="mt-0.5 font-medium">{item.recordedBy}</dd>
              </div>
            </dl>
            {item.note && <p className="text-xs text-muted-foreground">{item.note}</p>}
          </article>
        ))}
      </div>
      <div className="hidden overflow-x-auto md:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="min-w-72 pl-5">Assignment</TableHead>
              <TableHead>Received</TableHead>
              <TableHead>Recorded by</TableHead>
              <TableHead>Note</TableHead>
              <TableHead className="pr-5 text-right">Amount</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((item) => (
              <TableRow key={item.paymentId}>
                <TableCell className="pl-5">
                  <Link
                    to="/assignments/$id"
                    params={{ id: item.assignmentId }}
                    search={{ tab: "payments" }}
                    className="font-medium hover:underline"
                  >
                    {item.title}
                  </Link>
                  <div className="mt-1 text-xs text-muted-foreground">{item.clientName}</div>
                </TableCell>
                <TableCell>{formatDate(item.receivedAt)}</TableCell>
                <TableCell>{item.recordedBy}</TableCell>
                <TableCell className="max-w-64 truncate text-muted-foreground">
                  {item.note || "—"}
                </TableCell>
                <TableCell className="pr-5 text-right font-semibold text-emerald-600">
                  {formatPrice(item.amount, item.currency)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </>
  );
}

function PaymentCharts({
  summaries,
  chartKind,
  onChartKindChange,
  currency,
  onCurrencyChange,
  summary,
}: {
  summaries: Summary[];
  chartKind: ChartKind;
  onChartKindChange: (value: ChartKind) => void;
  currency?: CurrencyCode;
  onCurrencyChange: (value: CurrencyCode) => void;
  summary?: Summary;
}) {
  if (!summary || !currency)
    return <Empty text="No currency chart data is available for this period." />;
  const barData = [
    {
      name: currency,
      total: summary.total,
      collected: summary.collected,
      remaining: summary.remaining,
      upcoming: summary.upcoming,
    },
  ];
  const pieData = [
    { name: "collected", value: summary.balanceCollected, fill: "var(--color-collected)" },
    { name: "remaining", value: summary.remaining, fill: "var(--color-remaining)" },
  ].filter((item) => item.value > 0);
  return (
    <section className="card-soft overflow-hidden">
      <header className="flex flex-col gap-3 border-b p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-semibold">Currency analytics</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Currencies stay separate so unlike values are never added together.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Select
            value={currency}
            onValueChange={(value) => onCurrencyChange(value as CurrencyCode)}
          >
            <SelectTrigger className="w-36">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {summaries.map((item) => (
                <SelectItem key={item.currency} value={item.currency}>
                  {item.currency}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <div className="flex rounded-lg border bg-muted/30 p-1">
            <ViewButton active={chartKind === "bar"} onClick={() => onChartKindChange("bar")}>
              <BarChart3 className="size-4" /> Bar
            </ViewButton>
            <ViewButton active={chartKind === "pie"} onClick={() => onChartKindChange("pie")}>
              <PieChartIcon className="size-4" /> Pie
            </ViewButton>
          </div>
        </div>
      </header>
      <div className="grid gap-6 p-4 lg:grid-cols-[minmax(0,1fr)_280px]">
        <ChartContainer config={CHART_CONFIG} className="h-[360px] w-full">
          {chartKind === "bar" ? (
            <BarChart data={barData} margin={{ top: 24, right: 24, left: 12, bottom: 8 }}>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="name" tickLine={false} axisLine={false} />
              <YAxis tickLine={false} axisLine={false} />
              <ChartTooltip
                content={
                  <ChartTooltipContent
                    formatter={(value, name) => (
                      <div className="flex min-w-36 justify-between gap-3">
                        <span className="text-muted-foreground">
                          {CHART_CONFIG[name as keyof typeof CHART_CONFIG]?.label}
                        </span>
                        <span className="font-mono font-medium">
                          {formatPrice(Number(value), currency)}
                        </span>
                      </div>
                    )}
                  />
                }
              />
              <Bar dataKey="total" fill="var(--color-total)" radius={6} />
              <Bar dataKey="collected" fill="var(--color-collected)" radius={6} />
              <Bar dataKey="remaining" fill="var(--color-remaining)" radius={6} />
              <Bar dataKey="upcoming" fill="var(--color-upcoming)" radius={6} />
              <ChartLegend content={<ChartLegendContent />} />
            </BarChart>
          ) : (
            <PieChart>
              <ChartTooltip
                content={
                  <ChartTooltipContent
                    formatter={(value, name) => (
                      <div className="flex min-w-36 justify-between gap-3">
                        <span className="text-muted-foreground">
                          {CHART_CONFIG[name as keyof typeof CHART_CONFIG]?.label}
                        </span>
                        <span className="font-mono font-medium">
                          {formatPrice(Number(value), currency)}
                        </span>
                      </div>
                    )}
                  />
                }
              />
              <Pie
                data={pieData}
                dataKey="value"
                nameKey="name"
                innerRadius={72}
                outerRadius={120}
                paddingAngle={3}
              >
                {pieData.map((item, index) => (
                  <Cell key={item.name} fill={PIE_COLORS[index]} />
                ))}
              </Pie>
              <ChartLegend content={<ChartLegendContent nameKey="name" />} />
            </PieChart>
          )}
        </ChartContainer>
        <div className="space-y-3">
          <h3 className="text-sm font-semibold">{currency} snapshot</h3>
          <ChartStat label="Total assignment value" value={formatPrice(summary.total, currency)} />
          <ChartStat
            label="Collected against assignments"
            value={formatPrice(summary.balanceCollected, currency)}
            tone="green"
          />
          <ChartStat
            label="Remaining balance"
            value={formatPrice(summary.remaining, currency)}
            tone="red"
          />
          <ChartStat
            label="Upcoming scheduled"
            value={formatPrice(summary.upcoming, currency)}
            tone="primary"
          />
          <div className="rounded-xl bg-muted/40 p-4">
            <div className="text-xs text-muted-foreground">Collection rate</div>
            <div className="mt-1 text-2xl font-semibold">{summary.collectionRate}%</div>
          </div>
        </div>
      </div>
    </section>
  );
}

function ChartStat({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: "green" | "red" | "primary";
}) {
  return (
    <div className="rounded-xl border p-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div
        className={cn(
          "mt-1 font-semibold",
          tone === "green" && "text-emerald-600",
          tone === "red" && "text-destructive",
          tone === "primary" && "text-primary",
        )}
      >
        {value}
      </div>
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return (
    <div className="grid min-h-64 place-items-center p-8 text-center">
      <div>
        <BadgeDollarSign className="mx-auto size-8 text-muted-foreground/40" />
        <p className="mt-3 text-sm text-muted-foreground">{text}</p>
      </div>
    </div>
  );
}

function LoadingRows() {
  return (
    <div className="space-y-3 p-5">
      {[1, 2, 3, 4, 5].map((item) => (
        <Skeleton key={item} className="h-12" />
      ))}
    </div>
  );
}

function SetPriceDialog({
  item,
  onClose,
  onSaved,
}: {
  item: PaymentLedgerAssignment | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const savePrice = useServerFn(updateAssignmentPrice);
  const [price, setPrice] = useState("");
  const [currency, setCurrency] = useState<CurrencyCode>(item?.currency ?? "USD");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!item) return;
    setPrice("");
    setCurrency(item.currency);
  }, [item]);

  function close() {
    setPrice("");
    onClose();
  }

  async function save() {
    if (!item) return;
    const amount = Number(price);
    if (!Number.isFinite(amount) || amount <= 0) {
      toast.error("Enter a valid total price");
      return;
    }
    setSaving(true);
    try {
      await savePrice({ data: { id: item.assignmentId, price: amount, currency } });
      toast.success("Assignment price updated");
      close();
      await onSaved();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to update price");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={Boolean(item)} onOpenChange={(open) => !open && !saving && close()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Set assignment price</DialogTitle>
          <DialogDescription>
            {item ? `${item.title} · ${item.clientName}` : "Set the assignment total."}
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-[1fr_130px] gap-3 py-2">
          <Input
            type="number"
            min="0.01"
            step="0.01"
            value={price}
            onChange={(event) => setPrice(event.target.value)}
            placeholder="0.00"
            autoFocus
          />
          <Select value={currency} onValueChange={(value) => setCurrency(value as CurrencyCode)}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {CURRENCIES.map((item) => (
                <SelectItem key={item.code} value={item.code}>
                  {item.code}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={close} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={() => void save()} disabled={saving || !price}>
            {saving && <Loader2 className="size-4 animate-spin" />} Save price
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
