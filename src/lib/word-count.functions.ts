import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type {
  AdminWordCountReport,
  AssessmentType,
  MonthlyProgressDetail,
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

function createWriterSummary(writer: {
  id: string;
  writer_code: string;
  name: string;
}): WriterWordCountSummary {
  return {
    writerId: writer.id,
    writerCode: writer.writer_code,
    writerName: writer.name,
    assignedWords: 0,
    completedWords: 0,
    monthlyTrackedWords: 0,
    assessmentCount: 0,
    completedCount: 0,
    breakdown: emptyBreakdown(),
    completedWordsByType: emptyBreakdown(),
    assignments: [],
    monthlyProgress: [],
  };
}

export const getAdminWordCountReport = createServerFn({ method: "GET" })
  .validator(z.object({ month: monthSchema }))
  .handler(async ({ data }): Promise<AdminWordCountReport> => {
    const { supabase, requireStaffUser } = await serverDeps();
    await requireStaffUser();
    const range = monthRange(data.month);

    const progressMonth = `${data.month}-01`;
    const [historyResult, completedFilesResult, monthlyProgressResult] = await Promise.all([
      supabase
        .from("writer_assignment_history")
        .select(
          "assignment_id, writer_id, word_count, contributed_word_count, assessment_type, assigned_at, ended_at",
        )
        .gte("assigned_at", range.start)
        .lt("assigned_at", range.end)
        .order("assigned_at", { ascending: false }),
      supabase
        .from("files")
        .select("assignment_id, uploaded_by_writer_id, verified_word_count, word_count_verified_at")
        .eq("uploader_type", "writer")
        .eq("counts_toward_completed_total", true)
        .gte("word_count_verified_at", range.start)
        .lt("word_count_verified_at", range.end),
      supabase
        .from("assignment_monthly_progress")
        .select(
          "id, assignment_id, writer_id, progress_month, section_title, words_completed, status, created_at",
        )
        .eq("progress_month", progressMonth)
        .order("created_at", { ascending: false }),
    ]);
    if (historyResult.error) throw historyResult.error;
    if (completedFilesResult.error) throw completedFilesResult.error;
    if (monthlyProgressResult.error) throw monthlyProgressResult.error;

    const historyRows = historyResult.data ?? [];
    const completedFiles = completedFilesResult.data ?? [];
    const monthlyProgressRows = monthlyProgressResult.data ?? [];
    const assignmentIds = [
      ...new Set([
        ...historyRows.map((row) => row.assignment_id),
        ...completedFiles.map((file) => file.assignment_id),
        ...monthlyProgressRows.map((progress) => progress.assignment_id),
      ]),
    ];
    const writerIds = [
      ...new Set([
        ...historyRows.map((row) => row.writer_id),
        ...completedFiles
          .map((file) => file.uploaded_by_writer_id)
          .filter((writerId): writerId is string => Boolean(writerId)),
        ...monthlyProgressRows.map((progress) => progress.writer_id),
      ]),
    ];

    const [assignmentsResult, writersResult] = await Promise.all([
      assignmentIds.length
        ? supabase
            .from("assignments")
            .select("id, title, client_id, status, assigned_writer_id, assessment_type")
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
    const assessmentIdsByWriter = new Map<string, Set<string>>();

    function getSummary(writerId: string) {
      const writer = writerMap.get(writerId);
      if (!writer) return null;
      let summary = grouped.get(writer.id);
      if (!summary) {
        summary = createWriterSummary(writer);
        grouped.set(writer.id, summary);
      }
      return summary;
    }

    function countAssessment(writerId: string, assignmentId: string, type: AssessmentType) {
      let assessmentIds = assessmentIdsByWriter.get(writerId);
      if (!assessmentIds) {
        assessmentIds = new Set<string>();
        assessmentIdsByWriter.set(writerId, assessmentIds);
      }
      if (assessmentIds.has(assignmentId)) return;
      assessmentIds.add(assignmentId);
      const summary = grouped.get(writerId);
      if (!summary) return;
      summary.assessmentCount += 1;
      summary.breakdown[type] += 1;
    }

    for (const row of historyRows) {
      const assignment = assignmentMap.get(row.assignment_id);
      const summary = getSummary(row.writer_id);
      if (!summary || !assignment) continue;
      const isCurrent = row.ended_at == null && assignment.assigned_writer_id === row.writer_id;
      // Active allocations use the assignment target. Once reassigned, show
      // only the actual contribution entered through Edit contribution so the
      // old Writer never keeps the new Writer's target word count.
      const words = isCurrent
        ? row.word_count == null
          ? 0
          : Number(row.word_count)
        : row.contributed_word_count == null
          ? 0
          : Number(row.contributed_word_count);
      const type = row.assessment_type as AssessmentType;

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
      countAssessment(row.writer_id, assignment.id, type);
    }

    for (const file of completedFiles) {
      if (!file.uploaded_by_writer_id) continue;
      const summary = getSummary(file.uploaded_by_writer_id);
      if (!summary) continue;
      const completedWords = Number(file.verified_word_count ?? 0);
      const assignment = assignmentMap.get(file.assignment_id);
      const completedType = (assignment?.assessment_type ?? "other") as AssessmentType;
      summary.completedWords += completedWords;
      summary.completedWordsByType[completedType] += completedWords;
      summary.completedCount += 1;
    }

    for (const progress of monthlyProgressRows) {
      const summary = getSummary(progress.writer_id);
      const assignment = assignmentMap.get(progress.assignment_id);
      if (!summary || !assignment) continue;
      const assessmentType = (assignment.assessment_type ?? "other") as AssessmentType;
      const words = Number(progress.words_completed ?? 0);
      const detail: MonthlyProgressDetail = {
        id: progress.id,
        assignmentId: assignment.id,
        assignmentTitle: assignment.title,
        assessmentType,
        section: progress.section_title,
        month: progress.progress_month,
        words,
        status: progress.status as MonthlyProgressDetail["status"],
        canAccessAssignment: true,
      };
      summary.monthlyTrackedWords += words;
      summary.monthlyProgress.push(detail);
      countAssessment(progress.writer_id, assignment.id, assessmentType);
    }

    const writers = [...grouped.values()].sort(
      (a, b) =>
        b.completedWords - a.completedWords ||
        b.monthlyTrackedWords - a.monthlyTrackedWords ||
        b.assignedWords - a.assignedWords,
    );
    return {
      month: data.month,
      totalWords: writers.reduce((sum, writer) => sum + writer.assignedWords, 0),
      completedWords: writers.reduce((sum, writer) => sum + writer.completedWords, 0),
      monthlyTrackedWords: writers.reduce((sum, writer) => sum + writer.monthlyTrackedWords, 0),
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

export const verifySubmissionWordCount = createServerFn({ method: "POST" })
  .validator(
    z.object({
      fileId: z.string().uuid(),
      verifiedWordCount: z.number().int().positive().max(10_000_000),
    }),
  )
  .handler(async ({ data }) => {
    const { supabase, requireStaffUser } = await serverDeps();
    const staffUser = await requireStaffUser();
    const { data: file, error: fileError } = await supabase
      .from("files")
      .select("id, assignment_id, file_name, uploader_type, submission_type, reported_word_count")
      .eq("id", data.fileId)
      .maybeSingle();
    if (fileError) throw fileError;
    if (!file || file.uploader_type !== "writer") {
      throw new Error("Writer submission not found");
    }

    const verifiedAt = new Date().toISOString();
    const isFinalSubmission = file.submission_type === "final";
    if (isFinalSubmission) {
      const { error: clearError } = await supabase
        .from("files")
        .update({ counts_toward_completed_total: false })
        .eq("assignment_id", file.assignment_id)
        .eq("uploader_type", "writer");
      if (clearError) throw clearError;
    }

    const { error: updateError } = await supabase
      .from("files")
      .update({
        verified_word_count: data.verifiedWordCount,
        counts_toward_completed_total: isFinalSubmission,
        word_count_verified_at: verifiedAt,
        word_count_verified_by: staffUser.id,
      })
      .eq("id", file.id);
    if (updateError) throw updateError;

    await supabase.from("timeline_events").insert({
      assignment_id: file.assignment_id,
      event_type: "submission_word_count_verified",
      description: `${file.file_name} verified at ${data.verifiedWordCount.toLocaleString()} words${isFinalSubmission ? " and added to completed words" : ""}`,
      actor_type: "staff",
      actor_name: staffUser.name,
      visibility: "internal",
    });
    return { ok: true };
  });
