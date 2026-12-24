import { AsyncLocalStorage } from "node:async_hooks";

const context = new AsyncLocalStorage<{ staffId?: string }>();
export function withCrmRequest<T>(callback: () => T): T {
  return context.run({}, callback);
}
export function identifyCrmStaff(id: string) {
  const current = context.getStore();
  if (current) current.staffId = id;
}
export function crmStaffId() {
  return context.getStore()?.staffId;
}
export async function crmDatabaseFetch(
  input: RequestInfo | URL,
  init?: RequestInit,
) {
  const headers = new Headers(
    input instanceof Request ? input.headers : undefined,
  );
  new Headers(init?.headers).forEach((value, key) => headers.set(key, value));
  // Never copy an actor header from the incoming browser request.
  headers.delete("x-crm-staff-id");
  const staff = crmStaffId();
  if (staff) headers.set("x-crm-staff-id", staff);
  return fetch(input, { ...init, headers });
}
