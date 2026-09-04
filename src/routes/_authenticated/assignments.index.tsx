import { createFileRoute } from "@tanstack/react-router";
import { AssignmentDashboardPage } from "@/features/assignment-dashboard/components/assignment-dashboard-page";
import { parseAssignmentDashboardSearch } from "@/features/assignment-dashboard/assignment-dashboard.filters";

export const Route = createFileRoute("/_authenticated/assignments/")({
  validateSearch: parseAssignmentDashboardSearch,
  head: () => ({ meta: [{ title: "Assignments — Assignment CRM" }] }),
  component: AssignmentDashboardPage,
});
