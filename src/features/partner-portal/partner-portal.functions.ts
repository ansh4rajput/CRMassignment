import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { CurrencyCode } from "@/lib/format";

export interface PartnerPortalPayment {
  id: string;
  assignmentId: string;
  assignmentTitle: string;
  clientId: string;
  clientName: string;
  amount: number;
  currency: CurrencyCode;
  commissionRate: number;
  commissionEarned: number;
  note: string | null;
  createdAt: string;
}

export interface PartnerPortalAssignment {
  id: string;
  clientId: string;
  clientName: string;
  title: string;
  description: string | null;
  price: number;
  paid: number;
  balance: number;
  currency: CurrencyCode;
  deadline: string | null;
  status: string;
  progress: number;
  commissionRate: number;
  earnedCommission: number;
  potentialCommission: number;
  notYetEarned: number;
  createdAt: string;
  updatedAt: string;
}

export interface PartnerPortalClient {
  id: string;
  name: string;
  email: string | null;
  phone: string;
  status: string;
  assignments: PartnerPortalAssignment[];
}

export interface PartnerCurrencyTotals {
  currency: CurrencyCode;
  assignmentValue: number;
  collected: number;
  outstanding: number;
  potentialCommission: number;
  earnedCommission: number;
  paidCommission: number;
  scheduledCommission: number;
  payableCommission: number;
}

export interface PartnerPayout {
  id: string;
  amount: number;
  currency: CurrencyCode;
  status: "scheduled" | "paid" | "cancelled";
  scheduledFor: string | null;
  paidAt: string | null;
  reference: string | null;
  note: string | null;
  createdAt: string;
}

export interface PartnerPortalData {
  partner: {
    id: string;
    name: string;
    email: string | null;
    phone: string | null;
    code: string;
    defaultCommissionRate: number;
    createdAt: string;
  };
  clients: PartnerPortalClient[];
  assignments: PartnerPortalAssignment[];
  payments: PartnerPortalPayment[];
  payouts: PartnerPayout[];
  totals: PartnerCurrencyTotals[];
  unreadSupportMessages: number;
}

const tokenRequest = z.object({ token: z.string().trim().min(20).max(200) });

function money(value: unknown) {
  const number = Number(value ?? 0);
  return Number.isFinite(number) ? number : 0;
}

export const getPartnerPortalData = createServerFn({ method: "GET" })
  .validator(tokenRequest)
  .handler(async ({ data }): Promise<PartnerPortalData> => {
    const { supabase } = await import("@/lib/supabase.server");
    const { requirePartnerAccess } =
      await import("@/features/partner-support/partner-support.functions");
    const identity = await requirePartnerAccess(data.token);

    const { data: partner, error: partnerError } = await supabase
      .from("commission_partners")
      .select("id, name, email, phone, partner_code, default_commission_rate, created_at")
      .eq("id", identity.id)
      .single();
    if (partnerError) throw partnerError;

    const { data: links, error: linksError } = await supabase
      .from("commission_partner_clients")
      .select("client_id")
      .eq("partner_id", identity.id);
    if (linksError) throw linksError;

    const clientIds = (links ?? []).map((link) => link.client_id);

    const [clientsResult, assignmentsResult, payoutsResult, unreadResult] = await Promise.all([
      clientIds.length
        ? supabase
            .from("clients")
            .select("id, name, email, phone, status")
            .in("id", clientIds)
            .order("name")
        : Promise.resolve({ data: [], error: null }),
      clientIds.length
        ? supabase
            .from("assignments")
            .select(
              "id, client_id, title, description, price, currency, deadline, status, progress, created_at, updated_at",
            )
            .in("client_id", clientIds)
            .neq("status", "cancelled")
            .order("created_at", { ascending: false })
        : Promise.resolve({ data: [], error: null }),
      supabase
        .from("commission_partner_payouts")
        .select("id, amount, currency, status, scheduled_for, paid_at, reference, note, created_at")
        .eq("partner_id", identity.id)
        .order("created_at", { ascending: false }),
      supabase
        .from("partner_support_messages")
        .select("id", { count: "exact", head: true })
        .eq("partner_id", identity.id)
        .eq("sender_type", "staff")
        .is("read_at", null),
    ]);

    for (const result of [clientsResult, assignmentsResult, payoutsResult, unreadResult]) {
      if (result.error) throw result.error;
    }

    const candidateAssignmentRows = assignmentsResult.data ?? [];
    const candidateAssignmentIds = candidateAssignmentRows.map((assignment) => assignment.id);

    const { data: settingRows, error: settingsError } = candidateAssignmentIds.length
      ? await supabase
          .from("commission_partner_assignment_settings")
          .select("assignment_id, commission_rate, is_included")
          .eq("partner_id", identity.id)
          .in("assignment_id", candidateAssignmentIds)
      : { data: [], error: null };
    if (settingsError) throw settingsError;

    const settingByAssignmentId = new Map(
      (settingRows ?? []).map((setting) => [setting.assignment_id, setting]),
    );

    // No settings row means a new assignment: visible to the partner at 0% commission.
    // An explicit is_included=false removes only that assignment from the partner portfolio.
    const assignmentRows = candidateAssignmentRows.filter(
      (assignment) => settingByAssignmentId.get(assignment.id)?.is_included !== false,
    );
    const assignmentIds = assignmentRows.map((assignment) => assignment.id);

    const { data: paymentRows, error: paymentsError } = assignmentIds.length
      ? await supabase
          .from("payments")
          .select("id, assignment_id, amount, note, created_at")
          .in("assignment_id", assignmentIds)
          .order("created_at", { ascending: false })
      : { data: [], error: null };
    if (paymentsError) throw paymentsError;

    const clientMap = new Map((clientsResult.data ?? []).map((client) => [client.id, client]));
    const assignmentMap = new Map(assignmentRows.map((assignment) => [assignment.id, assignment]));

    const assignments: PartnerPortalAssignment[] = assignmentRows.map((assignment) => {
      const setting = settingByAssignmentId.get(assignment.id);
      const rate = setting ? money(setting.commission_rate) : 0;
      const price = money(assignment.price);
      const paid = (paymentRows ?? [])
        .filter((payment) => payment.assignment_id === assignment.id)
        .reduce((sum, payment) => sum + money(payment.amount), 0);
      const cappedPaid = Math.min(price, paid);

      return {
        id: assignment.id,
        clientId: assignment.client_id,
        clientName: clientMap.get(assignment.client_id)?.name ?? "Client",
        title: assignment.title,
        description: assignment.description,
        price,
        paid,
        balance: Math.max(0, price - paid),
        currency: (assignment.currency ?? "USD") as CurrencyCode,
        deadline: assignment.deadline,
        status: assignment.status,
        progress: assignment.progress ?? 0,
        commissionRate: rate,
        earnedCommission: (cappedPaid * rate) / 100,
        potentialCommission: (price * rate) / 100,
        notYetEarned: (Math.max(0, price - cappedPaid) * rate) / 100,
        createdAt: assignment.created_at,
        updatedAt: assignment.updated_at,
      };
    });

    const computedAssignmentMap = new Map(
      assignments.map((assignment) => [assignment.id, assignment]),
    );

    // Commission on each payment is capped so total commissionable receipts cannot
    // exceed the assignment price.
    const commissionByPayment = new Map<string, number>();
    const commissionableSoFar = new Map<string, number>();
    for (const payment of [...(paymentRows ?? [])].sort(
      (a, b) => Date.parse(a.created_at) - Date.parse(b.created_at),
    )) {
      const assignment = computedAssignmentMap.get(payment.assignment_id);
      if (!assignment) continue;
      const alreadyCommissionable = commissionableSoFar.get(payment.assignment_id) ?? 0;
      const commissionable = Math.min(
        money(payment.amount),
        Math.max(0, assignment.price - alreadyCommissionable),
      );
      commissionableSoFar.set(payment.assignment_id, alreadyCommissionable + commissionable);
      commissionByPayment.set(payment.id, (commissionable * assignment.commissionRate) / 100);
    }

    const payments: PartnerPortalPayment[] = (paymentRows ?? []).flatMap((payment) => {
      const assignment = assignmentMap.get(payment.assignment_id);
      const computed = computedAssignmentMap.get(payment.assignment_id);
      if (!assignment || !computed) return [];

      return [
        {
          id: payment.id,
          assignmentId: payment.assignment_id,
          assignmentTitle: assignment.title,
          clientId: assignment.client_id,
          clientName: computed.clientName,
          amount: money(payment.amount),
          currency: computed.currency,
          commissionRate: computed.commissionRate,
          commissionEarned: commissionByPayment.get(payment.id) ?? 0,
          note: payment.note,
          createdAt: payment.created_at,
        },
      ];
    });

    const clients: PartnerPortalClient[] = (clientsResult.data ?? []).map((client) => ({
      id: client.id,
      name: client.name,
      email: client.email,
      phone: client.phone,
      status: client.status,
      assignments: assignments.filter((assignment) => assignment.clientId === client.id),
    }));

    const payouts: PartnerPayout[] = (payoutsResult.data ?? []).map((payout) => ({
      id: payout.id,
      amount: money(payout.amount),
      currency: payout.currency as CurrencyCode,
      status: payout.status as PartnerPayout["status"],
      scheduledFor: payout.scheduled_for,
      paidAt: payout.paid_at,
      reference: payout.reference,
      note: payout.note,
      createdAt: payout.created_at,
    }));

    const currencies = [
      ...new Set([
        ...assignments.map((assignment) => assignment.currency),
        ...payouts.map((payout) => payout.currency),
      ]),
    ];

    const totals = currencies.map((currency): PartnerCurrencyTotals => {
      const currencyAssignments = assignments.filter(
        (assignment) => assignment.currency === currency,
      );
      const currencyPayouts = payouts.filter((payout) => payout.currency === currency);
      const earnedCommission = currencyAssignments.reduce(
        (sum, assignment) => sum + assignment.earnedCommission,
        0,
      );
      const paidCommission = currencyPayouts
        .filter((payout) => payout.status === "paid")
        .reduce((sum, payout) => sum + payout.amount, 0);
      const scheduledCommission = currencyPayouts
        .filter((payout) => payout.status === "scheduled")
        .reduce((sum, payout) => sum + payout.amount, 0);

      return {
        currency,
        assignmentValue: currencyAssignments.reduce((sum, assignment) => sum + assignment.price, 0),
        collected: currencyAssignments.reduce((sum, assignment) => sum + assignment.paid, 0),
        outstanding: currencyAssignments.reduce((sum, assignment) => sum + assignment.balance, 0),
        potentialCommission: currencyAssignments.reduce(
          (sum, assignment) => sum + assignment.potentialCommission,
          0,
        ),
        earnedCommission,
        paidCommission,
        scheduledCommission,
        payableCommission: Math.max(0, earnedCommission - paidCommission - scheduledCommission),
      };
    });

    return {
      partner: {
        id: partner.id,
        name: partner.name,
        email: partner.email,
        phone: partner.phone,
        code: partner.partner_code,
        defaultCommissionRate: money(partner.default_commission_rate),
        createdAt: partner.created_at,
      },
      clients,
      assignments,
      payments,
      payouts,
      totals,
      unreadSupportMessages: unreadResult.count ?? 0,
    };
  });
