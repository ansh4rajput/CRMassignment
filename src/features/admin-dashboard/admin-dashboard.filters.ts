import { z } from "zod";
import { ASSIGNMENT_STATUSES, PRIORITIES } from "@/lib/format";
import { ACTIVITY_GROUPS, REPORTING_PERIODS, type DashboardSearch } from "./admin-dashboard.types";

const dateValue = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .nullable()
  .catch(null);
const uuidValue = z.string().uuid().nullable().catch(null);
const booleanValue = z.preprocess(
  (value) => (value === "true" ? true : value === "false" ? false : value),
  z.boolean(),
);

export const dashboardSearchSchema = z.object({
  period: z.enum(REPORTING_PERIODS).catch("this_week"),
  periodFrom: dateValue,
  periodTo: dateValue,

  paymentStatus: z.enum(["all", "unpaid", "partial", "paid", "overpaid", "no_price"]).catch("all"),
  paymentClientId: uuidValue,
  paymentFrom: dateValue,
  paymentTo: dateValue,
  paymentMin: z.coerce.number().min(0).nullable().catch(null),
  paymentMax: z.coerce.number().min(0).nullable().catch(null),
  paymentSort: z.enum(["highest", "lowest", "nearest", "latest"]).catch("highest"),
  paymentAssignmentStatus: z.enum(ASSIGNMENT_STATUSES).nullable().catch(null),

  activityTypes: z.string().catch(ACTIVITY_GROUPS.join(",")),
  activityActor: z.enum(["all", "staff", "client", "writer"]).catch("all"),
  activityFrom: dateValue,
  activityTo: dateValue,
  activitySearch: z.string().trim().max(120).catch(""),
  activityClientId: uuidValue,
  activitySort: z.enum(["latest", "oldest"]).catch("latest"),

  deadlineScope: z
    .enum([
      "upcoming",
      "overdue",
      "today",
      "tomorrow",
      "this_week",
      "next_week",
      "this_month",
      "no_deadline",
    ])
    .catch("upcoming"),
  deadlinePriority: z.enum(PRIORITIES).nullable().catch(null),
  deadlineWriterId: z.string().nullable().catch(null),
  deadlineClientId: uuidValue,
  deadlineStatus: z.enum(ASSIGNMENT_STATUSES).nullable().catch(null),
  deadlineSort: z.enum(["nearest", "latest", "priority", "updated"]).catch("nearest"),

  workloadWriterId: uuidValue,
  workloadStatus: z
    .enum(["all", "available", "moderate", "busy", "overloaded", "overdue"])
    .catch("all"),
  workloadDueThisWeek: booleanValue.catch(false),
  workloadMinActive: z.coerce.number().int().min(0).max(999).catch(0),
  workloadMaxActive: z.coerce.number().int().min(0).max(999).nullable().catch(null),
  workloadSort: z
    .enum(["most_active", "least_active", "due_soon", "overdue", "name"])
    .catch("most_active"),
});

export function parseDashboardSearch(search: Record<string, unknown>) {
  return dashboardSearchSchema.parse({
    period: search.period ?? "this_week",
    periodFrom: search.periodFrom ?? null,
    periodTo: search.periodTo ?? null,
    paymentStatus: search.paymentStatus ?? "all",
    paymentClientId: search.paymentClientId ?? null,
    paymentFrom: search.paymentFrom ?? null,
    paymentTo: search.paymentTo ?? null,
    paymentMin: search.paymentMin ?? null,
    paymentMax: search.paymentMax ?? null,
    paymentSort: search.paymentSort ?? "highest",
    paymentAssignmentStatus: search.paymentAssignmentStatus ?? null,
    activityTypes: search.activityTypes ?? ACTIVITY_GROUPS.join(","),
    activityActor: search.activityActor ?? "all",
    activityFrom: search.activityFrom ?? null,
    activityTo: search.activityTo ?? null,
    activitySearch: search.activitySearch ?? "",
    activityClientId: search.activityClientId ?? null,
    activitySort: search.activitySort ?? "latest",
    deadlineScope: search.deadlineScope ?? "upcoming",
    deadlinePriority: search.deadlinePriority ?? null,
    deadlineWriterId: search.deadlineWriterId ?? null,
    deadlineClientId: search.deadlineClientId ?? null,
    deadlineStatus: search.deadlineStatus ?? null,
    deadlineSort: search.deadlineSort ?? "nearest",
    workloadWriterId: search.workloadWriterId ?? null,
    workloadStatus: search.workloadStatus ?? "all",
    workloadDueThisWeek: search.workloadDueThisWeek ?? false,
    workloadMinActive: search.workloadMinActive ?? 0,
    workloadMaxActive: search.workloadMaxActive ?? null,
    workloadSort: search.workloadSort ?? "most_active",
  }) satisfies DashboardSearch;
}

export const overviewRequestSchema = z.object({
  period: z.enum(REPORTING_PERIODS),
  periodFrom: dateValue,
  periodTo: dateValue,
  timezoneOffsetMinutes: z.number().int().min(-840).max(840),
});

export const paymentRequestSchema = dashboardSearchSchema
  .pick({
    period: true,
    periodFrom: true,
    periodTo: true,
    paymentStatus: true,
    paymentClientId: true,
    paymentFrom: true,
    paymentTo: true,
    paymentMin: true,
    paymentMax: true,
    paymentSort: true,
    paymentAssignmentStatus: true,
  })
  .extend({ timezoneOffsetMinutes: z.number().int().min(-840).max(840) });

export const activityRequestSchema = dashboardSearchSchema
  .pick({
    period: true,
    periodFrom: true,
    periodTo: true,
    activityTypes: true,
    activityActor: true,
    activityFrom: true,
    activityTo: true,
    activitySearch: true,
    activityClientId: true,
    activitySort: true,
  })
  .extend({ timezoneOffsetMinutes: z.number().int().min(-840).max(840) });

export const deadlineRequestSchema = dashboardSearchSchema
  .pick({
    deadlineScope: true,
    deadlinePriority: true,
    deadlineWriterId: true,
    deadlineClientId: true,
    deadlineStatus: true,
    deadlineSort: true,
  })
  .extend({ timezoneOffsetMinutes: z.number().int().min(-840).max(840) });

export const workloadRequestSchema = dashboardSearchSchema
  .pick({
    workloadWriterId: true,
    workloadStatus: true,
    workloadDueThisWeek: true,
    workloadMinActive: true,
    workloadMaxActive: true,
    workloadSort: true,
  })
  .extend({ timezoneOffsetMinutes: z.number().int().min(-840).max(840) });
