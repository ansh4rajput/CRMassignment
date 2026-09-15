import { createServerFn } from "@tanstack/react-start";
import { DEFAULT_CURRENCY, type CurrencyCode } from "@/lib/format";

export type PaymentLedgerStatus = "no_price" | "unpaid" | "partial" | "paid" | "overpaid";

export interface PaymentLedgerAssignment {
  assignmentId: string;
  title: string;
  clientId: string;
  clientName: string;
  assignmentStatus: string;
  deadline: string | null;
  currency: CurrencyCode;
  total: number | null;
  paid: number;
  remaining: number;
  paymentStatus: PaymentLedgerStatus;
  lastPaymentAt: string | null;
}

export interface CompletedPaymentItem {
  paymentId: string;
  assignmentId: string;
  title: string;
  clientId: string;
  clientName: string;
  assignmentStatus: string;
  currency: CurrencyCode;
  amount: number;
  note: string | null;
  recordedBy: string;
  receivedAt: string;
}

export interface PaymentWorkspaceDashboard {
  assignments: PaymentLedgerAssignment[];
  completedPayments: CompletedPaymentItem[];
  clients: Array<{ id: string; name: string }>;
}

function paymentStatus(total: number | null, paid: number): PaymentLedgerStatus {
  if (total == null) return "no_price";
  if (paid <= 0) return "unpaid";
  if (paid < total) return "partial";
  if (paid > total) return "overpaid";
  return "paid";
}

export const getAdminPaymentWorkspace = createServerFn({ method: "GET" }).handler(
  async (): Promise<PaymentWorkspaceDashboard> => {
    const [{ supabase }, { requireStaffUser }] = await Promise.all([
      import("@/lib/supabase.server"),
      import("@/lib/auth-middleware.server"),
    ]);
    await requireStaffUser();

    const [{ data: assignments, error: assignmentError }, { data: clients, error: clientError }] =
      await Promise.all([
        supabase
          .from("assignments")
          .select("id, client_id, title, status, deadline, price, currency")
          .order("created_at", { ascending: false }),
        supabase.from("clients").select("id, name").order("name"),
      ]);

    if (assignmentError) throw assignmentError;
    if (clientError) throw clientError;

    const rows = assignments ?? [];
    const assignmentIds = rows.map((assignment) => assignment.id);
    const { data: payments, error: paymentError } = assignmentIds.length
      ? await supabase
          .from("payments")
          .select("id, assignment_id, amount, note, recorded_by, created_at")
          .in("assignment_id", assignmentIds)
          .order("created_at", { ascending: false })
      : { data: [], error: null };

    if (paymentError) throw paymentError;

    const clientMap = new Map((clients ?? []).map((client) => [client.id, client.name]));
    const assignmentMap = new Map(rows.map((assignment) => [assignment.id, assignment]));
    const paidByAssignment = new Map<string, number>();
    const lastPaymentByAssignment = new Map<string, string>();

    for (const payment of payments ?? []) {
      const amount = Number(payment.amount ?? 0);
      paidByAssignment.set(
        payment.assignment_id,
        (paidByAssignment.get(payment.assignment_id) ?? 0) + amount,
      );
      if (!lastPaymentByAssignment.has(payment.assignment_id)) {
        lastPaymentByAssignment.set(payment.assignment_id, payment.created_at);
      }
    }

    const ledgerAssignments: PaymentLedgerAssignment[] = rows
      .map((assignment) => {
        const total = assignment.price == null ? null : Number(assignment.price);
        const paid = paidByAssignment.get(assignment.id) ?? 0;

        return {
          assignmentId: assignment.id,
          title: assignment.title,
          clientId: assignment.client_id,
          clientName: clientMap.get(assignment.client_id) ?? "Unknown client",
          assignmentStatus: assignment.status,
          deadline: assignment.deadline,
          currency: (assignment.currency ?? DEFAULT_CURRENCY) as CurrencyCode,
          total,
          paid,
          remaining: total == null ? 0 : Math.max(total - paid, 0),
          paymentStatus: paymentStatus(total, paid),
          lastPaymentAt: lastPaymentByAssignment.get(assignment.id) ?? null,
        };
      })
      .sort(
        (a, b) =>
          (b.deadline ?? "").localeCompare(a.deadline ?? "") ||
          a.clientName.localeCompare(b.clientName) ||
          a.title.localeCompare(b.title),
      );

    const completedPayments: CompletedPaymentItem[] = (payments ?? []).flatMap((payment) => {
      const assignment = assignmentMap.get(payment.assignment_id);
      if (!assignment) return [];

      return [
        {
          paymentId: payment.id,
          assignmentId: assignment.id,
          title: assignment.title,
          clientId: assignment.client_id,
          clientName: clientMap.get(assignment.client_id) ?? "Unknown client",
          assignmentStatus: assignment.status,
          currency: (assignment.currency ?? DEFAULT_CURRENCY) as CurrencyCode,
          amount: Number(payment.amount ?? 0),
          note: payment.note,
          recordedBy: payment.recorded_by ?? "Staff",
          receivedAt: payment.created_at,
        },
      ];
    });

    return {
      assignments: ledgerAssignments,
      completedPayments,
      clients: clients ?? [],
    };
  },
);
