import type { CurrencyCode } from "@/lib/format";

export const REPORTING_PERIODS = [
  "today",
  "this_week",
  "this_month",
  "last_30_days",
  "this_year",
  "custom",
] as const;

export const ACTIVITY_GROUPS = ["message", "payment", "file", "status", "writer"] as const;

export type ReportingPeriod = (typeof REPORTING_PERIODS)[number];
export type ActivityGroup = (typeof ACTIVITY_GROUPS)[number];
export type DashboardAssignmentStatus =
  | "pending"
  | "in_progress"
  | "draft_ready"
  | "revision"
  | "to_be_continued"
  | "completed"
  | "cancelled";
export type DashboardPriority = "low" | "normal" | "high" | "urgent";

export interface DashboardSearch {
  period: ReportingPeriod;
  periodFrom: string | null;
  periodTo: string | null;

  paymentStatus: "all" | "unpaid" | "partial" | "paid" | "overpaid" | "no_price";
  paymentClientId: string | null;
  paymentFrom: string | null;
  paymentTo: string | null;
  paymentMin: number | null;
  paymentMax: number | null;
  paymentSort: "highest" | "lowest" | "nearest" | "latest";
  paymentAssignmentStatus: DashboardAssignmentStatus | null;

  activityTypes: string;
  activityActor: "all" | "staff" | "client" | "writer";
  activityFrom: string | null;
  activityTo: string | null;
  activitySearch: string;
  activityClientId: string | null;
  activitySort: "latest" | "oldest";

  deadlineScope:
    | "upcoming"
    | "overdue"
    | "today"
    | "tomorrow"
    | "this_week"
    | "next_week"
    | "this_month"
    | "no_deadline";
  deadlinePriority: DashboardPriority | null;
  deadlineWriterId: string | null;
  deadlineClientId: string | null;
  deadlineStatus: DashboardAssignmentStatus | null;
  deadlineSort: "nearest" | "latest" | "priority" | "updated";

  workloadWriterId: string | null;
  workloadStatus: "all" | "available" | "moderate" | "busy" | "overloaded" | "overdue";
  workloadDueThisWeek: boolean;
  workloadMinActive: number;
  workloadMaxActive: number | null;
  workloadSort: "most_active" | "least_active" | "due_soon" | "overdue" | "name";
}

export interface DashboardRequestBase {
  timezoneOffsetMinutes: number;
}

export interface DashboardOverview {
  active: number;
  createdInPeriod: number;
  dueToday: number;
  urgentToday: number;
  overdue: number;
  oldestOverdueDays: number;
  outstanding: number;
  outstandingAssignments: number;
  outstandingByCurrency: Array<{
    currency: CurrencyCode;
    amount: number;
    assignments: number;
  }>;
  statuses: Array<{ status: DashboardAssignmentStatus; count: number; percentage: number }>;
}

export interface AttentionItem {
  assignmentId: string;
  title: string;
  clientName: string;
  deadline: string | null;
  issue: "overdue" | "unassigned" | "no_files" | "urgent" | "submission";
  issueLabel: string;
  action: "open" | "assign" | "review";
}

export interface DeadlineItem {
  assignmentId: string;
  title: string;
  clientName: string;
  writerName: string | null;
  deadline: string | null;
  status: string;
  priority: string;
}

export interface RecentOverdueDashboard {
  total: number;
  items: DeadlineItem[];
}

export interface PaymentDashboard {
  totalValue: number;
  collectedInPeriod: number;
  collectedTotal: number;
  outstanding: number;
  collectionRate: number;
  items: Array<{
    assignmentId: string;
    title: string;
    clientName: string;
    status: string;
    deadline: string | null;
    price: number;
    currency: CurrencyCode;
    paidAmount: number;
    outstanding: number;
  }>;
}

export interface OutstandingPaymentItem {
  assignmentId: string;
  title: string;
  clientId: string;
  clientName: string;
  status: string;
  deadline: string | null;
  price: number;
  currency: CurrencyCode;
  paidAmount: number;
  outstanding: number;
  paymentStatus: "unpaid" | "partial";
}

export interface OutstandingPaymentsDashboard {
  items: OutstandingPaymentItem[];
  clients: Array<{ id: string; name: string }>;
  currencyTotals: Array<{
    currency: CurrencyCode;
    amount: number;
    assignments: number;
  }>;
}

export interface ActivityItem {
  id: string;
  assignmentId: string;
  assignmentTitle: string;
  description: string;
  group: ActivityGroup;
  actorType: string | null;
  actorName: string | null;
  createdAt: string;
}

export interface WriterWorkloadItem {
  writerId: string;
  writerCode: string;
  writerName: string;
  activeAssignments: number;
  dueThisWeek: number;
  overdue: number;
  workload: "available" | "moderate" | "busy" | "overloaded";
}

export interface DashboardFilterOptions {
  clients: Array<{ id: string; name: string }>;
  writers: Array<{ id: string; name: string; writerCode: string }>;
}
