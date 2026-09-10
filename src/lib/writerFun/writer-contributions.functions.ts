import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

export type WriterContributionHistoryItem = {
  writerId: string;
  writerCode: string;
  writerName: string;
  contributedWordCount: number | null;
  contributionNote: string | null;
  assignedAt: string;
  endedAt: string | null;
  isCurrent: boolean;
  assignmentPeriods: number;
  contributionUpdatedAt: string | null;
};

export type WriterContributionHistoryResponse = {
  assignmentId: string;
  assignmentTitle: string;
  showHistory: boolean;
  items: WriterContributionHistoryItem[];
};

type WriterAssignmentHistoryDbRow = {
  id: string;
  assignment_id: string;
  writer_id: string;
  word_count: number | null;
  assessment_type: string | null;
  assigned_at: string;
  ended_at: string | null;
  end_reason: string | null;
  contributed_word_count: number | null;
  contribution_note: string | null;
  contribution_updated_at: string | null;
};

function timestamp(value: string | null | undefined) {
  if (!value) return 0;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function latestContributionRow(rows: WriterAssignmentHistoryDbRow[]) {
  const rowsWithContribution = rows.filter(
    (row) =>
      row.contributed_word_count != null ||
      Boolean(row.contribution_note?.trim()),
  );

  if (rowsWithContribution.length === 0) return null;

  return [...rowsWithContribution].sort((a, b) => {
    const updateDifference =
      timestamp(b.contribution_updated_at) - timestamp(a.contribution_updated_at);

    if (updateDifference !== 0) return updateDifference;

    return timestamp(b.assigned_at) - timestamp(a.assigned_at);
  })[0];
}

export const getAssignmentWriterContributionHistory = createServerFn({
  method: "GET",
})
  .validator(
    z.object({
      assignmentId: z.string().uuid(),
    }),
  )
  .handler(async ({ data }): Promise<WriterContributionHistoryResponse> => {
    const [{ supabase }, { requireStaffUser }] = await Promise.all([
      import("@/lib/supabase.server"),
      import("@/lib/auth-middleware.server"),
    ]);

    await requireStaffUser();

    const { data: assignment, error: assignmentError } = await supabase
      .from("assignments")
      .select("id, title, assigned_writer_id")
      .eq("id", data.assignmentId)
      .maybeSingle();

    if (assignmentError) throw assignmentError;
    if (!assignment) throw new Error("Assignment not found");

    const { data: history, error: historyError } = await supabase
      .from("writer_assignment_history")
      .select(`
        id,
        assignment_id,
        writer_id,
        word_count,
        assessment_type,
        assigned_at,
        ended_at,
        end_reason,
        contributed_word_count,
        contribution_note,
        contribution_updated_at
      `)
      .eq("assignment_id", data.assignmentId)
      .order("assigned_at", { ascending: true });

    if (historyError) throw historyError;

    const rows = (history ?? []) as WriterAssignmentHistoryDbRow[];
    const writerIds = [...new Set(rows.map((row) => row.writer_id))];

    const { data: writers, error: writersError } = writerIds.length
      ? await supabase
          .from("writers")
          .select("id, writer_code, name")
          .in("id", writerIds)
      : { data: [], error: null };

    if (writersError) throw writersError;

    const writerMap = new Map(
      (writers ?? []).map((writer) => [writer.id, writer]),
    );

    const groupedRows = new Map<string, WriterAssignmentHistoryDbRow[]>();

    for (const row of rows) {
      const current = groupedRows.get(row.writer_id) ?? [];
      current.push(row);
      groupedRows.set(row.writer_id, current);
    }

    const items: WriterContributionHistoryItem[] = [...groupedRows.entries()]
      .map(([writerId, writerRows]) => {
        const sorted = [...writerRows].sort(
          (a, b) => timestamp(a.assigned_at) - timestamp(b.assigned_at),
        );

        const writer = writerMap.get(writerId);
        const isCurrent = assignment.assigned_writer_id === writerId;

        const currentStint = isCurrent
          ? [...sorted]
              .reverse()
              .find((row) => row.ended_at == null) ?? null
          : null;

        const firstStint = sorted[0];
        const lastStint = sorted[sorted.length - 1];
        const contributionRow = latestContributionRow(sorted);

        const assignedAt = isCurrent
          ? currentStint?.assigned_at ?? lastStint.assigned_at
          : firstStint.assigned_at;
        const endedAt = isCurrent ? null : lastStint.ended_at;

        return {
          writerId,
          writerCode: writer?.writer_code ?? "Writer",
          writerName: writer?.name ?? "Unknown Writer",
          contributedWordCount:
            contributionRow?.contributed_word_count == null
              ? null
              : Number(contributionRow.contributed_word_count),
          contributionNote: contributionRow?.contribution_note ?? null,
          assignedAt,
          endedAt,
          isCurrent,
          assignmentPeriods: sorted.length,
          contributionUpdatedAt:
            contributionRow?.contribution_updated_at ?? null,
        };
      })
      .sort((a, b) => {
        if (a.isCurrent !== b.isCurrent) return a.isCurrent ? 1 : -1;
        return timestamp(a.assignedAt) - timestamp(b.assignedAt);
      });

    return {
      assignmentId: assignment.id,
      assignmentTitle: assignment.title,
      // Show only when at least two UNIQUE Writers have worked on the assignment.
      showHistory: items.length > 1,
      items,
    };
  });

export const updateWriterContribution = createServerFn({
  method: "POST",
})
  .validator(
    z.object({
      assignmentId: z.string().uuid(),
      writerId: z.string().uuid(),
      contributionWordCount: z
        .number()
        .int()
        .min(0)
        .max(10_000_000)
        .nullable(),
      contributionNote: z.string().trim().max(4000).nullable(),
    }),
  )
  .handler(async ({ data }) => {
    const [{ supabase }, { requireStaffUser }] = await Promise.all([
      import("@/lib/supabase.server"),
      import("@/lib/auth-middleware.server"),
    ]);

    const staffUser = await requireStaffUser();

    const { data: historyRows, error: historyError } = await supabase
      .from("writer_assignment_history")
      .select(`
        id,
        writer_id,
        contributed_word_count,
        contribution_note,
        contribution_updated_at,
        assigned_at
      `)
      .eq("assignment_id", data.assignmentId)
      .eq("writer_id", data.writerId)
      .order("assigned_at", { ascending: true });

    if (historyError) throw historyError;
    if (!historyRows?.length) {
      throw new Error("Writer contribution history entry not found");
    }

    const typedHistoryRows = historyRows as Array<{
      id: string;
      writer_id: string;
      contributed_word_count: number | null;
      contribution_note: string | null;
      contribution_updated_at: string | null;
      assigned_at: string;
    }>;

    const previousContribution = latestContributionRow(
      typedHistoryRows.map((row) => ({
        id: row.id,
        assignment_id: data.assignmentId,
        writer_id: row.writer_id,
        word_count: null,
        assessment_type: null,
        assigned_at: row.assigned_at,
        ended_at: null,
        end_reason: null,
        contributed_word_count: row.contributed_word_count,
        contribution_note: row.contribution_note,
        contribution_updated_at: row.contribution_updated_at,
      })),
    );

    const { data: writer, error: writerError } = await supabase
      .from("writers")
      .select("id, writer_code, name")
      .eq("id", data.writerId)
      .maybeSingle();

    if (writerError) throw writerError;

    const normalizedNote = data.contributionNote?.trim() || null;
    const now = new Date().toISOString();

    // One contribution is maintained per Writer + Assignment in the Admin UI.
    // If the same Writer has several assignment stints, write the same values
    // to all of that Writer's history rows so no duplicate/conflicting values remain.
    const { data: updatedRows, error: updateError } = await supabase
      .from("writer_assignment_history")
      .update({
        contributed_word_count: data.contributionWordCount,
        contribution_note: normalizedNote,
        contribution_updated_at: now,
        contribution_updated_by_staff_id: staffUser.id,
      })
      .eq("assignment_id", data.assignmentId)
      .eq("writer_id", data.writerId)
      .select("id");

    if (updateError) throw updateError;
    if (!updatedRows?.length) {
      throw new Error("Writer contribution history entry not found");
    }

    const previousWords =
      previousContribution?.contributed_word_count == null
        ? "not added"
        : `${Number(
            previousContribution.contributed_word_count,
          ).toLocaleString()} words`;

    const nextWords =
      data.contributionWordCount == null
        ? "not added"
        : `${data.contributionWordCount.toLocaleString()} words`;

    const previousNote = previousContribution?.contribution_note?.trim() || null;
    const noteChanged = previousNote !== normalizedNote;

    const writerLabel = writer
      ? `${writer.writer_code} · ${writer.name}`
      : "Writer";

    const { error: timelineError } = await supabase
      .from("timeline_events")
      .insert({
        assignment_id: data.assignmentId,
        event_type: "writer_contribution_updated",
        description: noteChanged
          ? `${staffUser.name} updated ${writerLabel}'s contribution from ${previousWords} to ${nextWords} and updated the contribution note`
          : `${staffUser.name} updated ${writerLabel}'s contribution from ${previousWords} to ${nextWords}`,
        actor_type: "staff",
        actor_name: staffUser.name,
        visibility: "internal",
      });

    if (timelineError) {
      console.error(
        "Could not record Writer contribution timeline event",
        timelineError,
      );
    }

    return {
      ok: true,
      contributionWordCount: data.contributionWordCount,
      contributionNote: normalizedNote,
      contributionUpdatedAt: now,
    };
  });
