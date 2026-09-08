export const DEADLINE_WARNING_WINDOW_MS = 5 * 24 * 60 * 60 * 1000;
export const DEADLINE_CRITICAL_WINDOW_MS = 48 * 60 * 60 * 1000;

export type DeadlineUrgency = "normal" | "warning" | "critical";

export function getDeadlineUrgency(deadline: string | null, now: number): DeadlineUrgency {
  if (!deadline) return "normal";
  const remaining = new Date(deadline).getTime() - now;
  if (!Number.isFinite(remaining) || remaining > DEADLINE_WARNING_WINDOW_MS) return "normal";
  if (remaining <= DEADLINE_CRITICAL_WINDOW_MS) return "critical";
  return "warning";
}

export function formatDeadlineCountdown(deadline: string, now: number) {
  const remaining = new Date(deadline).getTime() - now;
  if (!Number.isFinite(remaining)) return null;
  if (remaining <= 0) return "Deadline passed";

  const totalSeconds = Math.floor(remaining / 1000);
  const days = Math.floor(totalSeconds / 86_400);
  const hours = Math.floor((totalSeconds % 86_400) / 3_600);
  const minutes = Math.floor((totalSeconds % 3_600) / 60);
  const seconds = totalSeconds % 60;

  if (days > 0) return `${days}d ${hours}h ${minutes}m`;
  return `${hours}h ${minutes}m ${seconds}s`;
}
