import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type {
  AssessmentType,
  AssignmentWriterAccess,
  WriterOption,
  WriterStatus,
} from "@/lib/writerFun/writers.types";

const prioritySchema = z.enum(["low", "normal", "high", "urgent"]);
const assessmentTypeSchema = z.enum(["dissertation", "ppt", "poster", "other"]);

async function serverDeps() {
  const [{ supabase }, { requireStaffUser }] = await Promise.all([
    import("@/lib/supabase.server"),
    import("@/lib/auth-middleware.server"),
  ]);
  return { supabase, requireStaffUser };
}

async function verifyFilesBelongToAssignment(
  supabase: Awaited<ReturnType<typeof serverDeps>>["supabase"],
  assignmentId: string,
  fileIds: string[],
): Promise<string[]> {
  const uniqueIds = [...new Set(fileIds)];
  if (uniqueIds.length === 0) return [];

  const { data: files, error } = await supabase
    .from("files")
    .select("id")
    .eq("assignment_id", assignmentId)
    .in("id", uniqueIds);
  if (error) throw error;
  if ((files ?? []).length !== uniqueIds.length) {
    throw new Error("One or more selected files do not belong to this assignment");
  }
  return uniqueIds;
}

export const listActiveWriters = createServerFn({ method: "GET" }).handler(
  async (): Promise<WriterOption[]> => {
    const { supabase, requireStaffUser } = await serverDeps();
    await requireStaffUser();

    const { data, error } = await supabase
      .from("writers")
      .select("id, writer_code, name, email")
      .eq("status", "active")
      .order("name");
    if (error) throw error;
    return data ?? [];
  },
);

export const getAssignmentWriterAccess = createServerFn({ method: "GET" })
  .validator(z.object({ assignmentId: z.string().uuid() }))
  .handler(async ({ data }): Promise<AssignmentWriterAccess> => {
    const { supabase, requireStaffUser } = await serverDeps();
    await requireStaffUser();

    const [{ data: assignment, error: assignmentError }, { data: writers, error: writerError }] =
      await Promise.all([
        supabase
          .from("assignments")
          .select("id, assigned_writer_id, assigned_staff, priority, word_count, assessment_type")
          .eq("id", data.assignmentId)
          .maybeSingle(),
        supabase.from("writers").select("id, writer_code, name, email, status").order("name"),
      ]);
    if (assignmentError) throw assignmentError;
    if (writerError) throw writerError;
    if (!assignment) throw new Error("Assignment not found");

    const [{ data: files, error: fileError }, { data: access, error: accessError }] =
      await Promise.all([
        supabase
          .from("files")
          .select("*")
          .eq("assignment_id", data.assignmentId)
          .order("created_at", { ascending: false }),
        supabase
          .from("writer_file_access")
          .select("file_id")
          .eq("assignment_id", data.assignmentId)
          .is("revoked_at", null),
      ]);
    if (fileError) throw fileError;
    if (accessError) throw accessError;

    const activeFileIds = new Set((access ?? []).map((item) => item.file_id));

    return {
      assignment_id: assignment.id,
      assigned_writer_id: assignment.assigned_writer_id,
      assigned_writer_name: assignment.assigned_staff,
      priority: assignment.priority,
      word_count: assignment.word_count == null ? null : Number(assignment.word_count),
      assessment_type: assignment.assessment_type as AssessmentType,
      writers: (writers ?? [])
        .filter(
          (writer) =>
            (writer.status as WriterStatus) === "active" ||
            writer.id === assignment.assigned_writer_id,
        )
        .map(({ id, writer_code, name, email }) => ({ id, writer_code, name, email })),
      files: (files ?? []).map((file) => ({
        ...file,
        assigned_to_writer: activeFileIds.has(file.id),
      })),
    };
  });

export const assignWriterToAssignment = createServerFn({ method: "POST" })
  .validator(
    z.object({
      assignmentId: z.string().uuid(),
      writerId: z.string().uuid(),
      priority: prioritySchema,
      wordCount: z.number().int().positive().max(10_000_000).nullable(),
      assessmentType: assessmentTypeSchema,
      fileIds: z.array(z.string().uuid()).default([]),
    }),
  )
  .handler(async ({ data }) => {
    const { supabase, requireStaffUser } = await serverDeps();
    const staffUser = await requireStaffUser();

    const [{ data: writer, error: writerError }, { data: currentAssignment, error: currentError }] =
      await Promise.all([
        supabase.from("writers").select("id, name, status").eq("id", data.writerId).maybeSingle(),
        supabase
          .from("assignments")
          .select("title, assigned_writer_id, word_count, assessment_type")
          .eq("id", data.assignmentId)
          .maybeSingle(),
      ]);
    if (writerError) throw writerError;
    if (currentError) throw currentError;
    if (!writer || writer.status !== "active") throw new Error("Select an active writer");
    if (!currentAssignment) throw new Error("Assignment not found");

    if (
      currentAssignment.assigned_writer_id &&
      currentAssignment.assigned_writer_id !== writer.id
    ) {
      throw new Error(
        "This assignment already has a Writer. Open the assignment and use Change Writer so the handoff history is preserved.",
      );
    }

    if (
      currentAssignment.assigned_writer_id &&
      currentAssignment.assigned_writer_id !== writer.id
    ) {
      throw new Error("Use the Writer handoff flow to reassign an existing Writer");
    }

    const verifiedFileIds = await verifyFilesBelongToAssignment(
      supabase,
      data.assignmentId,
      data.fileIds,
    );

    const { error: assignmentError } = await supabase
      .from("assignments")
      .update({
        assigned_writer_id: writer.id,
        assigned_staff: writer.name,
        priority: data.priority,
        word_count: data.wordCount,
        assessment_type: data.assessmentType,
        word_count_updated_at: data.wordCount ? new Date().toISOString() : null,
      })
      .eq("id", data.assignmentId);
    if (assignmentError) throw assignmentError;

    const isReassignment =
      Boolean(currentAssignment.assigned_writer_id) &&
      currentAssignment.assigned_writer_id !== writer.id;
    const isInitialAssignment = !currentAssignment.assigned_writer_id;

    if (isReassignment) {
      const { error: endError } = await supabase
        .from("writer_assignment_history")
        .update({ ended_at: new Date().toISOString(), end_reason: "reassigned" })
        .eq("assignment_id", data.assignmentId)
        .is("ended_at", null);
      if (endError) throw endError;
    }

    if (isInitialAssignment || isReassignment) {
      const { error: historyError } = await supabase.from("writer_assignment_history").insert({
        assignment_id: data.assignmentId,
        writer_id: writer.id,
        word_count: data.wordCount,
        assessment_type: data.assessmentType,
        assigned_by_staff_id: staffUser.id,
      });
      if (historyError) throw historyError;
    } else {
      const { error: historyError } = await supabase
        .from("writer_assignment_history")
        .update({
          word_count: data.wordCount,
          assessment_type: data.assessmentType,
        })
        .eq("assignment_id", data.assignmentId)
        .eq("writer_id", writer.id)
        .is("ended_at", null);
      if (historyError) throw historyError;
    }

    await supabase
      .from("writer_file_access")
      .update({ revoked_at: new Date().toISOString() })
      .eq("assignment_id", data.assignmentId)
      .is("revoked_at", null);

    if (verifiedFileIds.length > 0) {
      const { error: accessError } = await supabase.from("writer_file_access").insert(
        verifiedFileIds.map((fileId) => ({
          assignment_id: data.assignmentId,
          file_id: fileId,
          writer_id: writer.id,
          assigned_by_staff_id: staffUser.id,
        })),
      );
      if (accessError) throw accessError;
    }

    const previousWords =
      currentAssignment.word_count == null ? null : Number(currentAssignment.word_count);
    const requirementsChanged =
      previousWords !== data.wordCount || currentAssignment.assessment_type !== data.assessmentType;

    await supabase.from("timeline_events").insert({
      assignment_id: data.assignmentId,
      event_type:
        isInitialAssignment || isReassignment ? "writer_assigned" : "writer_access_updated",
      description:
        isInitialAssignment || isReassignment
          ? `${writer.name} was assigned${data.wordCount ? ` ${data.wordCount.toLocaleString()} estimated words` : ""} (${data.assessmentType})`
          : requirementsChanged
            ? `Writer requirements updated from ${previousWords?.toLocaleString() ?? "no estimate"} to ${data.wordCount?.toLocaleString() ?? "no estimate"}${data.wordCount ? " words" : ""} (${data.assessmentType})`
            : "Writer access was updated",
      actor_type: "staff",
      actor_name: staffUser.name,
      visibility: "internal",
    });

    const { notifyWriter } = await import("@/lib/push-notifications.server");
    await notifyWriter(writer.id, data.assignmentId, {
      title: isInitialAssignment || isReassignment ? "New assignment" : "Assignment updated",
      body:
        isInitialAssignment || isReassignment
          ? `You were assigned: ${currentAssignment.title}`
          : `Your access or requirements changed: ${currentAssignment.title}`,
      tag: `writer-assignment-${data.assignmentId}`,
      category: "assignment",
    });

    return { ok: true };
  });

export const quickAssignWriterToAssignment = createServerFn({ method: "POST" })
  .validator(
    z.object({
      assignmentId: z.string().uuid(),
      writerId: z.string().uuid(),
    }),
  )
  .handler(async ({ data }) => {
    const { supabase, requireStaffUser } = await serverDeps();
    const staffUser = await requireStaffUser();

    const [{ data: writer, error: writerError }, { data: currentAssignment, error: currentError }] =
      await Promise.all([
        supabase.from("writers").select("id, name, status").eq("id", data.writerId).maybeSingle(),
        supabase
          .from("assignments")
          .select("title, assigned_writer_id, word_count, assessment_type")
          .eq("id", data.assignmentId)
          .maybeSingle(),
      ]);
    if (writerError) throw writerError;
    if (currentError) throw currentError;
    if (!writer || writer.status !== "active") throw new Error("Select an active writer");
    if (!currentAssignment) throw new Error("Assignment not found");

    const { error: assignmentError } = await supabase
      .from("assignments")
      .update({ assigned_writer_id: writer.id, assigned_staff: writer.name })
      .eq("id", data.assignmentId);
    if (assignmentError) throw assignmentError;

    const isReassignment =
      Boolean(currentAssignment.assigned_writer_id) &&
      currentAssignment.assigned_writer_id !== writer.id;
    const isInitialAssignment = !currentAssignment.assigned_writer_id;

    if (isReassignment) {
      const { error: endError } = await supabase
        .from("writer_assignment_history")
        .update({ ended_at: new Date().toISOString(), end_reason: "reassigned" })
        .eq("assignment_id", data.assignmentId)
        .is("ended_at", null);
      if (endError) throw endError;
    }

    if (isInitialAssignment || isReassignment) {
      const { error: historyError } = await supabase.from("writer_assignment_history").insert({
        assignment_id: data.assignmentId,
        writer_id: writer.id,
        word_count: currentAssignment.word_count,
        assessment_type: currentAssignment.assessment_type ?? "other",
        assigned_by_staff_id: staffUser.id,
      });
      if (historyError) throw historyError;
    }

    await supabase.from("timeline_events").insert({
      assignment_id: data.assignmentId,
      event_type:
        isInitialAssignment || isReassignment ? "writer_assigned" : "writer_access_updated",
      description:
        isInitialAssignment || isReassignment
          ? `${writer.name} was assigned from the Assignments list`
          : "Writer access was updated",
      actor_type: "staff",
      actor_name: staffUser.name,
      visibility: "internal",
    });

    const { notifyWriter } = await import("@/lib/push-notifications.server");
    await notifyWriter(writer.id, data.assignmentId, {
      title: isInitialAssignment || isReassignment ? "New assignment" : "Assignment updated",
      body:
        isInitialAssignment || isReassignment
          ? `You were assigned: ${currentAssignment.title}`
          : `Your assignment was updated: ${currentAssignment.title}`,
      tag: `writer-assignment-${data.assignmentId}`,
      category: "assignment",
    });

    return { ok: true };
  });

export const updateWriterFileAccess = createServerFn({ method: "POST" })
  .validator(
    z.object({
      assignmentId: z.string().uuid(),
      fileIds: z.array(z.string().uuid()).default([]),
    }),
  )
  .handler(async ({ data }) => {
    const { supabase, requireStaffUser } = await serverDeps();
    const staffUser = await requireStaffUser();

    const { data: assignment, error: assignmentError } = await supabase
      .from("assignments")
      .select("title, assigned_writer_id")
      .eq("id", data.assignmentId)
      .maybeSingle();
    if (assignmentError) throw assignmentError;
    if (!assignment?.assigned_writer_id) throw new Error("Assign a writer first");

    const verifiedFileIds = await verifyFilesBelongToAssignment(
      supabase,
      data.assignmentId,
      data.fileIds,
    );

    const now = new Date().toISOString();
    const { error: revokeError } = await supabase
      .from("writer_file_access")
      .update({ revoked_at: now })
      .eq("assignment_id", data.assignmentId)
      .is("revoked_at", null);
    if (revokeError) throw revokeError;

    if (verifiedFileIds.length > 0) {
      const { error: insertError } = await supabase.from("writer_file_access").insert(
        verifiedFileIds.map((fileId) => ({
          assignment_id: data.assignmentId,
          file_id: fileId,
          writer_id: assignment.assigned_writer_id,
          assigned_by_staff_id: staffUser.id,
        })),
      );
      if (insertError) throw insertError;
    }

    const { notifyWriter } = await import("@/lib/push-notifications.server");
    await notifyWriter(assignment.assigned_writer_id, data.assignmentId, {
      title: "Assignment files updated",
      body:
        verifiedFileIds.length > 0
          ? `${verifiedFileIds.length} file${verifiedFileIds.length === 1 ? " is" : "s are"} now available for ${assignment.title}`
          : `File access was updated for ${assignment.title}`,
      tag: `writer-files-${data.assignmentId}`,
      category: "file",
    });

    return { ok: true };
  });

export const updateAssignmentPriority = createServerFn({ method: "POST" })
  .validator(
    z.object({
      assignmentId: z.string().uuid(),
      priority: prioritySchema,
    }),
  )
  .handler(async ({ data }) => {
    const { supabase, requireStaffUser } = await serverDeps();
    await requireStaffUser();

    const { error } = await supabase
      .from("assignments")
      .update({ priority: data.priority })
      .eq("id", data.assignmentId);
    if (error) throw error;

    const { error: historyError } = await supabase
      .from("writer_assignment_history")
      .update({ ended_at: new Date().toISOString(), end_reason: "removed" })
      .eq("assignment_id", data.assignmentId)
      .is("ended_at", null);
    if (historyError) throw historyError;
    return { ok: true };
  });

export const removeWriterFromAssignment = createServerFn({ method: "POST" })
  .validator(z.object({ assignmentId: z.string().uuid() }))
  .handler(async ({ data }) => {
    const { supabase, requireStaffUser } = await serverDeps();
    const staffUser = await requireStaffUser();

    const { error } = await supabase
      .from("assignments")
      .update({ assigned_writer_id: null, assigned_staff: null })
      .eq("id", data.assignmentId);
    if (error) throw error;

    await supabase
      .from("writer_file_access")
      .update({ revoked_at: new Date().toISOString() })
      .eq("assignment_id", data.assignmentId)
      .is("revoked_at", null);

    await supabase.from("timeline_events").insert({
      assignment_id: data.assignmentId,
      event_type: "writer_removed",
      description: "Writer assignment was removed",
      actor_type: "staff",
      actor_name: staffUser.name,
      visibility: "internal",
    });

    return { ok: true };
  });
