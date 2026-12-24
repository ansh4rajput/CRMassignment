export const DEADLINE_FILTERS = [
  "all",
  "overdue",
  "past_deadline_history",
  "today",
  "tomorrow",
  "this_week",
  "this_month",
  "no_deadline",
] as const;

export const ASSIGNMENT_SORTS = [
  "newest",
  "oldest",
  "deadline_soonest",
  "deadline_latest",
] as const;

export const PAGE_SIZES = [10, 25, 50] as const;

export type DeadlineFilter = (typeof DEADLINE_FILTERS)[number];
export type AssignmentSort = (typeof ASSIGNMENT_SORTS)[number];
export type AssignmentPageSize = (typeof PAGE_SIZES)[number];
export type AssignmentDashboardStatus =
  | "pending"
  | "in_progress"
  | "draft_ready"
  | "revision"
  | "to_be_continued"
  | "completed"
  | "cancelled";
export type AssignmentDashboardPriority = "low" | "normal" | "high" | "urgent";

export interface AssignmentDashboardFilters {
  search: string;
  deadline: DeadlineFilter;
  from: string | null;
  to: string | null;
  year: number | null;
  month: number | null;
  status: AssignmentDashboardStatus | null;
  priority: AssignmentDashboardPriority | null;
  writerId: string | null;
  clientId: string | null;
  sort: AssignmentSort;
  page: number;
  pageSize: AssignmentPageSize;
  /** When true, excludes paused, completed, and cancelled assignments. */
  activeOnly: boolean;
  view?: "table" | "board";
}

export interface AssignmentDashboardRow {
  id: string;
  title: string;
  client: { id: string; name: string };
  writer: { id: string; writerCode: string; name: string } | null;
  status: string;
  priority: string;
  deadline: string | null;
  createdAt: string;
  updatedAt: string;
  fileCount: number;
  latestFile: {
    id: string;
    fileName: string;
    fileSize: number;
    mimeType: string | null;
    uploadedAt: string;
  } | null;
  price: number | null;
  paidAmount: number;
  remainingDue: number | null;
  assignedWordCount?: number | null;
  verifiedWordCount?: number | null;
}

export interface AssignmentDashboardSummary {
  total: number;
  overdue: number;
  dueToday: number;
  dueTomorrow: number;
  dueThisWeek: number;
}

export interface AssignmentDashboardResult {
  items: AssignmentDashboardRow[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  summary: AssignmentDashboardSummary;
}

export interface AssignmentFilterOptions {
  clients: Array<{ id: string; name: string }>;
  writers: Array<{ id: string; name: string; writerCode: string }>;
  years: number[];
}
