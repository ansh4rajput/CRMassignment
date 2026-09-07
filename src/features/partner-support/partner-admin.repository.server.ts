import { supabase } from "@/lib/supabase.server";
import type {
  CommissionPartnerAdminListResult,
  CommissionPartnerClientAssignmentsResult,
  CommissionPartnerDetails,
  CreateCommissionPartnerInput,
  RecordCommissionPartnerPayoutInput,
} from "./partner-admin.types";

function numberValue(value: unknown): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

function uniqueIds(ids: string[]): string[] {
  return [...new Set(ids)];
}

function throwIfError(result: { error: unknown | null }): void {
  if (result.error) throw result.error;
}

async function requirePartnerClient(partnerId: string, clientId: string) {
  const { data: link, error } = await supabase
    .from("commission_partner_clients")
    .select("partner_id, client_id, created_at")
    .eq("partner_id", partnerId)
    .eq("client_id", clientId)
    .maybeSingle();

  if (error) throw error;
  if (!link) throw new Error("This client is not assigned to this Commission Partner");
  return link;
}

async function requirePartnerAssignment(partnerId: string, assignmentId: string) {
  const { data: assignment, error } = await supabase
    .from("assignments")
    .select("id, client_id, status")
    .eq("id", assignmentId)
    .maybeSingle();

  if (error) throw error;
  if (!assignment || assignment.status === "cancelled") {
    throw new Error("Assignment not found");
  }

  await requirePartnerClient(partnerId, assignment.client_id);
  return assignment;
}

async function assertClientsAreAvailable(clientIds: string[]): Promise<void> {
  if (clientIds.length === 0) return;

  const { data: existingLinks, error } = await supabase
    .from("commission_partner_clients")
    .select("client_id")
    .in("client_id", clientIds);

  if (error) throw error;
  if ((existingLinks ?? []).length > 0) {
    throw new Error(
      "One or more selected clients are already assigned to another Commission Partner. Refresh the page and try again.",
    );
  }
}

async function seedCurrentAssignmentRates(
  partnerId: string,
  clientIds: string[],
  commissionRate: number,
): Promise<void> {
  if (clientIds.length === 0) return;

  const { data: assignments, error } = await supabase
    .from("assignments")
    .select("id")
    .in("client_id", clientIds)
    .neq("status", "cancelled");

  if (error) throw error;
  if (!assignments?.length) return;

  const now = new Date().toISOString();
  const { error: settingsError } = await supabase
    .from("commission_partner_assignment_settings")
    .upsert(
      assignments.map((assignment) => ({
        partner_id: partnerId,
        assignment_id: assignment.id,
        commission_rate: commissionRate,
        is_included: true,
        updated_at: now,
      })),
      { onConflict: "partner_id,assignment_id" },
    );

  if (settingsError) throw settingsError;
}

export async function findCommissionPartners(): Promise<CommissionPartnerAdminListResult> {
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

  [partnersResult, linksResult, clientsResult, unreadResult].forEach(throwIfError);

  const links = linksResult.data ?? [];
  const assignedClientIds = new Set(links.map((link) => link.client_id));
  const clientIdsByPartner = new Map<string, string[]>();
  for (const link of links) {
    const current = clientIdsByPartner.get(link.partner_id) ?? [];
    current.push(link.client_id);
    clientIdsByPartner.set(link.partner_id, current);
  }

  const unreadByPartner = new Map<string, number>();
  for (const message of unreadResult.data ?? []) {
    unreadByPartner.set(message.partner_id, (unreadByPartner.get(message.partner_id) ?? 0) + 1);
  }

  return {
    partners: (partnersResult.data ?? []).map((partner) => ({
      id: partner.id,
      name: partner.name,
      email: partner.email,
      phone: partner.phone,
      code: partner.partner_code,
      defaultCommissionRate: numberValue(partner.default_commission_rate),
      token: partner.access_token,
      isActive: partner.is_active,
      createdAt: partner.created_at,
      clientIds: clientIdsByPartner.get(partner.id) ?? [],
      unreadMessages: unreadByPartner.get(partner.id) ?? 0,
    })),
    clients: (clientsResult.data ?? []).filter((client) => !assignedClientIds.has(client.id)),
  };
}

export async function findCommissionPartnerDetails(
  partnerId: string,
): Promise<CommissionPartnerDetails> {
  const [partnerResult, linksResult] = await Promise.all([
    supabase
      .from("commission_partners")
      .select("id, name, email, phone, partner_code, default_commission_rate, is_active")
      .eq("id", partnerId)
      .maybeSingle(),
    supabase
      .from("commission_partner_clients")
      .select("client_id, created_at")
      .eq("partner_id", partnerId),
  ]);

  throwIfError(partnerResult);
  throwIfError(linksResult);
  if (!partnerResult.data) throw new Error("Commission Partner not found");

  const partner = {
    id: partnerResult.data.id,
    name: partnerResult.data.name,
    email: partnerResult.data.email,
    phone: partnerResult.data.phone,
    code: partnerResult.data.partner_code,
    defaultCommissionRate: numberValue(partnerResult.data.default_commission_rate),
    isActive: partnerResult.data.is_active,
  };

  const links = linksResult.data ?? [];
  const clientIds = links.map((link) => link.client_id);
  if (clientIds.length === 0) return { partner, clients: [] };

  const [clientsResult, assignmentsResult] = await Promise.all([
    supabase.from("clients").select("id, name").in("id", clientIds).order("name"),
    supabase
      .from("assignments")
      .select("id, client_id")
      .in("client_id", clientIds)
      .neq("status", "cancelled"),
  ]);

  throwIfError(clientsResult);
  throwIfError(assignmentsResult);

  const assignments = assignmentsResult.data ?? [];
  const assignmentIds = assignments.map((assignment) => assignment.id);
  const { data: settings, error: settingsError } = assignmentIds.length
    ? await supabase
        .from("commission_partner_assignment_settings")
        .select("assignment_id, is_included")
        .eq("partner_id", partnerId)
        .in("assignment_id", assignmentIds)
    : { data: [], error: null };

  if (settingsError) throw settingsError;

  const excludedIds = new Set(
    (settings ?? [])
      .filter((setting) => setting.is_included === false)
      .map((setting) => setting.assignment_id),
  );
  const assignmentCountByClient = new Map<string, number>();
  for (const assignment of assignments) {
    if (excludedIds.has(assignment.id)) continue;
    assignmentCountByClient.set(
      assignment.client_id,
      (assignmentCountByClient.get(assignment.client_id) ?? 0) + 1,
    );
  }

  const assignedAtByClient = new Map(links.map((link) => [link.client_id, link.created_at]));

  return {
    partner,
    clients: (clientsResult.data ?? []).map((client) => ({
      id: client.id,
      name: client.name,
      assignedAt: assignedAtByClient.get(client.id) ?? "",
      assignmentCount: assignmentCountByClient.get(client.id) ?? 0,
    })),
  };
}

export async function findCommissionPartnerClientAssignments(
  partnerId: string,
  clientId: string,
): Promise<CommissionPartnerClientAssignmentsResult> {
  await requirePartnerClient(partnerId, clientId);

  const [clientResult, assignmentsResult] = await Promise.all([
    supabase.from("clients").select("id, name").eq("id", clientId).maybeSingle(),
    supabase
      .from("assignments")
      .select("id, title, price, currency, status, created_at")
      .eq("client_id", clientId)
      .neq("status", "cancelled")
      .order("created_at", { ascending: false }),
  ]);

  throwIfError(clientResult);
  throwIfError(assignmentsResult);
  if (!clientResult.data) throw new Error("Client not found");

  const assignments = assignmentsResult.data ?? [];
  const assignmentIds = assignments.map((assignment) => assignment.id);
  const { data: settings, error: settingsError } = assignmentIds.length
    ? await supabase
        .from("commission_partner_assignment_settings")
        .select("assignment_id, commission_rate, is_included")
        .eq("partner_id", partnerId)
        .in("assignment_id", assignmentIds)
    : { data: [], error: null };

  if (settingsError) throw settingsError;
  const settingByAssignmentId = new Map(
    (settings ?? []).map((setting) => [setting.assignment_id, setting]),
  );

  return {
    client: clientResult.data,
    assignments: assignments.flatMap((assignment) => {
      const setting = settingByAssignmentId.get(assignment.id);
      if (setting?.is_included === false) return [];
      return [
        {
          id: assignment.id,
          title: assignment.title,
          price: assignment.price == null ? null : numberValue(assignment.price),
          currency: assignment.currency ?? "USD",
          status: assignment.status,
          commissionRate: setting ? numberValue(setting.commission_rate) : 0,
          createdAt: assignment.created_at,
        },
      ];
    }),
  };
}

export async function createCommissionPartner(input: CreateCommissionPartnerInput) {
  const clientIds = uniqueIds(input.clientIds);
  await assertClientsAreAvailable(clientIds);

  const code = `CP-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
  const token =
    crypto.randomUUID().replaceAll("-", "") + crypto.randomUUID().replaceAll("-", "");

  const { data: partner, error } = await supabase
    .from("commission_partners")
    .insert({
      name: input.name,
      email: input.email,
      phone: input.phone,
      partner_code: code,
      access_token: token,
      default_commission_rate: input.commissionRate,
    })
    .select("id, access_token")
    .single();

  if (error) throw error;

  try {
    if (clientIds.length > 0) {
      const { error: linkError } = await supabase.from("commission_partner_clients").insert(
        clientIds.map((clientId) => ({
          partner_id: partner.id,
          client_id: clientId,
          // Legacy/default value only. Commission calculations are assignment-level.
          commission_rate: input.commissionRate,
        })),
      );
      if (linkError) throw linkError;

      // Existing assignments inherit the creation-time default. New assignments have no
      // settings row, so they appear with 0% until an admin edits them.
      await seedCurrentAssignmentRates(partner.id, clientIds, input.commissionRate);
    }
  } catch (setupError) {
    await supabase.from("commission_partners").delete().eq("id", partner.id);
    throw setupError;
  }

  return { id: partner.id, token: partner.access_token };
}

export async function updateCommissionPartnerAccess(partnerId: string, isActive: boolean) {
  const { error } = await supabase
    .from("commission_partners")
    .update({ is_active: isActive, updated_at: new Date().toISOString() })
    .eq("id", partnerId);

  if (error) throw error;
  return { ok: true };
}

export async function updateCommissionPartnerAssignmentRate(
  partnerId: string,
  assignmentId: string,
  commissionRate: number,
) {
  await requirePartnerAssignment(partnerId, assignmentId);

  const { error } = await supabase.from("commission_partner_assignment_settings").upsert(
    {
      partner_id: partnerId,
      assignment_id: assignmentId,
      commission_rate: commissionRate,
      is_included: true,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "partner_id,assignment_id" },
  );

  if (error) throw error;
  return { ok: true };
}

export async function removeCommissionPartnerAssignment(
  partnerId: string,
  assignmentId: string,
) {
  await requirePartnerAssignment(partnerId, assignmentId);

  const { error } = await supabase.from("commission_partner_assignment_settings").upsert(
    {
      partner_id: partnerId,
      assignment_id: assignmentId,
      commission_rate: 0,
      is_included: false,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "partner_id,assignment_id" },
  );

  if (error) throw error;
  return { ok: true };
}

export async function removeCommissionPartnerClient(partnerId: string, clientId: string) {
  await requirePartnerClient(partnerId, clientId);

  const { error } = await supabase
    .from("commission_partner_clients")
    .delete()
    .eq("partner_id", partnerId)
    .eq("client_id", clientId);

  if (error) throw error;
  return { ok: true };
}

export async function recordCommissionPartnerPayout(input: RecordCommissionPartnerPayoutInput) {
  const { data: partner, error: partnerError } = await supabase
    .from("commission_partners")
    .select("id")
    .eq("id", input.partnerId)
    .maybeSingle();

  if (partnerError) throw partnerError;
  if (!partner) throw new Error("Commission Partner not found");

  const { data: links, error: linksError } = await supabase
    .from("commission_partner_clients")
    .select("client_id")
    .eq("partner_id", partner.id);

  if (linksError) throw linksError;

  const clientIds = (links ?? []).map((link) => link.client_id);
  const { data: candidateAssignments, error: assignmentsError } = clientIds.length
    ? await supabase
        .from("assignments")
        .select("id, price")
        .in("client_id", clientIds)
        .eq("currency", input.currency)
        .neq("status", "cancelled")
    : { data: [], error: null };

  if (assignmentsError) throw assignmentsError;

  const candidateAssignmentIds = (candidateAssignments ?? []).map((assignment) => assignment.id);
  const { data: settings, error: settingsError } = candidateAssignmentIds.length
    ? await supabase
        .from("commission_partner_assignment_settings")
        .select("assignment_id, commission_rate, is_included")
        .eq("partner_id", partner.id)
        .in("assignment_id", candidateAssignmentIds)
    : { data: [], error: null };

  if (settingsError) throw settingsError;

  const settingByAssignmentId = new Map(
    (settings ?? []).map((setting) => [setting.assignment_id, setting]),
  );
  const assignments = (candidateAssignments ?? []).filter(
    (assignment) => settingByAssignmentId.get(assignment.id)?.is_included !== false,
  );
  const assignmentIds = assignments.map((assignment) => assignment.id);

  const [paymentsResult, payoutsResult] = await Promise.all([
    assignmentIds.length
      ? supabase.from("payments").select("assignment_id, amount").in("assignment_id", assignmentIds)
      : Promise.resolve({ data: [], error: null }),
    supabase
      .from("commission_partner_payouts")
      .select("amount")
      .eq("partner_id", partner.id)
      .eq("currency", input.currency)
      .in("status", ["scheduled", "paid"]),
  ]);

  throwIfError(paymentsResult);
  throwIfError(payoutsResult);

  const receivedByAssignment = new Map<string, number>();
  for (const payment of paymentsResult.data ?? []) {
    receivedByAssignment.set(
      payment.assignment_id,
      (receivedByAssignment.get(payment.assignment_id) ?? 0) + numberValue(payment.amount),
    );
  }

  const earned = assignments.reduce((total, assignment) => {
    const price = numberValue(assignment.price);
    const received = receivedByAssignment.get(assignment.id) ?? 0;
    const commissionable = Math.min(price, received);
    const setting = settingByAssignmentId.get(assignment.id);
    const rate = setting ? numberValue(setting.commission_rate) : 0;
    return total + (commissionable * rate) / 100;
  }, 0);

  const committed = (payoutsResult.data ?? []).reduce(
    (total, payout) => total + numberValue(payout.amount),
    0,
  );
  const available = Math.max(0, earned - committed);

  if (input.amount > available + 0.005) {
    throw new Error(
      `Payout exceeds the available ${input.currency} commission (${available.toFixed(2)})`,
    );
  }

  const { error } = await supabase.from("commission_partner_payouts").insert({
    partner_id: partner.id,
    amount: input.amount,
    currency: input.currency,
    status: input.status,
    scheduled_for: input.scheduledFor,
    paid_at: input.status === "paid" ? new Date().toISOString() : null,
    reference: input.reference,
    note: input.note,
  });

  if (error) throw error;
  return { ok: true };
}
