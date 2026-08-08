import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type {
  WriterPortalAssignment,
  WriterPortalHome,
  WriterWordCountReport,
  AssessmentType,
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

async function requireWriterPortalAccess(token: string) {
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
              client_id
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

    const clientIds = [...new Set(assignments.map((assignment) => assignment.client_id))];

    const { data: clients, error: clientError } =
      clientIds.length > 0
        ? await supabase.from("clients").select("id, name").in("id", clientIds)
        : {
            data: [] as {
              id: string;
              name: string;
            }[],
            error: null,
          };

    if (clientError) throw clientError;

    const clientNames = new Map((clients ?? []).map((client) => [client.id, client.name]));

    return {
      writer: {
        id: writer.id,
        writer_code: writer.writer_code,
        name: writer.name,
        email: writer.email,
        status: writer.status as WriterStatus,
      },

      locked,

      assignments: assignments.map((assignment) => ({
        id: assignment.id,
        title: assignment.title,
        status: assignment.status,
        priority: assignment.priority,
        word_count: assignment.word_count == null ? null : Number(assignment.word_count),
        assessment_type: assignment.assessment_type as AssessmentType,
        deadline: assignment.deadline,
        created_at: assignment.created_at,
        client_name: clientNames.get(assignment.client_id) ?? null,
      })),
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

    const [historyResult, uploadedResult, completedResult] = await Promise.all([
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
    ]);
    const { data: history, error: historyError } = historyResult;
    if (historyError) throw historyError;
    if (uploadedResult.error) throw uploadedResult.error;
    if (completedResult.error) throw completedResult.error;

    const allSubmissionRows = [...(uploadedResult.data ?? []), ...(completedResult.data ?? [])];
    const submissionRows = [...new Map(allSubmissionRows.map((file) => [file.id, file])).values()];
    const assignmentIds = [
      ...new Set([
        ...(history ?? []).map((row) => row.assignment_id),
        ...submissionRows.map((file) => file.assignment_id),
      ]),
    ];
    const { data: assignments, error: assignmentsError } = assignmentIds.length
      ? await supabase
          .from("assignments")
          .select("id, title, client_id, status, assigned_writer_id")
          .in("id", assignmentIds)
          .eq("assigned_writer_id", writer.id)
      : { data: [], error: null };
    if (assignmentsError) throw assignmentsError;

    const clientIds = [...new Set((assignments ?? []).map((assignment) => assignment.client_id))];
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
      if (!assignment) return [];
      const wordCount = row.word_count == null ? 0 : Number(row.word_count);
      const assessmentType = row.assessment_type as AssessmentType;
      if (assignment.status !== "cancelled") breakdown[assessmentType] += 1;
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
      inProgressWords: Math.max(assignedWords - completedWords, 0),
      assessmentCount: included.length,
      breakdown,
      assignments: items,
      submissions,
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

    const approvedFileMap = new Map((approvedFiles ?? []).map((file) => [file.id, file]));

    /*
     * Files attached to a message the Writer is already allowed to
     * see (visible_to_writer) are accessible from that chat too,
     * even if they were never separately approved as a Document.
     */
    const chatAttachmentIds = [
      ...new Set((messages ?? []).map((message) => message.file_id).filter((id): id is string => Boolean(id))),
    ];
    const { data: chatFiles, error: chatFilesError } =
      chatAttachmentIds.length > 0
        ? await supabase
            .from("files")
            .select("*")
            .in("id", chatAttachmentIds)
            .eq("assignment_id", assignment.id)
        : { data: [], error: null };
    if (chatFilesError) throw chatFilesError;
    const chatFileMap = new Map((chatFiles ?? []).map((file) => [file.id, file]));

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
        const attachment = message.file_id
          ? (approvedFileMap.get(message.file_id) ?? chatFileMap.get(message.file_id))
          : null;

        return {
          ...message,

          attachment: attachment
            ? {
                id: attachment.id,
                file_name: attachment.file_name,
                file_size: attachment.file_size,
                mime_type: attachment.mime_type,
              }
            : null,
        };
      }),

      /*
       * Documents selected by the administrator.
       */
      files: approvedFiles ?? [],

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
    }),
  )
  .handler(async ({ data }) => {
    const writer = await requireWriterPortalAccess(data.token);

    const { supabase, storage } = await serverDeps();

    /*
     * The assignment must still be assigned to this Writer.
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
     * Check whether the administrator explicitly gave this
     * Writer access to the file.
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
     * Writers may also access files they personally uploaded
     * through the Writer Portal.
     */
    const uploadedByCurrentWriter =
      file.uploader_type === "writer" && file.uploaded_by_writer_id === writer.id;

    /*
     * Writers may also access files attached to a client-chat message
     * they're allowed to see, as long as staff haven't hidden the
     * whole client chat from this writer via the master switch.
     */
    let sharedInVisibleChat = false;
    if (assignment.client_chat_visible_to_writer) {
      const { data: chatMessage, error: chatMessageError } = await supabase
        .from("messages")
        .select("id")
        .eq("assignment_id", data.assignmentId)
        .eq("file_id", data.fileId)
        .eq("visible_to_writer", true)
        .maybeSingle();
      if (chatMessageError) throw chatMessageError;
      sharedInVisibleChat = Boolean(chatMessage);
    }

    if (!approvedByAdministrator && !uploadedByCurrentWriter && !sharedInVisibleChat) {
      throw new Error("You do not have access to this file");
    }

    return {
      url: await storage.getSignedDownloadUrl(file.storage_path),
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
      .select("id, assignment_id, writer_id, sender_type, sender_name, body, file_id, created_at")
      .eq("assignment_id", data.assignmentId)
      .eq("writer_id", writer.id)
      .order("created_at");
    if (error) throw error;

    const fileIds = (messages ?? [])
      .map((message) => message.file_id)
      .filter((id): id is string => Boolean(id));
    const { data: files, error: fileError } = fileIds.length
      ? await supabase.from("files").select("id, file_name, file_size, mime_type").in("id", fileIds)
      : { data: [], error: null };
    if (fileError) throw fileError;
    const fileMap = new Map((files ?? []).map((file) => [file.id, file]));

    return (messages ?? []).map((message) => ({
      ...message,
      attachment: message.file_id ? (fileMap.get(message.file_id) ?? null) : null,
    }));
  });

export const sendWriterPrivateMessage = createServerFn({ method: "POST" })
  .validator(
    z
      .object({
        token: z.string().min(20),
        assignmentId: z.string().uuid(),
        body: z.string().trim().max(4000),
        fileId: z.string().uuid().nullable().optional(),
      })
      .refine((value) => Boolean(value.body || value.fileId), {
        message: "Write a message or attach a file",
      }),
  )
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

    if (data.fileId) {
      const { data: file, error: fileError } = await supabase
        .from("files")
        .select("id")
        .eq("id", data.fileId)
        .eq("assignment_id", data.assignmentId)
        .eq("uploader_type", "writer")
        .eq("uploaded_by_writer_id", writer.id)
        .maybeSingle();
      if (fileError) throw fileError;
      if (!file) throw new Error("Private chat attachment not found");
    }

    const { error } = await supabase.from("assignment_writer_messages").insert({
      assignment_id: data.assignmentId,
      writer_id: writer.id,
      sender_type: "writer",
      sender_id: writer.id,
      sender_name: writer.name,
      body: data.body || null,
      file_id: data.fileId ?? null,
    });
    if (error) throw error;
    await supabase.from("timeline_events").insert({
      assignment_id: data.assignmentId,
      event_type: "writer_message",
      description: `${writer.name} sent a private message to staff`,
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
      description: `${writer.name} changed status to ${label}`,
      actor_type: "writer",
      actor_name: writer.name,
      visibility: "shared",
    });
    return { ok: true, status: data.status };
  });
