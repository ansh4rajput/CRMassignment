import type { AssignmentDashboardFilters, DeadlineFilter } from "./assignment-dashboard.types";

type DateRange = { start?: string; end?: string; isNull?: boolean };

function localDateParts(now: Date, offsetMinutes: number) {
  const local = new Date(now.getTime() - offsetMinutes * 60_000);
  return { year: local.getUTCFullYear(), month: local.getUTCMonth(), day: local.getUTCDate() };
}

function localMidnightIso(year: number, month: number, day: number, offsetMinutes: number) {
  return new Date(Date.UTC(year, month, day) + offsetMinutes * 60_000).toISOString();
}

function parseDate(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  return { year, month: month - 1, day };
}

export function getDeadlineRange(
  filters: Pick<AssignmentDashboardFilters, "deadline" | "from" | "to" | "year" | "month">,
  offsetMinutes: number,
  now = new Date(),
): DateRange {
  const current = localDateParts(now, offsetMinutes);
  const startToday = localMidnightIso(current.year, current.month, current.day, offsetMinutes);
  const startTomorrow = localMidnightIso(
    current.year,
    current.month,
    current.day + 1,
    offsetMinutes,
  );
  const startDayAfterTomorrow = localMidnightIso(
    current.year,
    current.month,
    current.day + 2,
    offsetMinutes,
  );

  if (filters.from || filters.to) {
    const start = filters.from ? parseDate(filters.from) : null;
    const end = filters.to ? parseDate(filters.to) : null;
    return {
      start: start
        ? localMidnightIso(start.year, start.month, start.day, offsetMinutes)
        : undefined,
      end: end ? localMidnightIso(end.year, end.month, end.day + 1, offsetMinutes) : undefined,
    };
  }

  if (filters.year && filters.month) {
    return getMonthRange(filters.year, filters.month, offsetMinutes);
  }

  if (filters.year) {
    return {
      start: localMidnightIso(filters.year, 0, 1, offsetMinutes),
      end: localMidnightIso(filters.year + 1, 0, 1, offsetMinutes),
    };
  }

  switch (filters.deadline) {
    case "overdue":
    case "past_deadline_history":
      return { end: startToday };
    case "today":
      return { start: startToday, end: startTomorrow };
    case "tomorrow":
      return { start: startTomorrow, end: startDayAfterTomorrow };
    case "this_week": {
      const localNow = new Date(Date.UTC(current.year, current.month, current.day));
      const daysUntilMonday = (localNow.getUTCDay() + 6) % 7;
      const monday = current.day - daysUntilMonday;
      return {
        start: localMidnightIso(current.year, current.month, monday, offsetMinutes),
        end: localMidnightIso(current.year, current.month, monday + 7, offsetMinutes),
      };
    }
    case "this_month":
      return {
        start: localMidnightIso(current.year, current.month, 1, offsetMinutes),
        end: localMidnightIso(current.year, current.month + 1, 1, offsetMinutes),
      };
    case "no_deadline":
      return { isNull: true };
    default:
      return {};
  }
}

export function getPresetRange(
  deadline: Exclude<DeadlineFilter, "all" | "no_deadline">,
  offsetMinutes: number,
) {
  return getDeadlineRange(
    { deadline, from: null, to: null, year: null, month: null },
    offsetMinutes,
  );
}

export function getMonthRange(year: number, month: number, offsetMinutes: number): DateRange {
  return {
    start: localMidnightIso(year, month - 1, 1, offsetMinutes),
    end: localMidnightIso(year, month, 1, offsetMinutes),
  };
}
