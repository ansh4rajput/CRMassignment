import { useCallback, useState } from "react";
import { parseAssignmentDashboardSearch } from "../assignment-dashboard.filters";
import type { AssignmentDashboardFilters, DeadlineFilter } from "../assignment-dashboard.types";

export function useLocalAssignmentFilters(initial?: Partial<AssignmentDashboardFilters>) {
  const [filters, setFilters] = useState<AssignmentDashboardFilters>(() => ({
    ...parseAssignmentDashboardSearch({}),
    ...initial,
  }));

  const update = useCallback(
    (changes: Partial<AssignmentDashboardFilters>, options?: { preservePage?: boolean }) => {
      setFilters((prev) => ({
        ...prev,
        ...changes,
        page: options?.preservePage ? (changes.page ?? prev.page) : 1,
      }));
    },
    [],
  );

  const setDeadline = useCallback(
    (deadline: DeadlineFilter) =>
      update({ deadline, from: null, to: null, year: null, month: null }),
    [update],
  );

  const setDateRange = useCallback(
    (from: string | null, to: string | null) =>
      update({ from, to, deadline: "all", year: null, month: null }),
    [update],
  );

  const setYear = useCallback(
    (year: number | null) => update({ year, deadline: "all", from: null, to: null }),
    [update],
  );

  const setMonth = useCallback(
    (month: number | null) => update({ month, deadline: "all", from: null, to: null }),
    [update],
  );

  const clear = useCallback(() => {
    setFilters({ ...parseAssignmentDashboardSearch({}), ...initial });
  }, [initial]);

  return { filters, update, setDeadline, setDateRange, setYear, setMonth, clear };
}
