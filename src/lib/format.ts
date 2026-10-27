export function formatDate(
  d: string | Date | null | undefined,
  opts: Intl.DateTimeFormatOptions = { month: "short", day: "numeric", year: "numeric" },
) {
  if (!d) return "—";
  const date = typeof d === "string" ? new Date(d) : d;
  return date.toLocaleDateString(undefined, opts);
}

export function formatDateTime(d: string | Date | null | undefined) {
  if (!d) return "—";
  const date = typeof d === "string" ? new Date(d) : d;
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  });
}

export function toDateTimeLocalValue(d: string | Date | null | undefined) {
  if (!d) return "";
  const date = typeof d === "string" ? new Date(d) : d;
  if (Number.isNaN(date.getTime())) return "";
  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return localDate.toISOString().slice(0, 16);
}

export function minimumFutureDateTimeLocal(minutesAhead = 1) {
  return toDateTimeLocalValue(new Date(Date.now() + minutesAhead * 60_000));
}

export function formatRelative(d: string | Date) {
  const date = typeof d === "string" ? new Date(d) : d;
  const diff = Date.now() - date.getTime();
  const mins = Math.round(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.round(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return formatDate(date);
}

export function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(1)} GB`;
}

export const CURRENCIES = [
  { code: "USD", label: "US Dollar" },
  { code: "AUD", label: "Australian Dollar" },
  { code: "CAD", label: "Canadian Dollar" },
  { code: "GBP", label: "British Pound" },
  { code: "INR", label: "Indian Rupee" },
  { code: "NZD", label: "New Zealand Dollar" },
] as const;
export type CurrencyCode = (typeof CURRENCIES)[number]["code"];
export const DEFAULT_CURRENCY: CurrencyCode = "USD";

export function formatPrice(
  p: number | string | null | undefined,
  currency: CurrencyCode = DEFAULT_CURRENCY,
) {
  if (p == null || p === "") return "—";
  const n = typeof p === "string" ? parseFloat(p) : p;
  return new Intl.NumberFormat(undefined, { style: "currency", currency }).format(n);
}

export function groupByDay<T extends { created_at: string }>(
  items: T[],
): Array<{ label: string; items: T[] }> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const d = new Date(item.created_at);
    const key = d.toDateString();
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(item);
  }
  const today = new Date().toDateString();
  const yesterday = new Date(Date.now() - 86400000).toDateString();
  return Array.from(groups.entries()).map(([key, items]) => {
    let label = key;
    if (key === today) label = "Today";
    else if (key === yesterday) label = "Yesterday";
    else
      label = new Date(key).toLocaleDateString(undefined, {
        weekday: "long",
        month: "short",
        day: "numeric",
      });
    return { label, items };
  });
}

export const ASSIGNMENT_STATUSES = [
  "pending",
  "in_progress",
  "draft_ready",
  "revision",
  "to_be_continued",
  "completed",
  "cancelled",
] as const;
export type AssignmentStatus = (typeof ASSIGNMENT_STATUSES)[number];

export const STATUS_LABEL: Record<string, string> = {
  pending: "Open",
  in_progress: "In Progress",
  draft_ready: "In Checking",
  revision: "Revision",
  to_be_continued: "To be continued",
  completed: "Completed",
  cancelled: "Cancelled",
};

export const STATUS_PROGRESS: Record<string, number> = {
  pending: 10,
  in_progress: 40,
  draft_ready: 70,
  revision: 85,
  to_be_continued: 40,
  completed: 100,
  cancelled: 0,
};

export const PRIORITIES = ["low", "normal", "high", "urgent"] as const;
