import { createFileRoute } from "@tanstack/react-router";

const MAX_FILE_SIZE = 50 * 1024 * 1024;

export const Route = createFileRoute("/api/writer-chat-upload")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const [{ supabase }, storage, writerAuth] = await Promise.all([
          import("@/lib/supabase.server"),
          import("@/lib/storage.server"),
          import("@/lib/writerFun/writer-auth.server"),
        ]);
        let storagePath: string | null = null;
        try {
          const formData = await request.formData();
          const file = formData.get("file");
          const assignmentId = formData.get("assignmentId");
          const writerToken = formData.get("writerToken");
          if (!(file instanceof File) || file.size === 0)
            return new Response("Select a non-empty file", { status: 400 });
          if (file.size > MAX_FILE_SIZE)
            return new Response("File exceeds the 50 MB upload limit", { status: 413 });
          if (typeof assignmentId !== "string" || !assignmentId)
            return new Response("Missing assignment ID", { status: 400 });
          if (typeof writerToken !== "string" || writerToken.length < 20)
            return new Response("Invalid writer token", { status: 401 });

          const { data: writer, error: writerError } = await supabase
            .from("writers")
            .select("id, name, status, portal_password_hash")
            .eq("portal_token_hash", writerAuth.hashWriterPortalToken(writerToken))
            .maybeSingle();
          if (writerError) throw writerError;
          if (!writer || writer.status !== "active")
            return new Response("Invalid or disabled writer link", { status: 403 });
          if (
            writer.portal_password_hash &&
            !(await writerAuth.hasValidWriterPortalSession(writer.id))
          ) {
            return new Response("Writer portal session has expired", { status: 401 });
          }
          const { data: assignment, error: assignmentError } = await supabase
            .from("assignments")
            .select("id")
            .eq("id", assignmentId)
            .eq("assigned_writer_id", writer.id)
            .maybeSingle();
          if (assignmentError) throw assignmentError;
          if (!assignment)
            return new Response("Assignment not found or no longer assigned to you", {
              status: 403,
            });

          storagePath = storage.buildStoragePath(assignmentId, "writer", file.name);
          await storage.saveFile(storagePath, Buffer.from(await file.arrayBuffer()), file.type);
          const { data: fileRow, error: fileError } = await supabase
            .from("files")
            .insert({
              assignment_id: assignmentId,
              uploader_type: "writer",
              uploader_name: writer.name,
              uploaded_by_writer_id: writer.id,
              file_name: file.name,
              storage_path: storagePath,
              file_size: file.size,
              mime_type: file.type || null,
              visibility: "internal",
            })
            .select("id, file_name, file_size, mime_type")
            .single();
          if (fileError) throw fileError;
          await supabase.from("timeline_events").insert({
            assignment_id: assignmentId,
            event_type: "writer_chat_attachment",
            description: `${writer.name} attached ${file.name} in the private writer chat`,
            actor_type: "writer",
            actor_name: writer.name,
            visibility: "internal",
          });
          return Response.json(fileRow);
        } catch (error) {
          if (storagePath) await storage.deleteFiles([storagePath]).catch(() => undefined);
          return new Response(
            error instanceof Error ? error.message : "Writer chat upload failed",
            { status: 500 },
          );
        }
      },
    },
  },
});
