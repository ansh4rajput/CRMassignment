import { createServerFn } from "@tanstack/react-start";
import {
  CHAT_MESSAGE_DELETE_RETENTION_MS,
  CHAT_MESSAGE_EDIT_WINDOW_MS,
  MAX_CHAT_MESSAGE_CHARACTERS,
  isWithinChatMessageEditWindow,
  isWithinChatMessageRestoreWindow,
} from "@/lib/chat-limits";
import { z } from "zod";
import type {
  WriterPortalAssignment,
  WriterPortalHome,
  WriterReportedWordCountData,
  WriterWordCountReport,
  AssessmentType,
  MonthlyProgressDetail,
  WordCountTypeBreakdown,
  WriterStatus,
} from "@/lib/writerFun/writers.types";

async function serverDeps() {
  const [{ supabase }, storage, auth, writerAuth] = await Promise.all([
    import("@/lib/supabase.server"),
    import("@/lib/storage.server"),
    import("@/lib/auth.server"),
    import("@/lib/writerFun/writer-auth.server"),
  ]);

  return {
    supabase,
    storage,
    auth,
    writerAuth,
  };
}

async function findWriterByToken(token: string) {
  const { supabase, writerAuth } = await serverDeps();

  const tokenHash = writerAuth.hashWriterPortalToken(token);

  const { data: writer, error } = await supabase
    .from("writers")
    .select(
      `
        id,
        writer_code,
        name,
        email,
        status,
        portal_password_hash,
        created_at,
        updated_at
      `,
    )
    .eq("portal_token_hash", tokenHash)
    .maybeSingle();

  if (error) throw error;

  if (!writer || writer.status !== "active") {
    throw new Error("Invalid or disabled writer link");
  }

  return writer;
}

export async function requireWriterPortalAccess(token: string) {
  const writer = await findWriterByToken(token);

  if (writer.portal_password_hash) {
    const { writerAuth } = await serverDeps();

    const unlocked = await writerAuth.hasValidWriterPortalSession(writer.id);

    if (!unlocked) {
      throw new Error("Writer portal is locked");
    }
  }

  return writer;
}

export const getWriterPortalHome = createServerFn({
  method: "GET",
})
  .validator(
    z.object({
      token: z.string().min(20),
    }),
  )
  .handler(async ({ data }): Promise<WriterPortalHome> => {
    const writer = await findWriterByToken(data.token);
    const { supabase, writerAuth } = await serverDeps();

    const locked = writer.portal_password_hash
      ? !(await writerAuth.hasValidWriterPortalSession(writer.id))
      : false;

    const assignmentResult = locked
      ? {
          data: [],
          error: null,
        }
      : await supabase
          .from("assignments")
          .select(
            `
              id,
              title,
              status,
              priority,
              word_count,
              assessment_type,
              deadline,
              created_at,
              client_id,
              client_chat_visible_to_writer
            `,
          )
          .eq("assigned_writer_id", writer.id)
          .order("created_at", {
            ascending: false,
          });

    if (assignmentResult.error) {
      throw assignmentResult.error;
    }

    const assignments = assignmentResult.data ?? [];

    const assignmentIds = assignments.map((assignment) => assignment.id);
    const clientIds = [...new Set(assignments.map((assignment) => assignment.client_id))];
    const sharedAssignmentIds = assignments
      .filter((assignment) => assignment.client_chat_visible_to_writer)
      .map((assignment) => assignment.id);

    const [adminUnreadResult, clientUnreadResult, assignmentHistoryResult, clientsResult] = locked
      ? [
          { data: [], error: null },
          { data: [], error: null },
          { data: [], error: null },
          { data: [], error: null },
        ]
      : await Promise.all([
          assignmentIds.length > 0
            ? supabase
                .from("assignment_writer_messages")
                .select("assignment_id")
                .eq("writer_id", writer.id)
                .eq("sender_type", "staff")
                .in("assignment_id", assignmentIds)
                .is("read_at", null)
                .is("deleted_at", null)
            : Promise.resolve({ data: [], error: null }),
          sharedAssignmentIds.length > 0
            ? supabase
                .from("messages")
                .select("assignment_id")
                .in("assignment_id", sharedAssignmentIds)
                .eq("visible_to_writer", true)
                .is("writer_seen_at", null)
                .is("deleted_at", null)
            : Promise.resolve({ data: [], error: null }),
          assignmentIds.length > 0
            ? supabase
                .from("writer_assignment_history")
                .select("assignment_id, assigned_at")
                .eq("writer_id", writer.id)
                .is("ended_at", null)
                .in("assignment_id", assignmentIds)
                .order("assigned_at", { ascending: true })
            : Promise.resolve({ data: [], error: null }),
          clientIds.length > 0
            ? supabase.from("clients").select("id, name").in("id", clientIds)
            : Promise.resolve({ data: [], error: null }),
        ]);

    if (adminUnreadResult.error) throw adminUnreadResult.error;
    if (clientUnreadResult.error) throw clientUnreadResult.error;
    if (assignmentHistoryResult.error) throw assignmentHistoryResult.error;
    if (clientsResult.error) throw clientsResult.error;

    const adminUnreadCounts = new Map<string, number>();
    for (const message of adminUnreadResult.data ?? []) {
      adminUnreadCounts.set(
        message.assignment_id,
        (adminUnreadCounts.get(message.assignment_id) ?? 0) + 1,
      );
    }

    const clientUnreadCounts = new Map<string, number>();
    for (const message of clientUnreadResult.data ?? []) {
      clientUnreadCounts.set(
        message.assignment_id,
        (clientUnreadCounts.get(message.assignment_id) ?? 0) + 1,
      );
    }

    const clientNames = new Map(
      (clientsResult.data ?? []).map((client) => [client.id, client.name]),
    );
    const assignedAtByAssignment = new Map(
      (assignmentHistoryResult.data ?? []).map((history) => [
        history.assignment_id,
        history.assigned_at,
      ]),
    );
    const assignmentSummaries = assignments
      .map((assignment) => {
        const adminUnreadCount = adminUnreadCounts.get(assignment.id) ?? 0;
        const clientUnreadCount = clientUnreadCounts.get(assignment.id) ?? 0;

        return {
          id: assignment.id,
          title: assignment.title,
          status: assignment.status,
          priority: assignment.priority,
          word_count: assignment.word_count == null ? null : Number(assignment.word_count),
          assessment_type: assignment.assessment_type as AssessmentType,
          deadline: assignment.deadline,
          created_at: assignment.created_at,
          assigned_at: assignedAtByAssignment.get(assignment.id) ?? assignment.created_at,
          client_name: clientNames.get(assignment.client_id) ?? null,
          admin_unread_count: adminUnreadCount,
          client_unread_count: clientUnreadCount,
          unread_count: adminUnreadCount + clientUnreadCount,
        };
      })
      .sort((a, b) => Date.parse(b.assigned_at) - Date.parse(a.assigned_at));

    return {
      writer: {
        id: writer.id,
        writer_code: writer.writer_code,
        name: writer.name,
        email: writer.email,
        status: writer.status as WriterStatus,
      },

      locked,

      assignments: assignmentSummaries,
    };
  });

export const getWriterWordCountReport = createServerFn({ method: "GET" })
  .validator(
    z.object({
      token: z.string().min(20),
      month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
    }),
  )
  .handler(async ({ data }): Promise<WriterWordCountReport> => {
    const writer = await requireWriterPortalAccess(data.token);
    const { supabase } = await serverDeps();
    const [year, monthNumber] = data.month.split("-").map(Number);
    const start = new Date(Date.UTC(year, monthNumber - 1, 1)).toISOString();
    const end = new Date(Date.UTC(year, monthNumber, 1)).toISOString();

    const progressMonth = `${data.month}-01`;
    const [historyResult, uploadedResult, completedResult, monthlyProgressResult] =
      await Promise.all([
        supabase
          .from("writer_assignment_history")
          .select("assignment_id, word_count, assessment_type, assigned_at")
          .eq("writer_id", writer.id)
          .is("ended_at", null)
          .gte("assigned_at", start)
          .lt("assigned_at", end)
          .order("assigned_at", { ascending: false }),
        supabase
          .from("files")
          .select(
            "id, assignment_id, file_name, submission_type, reported_word_count, verified_word_count, counts_toward_completed_total, created_at, word_count_verified_at",
          )
          .eq("uploaded_by_writer_id", writer.id)
          .eq("uploader_type", "writer")
          .not("reported_word_count", "is", null)
          .gte("created_at", start)
          .lt("created_at", end)
          .order("created_at", { ascending: false }),
        supabase
          .from("files")
          .select(
            "id, assignment_id, file_name, submission_type, reported_word_count, verified_word_count, counts_toward_completed_total, created_at, word_count_verified_at",
          )
          .eq("uploaded_by_writer_id", writer.id)
          .eq("counts_toward_completed_total", true)
          .gte("word_count_verified_at", start)
          .lt("word_count_verified_at", end),
        supabase
          .from("assignment_monthly_progress")
          .select(
            "id, assignment_id, writer_id, progress_month, section_title, words_completed, status, created_at",
          )
          .eq("writer_id", writer.id)
          .eq("progress_month", progressMonth)
          .order("created_at", { ascending: false }),
      ]);
    const { data: history, error: historyError } = historyResult;
    if (historyError) throw historyError;
    if (uploadedResult.error) throw uploadedResult.error;
    if (completedResult.error) throw completedResult.error;
    if (monthlyProgressResult.error) throw monthlyProgressResult.error;

    const allSubmissionRows = [...(uploadedResult.data ?? []), ...(completedResult.data ?? [])];
    const submissionRows = [...new Map(allSubmissionRows.map((file) => [file.id, file])).values()];
    const monthlyProgressRows = monthlyProgressResult.data ?? [];
    const assignmentIds = [
      ...new Set([
        ...(history ?? []).map((row) => row.assignment_id),
        ...submissionRows.map((file) => file.assignment_id),
        ...monthlyProgressRows.map((progress) => progress.assignment_id),
      ]),
    ];
    const { data: assignments, error: assignmentsError } = assignmentIds.length
      ? await supabase
          .from("assignments")
          .select("id, title, client_id, status, assigned_writer_id, assessment_type")
          .in("id", assignmentIds)
      : { data: [], error: null };
    if (assignmentsError) throw assignmentsError;

    const clientIds = [
      ...new Set(
        (assignments ?? [])
          .filter((assignment) => assignment.assigned_writer_id === writer.id)
          .map((assignment) => assignment.client_id),
      ),
    ];
    const { data: clients, error: clientsError } = clientIds.length
      ? await supabase.from("clients").select("id, name").in("id", clientIds)
      : { data: [], error: null };
    if (clientsError) throw clientsError;

    const assignmentMap = new Map(
      (assignments ?? []).map((assignment) => [assignment.id, assignment]),
    );
    const clientMap = new Map((clients ?? []).map((client) => [client.id, client.name]));
    const breakdown: WordCountTypeBreakdown = {
      dissertation: 0,
      ppt: 0,
      poster: 0,
      other: 0,
    };
    const items = (history ?? []).flatMap((row) => {
      const assignment = assignmentMap.get(row.assignment_id);
      if (!assignment || assignment.assigned_writer_id !== writer.id) return [];
      const wordCount = row.word_count == null ? 0 : Number(row.word_count);
      const assessmentType = row.assessment_type as AssessmentType;
      return [
        {
          id: assignment.id,
          title: assignment.title,
          clientName: clientMap.get(assignment.client_id) ?? null,
          wordCount,
          assessmentType,
          status: assignment.status,
          assignedAt: row.assigned_at,
          isCurrent: true,
        },
      ];
    });
    const included = items.filter((item) => item.status !== "cancelled");
    const assignedWords = included.reduce((sum, item) => sum + item.wordCount, 0);
    const completedWords = (completedResult.data ?? []).reduce(
      (sum, file) => sum + Number(file.verified_word_count ?? 0),
      0,
    );
    const monthlyProgress: MonthlyProgressDetail[] = monthlyProgressRows.flatMap((progress) => {
      const assignment = assignmentMap.get(progress.assignment_id);
      if (!assignment) return [];
      return [
        {
          id: progress.id,
          assignmentId: assignment.id,
          assignmentTitle: assignment.title,
          assessmentType: (assignment.assessment_type ?? "other") as AssessmentType,
          section: progress.section_title,
          month: progress.progress_month,
          words: Number(progress.words_completed ?? 0),
          status: progress.status as MonthlyProgressDetail["status"],
          canAccessAssignment: assignment.assigned_writer_id === writer.id,
        },
      ];
    });
    const monthlyTrackedWords = monthlyProgress.reduce((sum, progress) => sum + progress.words, 0);

    const assessmentTypes = new Map<string, AssessmentType>();
    for (const item of included) assessmentTypes.set(item.id, item.assessmentType);
    for (const progress of monthlyProgress) {
      if (!assessmentTypes.has(progress.assignmentId)) {
        assessmentTypes.set(progress.assignmentId, progress.assessmentType);
      }
    }
    for (const type of assessmentTypes.values()) breakdown[type] += 1;

    const submissions = submissionRows.map((file) => ({
      fileId: file.id,
      assignmentId: file.assignment_id,
      assignmentTitle: assignmentMap.get(file.assignment_id)?.title ?? "Assignment",
      fileName: file.file_name,
      submissionType: (file.submission_type ?? "draft") as "draft" | "revision" | "final",
      reportedWords: Number(file.reported_word_count ?? 0),
      verifiedWords: file.verified_word_count == null ? null : Number(file.verified_word_count),
      countsTowardCompletedTotal: Boolean(file.counts_toward_completed_total),
      uploadedAt: file.created_at,
      verifiedAt: file.word_count_verified_at,
    }));

    return {
      month: data.month,
      writer: {
        id: writer.id,
        writer_code: writer.writer_code,
        name: writer.name,
        email: writer.email,
        status: writer.status as WriterStatus,
      },
      assignedWords,
      completedWords,
      monthlyTrackedWords,
      inProgressWords: Math.max(assignedWords - completedWords, 0),
      assessmentCount: assessmentTypes.size,
      breakdown,
      assignments: items,
      monthlyProgress,
      submissions,
    };
  });

export const getWriterReportedWordCounts = createServerFn({ method: "GET" })
  .validator(
    z.object({
      token: z.string().min(20),
    }),
  )
  .handler(async ({ data }): Promise<WriterReportedWordCountData> => {
    const writer = await requireWriterPortalAccess(data.token);
    const { supabase } = await serverDeps();

    const { data: files, error: filesError } = await supabase
      .from("files")
      .select(
        "id, assignment_id, file_name, submission_type, reported_word_count, verified_word_count, counts_toward_completed_total, created_at, word_count_verified_at, related_submission_id",
      )
      .eq("uploaded_by_writer_id", writer.id)
      .eq("uploader_type", "writer")
      .not("submission_type", "is", null)
      .is("related_submission_id", null)
      .order("created_at", { ascending: false });

    if (filesError) throw filesError;

    const fileRows = files ?? [];
    const assignmentIds = [...new Set(fileRows.map((file) => file.assignment_id))];
    const { data: assignments, error: assignmentsError } = assignmentIds.length
      ? await supabase
          .from("assignments")
          .select("id, title, client_id, assigned_writer_id")
          .in("id", assignmentIds)
      : { data: [], error: null };

    if (assignmentsError) throw assignmentsError;

    const assignmentRows = assignments ?? [];
    const clientIds = [...new Set(assignmentRows.map((assignment) => assignment.client_id))];
    const { data: clients, error: clientsError } = clientIds.length
      ? await supabase.from("clients").select("id, name").in("id", clientIds)
      : { data: [], error: null };

    if (clientsError) throw clientsError;

    const assignmentMap = new Map(assignmentRows.map((assignment) => [assignment.id, assignment]));
    const clientMap = new Map((clients ?? []).map((client) => [client.id, client.name]));
    const items = fileRows.flatMap((file) => {
      const assignment = assignmentMap.get(file.assignment_id);
      if (!assignment) return [];

      return [
        {
          fileId: file.id,
          assignmentId: file.assignment_id,
          assignmentTitle: assignment.title,
          clientName: clientMap.get(assignment.client_id) ?? null,
          fileName: file.file_name,
          submissionType: (file.submission_type ?? "draft") as "draft" | "revision" | "final",
          reportedWords: file.reported_word_count == null ? null : Number(file.reported_word_count),
          verifiedWords: file.verified_word_count == null ? null : Number(file.verified_word_count),
          countsTowardCompletedTotal: Boolean(file.counts_toward_completed_total),
          uploadedAt: file.created_at,
          verifiedAt: file.word_count_verified_at,
          canEdit: assignment.assigned_writer_id === writer.id && file.verified_word_count == null,
        },
      ];
    });

    return {
      writer: {
        id: writer.id,
        writer_code: writer.writer_code,
        name: writer.name,
        email: writer.email,
        status: writer.status as WriterStatus,
      },
      files: items,
      summary: {
        fileCount: items.length,
        reportedWords: items.reduce((sum, file) => sum + (file.reportedWords ?? 0), 0),
        verifiedWords: items.reduce((sum, file) => sum + (file.verifiedWords ?? 0), 0),
        pendingCount: items.filter(
          (file) => file.reportedWords != null && file.verifiedWords == null,
        ).length,
      },
    };
  });

export const updateWriterReportedWordCount = createServerFn({ method: "POST" })
  .validator(
    z.object({
      token: z.string().min(20),
      fileId: z.string().uuid(),
      reportedWordCount: z.number().int().positive().max(10_000_000),
    }),
  )
  .handler(async ({ data }) => {
    const writer = await requireWriterPortalAccess(data.token);
    const { supabase } = await serverDeps();

    const { data: file, error: fileError } = await supabase
      .from("files")
      .select(
        "id, assignment_id, file_name, uploader_type, uploaded_by_writer_id, submission_type, reported_word_count, verified_word_count, related_submission_id",
      )
      .eq("id", data.fileId)
      .maybeSingle();

    if (fileError) throw fileError;
    if (
      !file ||
      file.uploader_type !== "writer" ||
      file.uploaded_by_writer_id !== writer.id ||
      file.submission_type == null ||
      file.related_submission_id != null
    ) {
      throw new Error("Writer submission not found");
    }
    if (file.verified_word_count != null) {
      throw new Error("Admin-verified word counts cannot be changed");
    }

    const { data: assignment, error: assignmentError } = await supabase
      .from("assignments")
      .select("id, title, assigned_writer_id")
      .eq("id", file.assignment_id)
      .maybeSingle();

    if (assignmentError) throw assignmentError;
    if (!assignment || assignment.assigned_writer_id !== writer.id) {
      throw new Error("This assessment is no longer assigned to you");
    }

    const previousWords =
      file.reported_word_count == null ? null : Number(file.reported_word_count);
    const { data: updated, error: updateError } = await supabase
      .from("files")
      .update({
        reported_word_count: data.reportedWordCount,
      })
      .eq("id", file.id)
      .eq("uploaded_by_writer_id", writer.id)
      .is("verified_word_count", null)
      .select("id")
      .maybeSingle();

    if (updateError) throw updateError;
    if (!updated) {
      throw new Error("This report was already verified. Refresh and try again");
    }

    await supabase.from("timeline_events").insert({
      assignment_id: file.assignment_id,
      event_type: "writer_word_count_reported",
      description: `${writer.writer_code} ${previousWords == null ? "reported" : "updated"} ${file.file_name} at ${data.reportedWordCount.toLocaleString()} words`,
      actor_type: "writer",
      actor_name: writer.name,
      visibility: "internal",
    });

    const { notificationPreview, notifyStaff } = await import("@/lib/push-notifications.server");
    await notifyStaff({
      title: `Word count reported by ${writer.name}`,
      body: notificationPreview(
        `${file.file_name}: ${data.reportedWordCount.toLocaleString()} words`,
        assignment.title,
      ),
      url: `/assignments/${assignment.id}?tab=files`,
      tag: `writer-word-count-${file.id}`,
      category: "file",
    });

    return {
      ok: true,
      reportedWordCount: data.reportedWordCount,
    };
  });

export const unlockWriterPortal = createServerFn({
  method: "POST",
})
  .validator(
    z.object({
      token: z.string().min(20),
      password: z.string().min(1).max(128),
    }),
  )
  .handler(async ({ data }) => {
    const writer = await findWriterByToken(data.token);

    if (!writer.portal_password_hash) {
      return {
        ok: true,
      };
    }

    const { auth, writerAuth } = await serverDeps();

    const valid = await auth.verifyPassword(writer.portal_password_hash, data.password);

    if (!valid) {
      throw new Error("Incorrect access password");
    }

    await writerAuth.createWriterPortalSession(writer.id);

    return {
      ok: true,
    };
  });

export const logoutWriterPortal = createServerFn({
  method: "POST",
}).handler(async () => {
  const { writerAuth } = await serverDeps();

  await writerAuth.clearWriterPortalSession();

  return {
    ok: true,
  };
});

export const getWriterPortalAssignment = createServerFn({
  method: "GET",
})
  .validator(
    z.object({
      token: z.string().min(20),
      assignmentId: z.string().uuid(),
    }),
  )
  .handler(async ({ data }): Promise<WriterPortalAssignment> => {
    const writer = await requireWriterPortalAccess(data.token);

    const { supabase } = await serverDeps();

    /*
     * The assignment must still belong to this Writer.
     * This also prevents access after reassignment.
     */
    const { data: assignment, error: assignmentError } = await supabase
      .from("assignments")
      .select(
        `
            id,
            client_id,
            title,
            description,
            deadline,
            status,
            priority,
            word_count,
            assessment_type,
            updated_at,
            client_chat_visible_to_writer
          `,
      )
      .eq("id", data.assignmentId)
      .eq("assigned_writer_id", writer.id)
      .maybeSingle();

    if (assignmentError) {
      throw assignmentError;
    }

    if (!assignment) {
      throw new Error("Assignment not found or no longer assigned to you");
    }

    /*
     * Load:
     *
     * 1. Minimal client information.
     * 2. Only messages visible to Writers.
     * 3. Documents approved by the administrator.
     * 4. Files uploaded by this Writer.
     */
    const messagesQuery = assignment.client_chat_visible_to_writer
      ? supabase
          .from("messages")
          .select(
            `
              id,
              assignment_id,
              client_id,
              sender_type,
              sender_name,
              body,
              file_id,
              visible_to_writer,
              delivered_at,
              read_at,
              writer_seen_at,
              reply_to_message_id,
              deleted_at,
              deleted_by_type,
              edited_at,
              created_at
            `,
          )
          .eq("assignment_id", assignment.id)
          .eq("visible_to_writer", true)
          .order("created_at", {
            ascending: true,
          })
      : Promise.resolve({ data: [], error: null });

    const [
      { data: client, error: clientError },
      { data: messages, error: messageError },
      { data: access, error: accessError },
      { data: submissions, error: submissionError },
    ] = await Promise.all([
      supabase.from("clients").select("name").eq("id", assignment.client_id).maybeSingle(),

      messagesQuery,

      supabase
        .from("writer_file_access")
        .select("file_id")
        .eq("assignment_id", assignment.id)
        .eq("writer_id", writer.id)
        .is("revoked_at", null),

      supabase
        .from("files")
        .select("*")
        .eq("assignment_id", assignment.id)
        .eq("uploader_type", "writer")
        .eq("uploaded_by_writer_id", writer.id)
        .order("created_at", {
          ascending: false,
        }),
    ]);

    if (clientError) throw clientError;
    if (messageError) throw messageError;
    if (accessError) throw accessError;
    if (submissionError) throw submissionError;

    /*
     * Load only files specifically approved by the administrator.
     */
    const approvedFileIds = (access ?? []).map((item) => item.file_id);

    const { data: approvedFiles, error: approvedFilesError } =
      approvedFileIds.length > 0
        ? await supabase
            .from("files")
            .select("*")
            .in("id", approvedFileIds)
            .eq("assignment_id", assignment.id)
            .order("created_at", {
              ascending: false,
            })
        : {
            data: [],
            error: null,
          };

    if (approvedFilesError) {
      throw approvedFilesError;
    }

    /*
     * Files attached to a message the Writer is already allowed to
     * see (visible_to_writer) are accessible from that chat too,
     * even if they were never separately approved as a Document. Deleted
     * message tombstones do not keep their attachments in the Documents tab.
     */
    const visibleMessages = (messages ?? []).filter((message) => !message.deleted_at);
    const messageIds = visibleMessages.map((message) => message.id);
    const { data: extraJunctionRows, error: extraJunctionError } =
      messageIds.length > 0
        ? await supabase
            .from("message_files")
            .select("message_id, file_id")
            .in("message_id", messageIds)
        : { data: [], error: null };
    if (extraJunctionError) throw extraJunctionError;

    const chatAttachmentIds = [
      ...new Set([
        ...visibleMessages
          .map((message) => message.file_id)
          .filter((id): id is string => Boolean(id)),
        ...(extraJunctionRows ?? []).map((row) => row.file_id),
      ]),
    ];
    const { data: chatFiles, error: chatFilesError } =
      chatAttachmentIds.length > 0
        ? await supabase
            .from("files")
            .select("*")
            .in("id", chatAttachmentIds)
            .eq("assignment_id", assignment.id)
            .order("created_at", { ascending: false })
        : { data: [], error: null };
    if (chatFilesError) throw chatFilesError;
    const chatFileMap = new Map((chatFiles ?? []).map((file) => [file.id, file]));

    /*
     * Additional attachments (beyond the legacy singular file_id) live in
     * message_files. Resolve them from the full file rows loaded above so the
     * Documents tab and chat use one consistent set of accessible files.
     */
    const extraByMessageId = new Map<
      string,
      { id: string; file_name: string; file_size: number; mime_type: string | null }[]
    >();
    for (const row of extraJunctionRows ?? []) {
      const file = chatFileMap.get(row.file_id);
      if (!file) continue;
      const list = extraByMessageId.get(row.message_id) ?? [];
      list.push({
        id: file.id,
        file_name: file.file_name,
        file_size: file.file_size,
        mime_type: file.mime_type,
      });
      extraByMessageId.set(row.message_id, list);
    }

    const documentFiles = [
      ...new Map(
        [...(approvedFiles ?? []), ...(chatFiles ?? [])].map((file) => [file.id, file]),
      ).values(),
    ].sort(
      (left, right) => new Date(right.created_at).getTime() - new Date(left.created_at).getTime(),
    );

    return {
      writer: {
        id: writer.id,
        writer_code: writer.writer_code,
        name: writer.name,
        email: writer.email,
        status: writer.status as WriterStatus,
      },

      assignment: {
        id: assignment.id,
        title: assignment.title,
        description: assignment.description,
        deadline: assignment.deadline,
        status: assignment.status,
        priority: assignment.priority,
        word_count: assignment.word_count == null ? null : Number(assignment.word_count),
        assessment_type: assignment.assessment_type as AssessmentType,
        updated_at: assignment.updated_at,
        client_name: client?.name ?? null,
      },

      messages: (messages ?? []).map((message) => {
        const attachment =
          !message.deleted_at && message.file_id ? chatFileMap.get(message.file_id) : null;
        const legacyAttachment = attachment
          ? {
              id: attachment.id,
              file_name: attachment.file_name,
              file_size: attachment.file_size,
              mime_type: attachment.mime_type,
            }
          : null;

        const attachments = new Map(
          [
            ...(legacyAttachment ? [legacyAttachment] : []),
            ...(!message.deleted_at ? (extraByMessageId.get(message.id) ?? []) : []),
          ].map((file) => [file.id, file]),
        );

        return {
          ...message,
          attachment: legacyAttachment,
          attachments: [...attachments.values()],
        };
      }),

      /*
       * Documents approved by the administrator or attached to visible Client
       * Requirements messages.
       */
      files: documentFiles,

      /*
       * Files submitted by this Writer.
       */
      submissions: submissions ?? [],
    };
  });

export const getWriterFileUrl = createServerFn({
  method: "POST",
})
  .validator(
    z.object({
      token: z.string().min(20),
      assignmentId: z.string().uuid(),
      fileId: z.string().uuid(),
      inline: z.boolean().optional(),
    }),
  )
  .handler(async ({ data }) => {
    const writer = await requireWriterPortalAccess(data.token);

    const { supabase, storage } = await serverDeps();

    /*
     * The assignment must still be assigned to this Writer.
     * Historical access never restores assignment ownership.
     */
    const { data: assignment, error: assignmentError } = await supabase
      .from("assignments")
      .select("id, client_chat_visible_to_writer")
      .eq("id", data.assignmentId)
      .eq("assigned_writer_id", writer.id)
      .maybeSingle();

    if (assignmentError) {
      throw assignmentError;
    }

    if (!assignment) {
      throw new Error("Assignment not found or no longer assigned to you");
    }

    /*
     * The requested file must belong to this assignment.
     */
    const { data: file, error: fileError } = await supabase
      .from("files")
      .select(
        `
          id,
          file_name,
          storage_path,
          uploader_type,
          uploaded_by_writer_id
        `,
      )
      .eq("id", data.fileId)
      .eq("assignment_id", data.assignmentId)
      .maybeSingle();

    if (fileError) {
      throw fileError;
    }

    if (!file) {
      throw new Error("File not found");
    }

    /*
     * 1. Normal document access explicitly granted by Admin.
     */
    const { data: access, error: accessError } = await supabase
      .from("writer_file_access")
      .select("id")
      .eq("assignment_id", data.assignmentId)
      .eq("writer_id", writer.id)
      .eq("file_id", data.fileId)
      .is("revoked_at", null)
      .maybeSingle();

    if (accessError) {
      throw accessError;
    }

    const approvedByAdministrator = Boolean(access);

    /*
     * 2. Files personally uploaded by the current Writer.
     */
    const uploadedByCurrentWriter =
      file.uploader_type === "writer" && file.uploaded_by_writer_id === writer.id;

    /*
     * 3. Files attached to Client Chat messages that are visible to Writers.
     */
    let sharedInVisibleChat = false;

    if (assignment.client_chat_visible_to_writer) {
      /*
       * Legacy singular messages.file_id attachment.
       * limit(1) is intentional because a file can appear in more than one message.
       */
      const { data: legacyMessages, error: chatMessageError } = await supabase
        .from("messages")
        .select("id")
        .eq("assignment_id", data.assignmentId)
        .eq("file_id", data.fileId)
        .eq("visible_to_writer", true)
        .limit(1);

      if (chatMessageError) throw chatMessageError;

      sharedInVisibleChat = (legacyMessages ?? []).length > 0;

      /*
       * Additional Client Chat attachments stored in message_files.
       */
      if (!sharedInVisibleChat) {
        const { data: junctionRows, error: junctionError } = await supabase
          .from("message_files")
          .select("id, messages!inner(assignment_id, visible_to_writer)")
          .eq("file_id", data.fileId)
          .eq("messages.assignment_id", data.assignmentId)
          .eq("messages.visible_to_writer", true)
          .limit(1);

        if (junctionError) throw junctionError;

        sharedInVisibleChat = (junctionRows ?? []).length > 0;
      }
    }

    /*
     * 4. NEW: files from previous Writer conversations.
     *
     * The new Writer can open these only when:
     * - they are still the current Writer,
     * - the latest handoff into them allows previous files,
     * - the file was attached to a Writer Chat message before that handoff.
     *
     * This provides read-only historical access without creating new
     * writer_file_access rows or pretending the old file belongs to the new Writer.
     */
    let sharedInPreviousWriterChat = false;

    const { data: latestHandoff, error: handoffError } = await supabase
      .from("writer_handoffs")
      .select("id, created_at, share_previous_chat, share_previous_files")
      .eq("assignment_id", data.assignmentId)
      .eq("to_writer_id", writer.id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (handoffError) {
      throw handoffError;
    }

    if (
      latestHandoff?.share_previous_chat === true &&
      latestHandoff.share_previous_files === true
    ) {
      /*
       * Legacy singular assignment_writer_messages.file_id attachment.
       */
      const { data: previousLegacyMessages, error: previousLegacyError } = await supabase
        .from("assignment_writer_messages")
        .select("id")
        .eq("assignment_id", data.assignmentId)
        .eq("file_id", data.fileId)
        .lt("created_at", latestHandoff.created_at)
        .limit(1);

      if (previousLegacyError) {
        throw previousLegacyError;
      }

      sharedInPreviousWriterChat = (previousLegacyMessages ?? []).length > 0;

      /*
       * Additional Writer Chat attachments stored in writer_message_files.
       */
      if (!sharedInPreviousWriterChat) {
        const { data: historicalJunctionRows, error: historicalJunctionError } = await supabase
          .from("writer_message_files")
          .select("id, assignment_writer_messages!inner(assignment_id, created_at)")
          .eq("file_id", data.fileId)
          .eq("assignment_writer_messages.assignment_id", data.assignmentId)
          .lt("assignment_writer_messages.created_at", latestHandoff.created_at)
          .limit(1);

        if (historicalJunctionError) {
          throw historicalJunctionError;
        }

        sharedInPreviousWriterChat = (historicalJunctionRows ?? []).length > 0;
      }
    }

    if (
      !approvedByAdministrator &&
      !uploadedByCurrentWriter &&
      !sharedInVisibleChat &&
      !sharedInPreviousWriterChat
    ) {
      throw new Error("You do not have access to this file");
    }

    return {
      // A file name sets a download Content-Disposition, so omit it for inline preview.
      url: await storage.getSignedDownloadUrl(
        file.storage_path,
        600,
        data.inline ? undefined : file.file_name,
      ),
      name: file.file_name,
    };
  });

export const getWriterPrivateConversation = createServerFn({ method: "GET" })
  .validator(z.object({ token: z.string().min(20), assignmentId: z.string().uuid() }))
  .handler(async ({ data }) => {
    const writer = await requireWriterPortalAccess(data.token);
    const { supabase } = await serverDeps();
    const { data: assignment, error: assignmentError } = await supabase
      .from("assignments")
      .select("id")
      .eq("id", data.assignmentId)
      .eq("assigned_writer_id", writer.id)
      .maybeSingle();
    if (assignmentError) throw assignmentError;
    if (!assignment) throw new Error("Assignment not found or no longer assigned to you");

    const { data: messages, error } = await supabase
      .from("assignment_writer_messages")
      .select(
        "id, assignment_id, writer_id, sender_type, sender_name, body, file_id, delivered_at, read_at, reply_to_message_id, deleted_at, deleted_by_type, purge_after, edited_at, created_at",
      )
      .eq("assignment_id", data.assignmentId)
      .eq("writer_id", writer.id)
      .order("created_at");
    if (error) throw error;

    // Writer is the recipient of staff-sent messages: mark them delivered now that the writer has fetched them.
    const undeliveredIds = (messages ?? [])
      .filter((m) => m.sender_type === "staff" && !m.delivered_at)
      .map((m) => m.id);
    if (undeliveredIds.length > 0) {
      const now = new Date().toISOString();
      await supabase
        .from("assignment_writer_messages")
        .update({ delivered_at: now })
        .in("id", undeliveredIds);
      for (const message of messages ?? []) {
        if (undeliveredIds.includes(message.id)) message.delivered_at = now;
      }
    }

    const visibleMessages = (messages ?? []).filter((message) => !message.deleted_at);
    const messageIds = visibleMessages.map((message) => message.id);
    const fileIds = (messages ?? [])
      .filter((message) => !message.deleted_at)
      .map((message) => message.file_id)
      .filter((id): id is string => Boolean(id));
    const [{ data: files, error: fileError }, { data: junctionRows, error: junctionError }] =
      await Promise.all([
        fileIds.length
          ? supabase
              .from("files")
              .select(
                "id, file_name, file_size, mime_type, prompt_checked, ai_content_removed, properties_removed, figures_sourced",
              )
              .in("id", fileIds)
          : Promise.resolve({ data: [], error: null }),
        messageIds.length
          ? supabase
              .from("writer_message_files")
              .select(
                "message_id, files(id, file_name, file_size, mime_type, prompt_checked, ai_content_removed, properties_removed, figures_sourced)",
              )
              .in("message_id", messageIds)
          : Promise.resolve({ data: [], error: null }),
      ]);
    if (fileError) throw fileError;
    if (junctionError) throw junctionError;
    type PrivateChatAttachment = {
      id: string;
      file_name: string;
      file_size: number;
      mime_type: string | null;
      prompt_checked?: boolean | null;
      ai_content_removed?: boolean | null;
      properties_removed?: boolean | null;
      figures_sourced?: boolean | null;
    };
    const fileMap = new Map((files ?? []).map((file) => [file.id, file]));
    const extraByMessageId = new Map<string, PrivateChatAttachment[]>();
    for (const row of junctionRows ?? []) {
      if (!row.files) continue;
      const list = extraByMessageId.get(row.message_id) ?? [];
      list.push(row.files as unknown as PrivateChatAttachment);
      extraByMessageId.set(row.message_id, list);
    }

    return (messages ?? []).map((message) => {
      if (message.deleted_at) {
        return {
          ...message,
          body: null,
          file_id: null,
          attachment: null,
          attachments: [],
        };
      }
      const legacy = message.file_id ? (fileMap.get(message.file_id) ?? null) : null;
      return {
        ...message,
        attachment: legacy,
        attachments: [...(legacy ? [legacy] : []), ...(extraByMessageId.get(message.id) ?? [])],
      };
    });
  });

export const writerMarkMessagesRead = createServerFn({ method: "POST" })
  .validator(
    z.object({
      token: z.string().min(20),
      assignmentId: z.string().uuid(),
      messageIds: z.array(z.string().uuid()),
    }),
  )
  .handler(async ({ data }) => {
    const writer = await requireWriterPortalAccess(data.token);
    const { supabase } = await serverDeps();
    if (data.messageIds.length === 0) return { ok: true };
    const { error } = await supabase
      .from("assignment_writer_messages")
      .update({ read_at: new Date().toISOString() })
      .eq("assignment_id", data.assignmentId)
      .eq("writer_id", writer.id)
      .eq("sender_type", "staff")
      .is("read_at", null)
      .in("id", data.messageIds);
    if (error) throw error;
    return { ok: true };
  });

export const writerMarkClientChatSeen = createServerFn({ method: "POST" })
  .validator(
    z.object({
      token: z.string().min(20),
      assignmentId: z.string().uuid(),
      messageIds: z.array(z.string().uuid()),
    }),
  )
  .handler(async ({ data }) => {
    const writer = await requireWriterPortalAccess(data.token);
    const { supabase } = await serverDeps();
    if (data.messageIds.length === 0) return { ok: true };
    const { data: assignment } = await supabase
      .from("assignments")
      .select("id")
      .eq("id", data.assignmentId)
      .eq("assigned_writer_id", writer.id)
      .maybeSingle();
    if (!assignment) throw new Error("Assignment not found or no longer assigned to you");
    const { error } = await supabase
      .from("messages")
      .update({ writer_seen_at: new Date().toISOString() })
      .eq("assignment_id", data.assignmentId)
      .is("writer_seen_at", null)
      .in("id", data.messageIds);
    if (error) throw error;
    return { ok: true };
  });

export const sendWriterPrivateMessage = createServerFn({ method: "POST" })
  .validator(
    z
      .object({
        token: z.string().min(20),
        assignmentId: z.string().uuid(),
        body: z.string().trim().max(MAX_CHAT_MESSAGE_CHARACTERS),
        fileIds: z.array(z.string().uuid()).default([]),
        replyToMessageId: z.string().uuid().nullable().default(null),
      })
      .refine((value) => Boolean(value.body) || value.fileIds.length > 0, {
        message: "Write a message or attach a file",
      }),
  )
  .handler(async ({ data }) => {
    const writer = await requireWriterPortalAccess(data.token);
    const { supabase } = await serverDeps();
    const { data: assignment, error: assignmentError } = await supabase
      .from("assignments")
      .select("id, title")
      .eq("id", data.assignmentId)
      .eq("assigned_writer_id", writer.id)
      .maybeSingle();
    if (assignmentError) throw assignmentError;
    if (!assignment) throw new Error("Assignment not found or no longer assigned to you");

    if (data.replyToMessageId) {
      const { data: replyTarget, error: replyError } = await supabase
        .from("assignment_writer_messages")
        .select("id, deleted_at")
        .eq("id", data.replyToMessageId)
        .eq("assignment_id", data.assignmentId)
        .eq("writer_id", writer.id)
        .maybeSingle();
      if (replyError) throw replyError;
      if (!replyTarget || replyTarget.deleted_at) {
        throw new Error("The message you are replying to is no longer available");
      }
    }

    if (data.fileIds.length > 0) {
      const { data: files, error: fileError } = await supabase
        .from("files")
        .select("id")
        .in("id", data.fileIds)
        .eq("assignment_id", data.assignmentId)
        .eq("uploader_type", "writer")
        .eq("uploaded_by_writer_id", writer.id);
      if (fileError) throw fileError;
      if ((files ?? []).length !== data.fileIds.length) {
        throw new Error("Private chat attachment not found");
      }
    }

    const { data: message, error } = await supabase
      .from("assignment_writer_messages")
      .insert({
        assignment_id: data.assignmentId,
        writer_id: writer.id,
        sender_type: "writer",
        sender_id: writer.id,
        sender_name: writer.name,
        body: data.body || null,
        file_id: data.fileIds[0] ?? null,
        reply_to_message_id: data.replyToMessageId,
      })
      .select("id")
      .single();
    if (error) throw error;

    if (data.fileIds.length > 1) {
      const { error: junctionError } = await supabase
        .from("writer_message_files")
        .insert(
          data.fileIds.slice(1).map((fileId) => ({ message_id: message.id, file_id: fileId })),
        );
      if (junctionError) throw junctionError;
    }

    await supabase.from("timeline_events").insert({
      assignment_id: data.assignmentId,
      event_type: "writer_message",
      description: `${writer.name} sent a private message to staff`,
      actor_type: "writer",
      actor_name: writer.name,
      visibility: "internal",
    });

    const { notificationPreview, notifyStaff } = await import("@/lib/push-notifications.server");
    await notifyStaff({
      title: `New writer message from ${writer.name}`,
      body: notificationPreview(
        data.body,
        data.fileIds.length > 0 ? "The writer attached a new file" : assignment.title,
      ),
      url: `/assignments/${assignment.id}?tab=writer-chat`,
      tag: `writer-message-${assignment.id}`,
      category: "writer_message",
    });
    return { ok: true };
  });

export const deleteWriterPrivateMessage = createServerFn({ method: "POST" })
  .validator(
    z.object({
      token: z.string().min(20),
      assignmentId: z.string().uuid(),
      messageId: z.string().uuid(),
    }),
  )
  .handler(async ({ data }) => {
    const writer = await requireWriterPortalAccess(data.token);
    const { supabase } = await serverDeps();
    const { data: message, error: lookupError } = await supabase
      .from("assignment_writer_messages")
      .select("id, sender_type, writer_id, deleted_at")
      .eq("id", data.messageId)
      .eq("assignment_id", data.assignmentId)
      .eq("writer_id", writer.id)
      .maybeSingle();
    if (lookupError) throw lookupError;
    if (!message) throw new Error("Message not found");
    if (message.sender_type !== "writer") throw new Error("You can delete only your messages");
    if (message.deleted_at) return { ok: true };

    const deletedAt = new Date();
    const purgeAfter = new Date(
      deletedAt.getTime() + CHAT_MESSAGE_DELETE_RETENTION_MS,
    ).toISOString();
    const { error } = await supabase
      .from("assignment_writer_messages")
      .update({
        deleted_at: deletedAt.toISOString(),
        deleted_by_type: "writer",
        purge_after: purgeAfter,
      })
      .eq("id", data.messageId)
      .eq("assignment_id", data.assignmentId)
      .eq("writer_id", writer.id)
      .eq("sender_type", "writer")
      .is("deleted_at", null);
    if (error) throw error;

    await supabase.from("timeline_events").insert({
      assignment_id: data.assignmentId,
      event_type: "writer_message_deleted",
      description: `${writer.name} deleted a private message for everyone`,
      actor_type: "writer",
      actor_name: writer.name,
      visibility: "internal",
    });
    return { ok: true };
  });

export const restoreWriterPrivateMessage = createServerFn({ method: "POST" })
  .validator(
    z.object({
      token: z.string().min(20),
      assignmentId: z.string().uuid(),
      messageId: z.string().uuid(),
    }),
  )
  .handler(async ({ data }) => {
    const writer = await requireWriterPortalAccess(data.token);
    const { supabase } = await serverDeps();
    const { data: message, error: lookupError } = await supabase
      .from("assignment_writer_messages")
      .select("id, sender_type, writer_id, deleted_at, deleted_by_type, purge_after")
      .eq("id", data.messageId)
      .eq("assignment_id", data.assignmentId)
      .eq("writer_id", writer.id)
      .maybeSingle();
    if (lookupError) throw lookupError;
    if (!message) throw new Error("Message not found");
    if (message.sender_type !== "writer") throw new Error("You can restore only your messages");
    if (!message.deleted_at) return { ok: true };
    if (message.deleted_by_type !== "writer") {
      throw new Error("Only a message deleted by you can be restored");
    }
    if (!isWithinChatMessageRestoreWindow(message.deleted_at, message.purge_after, Date.now())) {
      throw new Error("The 24-hour restore window has expired");
    }

    const now = new Date().toISOString();
    const { data: restored, error } = await supabase
      .from("assignment_writer_messages")
      .update({ deleted_at: null, deleted_by_type: null, purge_after: null })
      .eq("id", data.messageId)
      .eq("assignment_id", data.assignmentId)
      .eq("writer_id", writer.id)
      .eq("sender_type", "writer")
      .eq("deleted_by_type", "writer")
      .gt("purge_after", now)
      .select("id")
      .maybeSingle();
    if (error) throw error;
    if (!restored) throw new Error("The 24-hour restore window has expired");

    await supabase.from("timeline_events").insert({
      assignment_id: data.assignmentId,
      event_type: "writer_message_restored",
      description: `${writer.name} restored a deleted private message`,
      actor_type: "writer",
      actor_name: writer.name,
      visibility: "internal",
    });
    return { ok: true };
  });

export const editWriterPrivateMessage = createServerFn({ method: "POST" })
  .validator(
    z.object({
      token: z.string().min(20),
      assignmentId: z.string().uuid(),
      messageId: z.string().uuid(),
      body: z.string().trim().min(1).max(MAX_CHAT_MESSAGE_CHARACTERS),
    }),
  )
  .handler(async ({ data }) => {
    const writer = await requireWriterPortalAccess(data.token);
    const { supabase } = await serverDeps();
    const { data: message, error: lookupError } = await supabase
      .from("assignment_writer_messages")
      .select("id, sender_type, writer_id, deleted_at, created_at")
      .eq("id", data.messageId)
      .eq("assignment_id", data.assignmentId)
      .eq("writer_id", writer.id)
      .maybeSingle();
    if (lookupError) throw lookupError;
    if (!message) throw new Error("Message not found");
    if (message.sender_type !== "writer") throw new Error("You can edit only your messages");
    if (message.deleted_at) throw new Error("Deleted messages cannot be edited");
    if (!isWithinChatMessageEditWindow(message.created_at)) {
      throw new Error("Messages can only be edited within 5 minutes of sending");
    }

    const editCutoff = new Date(Date.now() - CHAT_MESSAGE_EDIT_WINDOW_MS).toISOString();
    const { data: updated, error } = await supabase
      .from("assignment_writer_messages")
      .update({ body: data.body, edited_at: new Date().toISOString() })
      .eq("id", data.messageId)
      .eq("assignment_id", data.assignmentId)
      .eq("writer_id", writer.id)
      .eq("sender_type", "writer")
      .is("deleted_at", null)
      .gte("created_at", editCutoff)
      .select("id")
      .maybeSingle();
    if (error) throw error;
    if (!updated) throw new Error("The 5-minute editing window has expired");

    await supabase.from("timeline_events").insert({
      assignment_id: data.assignmentId,
      event_type: "writer_message_edited",
      description: `${writer.name} edited a private message to staff`,
      actor_type: "writer",
      actor_name: writer.name,
      visibility: "internal",
    });
    return { ok: true };
  });

export const updateWriterAssignmentStatus = createServerFn({ method: "POST" })
  .validator(
    z.object({
      token: z.string().min(20),
      assignmentId: z.string().uuid(),
      status: z.enum(["in_progress", "draft_ready"]),
    }),
  )
  .handler(async ({ data }) => {
    const writer = await requireWriterPortalAccess(data.token);
    const { supabase } = await serverDeps();
    const { data: assignment, error: assignmentError } = await supabase
      .from("assignments")
      .select("id, status")
      .eq("id", data.assignmentId)
      .eq("assigned_writer_id", writer.id)
      .maybeSingle();
    if (assignmentError) throw assignmentError;
    if (!assignment) throw new Error("Assignment not found or no longer assigned to you");

    const allowed =
      data.status === "in_progress"
        ? assignment.status === "pending" || assignment.status === "revision"
        : assignment.status === "in_progress";
    if (!allowed) throw new Error("This status change is not allowed for the current assignment");

    const progress = data.status === "in_progress" ? 40 : 70;
    const { data: updated, error } = await supabase
      .from("assignments")
      .update({ status: data.status, progress })
      .eq("id", data.assignmentId)
      .eq("assigned_writer_id", writer.id)
      .eq("status", assignment.status)
      .select("id")
      .maybeSingle();
    if (error) throw error;
    if (!updated) throw new Error("Assignment status changed. Refresh and try again");

    const label = data.status === "in_progress" ? "In Progress" : "In Checking";
    await supabase.from("timeline_events").insert({
      assignment_id: data.assignmentId,
      event_type: "status_changed",
      description: `${writer.writer_code} changed status to ${label}`,
      actor_type: "writer",
      actor_name: writer.name,
      visibility: "shared",
    });
    return { ok: true, status: data.status };
  });
