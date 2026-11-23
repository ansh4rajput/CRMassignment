// Shared (client + server) rules for the referral discount.
export const REQUIRED_VERIFIED_CONTACTS = 5;
export const DISCOUNT_PERCENT = 10;
export const MAX_CONTACTS_PER_CLIENT = 20;

/** Digits only, so "+91 98765-43210" and "9876543210" count as the same person. */
export function normalizePhone(raw: string): string {
  return raw.replace(/\D/g, "");
}

export function discountOn(remaining: number): number {
  return Math.round(remaining * DISCOUNT_PERCENT) / 100;
}
