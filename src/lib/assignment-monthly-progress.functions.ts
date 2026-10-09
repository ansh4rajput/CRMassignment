import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const monthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
const progressStatusSchema = z.enum(["planned", "ongoing", "completed", "delayed"]);

const progressInputSchema = z.object({
  assignmentId: z.string().uuid(),
  writerId: z.string().uuid(),
  month: monthSchema,
  sectionTitle: z.string().trim().min(1).max(200),
  wordsCompleted: z.number().int().min(0).max(10_000_000),
  status: progressStatusSchema,
  notes: z.string().trim().max(4000).nullable(),
});

export type AssignmentProgressStatus = z.infer<typeof progressStatusSchema>;

export interface AssignmentProgressWriter {
  id: string;
  writerCode: string;
  name: string;
  isCurrent: boolean;
}

export interface AssignmentMonthlyProgressItem {
  id: string;
  writerId: string;
  writerCode: string;
  writerName: string;
  month: string;
  sectionTitle: string;
  wordsCompleted: number;
  status: AssignmentProgressStatus;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AssignmentMonthlyProgressResponse {
  assignmentId: string;
  assignmentTitle: string;
  targetWords: number | null;
  totalTrackedWords: number;
  remainingWords: number | null;
  progressPercentage: number | null;
  writers: AssignmentProgressWriter[];
  items: AssignmentMonthlyProgressItem[];
}

type ProgressDbRow = {
  id: string;
  writer_id: string;
  progress_month: string;
  section_title: string;
  words_completed: number;
  status: AssignmentProgressStatus;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

async function serverDeps() {
  const [{ supabase }, { requireStaffUser }] = await Promise.all([
    import("@/lib/supabase.server"),
    import("@/lib/auth-middleware.server"),
  ]);
  return { supabase, requireStaffUser };
}

async function verifyWriterWorkedOnAssignment(
  supabase: Awaited<ReturnType<typeof serverDeps>>["supabase"],
  assignmentId: string,
  writerId: string,
) {
  const { data, error } = await supabase
    .from("writer_assignment_history")
    .select("id")
    .eq("assignment_id", assignmentId)
    .eq("writer_id", writerId)
    .limit(1);

  if (error) throw error;
  if (!data?.length) throw new Error("Select a Writer who has worked on this assignment");
}

function monthDate(month: string) {
  return `${month}-01`;
}

export const getAssignmentMonthlyProgress = createServerFn({ method: "GET" })
  .validator(z.object({ assignmentId: z.string().uuid() }))
  .handler(async ({ data }): Promise<AssignmentMonthlyProgressResponse> => {
    const { supabase, requireStaffUser } = await serverDeps();
    await requireStaffUser();

    const [assignmentResult, historyResult, progressResult] = await Promise.all([
      supabase
        .from("assignments")
        .select("id, title, word_count, assigned_writer_id")
        .eq("id", data.assignmentId)
        .maybeSingle(),
      supabase
        .from("writer_assignment_history")
        .select("writer_id, assigned_at, ended_at")
        .eq("assignment_id", data.assignmentId)
        .order("assigned_at", { ascending: true }),
      supabase
        .from("assignment_monthly_progress")
        .select(
          "id, writer_id, progress_month, section_title, words_completed, status, notes, created_at, updated_at",
        )
        .eq("assignment_id", data.assignmentId)
        .order("progress_month", { ascending: false })
        .order("created_at", { ascending: false }),
    ]);

    if (assignmentResult.error) throw assignmentResult.error;
    if (historyResult.error) throw historyResult.error;
    if (progressResult.error) throw progressResult.error;
    if (!assignmentResult.data) throw new Error("Assignment not found");

    const assignment = assignmentResult.data;
    const history = historyResult.data ?? [];
    const progressRows = (progressResult.data ?? []) as ProgressDbRow[];
    const writerIds = [
      ...new Set([
        ...history.map((row) => row.writer_id),
        ...progressRows.map((row) => row.writer_id),
        ...(assignment.assigned_writer_id ? [assignment.assigned_writer_id] : []),
      ]),
    ];

    const { data: writerRows, error: writerError } = writerIds.length
      ? await supabase.from("writers").select("id, writer_code, name").in("id", writerIds)
      : { data: [], error: null };

    if (writerError) throw writerError;

    const writerMap = new Map((writerRows ?? []).map((writer) => [writer.id, writer]));
    const eligibleWriterIds = [...new Set(history.map((row) => row.writer_id))];
    if (
      assignment.assigned_writer_id &&
      !eligibleWriterIds.includes(assignment.assigned_writer_id)
    ) {
      eligibleWriterIds.push(assignment.assigned_writer_id);
    }

    const writers = eligibleWriterIds
      .map((writerId) => {
        const writer = writerMap.get(writerId);
        if (!writer) return null;
        return {
          id: writer.id,
          writerCode: writer.writer_code,
          name: writer.name,
          isCurrent: writer.id === assignment.assigned_writer_id,
        };
      })
      .filter((writer): writer is AssignmentProgressWriter => Boolean(writer))
      .sort((a, b) => Number(b.isCurrent) - Number(a.isCurrent) || a.name.localeCompare(b.name));

    const items = progressRows.map((row) => {
      const writer = writerMap.get(row.writer_id);
      return {
        id: row.id,
        writerId: row.writer_id,
        writerCode: writer?.writer_code ?? "Writer",
        writerName: writer?.name ?? "Unknown Writer",
        month: row.progress_month.slice(0, 7),
        sectionTitle: row.section_title,
        wordsCompleted: Number(row.words_completed),
        status: row.status,
        notes: row.notes,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      };
    });

    const targetWords = assignment.word_count == null ? null : Number(assignment.word_count);
    const totalTrackedWords = items.reduce((total, item) => total + item.wordsCompleted, 0);
    const remainingWords =
      targetWords == null ? null : Math.max(targetWords - totalTrackedWords, 0);
    const progressPercentage =
      targetWords == null ? null : Math.min((totalTrackedWords / targetWords) * 100, 100);

    return {
      assignmentId: assignment.id,
      assignmentTitle: assignment.title,
      targetWords,
      totalTrackedWords,
      remainingWords,
      progressPercentage,
      writers,
      items,
    };
  });

export const createAssignmentMonthlyProgress = createServerFn({ method: "POST" })
  .validator(progressInputSchema)
  .handler(async ({ data }) => {
    const { supabase, requireStaffUser } = await serverDeps();
    const staff = await requireStaffUser();
    await verifyWriterWorkedOnAssignment(supabase, data.assignmentId, data.writerId);

    const normalizedNotes = data.notes?.trim() || null;
    const { data: created, error } = await supabase
      .from("assignment_monthly_progress")
      .insert({
        assignment_id: data.assignmentId,
        writer_id: data.writerId,
        progress_month: monthDate(data.month),
        section_title: data.sectionTitle.trim(),
        words_completed: data.wordsCompleted,
        status: data.status,
        notes: normalizedNotes,
        created_by_staff_id: staff.id,
      })
      .select("id")
      .single();

    if (error) throw error;

    const { error: timelineError } = await supabase.from("timeline_events").insert({
      assignment_id: data.assignmentId,
      event_type: "monthly_progress_added",
      description: `${staff.name} added ${data.month} progress: ${data.sectionTitle.trim()} (${data.wordsCompleted.toLocaleString()} words, ${data.status})`,
      actor_type: "staff",
      actor_name: staff.name,
      visibility: "internal",
    });

    if (timelineError) console.error("Could not record monthly progress event", timelineError);
    return { ok: true, id: created.id };
  });

export const updateAssignmentMonthlyProgress = createServerFn({ method: "POST" })
  .validator(progressInputSchema.extend({ progressId: z.string().uuid() }))
  .handler(async ({ data }) => {
    const { supabase, requireStaffUser } = await serverDeps();
    const staff = await requireStaffUser();
    await verifyWriterWorkedOnAssignment(supabase, data.assignmentId, data.writerId);

    const { data: existing, error: readError } = await supabase
      .from("assignment_monthly_progress")
      .select("id")
      .eq("id", data.progressId)
      .eq("assignment_id", data.assignmentId)
      .maybeSingle();

    if (readError) throw readError;
    if (!existing) throw new Error("Monthly progress entry not found");

    const { error } = await supabase
      .from("assignment_monthly_progress")
      .update({
        writer_id: data.writerId,
        progress_month: monthDate(data.month),
        section_title: data.sectionTitle.trim(),
        words_completed: data.wordsCompleted,
        status: data.status,
        notes: data.notes?.trim() || null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", data.progressId)
      .eq("assignment_id", data.assignmentId);

    if (error) throw error;

    const { error: timelineError } = await supabase.from("timeline_events").insert({
      assignment_id: data.assignmentId,
      event_type: "monthly_progress_updated",
      description: `${staff.name} updated ${data.month} progress: ${data.sectionTitle.trim()} (${data.wordsCompleted.toLocaleString()} words, ${data.status})`,
      actor_type: "staff",
      actor_name: staff.name,
      visibility: "internal",
    });

    if (timelineError) console.error("Could not record monthly progress event", timelineError);
    return { ok: true };
  });
