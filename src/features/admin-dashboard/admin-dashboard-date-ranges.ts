import type { ReportingPeriod } from "./admin-dashboard.types";

export type DashboardDateRange = { start: string; end: string };

function parts(now: Date, offset: number) {
  const local = new Date(now.getTime() - offset * 60_000);
  return {
    year: local.getUTCFullYear(),
    month: local.getUTCMonth(),
    day: local.getUTCDate(),
    weekday: local.getUTCDay(),
  };
}

function midnight(year: number, month: number, day: number, offset: number) {
  return new Date(Date.UTC(year, month, day) + offset * 60_000).toISOString();
}

function parseDate(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  return { year, month: month - 1, day };
}

export function getReportingRange(
  period: ReportingPeriod,
  from: string | null,
  to: string | null,
  offset: number,
  now = new Date(),
): DashboardDateRange {
  const current = parts(now, offset);
  if (period === "custom" && (from || to)) {
    const start = from ? parseDate(from) : current;
    const end = to ? parseDate(to) : current;
    return {
      start: midnight(start.year, start.month, start.day, offset),
      end: midnight(end.year, end.month, end.day + 1, offset),
    };
  }
  if (period === "today") {
    return {
      start: midnight(current.year, current.month, current.day, offset),
      end: midnight(current.year, current.month, current.day + 1, offset),
    };
  }
  if (period === "this_month") {
    return {
      start: midnight(current.year, current.month, 1, offset),
      end: midnight(current.year, current.month + 1, 1, offset),
    };
  }
  if (period === "last_30_days") {
    return {
      start: midnight(current.year, current.month, current.day - 29, offset),
      end: midnight(current.year, current.month, current.day + 1, offset),
    };
  }
  if (period === "this_year") {
    return {
      start: midnight(current.year, 0, 1, offset),
      end: midnight(current.year + 1, 0, 1, offset),
    };
  }
  const monday = current.day - ((current.weekday + 6) % 7);
  return {
    start: midnight(current.year, current.month, monday, offset),
    end: midnight(current.year, current.month, monday + 7, offset),
  };
}

export function getOperationalRanges(offset: number, now = new Date()) {
  const current = parts(now, offset);
  const monday = current.day - ((current.weekday + 6) % 7);
  return {
    today: {
      start: midnight(current.year, current.month, current.day, offset),
      end: midnight(current.year, current.month, current.day + 1, offset),
    },
    tomorrow: {
      start: midnight(current.year, current.month, current.day + 1, offset),
      end: midnight(current.year, current.month, current.day + 2, offset),
    },
    thisWeek: {
      start: midnight(current.year, current.month, monday, offset),
      end: midnight(current.year, current.month, monday + 7, offset),
    },
    nextWeek: {
      start: midnight(current.year, current.month, monday + 7, offset),
      end: midnight(current.year, current.month, monday + 14, offset),
    },
    thisMonth: {
      start: midnight(current.year, current.month, 1, offset),
      end: midnight(current.year, current.month + 1, 1, offset),
    },
  };
}
