import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import {
  activityRequestSchema,
  deadlineRequestSchema,
  overviewRequestSchema,
  paymentRequestSchema,
  workloadRequestSchema,
} from "./admin-dashboard.filters";

async function deps() {
  const [{ requireStaffUser }, repository] = await Promise.all([
    import("@/lib/auth-middleware.server"),
    import("./admin-dashboard.repository.server"),
  ]);
  return { requireStaffUser, repository };
}

export const getAdminDashboardOverview = createServerFn({ method: "GET" })
  .validator(overviewRequestSchema)
  .handler(async ({ data }) => {
    const { requireStaffUser, repository } = await deps();
    await requireStaffUser();
    return repository.findDashboardOverview(data);
  });

export const globalSearch = createServerFn({ method: "GET" })
  .validator(z.object({ query: z.string().trim().min(1).max(120) }))
  .handler(async ({ data }) => {
    const { requireStaffUser, repository } = await deps();
    await requireStaffUser();
    return repository.findGlobalSearchResults(data.query);
  });

export const getAdminDashboardAttention = createServerFn({ method: "GET" })
  .validator(overviewRequestSchema.pick({ timezoneOffsetMinutes: true }))
  .handler(async ({ data }) => {
    const { requireStaffUser, repository } = await deps();
    await requireStaffUser();
    return repository.findNeedsAttention(data);
  });

export const getAdminDashboardDeadlines = createServerFn({ method: "GET" })
  .validator(deadlineRequestSchema)
  .handler(async ({ data }) => {
    const { requireStaffUser, repository } = await deps();
    await requireStaffUser();
    return repository.findDashboardDeadlines(data);
  });

export const getAdminRecentOverdueAssignments = createServerFn({ method: "GET" })
  .validator(overviewRequestSchema.pick({ timezoneOffsetMinutes: true }))
  .handler(async ({ data }) => {
    const { requireStaffUser, repository } = await deps();
    await requireStaffUser();
    return repository.findRecentOverdueAssignments(data);
  });

export const getAdminToBeContinuedAssignments = createServerFn({ method: "GET" }).handler(
  async () => {
    const { requireStaffUser, repository } = await deps();
    await requireStaffUser();
    return repository.findToBeContinuedAssignments();
  },
);

export const getAdminDashboardPayments = createServerFn({ method: "GET" })
  .validator(paymentRequestSchema)
  .handler(async ({ data }) => {
    const { requireStaffUser, repository } = await deps();
    await requireStaffUser();
    return repository.findDashboardPayments(data);
  });

export const getAdminOutstandingPayments = createServerFn({ method: "GET" }).handler(async () => {
  const { requireStaffUser, repository } = await deps();
  await requireStaffUser();
  return repository.findOutstandingPayments();
});

export const getAdminDashboardActivity = createServerFn({ method: "GET" })
  .validator(activityRequestSchema)
  .handler(async ({ data }) => {
    const { requireStaffUser, repository } = await deps();
    await requireStaffUser();
    return repository.findDashboardActivity(data);
  });

export const getAdminDashboardWorkload = createServerFn({ method: "GET" })
  .validator(workloadRequestSchema)
  .handler(async ({ data }) => {
    const { requireStaffUser, repository } = await deps();
    await requireStaffUser();
    return repository.findDashboardWorkload(data);
  });

export const getAdminDashboardFilterOptions = createServerFn({ method: "GET" }).handler(
  async () => {
    const { requireStaffUser, repository } = await deps();
    await requireStaffUser();
    return repository.findDashboardFilterOptions();
  },
);
