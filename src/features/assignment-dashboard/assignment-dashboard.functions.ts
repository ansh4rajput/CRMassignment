import { createServerFn } from "@tanstack/react-start";
import { assignmentDashboardRequestSchema } from "./assignment-dashboard.filters";

async function serverDeps() {
  const [{ requireStaffUser }, repository] = await Promise.all([
    import("@/lib/auth-middleware.server"),
    import("./assignment-dashboard.repository.server"),
  ]);
  return { requireStaffUser, repository };
}

export const getAssignmentDashboard = createServerFn({ method: "GET" })
  .validator(assignmentDashboardRequestSchema)
  .handler(async ({ data }) => {
    const { requireStaffUser, repository } = await serverDeps();
    await requireStaffUser();
    return repository.findAssignmentDashboard(data);
  });

export const getAssignmentFilterOptions = createServerFn({ method: "GET" }).handler(async () => {
  const { requireStaffUser, repository } = await serverDeps();
  await requireStaffUser();
  return repository.findAssignmentFilterOptions();
});
