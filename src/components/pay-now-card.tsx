import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CreditCard, Loader2, Tag } from "lucide-react";
import { toast } from "sonner";
import { createCheckout, getPaymentQuote, verifyPayment } from "@/lib/online-payments.functions";
import { Button } from "@/components/ui/button";
import { formatPrice, type CurrencyCode } from "@/lib/format";

declare global {
  interface Window {
    Cashfree?: (opts: { mode: string }) => { checkout: (opts: { paymentSessionId: string; redirectTarget: string }) => Promise<unknown> };
  }
}

function loadSdk(): Promise<void> {
  if (window.Cashfree) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://sdk.cashfree.com/js/v3/cashfree.js";
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Could not load the payment page"));
    document.head.appendChild(script);
  });
}

export function PayNowCard({ token, assignmentId }: { token: string; assignmentId: string }) {
  const queryClient = useQueryClient();
  const quoteFn = useServerFn(getPaymentQuote);
  const checkout = useServerFn(createCheckout);
  const verify = useServerFn(verifyPayment);
  const quoteKey = ["payment-quote", token, assignmentId];
  const { data: quote } = useQuery({ queryKey: quoteKey, queryFn: () => quoteFn({ data: { token, assignmentId } }) });
  const [paying, setPaying] = useState(false);
  const checkedReturn = useRef(false);

  // Back from Cashfree: confirm with the server, which re-checks the order with Cashfree itself.
  useEffect(() => {
    const orderId = new URLSearchParams(window.location.search).get("order_id");
    if (!orderId || checkedReturn.current) return;
    checkedReturn.current = true;
    verify({ data: { token, orderId } })
      .then(({ result }) => {
        if (result === "paid") toast.success("Payment received — thank you!");
        else if (result === "pending") toast.message("Your payment is still processing. This page will update once it's confirmed.");
        else toast.error("The payment didn't go through. You haven't been charged.");
        void queryClient.invalidateQueries();
      })
      .catch((err: Error) => toast.error(err.message))
      .finally(() => window.history.replaceState({}, "", window.location.pathname));
  }, [token, verify, queryClient]);

  if (!quote || !quote.enabled || quote.netAmount <= 0) return null;
  const currency = quote.currency as CurrencyCode;

  async function pay() {
    setPaying(true);
    try {
      const { paymentSessionId, mode } = await checkout({ data: { token, assignmentId } });
      await loadSdk();
      await window.Cashfree!({ mode }).checkout({ paymentSessionId, redirectTarget: "_self" });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not start the payment");
      setPaying(false);
    }
  }

  return (
    <section className="space-y-3 rounded-2xl border border-border bg-card p-5">
      <div className="flex items-center gap-2 text-sm font-medium">
        <CreditCard className="size-4" /> Pay online
      </div>
      <dl className="space-y-1 text-sm">
        <div className="flex justify-between"><dt className="text-muted-foreground">Balance due</dt><dd>{formatPrice(quote.remaining, currency)}</dd></div>
        {quote.discountEligible && (
          <div className="flex justify-between text-success">
            <dt className="inline-flex items-center gap-1"><Tag className="size-3.5" /> {quote.percent}% referral discount</dt>
            <dd>−{formatPrice(quote.discountAmount, currency)}</dd>
          </div>
        )}
        <div className="flex justify-between border-t border-border pt-1.5 text-base font-semibold">
          <dt>You pay</dt><dd>{formatPrice(quote.netAmount, currency)}</dd>
        </div>
      </dl>
      {!quote.discountEligible && quote.verifiedCount < quote.required && (
        <p className="text-xs text-muted-foreground">
          {quote.verifiedCount} of {quote.required} referred contacts verified — get {quote.percent}% off your payment at {quote.required}.
        </p>
      )}
      <Button className="w-full" disabled={paying} onClick={pay}>
        {paying && <Loader2 className="mr-2 size-4 animate-spin" />} Pay {formatPrice(quote.netAmount, currency)}
      </Button>
    </section>
  );
}
