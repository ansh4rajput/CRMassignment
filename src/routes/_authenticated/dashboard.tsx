import { createFileRoute } from "@tanstack/react-router";
import { AdminDashboardPage } from "@/features/admin-dashboard/components/admin-dashboard-page";
import { parseDashboardSearch } from "@/features/admin-dashboard/admin-dashboard.filters";

export const Route = createFileRoute("/_authenticated/dashboard")({
  validateSearch: parseDashboardSearch,
  head: () => ({ meta: [{ title: "Dashboard — Assignment CRM" }] }),
  component: AdminDashboardPage,
});
