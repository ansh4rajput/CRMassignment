// Server-only. Thin client for the Cashfree Payment Gateway (orders API v2023-08-01).
import { createHmac, timingSafeEqual } from "node:crypto";

const API_VERSION = "2023-08-01";

/** False until Cashfree keys are set, so the pay/discount UI stays hidden instead of showing a button that errors. */
export function onlinePaymentsEnabled(): boolean {
  return Boolean(process.env.CASHFREE_APP_ID?.trim() && process.env.CASHFREE_SECRET_KEY?.trim());
}

export function cashfreeMode(): "sandbox" | "production" {
  return process.env.CASHFREE_ENV?.trim() === "production" ? "production" : "sandbox";
}

function baseUrl() {
  return cashfreeMode() === "production" ? "https://api.cashfree.com/pg" : "https://sandbox.cashfree.com/pg";
}

function headers() {
  const id = process.env.CASHFREE_APP_ID?.trim();
  const secret = process.env.CASHFREE_SECRET_KEY?.trim();
  if (!id || !secret) throw new Error("Online payments are not configured");
  return {
    "content-type": "application/json",
    "x-api-version": API_VERSION,
    "x-client-id": id,
    "x-client-secret": secret,
  };
}

export interface CashfreeOrder {
  order_id: string;
  order_status: string;
  order_amount: number;
  order_currency: string;
  payment_session_id?: string;
}

export async function createOrder(params: {
  orderId: string;
  amount: number;
  currency: string;
  customerId: string;
  customerName: string;
  customerEmail: string | null;
  customerPhone: string;
  returnUrl: string;
  notifyUrl?: string;
}): Promise<CashfreeOrder> {
  const res = await fetch(`${baseUrl()}/orders`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({
      order_id: params.orderId,
      order_amount: params.amount,
      order_currency: params.currency,
      customer_details: {
        customer_id: params.customerId,
        customer_name: params.customerName,
        customer_phone: params.customerPhone,
        ...(params.customerEmail ? { customer_email: params.customerEmail } : {}),
      },
      order_meta: { return_url: params.returnUrl, ...(params.notifyUrl ? { notify_url: params.notifyUrl } : {}) },
    }),
  });
  if (!res.ok) {
    console.error("[cashfree] create order failed", res.status, (await res.text()).slice(0, 300));
    throw new Error("Could not start the payment. Please try again.");
  }
  return res.json();
}

export async function getOrder(orderId: string): Promise<CashfreeOrder> {
  const res = await fetch(`${baseUrl()}/orders/${encodeURIComponent(orderId)}`, { headers: headers() });
  if (!res.ok) {
    console.error("[cashfree] get order failed", res.status);
    throw new Error("Could not confirm the payment right now");
  }
  return res.json();
}

/** Cashfree signs base64(HMAC-SHA256(timestamp + rawBody)) with the secret key. */
export function verifyWebhookSignature(rawBody: string, timestamp: string, signature: string): boolean {
  const secret = process.env.CASHFREE_SECRET_KEY?.trim();
  if (!secret || !timestamp || !signature) return false;
  const expected = createHmac("sha256", secret).update(timestamp + rawBody).digest();
  const given = Buffer.from(signature, "base64");
  return given.length === expected.length && timingSafeEqual(given, expected);
}
