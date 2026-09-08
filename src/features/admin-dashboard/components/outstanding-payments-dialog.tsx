import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import {
  AlertCircle,
  CircleDollarSign,
  ExternalLink,
  Loader2,
  RefreshCw,
  Search,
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
import { getAdminOutstandingPayments } from "../admin-dashboard.functions";
import type { OutstandingPaymentItem } from "../admin-dashboard.types";
import { recordPayment } from "@/lib/assignments.functions";
import { formatDate, formatPrice, STATUS_LABEL, type CurrencyCode } from "@/lib/format";

type PaymentStatusFilter = "all" | "unpaid" | "partial";

function deadlineLabel(deadline: string | null) {
  if (!deadline) return "No deadline";
  const date = new Date(deadline);
  const days = Math.ceil(Math.abs(date.getTime() - Date.now()) / 86_400_000);
  if (date.getTime() < Date.now())
    return `Overdue by ${Math.max(days, 1)} day${days === 1 ? "" : "s"}`;
  return `Due in ${Math.max(days, 1)} day${days === 1 ? "" : "s"}`;
}

export function OutstandingPaymentsDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const loadOutstandingPayments = useServerFn(getAdminOutstandingPayments);
  const [search, setSearch] = useState("");
  const [currency, setCurrency] = useState<"all" | CurrencyCode>("all");
  const [client, setClient] = useState("all");
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatusFilter>("all");
  const [recordingFor, setRecordingFor] = useState<OutstandingPaymentItem | null>(null);

  const outstanding = useQuery({
    queryKey: ["admin-dashboard", "outstanding-payments"],
    queryFn: () => loadOutstandingPayments(),
    enabled: open,
  });

  const clients = useMemo(
    () => [...new Set(outstanding.data?.items.map((item) => item.clientName) ?? [])].sort(),
    [outstanding.data?.items],
  );
  const filteredItems = useMemo(() => {
    const query = search.trim().toLowerCase();
    return (outstanding.data?.items ?? []).filter((item) => {
      if (currency !== "all" && item.currency !== currency) return false;
      if (client !== "all" && item.clientName !== client) return false;
      if (paymentStatus !== "all" && item.paymentStatus !== paymentStatus) return false;
      if (query && !`${item.title} ${item.clientName}`.toLowerCase().includes(query)) return false;
      return true;
    });
  }, [client, currency, outstanding.data?.items, paymentStatus, search]);

  return (
    <>
      <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
        <DialogContent className="flex max-h-[90vh] w-[96vw] max-w-6xl flex-col overflow-hidden">
          <DialogHeader className="flex-row items-start gap-3 space-y-0 pr-8">
            <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-emerald-500/10 text-emerald-600">
              <CircleDollarSign className="size-5" />
            </div>
            <div className="min-w-0 text-left">
              <DialogTitle>Outstanding Payments</DialogTitle>
              <DialogDescription>
                Client balances that are unpaid or partially paid, grouped by currency.
              </DialogDescription>
            </div>
          </DialogHeader>

          {outstanding.isLoading ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[1, 2, 3, 4].map((item) => (
                <Skeleton key={item} className="h-20" />
              ))}
            </div>
          ) : outstanding.data?.currencyTotals.length ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {outstanding.data.currencyTotals.map((total) => (
                <div key={total.currency} className="card-soft p-3 text-center">
                  <div className="text-lg font-semibold">
                    {formatPrice(total.amount, total.currency)}
                  </div>
                  <div className="mt-0.5 text-xs text-muted-foreground">
                    {total.currency} · {total.assignments} assignment
                    {total.assignments === 1 ? "" : "s"}
                  </div>
                </div>
              ))}
            </div>
          ) : null}

          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-[minmax(220px,1fr)_160px_190px_150px]">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search assignments or clients..."
                className="pl-9"
              />
            </div>
            <Select
              value={currency}
              onValueChange={(value) => setCurrency(value as "all" | CurrencyCode)}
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
            <Select value={client} onValueChange={setClient}>
              <SelectTrigger>
                <SelectValue placeholder="All clients" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All clients</SelectItem>
                {clients.map((name) => (
                  <SelectItem key={name} value={name}>
                    {name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select
              value={paymentStatus}
              onValueChange={(value) => setPaymentStatus(value as PaymentStatusFilter)}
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

          <div className="min-h-0 flex-1 overflow-y-auto rounded-xl border">
            {outstanding.isLoading ? (
              <div className="space-y-3 p-4">
                {[1, 2, 3, 4, 5].map((item) => (
                  <Skeleton key={item} className="h-12 w-full" />
                ))}
              </div>
            ) : outstanding.isError ? (
              <div className="grid min-h-64 place-items-center p-8 text-center">
                <div>
                  <AlertCircle className="mx-auto size-6 text-destructive" />
                  <h3 className="mt-3 font-semibold">Unable to load outstanding payments</h3>
                  <p className="mt-1 text-sm text-muted-foreground">Please try again.</p>
                  <Button
                    variant="outline"
                    size="sm"
                    className="mt-4"
                    onClick={() => void outstanding.refetch()}
                  >
                    <RefreshCw className="size-3.5" /> Retry
                  </Button>
                </div>
              </div>
            ) : filteredItems.length === 0 ? (
              <div className="grid min-h-64 place-items-center p-8 text-center text-sm text-muted-foreground">
                {outstanding.data?.items.length
                  ? "No outstanding payments match these filters."
                  : "There are no outstanding payments."}
              </div>
            ) : (
              <Table>
                <TableHeader className="sticky top-0 z-10 bg-background">
                  <TableRow>
                    <TableHead className="min-w-64 pl-4">Assignment</TableHead>
                    <TableHead className="min-w-40">Deadline</TableHead>
                    <TableHead className="text-right">Total</TableHead>
                    <TableHead className="text-right">Paid</TableHead>
                    <TableHead className="text-right">Remaining</TableHead>
                    <TableHead className="pr-4 text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredItems.map((item) => (
                    <TableRow key={item.assignmentId}>
                      <TableCell className="pl-4">
                        <div className="max-w-72 truncate font-medium">{item.title}</div>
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
                            {item.paymentStatus === "partial" ? "Partially paid" : "Unpaid"}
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
                      <TableCell className="pr-4">
                        <div className="flex justify-end gap-1">
                          <Button variant="outline" size="sm" onClick={() => setRecordingFor(item)}>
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
            )}
          </div>
          <div className="text-xs text-muted-foreground">
            Showing {filteredItems.length} of {outstanding.data?.items.length ?? 0} outstanding
            assignments.
          </div>
        </DialogContent>
      </Dialog>

      <RecordPaymentDialog item={recordingFor} onClose={() => setRecordingFor(null)} />
    </>
  );
}

function RecordPaymentDialog({
  item,
  onClose,
}: {
  item: OutstandingPaymentItem | null;
  onClose: () => void;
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
      if (!Number.isFinite(parsed) || parsed <= 0) throw new Error("Enter a valid payment amount.");
      if (parsed > item.outstanding) {
        throw new Error(`Payment cannot exceed ${formatPrice(item.outstanding, item.currency)}.`);
      }
      await savePayment({
        data: { assignmentId: item.assignmentId, amount: parsed, note: note.trim() || null },
      });
    },
    onSuccess: async () => {
      toast.success("Payment recorded");
      closeDialog();
      await queryClient.invalidateQueries({ queryKey: ["admin-dashboard"] });
    },
    onError: (error) => {
      toast.error(error instanceof Error ? error.message : "Unable to record payment");
    },
  });

  return (
    <Dialog open={Boolean(item)} onOpenChange={(open) => !open && closeDialog()}>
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
