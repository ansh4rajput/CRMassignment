// Server-only. Call `requireStaffUser()` as the first line of every staff-facing
// server function handler — a route's beforeLoad guard is UX only, it does not
// protect the RPC endpoint itself.
import { identifyCrmStaff } from "./crm-request.server";
import { findValidSession, readSessionCookie, type StaffUser } from "./auth.server";

export async function requireStaffUser(): Promise<StaffUser> {
  const token = readSessionCookie();
  const staffUser = token ? await findValidSession(token) : null;
  if (!staffUser) throw new Error("Unauthorized");
  identifyCrmStaff(staffUser.id);
  return staffUser;
}
