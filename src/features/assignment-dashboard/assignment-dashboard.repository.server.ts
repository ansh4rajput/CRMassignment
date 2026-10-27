import { supabase } from "@/lib/supabase.server";
import { getDeadlineRange, getMonthRange, getPresetRange } from "./assignment-date-ranges";
import type {
  AssignmentDashboardFilters,
  AssignmentDashboardResult,
  AssignmentDashboardRow,
  AssignmentDashboardSummary,
  AssignmentFilterOptions,
} from "./assignment-dashboard.types";

type RequestFilters = AssignmentDashboardFilters & {
  timezoneOffsetMinutes: number;
};
type DashboardFile = {
  id: string;
  assignment_id: string;
  file_name: string;
  file_size: number;
  mime_type: string | null;
  created_at: string;
};

async function findSearchAssignmentIds(search: string): Promise<string[] | null> {
  const value = search.trim();
  if (!value) return null;
  const pattern = `%${value}%`;

  const [titles, clients, writerNames, writerCodes, files] = await Promise.all([
    supabase.from("assignments").select("id").ilike("title", pattern),
    supabase.from("clients").select("id").ilike("name", pattern),
    supabase.from("writers").select("id").ilike("name", pattern),
    supabase.from("writers").select("id").ilike("writer_code", pattern),
    supabase.from("files").select("assignment_id").ilike("file_name", pattern),
  ]);

  for (const result of [titles, clients, writerNames, writerCodes, files]) {
    if (result.error) throw result.error;
  }

  const clientIds = (clients.data ?? []).map((item) => item.id);
  const writerIds = [
    ...new Set([...(writerNames.data ?? []), ...(writerCodes.data ?? [])].map((item) => item.id)),
  ];

  const [clientAssignments, writerAssignments] = await Promise.all([
    clientIds.length
      ? supabase.from("assignments").select("id").in("client_id", clientIds)
      : Promise.resolve({ data: [], error: null }),
    writerIds.length
      ? supabase.from("assignments").select("id").in("assigned_writer_id", writerIds)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (clientAssignments.error) throw clientAssignments.error;
  if (writerAssignments.error) throw writerAssignments.error;

  return [
    ...(titles.data ?? []).map((item) => item.id),
    ...(clientAssignments.data ?? []).map((item) => item.id),
    ...(writerAssignments.data ?? []).map((item) => item.id),
    ...(files.data ?? []).map((item) => item.assignment_id),
  ].filter((id, index, values) => values.indexOf(id) === index);
}

async function getSummary(offsetMinutes: number): Promise<AssignmentDashboardSummary> {
  const ranges = {
    overdue: getPresetRange("overdue", offsetMinutes),
    today: getPresetRange("today", offsetMinutes),
    tomorrow: getPresetRange("tomorrow", offsetMinutes),
    week: getPresetRange("this_week", offsetMinutes),
  };

  function scopedBase() {
    return supabase
      .from("assignments")
      .select("id", { count: "exact", head: true })
      .neq("status", "completed")
      .neq("status", "cancelled")
      .neq("status", "to_be_continued");
  }

  async function countRange(range: { start?: string; end?: string }) {
    let query = scopedBase();
    if (range.start) query = query.gte("deadline", range.start);
    if (range.end) query = query.lt("deadline", range.end);
    const { count, error } = await query;
    if (error) throw error;
    return count ?? 0;
  }

  const [totalResult, overdue, dueToday, dueTomorrow, dueThisWeek] = await Promise.all([
    scopedBase(),
    countRange(ranges.overdue),
    countRange(ranges.today),
    countRange(ranges.tomorrow),
    countRange(ranges.week),
  ]);
  if (totalResult.error) throw totalResult.error;
  return { total: totalResult.count ?? 0, overdue, dueToday, dueTomorrow, dueThisWeek };
}

export async function findDueTodayStats(offsetMinutes: number): Promise<{ unassigned: number }> {
  const range = getPresetRange("today", offsetMinutes);
  let query = supabase
    .from("assignments")
    .select("id", { count: "exact", head: true })
    .neq("status", "completed")
    .neq("status", "cancelled")
    .neq("status", "to_be_continued")
    .is("assigned_writer_id", null);
  if (range.start) query = query.gte("deadline", range.start);
  if (range.end) query = query.lt("deadline", range.end);
  const { count, error } = await query;
  if (error) throw error;
  return { unassigned: count ?? 0 };
}

export async function findOverdueStats(
  offsetMinutes: number,
): Promise<{ urgent: number; outstanding: number }> {
  const range = getPresetRange("overdue", offsetMinutes);
  let query = supabase
    .from("assignments")
    .select("id, price, priority")
    .neq("status", "completed")
    .neq("status", "cancelled")
    .neq("status", "to_be_continued")
    .not("deadline", "is", null)
    .limit(2000);
  if (range.end) query = query.lt("deadline", range.end);
  const { data, error } = await query;
  if (error) throw error;
  const rows = data ?? [];

  const urgent = rows.filter((row) => row.priority === "urgent").length;

  const assignmentIds = rows.map((row) => row.id);
  const { data: payments, error: paymentsError } = assignmentIds.length
    ? await supabase
        .from("payments")
        .select("assignment_id, amount")
        .in("assignment_id", assignmentIds)
    : { data: [], error: null };
  if (paymentsError) throw paymentsError;
  const paidMap = new Map<string, number>();
  for (const payment of payments ?? []) {
    paidMap.set(
      payment.assignment_id,
      (paidMap.get(payment.assignment_id) ?? 0) + Number(payment.amount),
    );
  }
  const outstanding = rows.reduce((sum, row) => {
    if (row.price == null) return sum;
    const paid = paidMap.get(row.id) ?? 0;
    return sum + Math.max(Number(row.price) - paid, 0);
  }, 0);

  return { urgent, outstanding };
}

const EXPORT_CHUNK_SIZE = 1000;
const EXPORT_MAX_ROWS = 10_000;

export async function findAllAssignmentsForExport(): Promise<AssignmentDashboardRow[]> {
  const assignments: Array<Record<string, unknown>> = [];
  for (let from = 0; from < EXPORT_MAX_ROWS; from += EXPORT_CHUNK_SIZE) {
    const { data, error } = await supabase
      .from("assignments")
      .select("*")
      .order("created_at", { ascending: false })
      .range(from, from + EXPORT_CHUNK_SIZE - 1);
    if (error) throw error;
    assignments.push(...(data ?? []));
    if (!data || data.length < EXPORT_CHUNK_SIZE) break;
  }

  const assignmentIds = assignments.map((item) => item.id as string);
  const clientIds = [...new Set(assignments.map((item) => item.client_id as string))];
  const writerIds = [
    ...new Set(
      assignments
        .map((item) => item.assigned_writer_id as string | null)
        .filter((id): id is string => Boolean(id)),
    ),
  ];

  const [clientsResult, writersResult, filesResult, paymentsResult, verifiedWordsResult] =
    await Promise.all([
      clientIds.length
        ? supabase.from("clients").select("id, name").in("id", clientIds)
        : Promise.resolve({ data: [], error: null }),
      writerIds.length
        ? supabase.from("writers").select("id, name, writer_code").in("id", writerIds)
        : Promise.resolve({ data: [], error: null }),
      assignmentIds.length
        ? supabase
            .from("files")
            .select("id, assignment_id, file_name, file_size, mime_type, created_at")
            .in("assignment_id", assignmentIds)
            .order("created_at", { ascending: false })
        : Promise.resolve({ data: [], error: null }),
      assignmentIds.length
        ? supabase
            .from("payments")
            .select("assignment_id, amount")
            .in("assignment_id", assignmentIds)
        : Promise.resolve({ data: [], error: null }),
      assignmentIds.length
        ? supabase
            .from("files")
            .select("assignment_id, verified_word_count")
            .eq("uploader_type", "writer")
            .eq("counts_toward_completed_total", true)
            .in("assignment_id", assignmentIds)
        : Promise.resolve({ data: [], error: null }),
    ]);

  for (const result of [
    clientsResult,
    writersResult,
    filesResult,
    paymentsResult,
    verifiedWordsResult,
  ]) {
    if (result.error) throw result.error;
  }

  const clientMap = new Map((clientsResult.data ?? []).map((item) => [item.id, item]));
  const writerMap = new Map((writersResult.data ?? []).map((item) => [item.id, item]));
  const fileMap = new Map<string, DashboardFile[]>();
  for (const file of (filesResult.data ?? []) as DashboardFile[]) {
    const list = fileMap.get(file.assignment_id) ?? [];
    list.push(file);
    fileMap.set(file.assignment_id, list);
  }
  const paymentMap = new Map<string, number>();
  for (const payment of paymentsResult.data ?? []) {
    paymentMap.set(
      payment.assignment_id,
      (paymentMap.get(payment.assignment_id) ?? 0) + Number(payment.amount),
    );
  }
  const verifiedWordMap = new Map<string, number>();
  for (const file of verifiedWordsResult.data ?? []) {
    if (file.verified_word_count != null) {
      verifiedWordMap.set(file.assignment_id, Number(file.verified_word_count));
    }
  }

  return assignments.map((assignment) => {
    const clientId = assignment.client_id as string;
    const writerId = assignment.assigned_writer_id as string | null;
    const client = clientMap.get(clientId);
    const writer = writerId ? writerMap.get(writerId) : null;
    const files = fileMap.get(assignment.id as string) ?? [];
    const latest = files[0];
    const paidAmount = paymentMap.get(assignment.id as string) ?? 0;
    const price = assignment.price == null ? null : Number(assignment.price);

    return {
      id: assignment.id as string,
      title: assignment.title as string,
      client: { id: clientId, name: client?.name ?? "Unknown client" },
      writer: writer ? { id: writer.id, name: writer.name, writerCode: writer.writer_code } : null,
      status: assignment.status as string,
      priority: assignment.priority as string,
      deadline: assignment.deadline as string | null,
      createdAt: assignment.created_at as string,
      updatedAt: assignment.updated_at as string,
      fileCount: files.length,
      latestFile: latest
        ? {
            id: latest.id,
            fileName: latest.file_name,
            fileSize: latest.file_size,
            mimeType: latest.mime_type,
            uploadedAt: latest.created_at,
          }
        : null,
      price,
      paidAmount,
      remainingDue: price == null ? null : Math.max(price - paidAmount, 0),
      assignedWordCount: assignment.word_count as number | null,
      verifiedWordCount: verifiedWordMap.get(assignment.id as string) ?? null,
    };
  });
}

export async function findAssignmentDashboard(
  filters: RequestFilters,
): Promise<AssignmentDashboardResult> {
  const [searchIds, summary] = await Promise.all([
    findSearchAssignmentIds(filters.search),
    getSummary(filters.timezoneOffsetMinutes),
  ]);

  if (searchIds?.length === 0) {
    return { items: [], total: 0, page: 1, pageSize: filters.pageSize, totalPages: 0, summary };
  }

  let query = supabase.from("assignments").select("*", { count: "exact" });
  if (searchIds) query = query.in("id", searchIds);
  if (filters.activeOnly) {
    query = query
      .neq("status", "completed")
      .neq("status", "cancelled")
      .neq("status", "to_be_continued");
  }
  if (filters.status) query = query.eq("status", filters.status);
  if (filters.priority) query = query.eq("priority", filters.priority);
  if (filters.clientId) query = query.eq("client_id", filters.clientId);
  if (filters.writerId) query = query.eq("assigned_writer_id", filters.writerId);

  // A selected year produces one indexed date range. With "All years", build one
  // indexed range per year present in the table so month filtering stays in Postgres.
  if (filters.month && !filters.year && !filters.from && !filters.to) {
    const [oldest, newest] = await Promise.all([
      supabase
        .from("assignments")
        .select("deadline")
        .not("deadline", "is", null)
        .order("deadline", { ascending: true })
        .limit(1)
        .maybeSingle(),
      supabase
        .from("assignments")
        .select("deadline")
        .not("deadline", "is", null)
        .order("deadline", { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);
    if (oldest.error) throw oldest.error;
    if (newest.error) throw newest.error;

    if (oldest.data?.deadline && newest.data?.deadline) {
      const firstYear = new Date(oldest.data.deadline).getUTCFullYear();
      const lastYear = new Date(newest.data.deadline).getUTCFullYear();
      const monthExpressions = Array.from({ length: lastYear - firstYear + 1 }, (_, index) => {
        const range = getMonthRange(
          firstYear + index,
          filters.month!,
          filters.timezoneOffsetMinutes,
        );
        return `and(deadline.gte.${range.start},deadline.lt.${range.end})`;
      });
      query = query.or(monthExpressions.join(","));
    } else {
      query = query.eq("id", "00000000-0000-0000-0000-000000000000");
    }
  }

  const range = getDeadlineRange(filters, filters.timezoneOffsetMinutes);
  if (range.isNull) query = query.is("deadline", null);
  if (range.start) query = query.gte("deadline", range.start);
  if (range.end) query = query.lt("deadline", range.end);
  if (filters.deadline === "overdue") {
    query = query
      .neq("status", "completed")
      .neq("status", "cancelled")
      .neq("status", "to_be_continued");
  } else if (filters.deadline === "past_deadline_history") {
    query = query.neq("status", "to_be_continued");
  }

  switch (filters.sort) {
    case "oldest":
      query = query.order("created_at", { ascending: true }).order("id", { ascending: true });
      break;
    case "deadline_soonest":
      query = query
        .order("deadline", { ascending: true, nullsFirst: false })
        .order("created_at", { ascending: false })
        .order("id", { ascending: true });
      break;
    case "deadline_latest":
      query = query
        .order("deadline", { ascending: false, nullsFirst: false })
        .order("created_at", { ascending: false })
        .order("id", { ascending: true });
      break;
    default:
      query = query.order("created_at", { ascending: false }).order("id", { ascending: true });
  }

  const from = (filters.page - 1) * filters.pageSize;
  const { data: assignments, count, error } = await query.range(from, from + filters.pageSize - 1);
  if (error) throw error;

  const total = count ?? 0;
  const totalPages = total === 0 ? 0 : Math.ceil(total / filters.pageSize);
  const assignmentIds = (assignments ?? []).map((item) => item.id);
  const clientIds = [...new Set((assignments ?? []).map((item) => item.client_id))];
  const writerIds = [
    ...new Set(
      (assignments ?? [])
        .map((item) => item.assigned_writer_id)
        .filter((id): id is string => Boolean(id)),
    ),
  ];

  const [clientsResult, writersResult, filesResult, paymentsResult] = await Promise.all([
    clientIds.length
      ? supabase.from("clients").select("id, name").in("id", clientIds)
      : Promise.resolve({ data: [], error: null }),
    writerIds.length
      ? supabase.from("writers").select("id, name, writer_code").in("id", writerIds)
      : Promise.resolve({ data: [], error: null }),
    assignmentIds.length
      ? supabase
          .from("files")
          .select("id, assignment_id, file_name, file_size, mime_type, created_at")
          .in("assignment_id", assignmentIds)
          .order("created_at", { ascending: false })
      : Promise.resolve({ data: [], error: null }),
    assignmentIds.length
      ? supabase.from("payments").select("assignment_id, amount").in("assignment_id", assignmentIds)
      : Promise.resolve({ data: [], error: null }),
  ]);

  for (const result of [clientsResult, writersResult, filesResult, paymentsResult]) {
    if (result.error) throw result.error;
  }

  const clientMap = new Map((clientsResult.data ?? []).map((item) => [item.id, item]));
  const writerMap = new Map((writersResult.data ?? []).map((item) => [item.id, item]));
  const fileMap = new Map<string, DashboardFile[]>();
  for (const file of (filesResult.data ?? []) as DashboardFile[]) {
    const list = fileMap.get(file.assignment_id) ?? [];
    list.push(file);
    fileMap.set(file.assignment_id, list);
  }
  const paymentMap = new Map<string, number>();
  for (const payment of paymentsResult.data ?? []) {
    paymentMap.set(
      payment.assignment_id,
      (paymentMap.get(payment.assignment_id) ?? 0) + Number(payment.amount),
    );
  }

  const items: AssignmentDashboardRow[] = (assignments ?? []).map((assignment) => {
    const client = clientMap.get(assignment.client_id);
    const writer = assignment.assigned_writer_id
      ? writerMap.get(assignment.assigned_writer_id)
      : null;
    const files = fileMap.get(assignment.id) ?? [];
    const latest = files[0];
    const paidAmount = paymentMap.get(assignment.id) ?? 0;
    const price = assignment.price == null ? null : Number(assignment.price);

    return {
      id: assignment.id,
      title: assignment.title,
      client: { id: assignment.client_id, name: client?.name ?? "Unknown client" },
      writer: writer ? { id: writer.id, name: writer.name, writerCode: writer.writer_code } : null,
      status: assignment.status,
      priority: assignment.priority,
      deadline: assignment.deadline,
      createdAt: assignment.created_at,
      updatedAt: assignment.updated_at,
      fileCount: files.length,
      latestFile: latest
        ? {
            id: latest.id,
            fileName: latest.file_name,
            fileSize: latest.file_size,
            mimeType: latest.mime_type,
            uploadedAt: latest.created_at,
          }
        : null,
      price,
      paidAmount,
      remainingDue: price == null ? null : Math.max(price - paidAmount, 0),
    };
  });

  return {
    items,
    total,
    page: filters.page,
    pageSize: filters.pageSize,
    totalPages,
    summary,
  };
}

export async function findAssignmentFilterOptions(): Promise<AssignmentFilterOptions> {
  const [clients, writers, deadlines] = await Promise.all([
    supabase.from("clients").select("id, name").order("name"),
    supabase.from("writers").select("id, name, writer_code").eq("status", "active").order("name"),
    supabase.from("assignments").select("deadline").not("deadline", "is", null),
  ]);
  if (clients.error) throw clients.error;
  if (writers.error) throw writers.error;
  if (deadlines.error) throw deadlines.error;

  return {
    clients: clients.data ?? [],
    writers: (writers.data ?? []).map((writer) => ({
      id: writer.id,
      name: writer.name,
      writerCode: writer.writer_code,
    })),
    years: [
      ...new Set((deadlines.data ?? []).map((item) => new Date(item.deadline).getFullYear())),
    ].sort((a, b) => b - a),
  };
}
