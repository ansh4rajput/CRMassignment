import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type {
  AdminWordCountReport,
  AssessmentType,
  WordCountAssignmentItem,
  WordCountTypeBreakdown,
  WriterWordCountSummary,
} from "@/lib/writerFun/writers.types";

const monthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
const assessmentTypeSchema = z.enum(["dissertation", "ppt", "poster", "other"]);

async function serverDeps() {
  const [{ supabase }, { requireStaffUser }] = await Promise.all([
    import("@/lib/supabase.server"),
    import("@/lib/auth-middleware.server"),
  ]);
  return { supabase, requireStaffUser };
}

export function monthRange(month: string) {
  const [year, monthNumber] = month.split("-").map(Number);
  return {
    start: new Date(Date.UTC(year, monthNumber - 1, 1)).toISOString(),
    end: new Date(Date.UTC(year, monthNumber, 1)).toISOString(),
  };
}

function emptyBreakdown(): WordCountTypeBreakdown {
  return { dissertation: 0, ppt: 0, poster: 0, other: 0 };
}

export const getAdminWordCountReport = createServerFn({ method: "GET" })
  .validator(z.object({ month: monthSchema }))
  .handler(async ({ data }): Promise<AdminWordCountReport> => {
    const { supabase, requireStaffUser } = await serverDeps();
    await requireStaffUser();
    const range = monthRange(data.month);

    const { data: history, error: historyError } = await supabase
      .from("writer_assignment_history")
      .select("assignment_id, writer_id, word_count, assessment_type, assigned_at, ended_at")
      .gte("assigned_at", range.start)
      .lt("assigned_at", range.end)
      .order("assigned_at", { ascending: false });
    if (historyError) throw historyError;

    const historyRows = history ?? [];
    const assignmentIds = [...new Set(historyRows.map((row) => row.assignment_id))];
    const writerIds = [...new Set(historyRows.map((row) => row.writer_id))];

    const [assignmentsResult, writersResult] = await Promise.all([
      assignmentIds.length
        ? supabase
            .from("assignments")
            .select("id, title, client_id, status, assigned_writer_id")
            .in("id", assignmentIds)
        : Promise.resolve({ data: [], error: null }),
      writerIds.length
        ? supabase.from("writers").select("id, writer_code, name").in("id", writerIds)
        : Promise.resolve({ data: [], error: null }),
    ]);
    if (assignmentsResult.error) throw assignmentsResult.error;
    if (writersResult.error) throw writersResult.error;

    const assignments = assignmentsResult.data ?? [];
    const clientIds = [...new Set(assignments.map((assignment) => assignment.client_id))];
    const clientsResult = clientIds.length
      ? await supabase.from("clients").select("id, name").in("id", clientIds)
      : { data: [], error: null };
    if (clientsResult.error) throw clientsResult.error;

    const assignmentMap = new Map(assignments.map((assignment) => [assignment.id, assignment]));
    const writerMap = new Map((writersResult.data ?? []).map((writer) => [writer.id, writer]));
    const clientMap = new Map((clientsResult.data ?? []).map((client) => [client.id, client.name]));
    const grouped = new Map<string, WriterWordCountSummary>();

    for (const row of historyRows) {
      const writer = writerMap.get(row.writer_id);
      const assignment = assignmentMap.get(row.assignment_id);
      if (!writer || !assignment) continue;
      const isCurrent = row.ended_at == null && assignment.assigned_writer_id === row.writer_id;
      const words = row.word_count == null ? 0 : Number(row.word_count);
      const type = row.assessment_type as AssessmentType;
      let summary = grouped.get(writer.id);
      if (!summary) {
        summary = {
          writerId: writer.id,
          writerCode: writer.writer_code,
          writerName: writer.name,
          assignedWords: 0,
          completedWords: 0,
          assessmentCount: 0,
          completedCount: 0,
          breakdown: emptyBreakdown(),
          assignments: [],
        };
        grouped.set(writer.id, summary);
      }

      const item: WordCountAssignmentItem = {
        id: assignment.id,
        title: assignment.title,
        clientName: clientMap.get(assignment.client_id) ?? null,
        wordCount: words,
        assessmentType: type,
        status: isCurrent ? assignment.status : row.ended_at ? "reassigned" : assignment.status,
        assignedAt: row.assigned_at,
        isCurrent,
      };
      summary.assignments.push(item);

      if (!isCurrent || assignment.status === "cancelled") continue;
      summary.assignedWords += words;
      summary.assessmentCount += 1;
      summary.breakdown[type] += 1;
      if (assignment.status === "completed") {
        summary.completedWords += words;
        summary.completedCount += 1;
      }
    }

    const writers = [...grouped.values()].sort(
      (a, b) => b.completedWords - a.completedWords || b.assignedWords - a.assignedWords,
    );
    return {
      month: data.month,
      totalWords: writers.reduce((sum, writer) => sum + writer.assignedWords, 0),
      completedWords: writers.reduce((sum, writer) => sum + writer.completedWords, 0),
      totalAssessments: writers.reduce((sum, writer) => sum + writer.assessmentCount, 0),
      writers,
    };
  });

export const updateAssignmentWordCount = createServerFn({ method: "POST" })
  .validator(
    z.object({
      assignmentId: z.string().uuid(),
      wordCount: z.number().int().positive().max(10_000_000),
      assessmentType: assessmentTypeSchema,
    }),
  )
  .handler(async ({ data }) => {
    const { supabase, requireStaffUser } = await serverDeps();
    const staffUser = await requireStaffUser();
    const { data: assignment, error: readError } = await supabase
      .from("assignments")
      .select("word_count, assessment_type, assigned_writer_id")
      .eq("id", data.assignmentId)
      .maybeSingle();
    if (readError) throw readError;
    if (!assignment) throw new Error("Assignment not found");
    if (!assignment.assigned_writer_id) throw new Error("This assessment has no assigned writer");

    const previousWords = assignment.word_count == null ? null : Number(assignment.word_count);
    const { error: updateError } = await supabase
      .from("assignments")
      .update({
        word_count: data.wordCount,
        assessment_type: data.assessmentType,
        word_count_updated_at: new Date().toISOString(),
      })
      .eq("id", data.assignmentId);
    if (updateError) throw updateError;

    const { error: historyError } = await supabase
      .from("writer_assignment_history")
      .update({ word_count: data.wordCount, assessment_type: data.assessmentType })
      .eq("assignment_id", data.assignmentId)
      .eq("writer_id", assignment.assigned_writer_id)
      .is("ended_at", null);
    if (historyError) throw historyError;

    await supabase.from("timeline_events").insert({
      assignment_id: data.assignmentId,
      event_type: "word_count_updated",
      description: `Word count changed from ${previousWords?.toLocaleString() ?? "not set"} to ${data.wordCount.toLocaleString()} words (${data.assessmentType})`,
      actor_type: "staff",
      actor_name: staffUser.name,
      visibility: "internal",
    });
    return { ok: true };
  });
