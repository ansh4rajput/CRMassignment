import { createFileRoute, redirect } from "@tanstack/react-router";
import { parseAssignmentDashboardSearch } from "@/features/assignment-dashboard/assignment-dashboard.filters";

export const Route = createFileRoute("/_authenticated/files")({
  beforeLoad: () => {
    throw redirect({ to: "/assignments", search: parseAssignmentDashboardSearch({}) });
  },
});
