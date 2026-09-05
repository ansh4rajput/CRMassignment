import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { CURRENCIES, type CurrencyCode } from "@/lib/format";

export interface CommissionPartnerAdminRow {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  code: string;
  defaultCommissionRate: number;
  token: string;
  isActive: boolean;
  createdAt: string;
  clientIds: string[];
  unreadMessages: number;
}

async function deps() {
  const [{ supabase }, { requireStaffUser }] = await Promise.all([
    import("@/lib/supabase.server"),
    import("@/lib/auth-middleware.server"),
  ]);
  return { supabase, requireStaffUser };
}

export const listCommissionPartners = createServerFn({ method: "GET" }).handler(
  async (): Promise<{
    partners: CommissionPartnerAdminRow[];
    clients: Array<{ id: string; name: string }>;
  }> => {
    const { supabase, requireStaffUser } = await deps();
    await requireStaffUser();
    const [partnersResult, linksResult, clientsResult, unreadResult] = await Promise.all([
      supabase
        .from("commission_partners")
        .select(
          "id, name, email, phone, partner_code, access_token, default_commission_rate, is_active, created_at",
        )
        .order("created_at", { ascending: false }),
      supabase.from("commission_partner_clients").select("partner_id, client_id"),
      supabase.from("clients").select("id, name").order("name"),
      supabase
        .from("partner_support_messages")
        .select("partner_id")
        .eq("sender_type", "partner")
        .is("read_at", null),
    ]);
    for (const result of [partnersResult, linksResult, clientsResult, unreadResult]) {
      if (result.error) throw result.error;
    }

    return {
      partners: (partnersResult.data ?? []).map((partner) => ({
        id: partner.id,
        name: partner.name,
        email: partner.email,
        phone: partner.phone,
        code: partner.partner_code,
        defaultCommissionRate: Number(partner.default_commission_rate ?? 0),
        token: partner.access_token,
        isActive: partner.is_active,
        createdAt: partner.created_at,
        clientIds: (linksResult.data ?? [])
          .filter((link) => link.partner_id === partner.id)
          .map((link) => link.client_id),
        unreadMessages: (unreadResult.data ?? []).filter(
          (message) => message.partner_id === partner.id,
        ).length,
      })),
      clients: clientsResult.data ?? [],
    };
  },
);

export const createCommissionPartner = createServerFn({ method: "POST" })
  .validator(
    z.object({
      name: z.string().trim().min(1).max(120),
      email: z.string().trim().email().max(200).nullable(),
      phone: z.string().trim().max(50).nullable(),
      clientIds: z.array(z.string().uuid()).max(500).default([]),
      commissionRate: z.number().min(0).max(100),
    }),
  )
  .handler(async ({ data }) => {
    const { supabase, requireStaffUser } = await deps();
    await requireStaffUser();
    const code = `CP-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    const token = crypto.randomUUID().replaceAll("-", "") + crypto.randomUUID().replaceAll("-", "");
    const { data: partner, error } = await supabase
      .from("commission_partners")
      .insert({
        name: data.name,
        email: data.email,
        phone: data.phone,
        partner_code: code,
        access_token: token,
        default_commission_rate: data.commissionRate,
      })
      .select("id, access_token")
      .single();
    if (error) throw error;

    if (data.clientIds.length > 0) {
      const { error: linkError } = await supabase.from("commission_partner_clients").insert(
        data.clientIds.map((clientId) => ({
          partner_id: partner.id,
          client_id: clientId,
          commission_rate: data.commissionRate,
        })),
      );
      if (linkError) {
        await supabase.from("commission_partners").delete().eq("id", partner.id);
        throw linkError;
      }
    }
    return { id: partner.id, token: partner.access_token };
  });

export const updateCommissionPartnerAccess = createServerFn({ method: "POST" })
  .validator(
    z.object({
      partnerId: z.string().uuid(),
      isActive: z.boolean(),
      clientIds: z.array(z.string().uuid()).max(500),
    }),
  )
  .handler(async ({ data }) => {
    const { supabase, requireStaffUser } = await deps();
    await requireStaffUser();
    const { error: updateError } = await supabase
      .from("commission_partners")
      .update({ is_active: data.isActive, updated_at: new Date().toISOString() })
      .eq("id", data.partnerId);
    if (updateError) throw updateError;

    // Preserve the assigned-client links and their commission rates while access
    // is toggled. Client/rate editing is a separate financial operation.
    return { ok: true };
  });

const currencySchema = z.enum(
  CURRENCIES.map((currency) => currency.code) as [CurrencyCode, ...CurrencyCode[]],
);

export const recordCommissionPartnerPayout = createServerFn({ method: "POST" })
  .validator(
    z.object({
      partnerId: z.string().uuid(),
      amount: z.number().positive().max(999_999_999_999),
      currency: currencySchema,
      status: z.enum(["scheduled", "paid"]),
      scheduledFor: z.string().date().nullable(),
      reference: z.string().trim().max(200).nullable(),
      note: z.string().trim().max(500).nullable(),
    }),
  )
  .handler(async ({ data }) => {
    const { supabase, requireStaffUser } = await deps();
    await requireStaffUser();
    const { data: partner, error: partnerError } = await supabase
      .from("commission_partners")
      .select("id, default_commission_rate")
      .eq("id", data.partnerId)
      .maybeSingle();
    if (partnerError) throw partnerError;
    if (!partner) throw new Error("Commission Partner not found");

    const { data: links, error: linksError } = await supabase
      .from("commission_partner_clients")
      .select("client_id, commission_rate")
      .eq("partner_id", partner.id);
    if (linksError) throw linksError;
    const clientIds = (links ?? []).map((link) => link.client_id);
    const { data: assignments, error: assignmentsError } = clientIds.length
      ? await supabase
          .from("assignments")
          .select("id, client_id, price")
          .in("client_id", clientIds)
          .eq("currency", data.currency)
          .neq("status", "cancelled")
      : { data: [], error: null };
    if (assignmentsError) throw assignmentsError;
    const assignmentIds = (assignments ?? []).map((assignment) => assignment.id);
    const [paymentsResult, payoutsResult] = await Promise.all([
      assignmentIds.length
        ? supabase
            .from("payments")
            .select("assignment_id, amount")
            .in("assignment_id", assignmentIds)
        : Promise.resolve({ data: [], error: null }),
      supabase
        .from("commission_partner_payouts")
        .select("amount, status")
        .eq("partner_id", partner.id)
        .eq("currency", data.currency)
        .in("status", ["scheduled", "paid"]),
    ]);
    if (paymentsResult.error) throw paymentsResult.error;
    if (payoutsResult.error) throw payoutsResult.error;
    const clientRate = new Map(
      (links ?? []).map((link) => [
        link.client_id,
        Number(link.commission_rate ?? partner.default_commission_rate ?? 0),
      ]),
    );
    const earned = (assignments ?? []).reduce((total, assignment) => {
      const received = (paymentsResult.data ?? [])
        .filter((payment) => payment.assignment_id === assignment.id)
        .reduce((sum, payment) => sum + Number(payment.amount ?? 0), 0);
      const commissionable = Math.min(Number(assignment.price ?? 0), received);
      const rate = clientRate.get(assignment.client_id) ?? 0;
      return total + (commissionable * rate) / 100;
    }, 0);
    const committed = (payoutsResult.data ?? []).reduce(
      (total, payout) => total + Number(payout.amount ?? 0),
      0,
    );
    const available = Math.max(0, earned - committed);
    if (data.amount > available + 0.005) {
      throw new Error(
        `Payout exceeds the available ${data.currency} commission (${available.toFixed(2)})`,
      );
    }

    const { error } = await supabase.from("commission_partner_payouts").insert({
      partner_id: partner.id,
      amount: data.amount,
      currency: data.currency,
      status: data.status,
      scheduled_for: data.scheduledFor,
      paid_at: data.status === "paid" ? new Date().toISOString() : null,
      reference: data.reference,
      note: data.note,
    });
    if (error) throw error;
    return { ok: true };
  });
