import { z } from "zod";
import { ASSIGNMENT_STATUSES, PRIORITIES } from "@/lib/format";
import {
  ASSIGNMENT_SORTS,
  DEADLINE_FILTERS,
  PAGE_SIZES,
  type AssignmentDashboardFilters,
} from "./assignment-dashboard.types";

const optionalDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .nullable()
  .catch(null);

export const assignmentDashboardFilterSchema = z.object({
  search: z.string().trim().max(120).catch(""),
  deadline: z.enum(DEADLINE_FILTERS).catch("all"),
  from: optionalDate,
  to: optionalDate,
  year: z.coerce.number().int().min(2000).max(2200).nullable().catch(null),
  month: z.coerce.number().int().min(1).max(12).nullable().catch(null),
  status: z.enum(ASSIGNMENT_STATUSES).nullable().catch(null),
  priority: z.enum(PRIORITIES).nullable().catch(null),
  writerId: z.string().uuid().nullable().catch(null),
  clientId: z.string().uuid().nullable().catch(null),
  sort: z.enum(ASSIGNMENT_SORTS).catch("newest"),
  page: z.coerce.number().int().min(1).catch(1),
  pageSize: z.coerce
    .number()
    .refine((value): value is (typeof PAGE_SIZES)[number] => PAGE_SIZES.includes(value as never))
    .catch(10),
  activeOnly: z.coerce.boolean().catch(false),
  view: z.enum(["table", "board"]).catch("table"),
});

export const assignmentDashboardRequestSchema = assignmentDashboardFilterSchema.extend({
  timezoneOffsetMinutes: z.number().int().min(-840).max(840).catch(0),
});

export function parseAssignmentDashboardSearch(search: Record<string, unknown>) {
  return assignmentDashboardFilterSchema.parse({
    search: search.search ?? "",
    deadline: search.deadline ?? "all",
    from: search.from ?? null,
    to: search.to ?? null,
    year: search.year ?? null,
    month: search.month ?? null,
    status: search.status ?? null,
    priority: search.priority ?? null,
    writerId: search.writerId ?? null,
    clientId: search.clientId ?? null,
    sort: search.sort ?? "newest",
    page: search.page ?? 1,
    pageSize: search.pageSize ?? 10,
    activeOnly: search.activeOnly ?? false,
    view: search.view ?? "table",
  }) satisfies AssignmentDashboardFilters;
}
