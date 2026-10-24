import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const prioritySchema = z.enum(["low", "normal", "high", "urgent"]);

const assessmentTypeSchema = z.enum(["dissertation", "ppt", "poster", "other"]);

const workItemSchema = z.string().trim().min(1).max(200);

export type WriterHandoffWriter = {
  id: string;
  writer_code: string;
  name: string;
};

export type WriterHistoricalAttachment = {
  id: string;
  file_name: string;
  file_size: number;
  mime_type: string | null;

  prompt_checked?: boolean | null;
  ai_content_removed?: boolean | null;
  properties_removed?: boolean | null;
  figures_sourced?: boolean | null;
};

export type WriterHistoricalMessage = {
  id: string;
  assignment_id: string;
  writer_id: string;

  sender_type: "staff" | "writer";
  sender_name: string;

  body: string | null;

  file_id: string | null;

  delivered_at: string | null;
  read_at: string | null;

  reply_to_message_id: string | null;

  deleted_at: string | null;
  deleted_by_type: "staff" | "writer" | null;

  edited_at: string | null;

  created_at: string;

  attachment: WriterHistoricalAttachment | null;
  attachments: WriterHistoricalAttachment[];
};

export type WriterHandoffHistoryItem = {
  history_id: string;

  writer: WriterHandoffWriter;

  assigned_at: string;
  ended_at: string;

  message_count: number;
};

export type WriterHandoffContext = {
  handoff: {
    id: string;

    from_writer: WriterHandoffWriter;
    to_writer: WriterHandoffWriter;

    handoff_note: string | null;

    completed_work: string[];
    assigned_work: string[];

    share_previous_chat: boolean;
    share_previous_files: boolean;

    created_at: string;
  };

  previous_writers: WriterHandoffHistoryItem[];
};

async function adminDeps() {
  const [{ supabase }, { requireStaffUser }] = await Promise.all([
    import("@/lib/supabase.server"),
    import("@/lib/auth-middleware.server"),
  ]);

  return {
    supabase,
    requireStaffUser,
  };
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
}

export const reassignWriterWithHandoff = createServerFn({
  method: "POST",
})
  .validator(
    z.object({
      assignmentId: z.string().uuid(),

      fromWriterId: z.string().uuid(),

      toWriterId: z.string().uuid(),

      priority: prioritySchema,

      wordCount: z.number().int().positive().max(10_000_000).nullable(),

      assessmentType: assessmentTypeSchema,

      fileIds: z.array(z.string().uuid()).default([]),

      handoffNote: z.string().trim().max(4000).nullable(),

      completedWork: z.array(workItemSchema).max(50).default([]),

      assignedWork: z.array(workItemSchema).max(50).default([]),

      sharePreviousChat: z.boolean(),

      sharePreviousFiles: z.boolean(),
    }),
  )
  .handler(async ({ data }) => {
    const { supabase, requireStaffUser } = await adminDeps();

    const staff = await requireStaffUser();

    if (data.fromWriterId === data.toWriterId) {
      throw new Error("Select a different Writer");
    }

    if (data.sharePreviousFiles && !data.sharePreviousChat) {
      throw new Error("Previous files require previous conversation access");
    }

    const [
      { data: assignment, error: assignmentError },
      { data: fromWriter, error: fromWriterError },
      { data: toWriter, error: toWriterError },
    ] = await Promise.all([
      supabase
        .from("assignments")
        .select("id, title, assigned_writer_id")
        .eq("id", data.assignmentId)
        .maybeSingle(),

      supabase
        .from("writers")
        .select("id, writer_code, name")
        .eq("id", data.fromWriterId)
        .maybeSingle(),

      supabase
        .from("writers")
        .select("id, writer_code, name, status")
        .eq("id", data.toWriterId)
        .maybeSingle(),
    ]);

    if (assignmentError) {
      throw assignmentError;
    }

    if (fromWriterError) {
      throw fromWriterError;
    }

    if (toWriterError) {
      throw toWriterError;
    }

    if (!assignment) {
      throw new Error("Assignment not found");
    }

    if (assignment.assigned_writer_id !== data.fromWriterId) {
      throw new Error("The assigned Writer changed. Refresh and try again.");
    }

    if (!fromWriter) {
      throw new Error("Current Writer not found");
    }

    if (!toWriter || toWriter.status !== "active") {
      throw new Error("Select an active Writer");
    }

    const { data: handoffId, error: handoffError } = await supabase.rpc(
      "reassign_writer_with_handoff",
      {
        p_assignment_id: data.assignmentId,

        p_from_writer_id: data.fromWriterId,

        p_to_writer_id: data.toWriterId,

        p_staff_id: staff.id,

        p_priority: data.priority,

        p_word_count: data.wordCount,

        p_assessment_type: data.assessmentType,

        p_file_ids: data.fileIds,

        p_handoff_note: data.handoffNote,

        p_completed_work: data.completedWork,

        p_assigned_work: data.assignedWork,

        p_share_previous_chat: data.sharePreviousChat,

        p_share_previous_files: data.sharePreviousFiles,
      },
    );

    if (handoffError) {
      throw new Error(`Unable to reassign Writer: ${handoffError.message}`);
    }

    /*
     * Timeline and push notification occur after the atomic
     * database transaction.
     *
     * Failure here should NOT tell the administrator that
     * reassignment itself failed.
     */
    try {
      await supabase.from("timeline_events").insert({
        assignment_id: data.assignmentId,

        event_type: "writer_reassigned",

        description: `${fromWriter.name} → ${toWriter.name}. ` + `Writer handoff created.`,

        actor_type: "staff",
        actor_name: staff.name,
        visibility: "internal",
      });
    } catch (error) {
      console.error("Writer handoff timeline insert failed", error);
    }

    try {
      const { notifyWriter } = await import("@/lib/push-notifications.server");

      const workPreview =
        data.assignedWork.length > 0 ? data.assignedWork.slice(0, 3).join(", ") : assignment.title;

      await notifyWriter(toWriter.id, data.assignmentId, {
        title: "Assignment handed over to you",

        body:
          data.assignedWork.length > 0
            ? `Your work: ${workPreview}`
            : `You are now assigned: ${assignment.title}`,

        tag: `writer-handoff-${data.assignmentId}`,

        category: "assignment",
      });
    } catch (error) {
      console.error("Writer handoff notification failed", error);
    }

    return {
      ok: true,

      handoffId: typeof handoffId === "string" ? handoffId : null,
    };
  });

export const getWriterHandoffContext = createServerFn({
  method: "GET",
})
  .validator(
    z.object({
      token: z.string().min(20),

      assignmentId: z.string().uuid(),
    }),
  )
  .handler(async ({ data }): Promise<WriterHandoffContext | null> => {
    const { requireWriterPortalAccess } = await import("@/lib/writerFun/writer-portal.functions");

    const writer = await requireWriterPortalAccess(data.token);

    const { supabase } = await adminDeps();

    /*
     * This must still be the CURRENT Writer.
     */
    const { data: assignment, error: assignmentError } = await supabase
      .from("assignments")
      .select("id, assigned_writer_id")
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
     * Latest handoff INTO the current Writer.
     */
    const { data: handoff, error: handoffError } = await supabase
      .from("writer_handoffs")
      .select(
        `
            id,
            assignment_id,
            from_writer_id,
            to_writer_id,
            handoff_note,
            completed_work,
            assigned_work,
            share_previous_chat,
            share_previous_files,
            created_at
          `,
      )
      .eq("assignment_id", data.assignmentId)
      .eq("to_writer_id", writer.id)
      .order("created_at", {
        ascending: false,
      })
      .limit(1)
      .maybeSingle();

    if (handoffError) {
      throw handoffError;
    }

    /*
     * First Writer = no handoff card.
     */
    if (!handoff) {
      return null;
    }

    const { data: histories, error: historiesError } = handoff.share_previous_chat
      ? await supabase
          .from("writer_assignment_history")
          .select(
            `
                  id,
                  writer_id,
                  assigned_at,
                  ended_at
                `,
          )
          .eq("assignment_id", data.assignmentId)
          .not("ended_at", "is", null)
          .lte("ended_at", handoff.created_at)
          .order("assigned_at", {
            ascending: true,
          })
      : {
          data: [],
          error: null,
        };

    if (historiesError) {
      throw historiesError;
    }

    const writerIds = [
      ...new Set([
        handoff.from_writer_id,
        handoff.to_writer_id,
        ...(histories ?? []).map((history) => history.writer_id),
      ]),
    ];

    const { data: writerRows, error: writersError } = await supabase
      .from("writers")
      .select("id, writer_code, name")
      .in("id", writerIds);

    if (writersError) {
      throw writersError;
    }

    const writerMap = new Map(
      (writerRows ?? []).map((row) => [
        row.id,
        {
          id: row.id,
          writer_code: row.writer_code,
          name: row.name,
        } satisfies WriterHandoffWriter,
      ]),
    );

    const fromWriter = writerMap.get(handoff.from_writer_id);

    const toWriter = writerMap.get(handoff.to_writer_id);

    if (!fromWriter || !toWriter) {
      throw new Error("Writer handoff information is incomplete");
    }

    const historyWithCounts = await Promise.all(
      (histories ?? []).map(async (history) => {
        if (!history.ended_at) {
          return null;
        }

        const { count, error } = await supabase
          .from("assignment_writer_messages")
          .select("id", {
            count: "exact",
            head: true,
          })
          .eq("assignment_id", data.assignmentId)
          .eq("writer_id", history.writer_id)
          .gte("created_at", history.assigned_at)
          .lte("created_at", history.ended_at);

        if (error) {
          throw error;
        }

        const historyWriter = writerMap.get(history.writer_id);

        if (!historyWriter) {
          return null;
        }

        return {
          history_id: history.id,

          writer: historyWriter,

          assigned_at: history.assigned_at,

          ended_at: history.ended_at,

          message_count: count ?? 0,
        } satisfies WriterHandoffHistoryItem;
      }),
    );

    return {
      handoff: {
        id: handoff.id,

        from_writer: fromWriter,

        to_writer: toWriter,

        handoff_note: handoff.handoff_note,

        completed_work: asStringArray(handoff.completed_work),

        assigned_work: asStringArray(handoff.assigned_work),

        share_previous_chat: Boolean(handoff.share_previous_chat),

        share_previous_files: Boolean(handoff.share_previous_files),

        created_at: handoff.created_at,
      },

      previous_writers: historyWithCounts.filter(
        (item): item is WriterHandoffHistoryItem => item !== null,
      ),
    };
  });

export const getWriterPreviousConversation = createServerFn({
  method: "GET",
})
  .validator(
    z.object({
      token: z.string().min(20),

      assignmentId: z.string().uuid(),

      historyId: z.string().uuid(),
    }),
  )
  .handler(async ({ data }) => {
    const { requireWriterPortalAccess } = await import("@/lib/writerFun/writer-portal.functions");

    const currentWriter = await requireWriterPortalAccess(data.token);

    const { supabase } = await adminDeps();

    const { data: assignment, error: assignmentError } = await supabase
      .from("assignments")
      .select("id, assigned_writer_id")
      .eq("id", data.assignmentId)
      .eq("assigned_writer_id", currentWriter.id)
      .maybeSingle();

    if (assignmentError) {
      throw assignmentError;
    }

    if (!assignment) {
      throw new Error("Assignment not found or no longer assigned to you");
    }

    /*
     * Current Writer must explicitly have been given
     * previous-chat visibility.
     */
    const { data: handoff, error: handoffError } = await supabase
      .from("writer_handoffs")
      .select("id, created_at, share_previous_chat")
      .eq("assignment_id", data.assignmentId)
      .eq("to_writer_id", currentWriter.id)
      .order("created_at", {
        ascending: false,
      })
      .limit(1)
      .maybeSingle();

    if (handoffError) {
      throw handoffError;
    }

    if (!handoff || !handoff.share_previous_chat) {
      throw new Error("Previous Writer conversation is not available");
    }

    const { data: history, error: historyError } = await supabase
      .from("writer_assignment_history")
      .select(
        `
          id,
          writer_id,
          assigned_at,
          ended_at
        `,
      )
      .eq("id", data.historyId)
      .eq("assignment_id", data.assignmentId)
      .not("ended_at", "is", null)
      .maybeSingle();

    if (historyError) {
      throw historyError;
    }

    if (!history || !history.ended_at) {
      throw new Error("Previous Writer history not found");
    }

    /*
     * Prevent future/irrelevant history from being returned.
     */
    if (new Date(history.ended_at).getTime() > new Date(handoff.created_at).getTime()) {
      throw new Error("This conversation is not part of the handoff history");
    }

    const { data: previousWriter, error: writerError } = await supabase
      .from("writers")
      .select("id, writer_code, name")
      .eq("id", history.writer_id)
      .maybeSingle();

    if (writerError) {
      throw writerError;
    }

    if (!previousWriter) {
      throw new Error("Previous Writer not found");
    }

    const { data: messages, error: messageError } = await supabase
      .from("assignment_writer_messages")
      .select(
        `
          id,
          assignment_id,
          writer_id,
          sender_type,
          sender_name,
          body,
          file_id,
          delivered_at,
          read_at,
          reply_to_message_id,
          deleted_at,
          deleted_by_type,
          edited_at,
          created_at
        `,
      )
      .eq("assignment_id", data.assignmentId)
      .eq("writer_id", history.writer_id)
      .gte("created_at", history.assigned_at)
      .lte("created_at", history.ended_at)
      .order("created_at", {
        ascending: true,
      });

    if (messageError) {
      throw messageError;
    }

    const visibleMessages = (messages ?? []).filter((message) => !message.deleted_at);
    const messageIds = visibleMessages.map((message) => message.id);

    const legacyFileIds = visibleMessages
      .map((message) => message.file_id)
      .filter((id): id is string => Boolean(id));

    const [
      { data: legacyFiles, error: legacyFileError },
      { data: junctionRows, error: junctionError },
    ] = await Promise.all([
      legacyFileIds.length > 0
        ? supabase
            .from("files")
            .select(
              `
                id,
                file_name,
                file_size,
                mime_type,
                prompt_checked,
                ai_content_removed,
                properties_removed,
                figures_sourced
              `,
            )
            .in("id", legacyFileIds)
        : Promise.resolve({
            data: [],
            error: null,
          }),

      messageIds.length > 0
        ? supabase
            .from("writer_message_files")
            .select(
              `
                message_id,
                files(
                  id,
                  file_name,
                  file_size,
                  mime_type,
                  prompt_checked,
                  ai_content_removed,
                  properties_removed,
                  figures_sourced
                )
              `,
            )
            .in("message_id", messageIds)
        : Promise.resolve({
            data: [],
            error: null,
          }),
    ]);

    if (legacyFileError) {
      throw legacyFileError;
    }

    if (junctionError) {
      throw junctionError;
    }

    const legacyFileMap = new Map((legacyFiles ?? []).map((file) => [file.id, file]));

    const extraByMessageId = new Map<string, WriterHistoricalAttachment[]>();

    for (const row of junctionRows ?? []) {
      if (!row.files) {
        continue;
      }

      const list = extraByMessageId.get(row.message_id) ?? [];

      list.push(row.files as unknown as WriterHistoricalAttachment);

      extraByMessageId.set(row.message_id, list);
    }

    const historicalMessages = (messages ?? []).map((message) => {
      if (message.deleted_at) {
        return {
          ...message,
          body: null,
          file_id: null,
          attachment: null,
          attachments: [],
        } as WriterHistoricalMessage;
      }

      const legacy = message.file_id ? (legacyFileMap.get(message.file_id) ?? null) : null;

      return {
        ...message,

        attachment: legacy as WriterHistoricalAttachment | null,

        attachments: [
          ...(legacy ? [legacy as WriterHistoricalAttachment] : []),

          ...(extraByMessageId.get(message.id) ?? []),
        ],
      } as WriterHistoricalMessage;
    });

    return {
      history: {
        id: history.id,

        assigned_at: history.assigned_at,

        ended_at: history.ended_at,

        writer: {
          id: previousWriter.id,

          writer_code: previousWriter.writer_code,

          name: previousWriter.name,
        },
      },

      messages: historicalMessages,
    };
  });
