import { supabase } from "@/lib/supabase.server";
import { DEFAULT_CURRENCY, type CurrencyCode } from "@/lib/format";
import { getOperationalRanges, getReportingRange } from "./admin-dashboard-date-ranges";
import type {
  ActivityGroup,
  ActivityItem,
  AttentionItem,
  DashboardFilterOptions,
  DashboardOverview,
  DashboardAssignmentStatus,
  DeadlineItem,
  OutstandingPaymentsDashboard,
  PaymentDashboard,
  RecentOverdueDashboard,
  WriterWorkloadItem,
} from "./admin-dashboard.types";

export type GlobalSearchResults = {
  assignments: Array<{ id: string; title: string; status: string; clientName: string }>;
  clients: Array<{ id: string; name: string; phone: string }>;
  writers: Array<{ id: string; name: string; writerCode: string }>;
};

export async function findGlobalSearchResults(query: string): Promise<GlobalSearchResults> {
  const pattern = `%${query}%`;

  const [assignmentsResult, clientsResult, writersByNameResult, writersByCodeResult] =
    await Promise.all([
      supabase
        .from("assignments")
        .select("id, title, status, clients(name)")
        .ilike("title", pattern)
        .order("created_at", { ascending: false })
        .limit(5),
      supabase
        .from("clients")
        .select("id, name, phone")
        .or(`name.ilike.${pattern},phone.ilike.${pattern},email.ilike.${pattern}`)
        .limit(5),
      supabase.from("writers").select("id, name, writer_code").ilike("name", pattern).limit(5),
      supabase
        .from("writers")
        .select("id, name, writer_code")
        .ilike("writer_code", pattern)
        .limit(5),
    ]);

  if (assignmentsResult.error) throw assignmentsResult.error;
  if (clientsResult.error) throw clientsResult.error;
  if (writersByNameResult.error) throw writersByNameResult.error;
  if (writersByCodeResult.error) throw writersByCodeResult.error;

  const writerMap = new Map(
    [...(writersByNameResult.data ?? []), ...(writersByCodeResult.data ?? [])].map((w) => [
      w.id,
      w,
    ]),
  );

  return {
    assignments: (assignmentsResult.data ?? []).map((a) => ({
      id: a.id,
      title: a.title,
      status: a.status,
      clientName: (a.clients as unknown as { name: string } | null)?.name ?? "Unknown client",
    })),
    clients: (clientsResult.data ?? []).map((c) => ({ id: c.id, name: c.name, phone: c.phone })),
    writers: [...writerMap.values()]
      .slice(0, 5)
      .map((w) => ({ id: w.id, name: w.name, writerCode: w.writer_code })),
  };
}

// Assignments that have left or paused the active work pipeline. Operational
// widgets (active count, due-today/overdue,
// needs-attention, workload) should only surface assignments still
// being actively worked, so they exclude this set.
const OUT_OF_PIPELINE_STATUSES = new Set(["to_be_continued", "completed", "cancelled"]);
const STATUS_ORDER = [
  "pending",
  "in_progress",
  "draft_ready",
  "revision",
  "to_be_continued",
  "completed",
  "cancelled",
] satisfies readonly DashboardAssignmentStatus[];
const PRIORITY_SCORE: Record<string, number> = { urgent: 4, high: 3, normal: 2, low: 1 };

type AssignmentRecord = {
  id: string;
  client_id: string;
  title: string;
  price: number | null;
  currency?: CurrencyCode;
  deadline: string | null;
  status: string;
  priority: string;
  assigned_writer_id: string | null;
  created_at: string;
  updated_at: string;
};

async function clientNames(ids: string[]) {
  if (!ids.length) return new Map<string, string>();
  const { data, error } = await supabase
    .from("clients")
    .select("id, name")
    .in("id", [...new Set(ids)]);
  if (error) throw error;
  return new Map((data ?? []).map((client) => [client.id, client.name]));
}

async function writerNames(ids: string[]) {
  if (!ids.length) return new Map<string, { name: string; writer_code: string }>();
  const { data, error } = await supabase
    .from("writers")
    .select("id, name, writer_code")
    .in("id", [...new Set(ids)]);
  if (error) throw error;
  return new Map((data ?? []).map((writer) => [writer.id, writer]));
}

async function paymentMaps(assignmentIds: string[], period?: { start: string; end: string }) {
  if (!assignmentIds.length) {
    return { total: new Map<string, number>(), period: new Map<string, number>() };
  }
  const { data, error } = await supabase
    .from("payments")
    .select("assignment_id, amount, created_at")
    .in("assignment_id", assignmentIds);
  if (error) throw error;
  const total = new Map<string, number>();
  const inPeriod = new Map<string, number>();
  for (const payment of data ?? []) {
    const amount = Number(payment.amount);
    total.set(payment.assignment_id, (total.get(payment.assignment_id) ?? 0) + amount);
    if (period && payment.created_at >= period.start && payment.created_at < period.end) {
      inPeriod.set(payment.assignment_id, (inPeriod.get(payment.assignment_id) ?? 0) + amount);
    }
  }
  return { total, period: inPeriod };
}

export async function findDashboardOverview(input: {
  period: "today" | "this_week" | "this_month" | "last_30_days" | "this_year" | "custom";
  periodFrom: string | null;
  periodTo: string | null;
  timezoneOffsetMinutes: number;
}): Promise<DashboardOverview> {
  const reporting = getReportingRange(
    input.period,
    input.periodFrom,
    input.periodTo,
    input.timezoneOffsetMinutes,
  );
  const ranges = getOperationalRanges(input.timezoneOffsetMinutes);
  const { data, error } = await supabase
    .from("assignments")
    .select("id, status, priority, deadline, price, currency, created_at");
  if (error) throw error;
  const assignments = data ?? [];
  const active = assignments.filter(
    (assignment) => !OUT_OF_PIPELINE_STATUSES.has(assignment.status),
  );
  const dueTodayRows = active.filter(
    (assignment) =>
      assignment.deadline &&
      assignment.deadline >= ranges.today.start &&
      assignment.deadline < ranges.today.end,
  );
  const overdueRows = active.filter(
    (assignment) => assignment.deadline && assignment.deadline < ranges.today.start,
  );
  const periodAssignments = assignments.filter(
    (assignment) =>
      assignment.created_at >= reporting.start && assignment.created_at < reporting.end,
  );
  const statusCounts = new Map<string, number>();
  for (const assignment of periodAssignments) {
    statusCounts.set(assignment.status, (statusCounts.get(assignment.status) ?? 0) + 1);
  }
  const payments = await paymentMaps(assignments.map((assignment) => assignment.id));
  let outstanding = 0;
  let outstandingAssignments = 0;
  const outstandingByCurrency = new Map<CurrencyCode, { amount: number; assignments: number }>();
  for (const assignment of assignments) {
    if (assignment.price == null || assignment.status === "cancelled") continue;
    const remaining = Math.max(
      Number(assignment.price) - (payments.total.get(assignment.id) ?? 0),
      0,
    );
    outstanding += remaining;
    if (remaining > 0) {
      outstandingAssignments += 1;
      const currency = assignment.currency ?? DEFAULT_CURRENCY;
      const total = outstandingByCurrency.get(currency) ?? { amount: 0, assignments: 0 };
      total.amount += remaining;
      total.assignments += 1;
      outstandingByCurrency.set(currency, total);
    }
  }
  const oldestOverdueDays = overdueRows.length
    ? Math.max(
        ...overdueRows.map((assignment) =>
          Math.max(
            1,
            Math.floor(
              (new Date(ranges.today.start).getTime() - new Date(assignment.deadline!).getTime()) /
                86_400_000,
            ),
          ),
        ),
      )
    : 0;

  return {
    active: active.length,
    createdInPeriod: periodAssignments.filter(
      (assignment) => !OUT_OF_PIPELINE_STATUSES.has(assignment.status),
    ).length,
    dueToday: dueTodayRows.length,
    urgentToday: dueTodayRows.filter((assignment) => assignment.priority === "urgent").length,
    overdue: overdueRows.length,
    oldestOverdueDays,
    outstanding,
    outstandingAssignments,
    outstandingByCurrency: [...outstandingByCurrency.entries()]
      .map(([currency, total]) => ({ currency, ...total }))
      .sort((a, b) => a.currency.localeCompare(b.currency)),
    statuses: STATUS_ORDER.map((status) => {
      const count = statusCounts.get(status) ?? 0;
      return {
        status,
        count,
        percentage: periodAssignments.length
          ? Math.round((count / periodAssignments.length) * 100)
          : 0,
      };
    }),
  };
}

export async function findOutstandingPayments(): Promise<OutstandingPaymentsDashboard> {
  const { data, error } = await supabase
    .from("assignments")
    .select("id, client_id, title, price, currency, deadline, status")
    .neq("status", "cancelled");
  if (error) throw error;

  const assignments = data ?? [];
  const [clientsResult, payments] = await Promise.all([
    supabase.from("clients").select("id, name").order("name"),
    paymentMaps(assignments.map((assignment) => assignment.id)),
  ]);
  if (clientsResult.error) throw clientsResult.error;
  const clients = new Map((clientsResult.data ?? []).map((client) => [client.id, client.name]));

  const items = assignments
    .flatMap((assignment) => {
      if (assignment.price == null) return [];
      const price = Number(assignment.price);
      const paidAmount = payments.total.get(assignment.id) ?? 0;
      const outstanding = Math.max(price - paidAmount, 0);
      if (outstanding <= 0) return [];

      return [
        {
          assignmentId: assignment.id,
          title: assignment.title,
          clientId: assignment.client_id,
          clientName: clients.get(assignment.client_id) ?? "Unknown client",
          status: assignment.status,
          deadline: assignment.deadline,
          price,
          currency: assignment.currency ?? DEFAULT_CURRENCY,
          paidAmount,
          outstanding,
          paymentStatus: paidAmount > 0 ? ("partial" as const) : ("unpaid" as const),
        },
      ];
    })
    .sort(
      (a, b) =>
        a.currency.localeCompare(b.currency) ||
        b.outstanding - a.outstanding ||
        a.title.localeCompare(b.title),
    );

  const totals = new Map<CurrencyCode, { amount: number; assignments: number }>();
  for (const item of items) {
    const total = totals.get(item.currency) ?? { amount: 0, assignments: 0 };
    total.amount += item.outstanding;
    total.assignments += 1;
    totals.set(item.currency, total);
  }

  return {
    items,
    clients: clientsResult.data ?? [],
    currencyTotals: [...totals.entries()]
      .map(([currency, total]) => ({ currency, ...total }))
      .sort((a, b) => a.currency.localeCompare(b.currency)),
  };
}

export async function findNeedsAttention(input: {
  timezoneOffsetMinutes: number;
}): Promise<AttentionItem[]> {
  const ranges = getOperationalRanges(input.timezoneOffsetMinutes);
  const { data, error } = await supabase
    .from("assignments")
    .select(
      "id, client_id, title, deadline, status, priority, assigned_writer_id, created_at, updated_at",
    )
    .neq("status", "completed")
    .neq("status", "cancelled")
    .neq("status", "to_be_continued")
    .limit(200);
  if (error) throw error;
  const assignments = data ?? [];
  const ids = assignments.map((assignment) => assignment.id);
  const [clients, filesResult] = await Promise.all([
    clientNames(assignments.map((assignment) => assignment.client_id)),
    ids.length
      ? supabase
          .from("files")
          .select("assignment_id, uploader_type, created_at")
          .in("assignment_id", ids)
          .order("created_at", { ascending: false })
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (filesResult.error) throw filesResult.error;
  const files = new Map<string, Array<{ uploader_type: string; created_at: string }>>();
  for (const file of filesResult.data ?? []) {
    const list = files.get(file.assignment_id) ?? [];
    list.push(file);
    files.set(file.assignment_id, list);
  }

  const ranked = assignments.map((assignment) => {
    const assignmentFiles = files.get(assignment.id) ?? [];
    let issue: AttentionItem["issue"] = "urgent";
    let issueLabel = "Urgent priority";
    let action: AttentionItem["action"] = "open";
    let rank = 4;
    if (assignment.deadline && assignment.deadline < ranges.today.start) {
      const days = Math.max(
        1,
        Math.floor(
          (new Date(ranges.today.start).getTime() - new Date(assignment.deadline).getTime()) /
            86_400_000,
        ),
      );
      issue = "overdue";
      issueLabel = `Overdue by ${days} day${days === 1 ? "" : "s"}`;
      rank = 0;
    } else if (!assignment.assigned_writer_id) {
      issue = "unassigned";
      issueLabel = "No writer assigned";
      action = "assign";
      rank = 1;
    } else if (assignmentFiles.length === 0) {
      issue = "no_files";
      issueLabel = "No files uploaded";
      rank = 2;
    } else if (
      assignmentFiles.some(
        (file) =>
          file.uploader_type === "writer" &&
          new Date(file.created_at).getTime() >= Date.now() - 7 * 86_400_000,
      )
    ) {
      issue = "submission";
      issueLabel = "New writer submission";
      action = "review";
      rank = 3;
    }
    return {
      rank,
      item: {
        assignmentId: assignment.id,
        title: assignment.title,
        clientName: clients.get(assignment.client_id) ?? "Unknown client",
        deadline: assignment.deadline,
        issue,
        issueLabel,
        action,
      } satisfies AttentionItem,
    };
  });

  return ranked
    .filter(
      ({ item }) =>
        item.issue !== "urgent" ||
        assignments.find((a) => a.id === item.assignmentId)?.priority === "urgent",
    )
    .sort(
      (a, b) =>
        a.rank - b.rank || (a.item.deadline ?? "9999").localeCompare(b.item.deadline ?? "9999"),
    )
    .slice(0, 5)
    .map(({ item }) => item);
}

export async function findDashboardDeadlines(input: {
  deadlineScope: string;
  deadlinePriority: string | null;
  deadlineWriterId: string | null;
  deadlineClientId: string | null;
  deadlineStatus: string | null;
  deadlineSort: string;
  timezoneOffsetMinutes: number;
}): Promise<DeadlineItem[]> {
  const ranges = getOperationalRanges(input.timezoneOffsetMinutes);
  let query = supabase
    .from("assignments")
    .select(
      "id, client_id, title, deadline, status, priority, assigned_writer_id, created_at, updated_at",
    );
  if (input.deadlineStatus) query = query.eq("status", input.deadlineStatus);
  else
    query = query
      .neq("status", "completed")
      .neq("status", "cancelled")
      .neq("status", "to_be_continued");
  if (input.deadlinePriority) query = query.eq("priority", input.deadlinePriority);
  if (input.deadlineClientId) query = query.eq("client_id", input.deadlineClientId);
  if (input.deadlineWriterId === "unassigned") query = query.is("assigned_writer_id", null);
  else if (input.deadlineWriterId) query = query.eq("assigned_writer_id", input.deadlineWriterId);

  const rangeByScope: Record<string, { start?: string; end?: string; null?: boolean }> = {
    upcoming: { start: ranges.today.start },
    overdue: { end: ranges.today.start },
    today: ranges.today,
    tomorrow: ranges.tomorrow,
    this_week: ranges.thisWeek,
    next_week: ranges.nextWeek,
    this_month: ranges.thisMonth,
    no_deadline: { null: true },
  };
  const range = rangeByScope[input.deadlineScope] ?? rangeByScope.upcoming;
  if (range.null) query = query.is("deadline", null);
  if (range.start) query = query.gte("deadline", range.start);
  if (range.end) query = query.lt("deadline", range.end);
  const { data, error } = await query.limit(100);
  if (error) throw error;
  const assignments = (data ?? []) as AssignmentRecord[];
  const [clients, writers] = await Promise.all([
    clientNames(assignments.map((assignment) => assignment.client_id)),
    writerNames(
      assignments
        .map((assignment) => assignment.assigned_writer_id)
        .filter((id): id is string => Boolean(id)),
    ),
  ]);
  assignments.sort((a, b) => {
    if (input.deadlineSort === "latest") return (b.deadline ?? "").localeCompare(a.deadline ?? "");
    if (input.deadlineSort === "priority")
      return (PRIORITY_SCORE[b.priority] ?? 0) - (PRIORITY_SCORE[a.priority] ?? 0);
    if (input.deadlineSort === "updated") return b.updated_at.localeCompare(a.updated_at);
    return (a.deadline ?? "9999").localeCompare(b.deadline ?? "9999");
  });
  return assignments.map((assignment) => ({
    assignmentId: assignment.id,
    title: assignment.title,
    clientName: clients.get(assignment.client_id) ?? "Unknown client",
    writerName: assignment.assigned_writer_id
      ? (writers.get(assignment.assigned_writer_id)?.name ?? null)
      : null,
    deadline: assignment.deadline,
    status: assignment.status,
    priority: assignment.priority,
  }));
}

export async function findRecentOverdueAssignments(input: {
  timezoneOffsetMinutes: number;
}): Promise<RecentOverdueDashboard> {
  const ranges = getOperationalRanges(input.timezoneOffsetMinutes);
  const { data, count, error } = await supabase
    .from("assignments")
    .select(
      "id, client_id, title, deadline, status, priority, assigned_writer_id, created_at, updated_at",
      { count: "exact" },
    )
    .lt("deadline", ranges.today.start)
    .neq("status", "to_be_continued")
    .order("deadline", { ascending: false });
  if (error) throw error;

  const assignments = (data ?? []) as AssignmentRecord[];
  const [clients, writers] = await Promise.all([
    clientNames(assignments.map((assignment) => assignment.client_id)),
    writerNames(
      assignments
        .map((assignment) => assignment.assigned_writer_id)
        .filter((id): id is string => Boolean(id)),
    ),
  ]);

  return {
    total: count ?? 0,
    items: assignments.map((assignment) => ({
      assignmentId: assignment.id,
      title: assignment.title,
      clientName: clients.get(assignment.client_id) ?? "Unknown client",
      writerName: assignment.assigned_writer_id
        ? (writers.get(assignment.assigned_writer_id)?.name ?? null)
        : null,
      deadline: assignment.deadline,
      status: assignment.status,
      priority: assignment.priority,
    })),
  };
}

export async function findToBeContinuedAssignments(): Promise<DeadlineItem[]> {
  const chunkSize = 1_000;
  const assignments: AssignmentRecord[] = [];

  for (let from = 0; ; from += chunkSize) {
    const { data, error } = await supabase
      .from("assignments")
      .select(
        "id, client_id, title, deadline, status, priority, assigned_writer_id, created_at, updated_at",
      )
      .eq("status", "to_be_continued")
      .order("updated_at", { ascending: false })
      .range(from, from + chunkSize - 1);
    if (error) throw error;

    const page = (data ?? []) as AssignmentRecord[];
    assignments.push(...page);
    if (page.length < chunkSize) break;
  }

  const [clients, writers] = await Promise.all([
    clientNames(assignments.map((assignment) => assignment.client_id)),
    writerNames(
      assignments
        .map((assignment) => assignment.assigned_writer_id)
        .filter((id): id is string => Boolean(id)),
    ),
  ]);

  return assignments.map((assignment) => ({
    assignmentId: assignment.id,
    title: assignment.title,
    clientName: clients.get(assignment.client_id) ?? "Unknown client",
    writerName: assignment.assigned_writer_id
      ? (writers.get(assignment.assigned_writer_id)?.name ?? null)
      : null,
    deadline: assignment.deadline,
    status: assignment.status,
    priority: assignment.priority,
  }));
}

function computedPaymentStatus(price: number | null, paid: number) {
  if (price == null) return "no_price";
  if (paid === 0 && price > 0) return "unpaid";
  if (paid < price) return "partial";
  if (paid > price) return "overpaid";
  return "paid";
}

export async function findDashboardPayments(input: {
  period: "today" | "this_week" | "this_month" | "last_30_days" | "this_year" | "custom";
  periodFrom: string | null;
  periodTo: string | null;
  paymentStatus: string;
  paymentClientId: string | null;
  paymentFrom: string | null;
  paymentTo: string | null;
  paymentMin: number | null;
  paymentMax: number | null;
  paymentSort: string;
  paymentAssignmentStatus: string | null;
  timezoneOffsetMinutes: number;
}): Promise<PaymentDashboard> {
  const reporting = getReportingRange(
    input.period,
    input.periodFrom,
    input.periodTo,
    input.timezoneOffsetMinutes,
  );
  let query = supabase
    .from("assignments")
    .select(
      "id, client_id, title, price, currency, deadline, status, priority, assigned_writer_id, created_at, updated_at",
    )
    .neq("status", "cancelled");
  if (input.paymentClientId) query = query.eq("client_id", input.paymentClientId);
  if (input.paymentAssignmentStatus) query = query.eq("status", input.paymentAssignmentStatus);
  if (input.paymentFrom) {
    const fromRange = getReportingRange(
      "custom",
      input.paymentFrom,
      input.paymentFrom,
      input.timezoneOffsetMinutes,
    );
    query = query.gte("deadline", fromRange.start);
  }
  if (input.paymentTo) {
    const toRange = getReportingRange(
      "custom",
      input.paymentTo,
      input.paymentTo,
      input.timezoneOffsetMinutes,
    );
    query = query.lt("deadline", toRange.end);
  }
  const { data, error } = await query;
  if (error) throw error;
  const assignments = (data ?? []) as AssignmentRecord[];
  const [clients, payments] = await Promise.all([
    clientNames(assignments.map((assignment) => assignment.client_id)),
    paymentMaps(
      assignments.map((assignment) => assignment.id),
      reporting,
    ),
  ]);
  const allRows = assignments.map((assignment) => {
    const price = assignment.price == null ? null : Number(assignment.price);
    const paidAmount = payments.total.get(assignment.id) ?? 0;
    return {
      assignmentId: assignment.id,
      title: assignment.title,
      clientName: clients.get(assignment.client_id) ?? "Unknown client",
      status: assignment.status,
      deadline: assignment.deadline,
      price,
      currency: assignment.currency ?? DEFAULT_CURRENCY,
      paidAmount,
      outstanding: price == null ? 0 : Math.max(price - paidAmount, 0),
      paymentStatus: computedPaymentStatus(price, paidAmount),
    };
  });
  const filtered = allRows.filter((row) => {
    if (input.paymentStatus !== "all" && row.paymentStatus !== input.paymentStatus) return false;
    if (input.paymentMin != null && row.outstanding < input.paymentMin) return false;
    if (input.paymentMax != null && row.outstanding > input.paymentMax) return false;
    return true;
  });
  filtered.sort((a, b) => {
    if (input.paymentSort === "lowest") return a.outstanding - b.outstanding;
    if (input.paymentSort === "nearest")
      return (a.deadline ?? "9999").localeCompare(b.deadline ?? "9999");
    if (input.paymentSort === "latest") return (b.deadline ?? "").localeCompare(a.deadline ?? "");
    return b.outstanding - a.outstanding;
  });
  const totalValue = filtered.reduce((sum, row) => sum + (row.price ?? 0), 0);
  const collectedTotal = filtered.reduce((sum, row) => sum + row.paidAmount, 0);
  const outstanding = filtered.reduce((sum, row) => sum + row.outstanding, 0);
  const includedIds = new Set(filtered.map((row) => row.assignmentId));
  const collectedInPeriod = [...payments.period.entries()].reduce(
    (sum, [id, amount]) => sum + (includedIds.has(id) ? amount : 0),
    0,
  );
  return {
    totalValue,
    collectedInPeriod,
    collectedTotal,
    outstanding,
    collectionRate: totalValue ? Math.min(Math.round((collectedTotal / totalValue) * 100), 100) : 0,
    items: filtered
      .filter((row) => row.price != null && row.outstanding > 0)
      .slice(0, 5)
      .map(({ paymentStatus: _paymentStatus, ...row }) => ({ ...row, price: row.price! })),
  };
}

function activityGroup(eventType: string): ActivityGroup {
  if (eventType === "message") return "message";
  if (eventType === "payment_recorded") return "payment";
  if (eventType.includes("file") || eventType === "writer_submission") return "file";
  if (eventType.includes("writer")) return "writer";
  return "status";
}

export async function findDashboardActivity(input: {
  period: "today" | "this_week" | "this_month" | "last_30_days" | "this_year" | "custom";
  periodFrom: string | null;
  periodTo: string | null;
  activityTypes: string;
  activityActor: string;
  activityFrom: string | null;
  activityTo: string | null;
  activitySearch: string;
  activityClientId: string | null;
  activitySort: string;
  timezoneOffsetMinutes: number;
}): Promise<ActivityItem[]> {
  const range = getReportingRange(
    input.activityFrom || input.activityTo ? "custom" : input.period,
    input.activityFrom ?? input.periodFrom,
    input.activityTo ?? input.periodTo,
    input.timezoneOffsetMinutes,
  );
  let query = supabase
    .from("timeline_events")
    .select("id, assignment_id, event_type, description, actor_type, actor_name, created_at")
    .gte("created_at", range.start)
    .lt("created_at", range.end)
    .order("created_at", { ascending: input.activitySort === "oldest" })
    .limit(200);
  if (input.activityActor !== "all") query = query.eq("actor_type", input.activityActor);
  const { data, error } = await query;
  if (error) throw error;
  const events = data ?? [];
  const assignmentIds = [...new Set(events.map((event) => event.assignment_id))];
  const { data: assignments, error: assignmentError } = assignmentIds.length
    ? await supabase.from("assignments").select("id, title, client_id").in("id", assignmentIds)
    : { data: [], error: null };
  if (assignmentError) throw assignmentError;
  const assignmentMap = new Map(
    (assignments ?? []).map((assignment) => [assignment.id, assignment]),
  );
  const selectedGroups = new Set(input.activityTypes.split(",").filter(Boolean));
  const search = input.activitySearch.trim().toLowerCase();
  return events
    .filter((event) => selectedGroups.has(activityGroup(event.event_type)))
    .filter((event) => {
      const assignment = assignmentMap.get(event.assignment_id);
      if (input.activityClientId && assignment?.client_id !== input.activityClientId) return false;
      if (search && !assignment?.title.toLowerCase().includes(search)) return false;
      return true;
    })
    .slice(0, 6)
    .map((event) => ({
      id: event.id,
      assignmentId: event.assignment_id,
      assignmentTitle: assignmentMap.get(event.assignment_id)?.title ?? "Assignment",
      description: event.description,
      group: activityGroup(event.event_type),
      actorType: event.actor_type,
      actorName: event.actor_name,
      createdAt: event.created_at,
    }));
}

function workloadLevel(active: number): WriterWorkloadItem["workload"] {
  if (active <= 2) return "available";
  if (active <= 4) return "moderate";
  if (active <= 6) return "busy";
  return "overloaded";
}

export async function findDashboardWorkload(input: {
  workloadWriterId: string | null;
  workloadStatus: string;
  workloadDueThisWeek: boolean;
  workloadMinActive: number;
  workloadMaxActive: number | null;
  workloadSort: string;
  timezoneOffsetMinutes: number;
}): Promise<WriterWorkloadItem[]> {
  const ranges = getOperationalRanges(input.timezoneOffsetMinutes);
  let writerQuery = supabase.from("writers").select("id, writer_code, name").eq("status", "active");
  if (input.workloadWriterId) writerQuery = writerQuery.eq("id", input.workloadWriterId);
  const [writersResult, assignmentsResult] = await Promise.all([
    writerQuery,
    supabase
      .from("assignments")
      .select("assigned_writer_id, deadline, status")
      .not("assigned_writer_id", "is", null)
      .neq("status", "completed")
      .neq("status", "cancelled")
      .neq("status", "to_be_continued"),
  ]);
  if (writersResult.error) throw writersResult.error;
  if (assignmentsResult.error) throw assignmentsResult.error;
  const assignments = assignmentsResult.data ?? [];
  const rows: WriterWorkloadItem[] = (writersResult.data ?? []).map((writer) => {
    const assigned = assignments.filter(
      (assignment) => assignment.assigned_writer_id === writer.id,
    );
    const dueThisWeek = assigned.filter(
      (assignment) =>
        assignment.deadline &&
        assignment.deadline >= ranges.thisWeek.start &&
        assignment.deadline < ranges.thisWeek.end,
    ).length;
    const overdue = assigned.filter(
      (assignment) => assignment.deadline && assignment.deadline < ranges.today.start,
    ).length;
    return {
      writerId: writer.id,
      writerCode: writer.writer_code,
      writerName: writer.name,
      activeAssignments: assigned.length,
      dueThisWeek,
      overdue,
      workload: workloadLevel(assigned.length),
    };
  });
  const filtered = rows.filter((row) => {
    if (row.activeAssignments < input.workloadMinActive) return false;
    if (input.workloadMaxActive != null && row.activeAssignments > input.workloadMaxActive)
      return false;
    if (input.workloadDueThisWeek && row.dueThisWeek === 0) return false;
    if (input.workloadStatus === "overdue" && row.overdue === 0) return false;
    if (
      input.workloadStatus !== "all" &&
      input.workloadStatus !== "overdue" &&
      row.workload !== input.workloadStatus
    )
      return false;
    return true;
  });
  filtered.sort((a, b) => {
    if (input.workloadSort === "least_active") return a.activeAssignments - b.activeAssignments;
    if (input.workloadSort === "due_soon") return b.dueThisWeek - a.dueThisWeek;
    if (input.workloadSort === "overdue") return b.overdue - a.overdue;
    if (input.workloadSort === "name") return a.writerName.localeCompare(b.writerName);
    return b.activeAssignments - a.activeAssignments;
  });
  return filtered.slice(0, 8);
}

export async function findDashboardFilterOptions(): Promise<DashboardFilterOptions> {
  const [clients, writers] = await Promise.all([
    supabase.from("clients").select("id, name").order("name"),
    supabase.from("writers").select("id, name, writer_code").eq("status", "active").order("name"),
  ]);
  if (clients.error) throw clients.error;
  if (writers.error) throw writers.error;
  return {
    clients: clients.data ?? [],
    writers: (writers.data ?? []).map((writer) => ({
      id: writer.id,
      name: writer.name,
      writerCode: writer.writer_code,
    })),
  };
}
