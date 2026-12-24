import { useNavigate, useSearch } from "@tanstack/react-router";
import { useCallback, useMemo } from "react";
import { parseAssignmentDashboardSearch } from "../assignment-dashboard.filters";
import type { AssignmentDashboardFilters, DeadlineFilter } from "../assignment-dashboard.types";

export function useAssignmentDashboardFilters() {
  const search = useSearch({ strict: false });
  const navigate = useNavigate({ from: "/assignments/" });
  const filters = useMemo(
    () => parseAssignmentDashboardSearch(search as Record<string, unknown>),
    [search],
  );

  const update = useCallback(
    (changes: Partial<AssignmentDashboardFilters>, options?: { preservePage?: boolean }) => {
      const next = {
        ...filters,
        ...changes,
        page: options?.preservePage ? (changes.page ?? filters.page) : 1,
      };
      void navigate({ search: next, replace: true });
    },
    [filters, navigate],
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

  const clear = useCallback(
    () =>
      void navigate({
        search: parseAssignmentDashboardSearch({ view: filters.view }),
        replace: true,
      }),
    [navigate, filters.view],
  );

  return { filters, update, setDeadline, setDateRange, setYear, setMonth, clear };
}
