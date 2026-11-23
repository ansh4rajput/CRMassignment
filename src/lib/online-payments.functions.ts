import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { Quote, SettleResult } from "@/lib/online-payments.server";

async function ownedAssignment(token: string, assignmentId: string) {
  const { requireClient } = await import("@/lib/portal.functions");
  const { supabase, client } = await requireClient(token);
  const { data: assignment } = await supabase
    .from("assignments")
    .select("id, title, price, currency, client_id")
    .eq("id", assignmentId)
    .eq("client_id", client.id)
    .maybeSingle();
  if (!assignment) throw new Error("Assignment not found");
  return { supabase, client, assignment };
}

export const getPaymentQuote = createServerFn({ method: "GET" })
  .validator(z.object({ token: z.string().min(6), assignmentId: z.string() }))
  .handler(async ({ data }): Promise<Quote & { enabled: boolean }> => {
    const { client, assignment } = await ownedAssignment(data.token, data.assignmentId);
    const [{ quoteAssignment }, { onlinePaymentsEnabled }] = await Promise.all([
      import("@/lib/online-payments.server"),
      import("@/lib/cashfree.server"),
    ]);
    return { ...(await quoteAssignment(client, assignment)), enabled: onlinePaymentsEnabled() };
  });

export const createCheckout = createServerFn({ method: "POST" })
  .validator(z.object({ token: z.string().min(6), assignmentId: z.string() }))
  .handler(async ({ data }): Promise<{ paymentSessionId: string; mode: "sandbox" | "production" }> => {
    const { supabase, client, assignment } = await ownedAssignment(data.token, data.assignmentId);
    const [{ quoteAssignment }, cashfree, { clientAssignmentUrl, appBaseOrigin }] = await Promise.all([
      import("@/lib/online-payments.server"),
      import("@/lib/cashfree.server"),
      import("@/lib/app-url.server"),
    ]);

    const quote = await quoteAssignment(client, assignment);
    if (quote.netAmount <= 0) throw new Error("Nothing is due on this assignment");

    const { data: intent, error } = await supabase
      .from("payment_intents")
      .insert({
        assignment_id: assignment.id,
        client_id: client.id,
        currency: assignment.currency,
        gross_amount: quote.remaining,
        discount_amount: quote.discountAmount,
        net_amount: quote.netAmount,
        discount_reason: quote.discountEligible ? `${quote.percent}% referral discount` : null,
      })
      .select("id")
      .single();
    if (error || !intent) throw new Error("Could not start the payment");

    const origin = appBaseOrigin();
    const order = await cashfree.createOrder({
      orderId: intent.id,
      amount: quote.netAmount,
      currency: assignment.currency,
      customerId: client.id,
      customerName: client.name,
      customerEmail: client.email,
      customerPhone: client.phone?.replace(/\D/g, "").slice(-10) || "9999999999",
      returnUrl: `${clientAssignmentUrl(data.token, assignment.id)}?order_id=${intent.id}`,
      // Cashfree can only reach a public https URL, so local runs settle on the return page instead.
      notifyUrl: origin.startsWith("https://") ? `${origin}/api/cashfree-webhook` : undefined,
    });
    if (!order.payment_session_id) throw new Error("Could not start the payment");
    await supabase.from("payment_intents").update({ payment_session_id: order.payment_session_id }).eq("id", intent.id);
    return { paymentSessionId: order.payment_session_id, mode: cashfree.cashfreeMode() };
  });

export const verifyPayment = createServerFn({ method: "POST" })
  .validator(z.object({ token: z.string().min(6), orderId: z.string().uuid() }))
  .handler(async ({ data }): Promise<{ result: SettleResult }> => {
    const { requireClient } = await import("@/lib/portal.functions");
    const { supabase, client } = await requireClient(data.token);
    const { data: intent } = await supabase.from("payment_intents").select("client_id").eq("id", data.orderId).maybeSingle();
    if (!intent || intent.client_id !== client.id) throw new Error("Payment not found");
    const { settleIntent } = await import("@/lib/online-payments.server");
    return { result: await settleIntent(data.orderId) };
  });
