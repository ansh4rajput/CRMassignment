import { useNavigate, useSearch } from "@tanstack/react-router";
import { useCallback, useMemo } from "react";
import { parseDashboardSearch } from "../admin-dashboard.filters";
import type { DashboardSearch } from "../admin-dashboard.types";

export function useAdminDashboardFilters() {
  const search = useSearch({ strict: false });
  const navigate = useNavigate({ from: "/dashboard" });
  const filters = useMemo(() => parseDashboardSearch(search as Record<string, unknown>), [search]);

  const update = useCallback(
    (changes: Partial<DashboardSearch>) => {
      void navigate({ search: { ...filters, ...changes }, replace: true });
    },
    [filters, navigate],
  );

  return { filters, update };
}
