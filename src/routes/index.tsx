import { createFileRoute, redirect } from "@tanstack/react-router";
import { parseDashboardSearch } from "@/features/admin-dashboard/admin-dashboard.filters";

export const Route = createFileRoute("/")({
  beforeLoad: () => {
    throw redirect({ to: "/dashboard", search: parseDashboardSearch({}) });
  },
});
