import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type {
    AssignmentWriterAccess,
    WriterOption,
    WriterStatus,
} from "@/lib/writerFun/writers.types";

const prioritySchema = z.enum(["low", "normal", "high", "urgent"]);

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
                    .select("id, assigned_writer_id, assigned_staff, priority")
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
            fileIds: z.array(z.string().uuid()).default([]),
        }),
    )
    .handler(async ({ data }) => {
        const { supabase, requireStaffUser } = await serverDeps();
        const staffUser = await requireStaffUser();

        const { data: writer, error: writerError } = await supabase
            .from("writers")
            .select("id, name, status")
            .eq("id", data.writerId)
            .maybeSingle();
        if (writerError) throw writerError;
        if (!writer || writer.status !== "active") throw new Error("Select an active writer");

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
            })
            .eq("id", data.assignmentId);
        if (assignmentError) throw assignmentError;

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

        await supabase.from("timeline_events").insert({
            assignment_id: data.assignmentId,
            event_type: "writer_assigned",
            description: `${writer.name} was assigned to this assignment`,
            actor_type: "staff",
            actor_name: staffUser.name,
            visibility: "internal",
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
            .select("assigned_writer_id")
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
