import { createFileRoute } from "@tanstack/react-router";
import { AssignmentDashboardPage } from "@/features/assignment-dashboard/components/assignment-dashboard-page";
import { parseAssignmentDashboardSearch } from "@/features/assignment-dashboard/assignment-dashboard.filters";

export const Route = createFileRoute("/_authenticated/delivery/")({
  validateSearch: parseAssignmentDashboardSearch,
  head: () => ({ meta: [{ title: "Delivery — Assignment CRM" }] }),
  component: () => <AssignmentDashboardPage scope="delivered" />,
});
