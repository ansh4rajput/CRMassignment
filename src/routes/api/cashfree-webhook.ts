import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/cashfree-webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { verifyWebhookSignature } = await import("@/lib/cashfree.server");
        const rawBody = await request.text();
        const ok = verifyWebhookSignature(
          rawBody,
          request.headers.get("x-webhook-timestamp") ?? "",
          request.headers.get("x-webhook-signature") ?? "",
        );
        if (!ok) return new Response("Invalid signature", { status: 401 });

        try {
          const event = JSON.parse(rawBody);
          const orderId: string | undefined = event?.data?.order?.order_id;
          if (!orderId) return Response.json({ ok: true });

          const { supabase } = await import("@/lib/supabase.server");
          if (event.type === "PAYMENT_FAILED_WEBHOOK") {
            await supabase.from("payment_intents").update({ status: "failed" }).eq("id", orderId).eq("status", "pending");
          } else if (event.type === "PAYMENT_SUCCESS_WEBHOOK") {
            const { settleIntent } = await import("@/lib/online-payments.server");
            await settleIntent(orderId);
          }
          return Response.json({ ok: true });
        } catch (caught) {
          console.error("[cashfree-webhook] failed", caught);
          // A non-2xx makes Cashfree retry, which is what we want after a transient failure.
          return new Response("Error", { status: 500 });
        }
      },
    },
  },
});
