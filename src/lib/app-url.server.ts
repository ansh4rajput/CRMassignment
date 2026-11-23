// Server-side counterparts to the window-based helpers in staff.ts / writers.functions.ts.
// Email is rendered on the server, where there is no window.location to read an origin from.
function appBaseUrl(): string {
  const base = process.env.APP_BASE_URL?.trim();
  if (!base) throw new Error("Missing APP_BASE_URL");
  return base.replace(/\/+$/, "");
}

export function clientPortalUrl(token: string): string {
  return `${appBaseUrl()}/client/${token}`;
}

export function writerPortalUrl(token: string): string {
  return `${appBaseUrl()}/writer/${token}`;
}

export function staffDashboardUrl(): string {
  return `${appBaseUrl()}/dashboard`;
}

export function clientAssignmentUrl(token: string, assignmentId: string): string {
  return `${appBaseUrl()}/client/${token}/assignment/${assignmentId}`;
}

export function appBaseOrigin(): string {
  return appBaseUrl();
}
