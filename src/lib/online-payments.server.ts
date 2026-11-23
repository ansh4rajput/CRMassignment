// Server-only. Pricing (with the referral discount) and settlement of gateway payments.
import { getOrder } from "@/lib/cashfree.server";
import { DISCOUNT_PERCENT, REQUIRED_VERIFIED_CONTACTS, discountOn } from "@/lib/discount";
import { notifyPaymentChange } from "@/lib/email-notifications.server";
import { supabase } from "@/lib/supabase.server";

const money = (n: number) => Math.round(n * 100) / 100;

export interface Quote {
  currency: string;
  remaining: number;
  discountEligible: boolean;
  discountAmount: number;
  netAmount: number;
  verifiedCount: number;
  required: number;
  percent: number;
}

/** What the client would pay right now. Always computed server-side from the ledger. */
export async function quoteAssignment(
  client: { id: string; discount_redeemed_at?: string | null },
  assignment: { id: string; price: number | null; currency: string },
): Promise<Quote> {
  const [{ data: payments }, { data: verified }] = await Promise.all([
    supabase.from("payments").select("amount").eq("assignment_id", assignment.id),
    supabase.from("client_contacts").select("id").eq("client_id", client.id).eq("status", "verified"),
  ]);
  const paid = (payments ?? []).reduce((sum, p) => sum + Number(p.amount), 0);
  const remaining = assignment.price == null ? 0 : money(Math.max(Number(assignment.price) - paid, 0));
  const verifiedCount = (verified ?? []).length;
  const discountEligible = remaining > 0 && !client.discount_redeemed_at && verifiedCount >= REQUIRED_VERIFIED_CONTACTS;
  const discountAmount = discountEligible ? discountOn(remaining) : 0;
  return {
    currency: assignment.currency,
    remaining,
    discountEligible,
    discountAmount,
    netAmount: money(remaining - discountAmount),
    verifiedCount,
    required: REQUIRED_VERIFIED_CONTACTS,
    percent: DISCOUNT_PERCENT,
  };
}

export type SettleResult = "paid" | "pending" | "failed" | "not_found" | "mismatch";

/**
 * Turns a confirmed gateway payment into a ledger row. Safe to call any number of times, from the
 * return page and the webhook at once: the pending -> paid claim and the unique index on
 * payments.payment_intent_id mean only one run can record the money.
 */
export async function settleIntent(intentId: string): Promise<SettleResult> {
  const { data: intent } = await supabase.from("payment_intents").select("*").eq("id", intentId).maybeSingle();
  if (!intent) return "not_found";
  if (intent.status === "paid") return "paid";

  const order = await getOrder(intent.id);
  if (order.order_status === "EXPIRED" || order.order_status === "TERMINATED") {
    await supabase.from("payment_intents").update({ status: "failed" }).eq("id", intent.id).eq("status", "pending");
    return "failed";
  }
  if (order.order_status !== "PAID") return "pending";
  if (Number(order.order_amount) !== Number(intent.net_amount) || order.order_currency !== intent.currency) {
    console.error("[payments] amount mismatch for intent", intent.id);
    return "mismatch";
  }

  const { data: claimed } = await supabase
    .from("payment_intents")
    .update({ status: "paid", paid_at: new Date().toISOString() })
    .eq("id", intent.id)
    .eq("status", "pending")
    .select("id");
  if (!claimed?.length) return "paid"; // another run already settled it

  const discount = Number(intent.discount_amount);
  const { error: insertError } = await supabase.from("payments").insert({
    assignment_id: intent.assignment_id,
    amount: Number(intent.net_amount),
    note: discount > 0 ? `Online payment incl. ${DISCOUNT_PERCENT}% referral discount (${discount} off)` : "Online payment",
    recorded_by: "Cashfree (online)",
    payment_intent_id: intent.id,
  });
  if (insertError && insertError.code !== "23505") {
    await supabase.from("payment_intents").update({ status: "pending", paid_at: null }).eq("id", intent.id);
    throw insertError;
  }
  if (insertError) return "paid"; // unique index says it was already recorded

  if (discount > 0) {
    const { data: redeemed } = await supabase
      .from("clients")
      .update({ discount_redeemed_at: new Date().toISOString() })
      .eq("id", intent.client_id)
      .is("discount_redeemed_at", null)
      .select("id");
    if (redeemed?.length) {
      // Waive the discounted part so every ledger shows the assignment as fully paid.
      const { data: assignment } = await supabase.from("assignments").select("price").eq("id", intent.assignment_id).maybeSingle();
      if (assignment?.price != null) {
        await supabase
          .from("assignments")
          .update({ price: money(Number(assignment.price) - discount) })
          .eq("id", intent.assignment_id);
      }
    }
  }

  const [{ data: client }, { data: assignment }] = await Promise.all([
    supabase.from("clients").select("name, email").eq("id", intent.client_id).maybeSingle(),
    supabase.from("assignments").select("title").eq("id", intent.assignment_id).maybeSingle(),
  ]);
  await notifyPaymentChange({
    kind: "recorded",
    assignmentId: intent.assignment_id,
    clientName: client?.name ?? "Client",
    clientEmail: client?.email ?? null,
    assignmentTitle: assignment?.title ?? "Assignment",
    amount: Number(intent.net_amount),
    currency: intent.currency,
    note: "Paid online",
  });
  return "paid";
}
