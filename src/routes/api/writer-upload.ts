import { createFileRoute } from "@tanstack/react-router";

const MAX_FILE_SIZE = 50 * 1024 * 1024;

export const Route = createFileRoute("/api/writer-upload")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const [{ supabase }, storage, writerAuth] =
          await Promise.all([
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

          if (!(file instanceof File)) {
            return new Response("Missing file", {
              status: 400,
            });
          }

          if (
            typeof assignmentId !== "string" ||
            !assignmentId
          ) {
            return new Response("Missing assignment ID", {
              status: 400,
            });
          }

          if (
            typeof writerToken !== "string" ||
            writerToken.length < 20
          ) {
            return new Response("Invalid Writer token", {
              status: 401,
            });
          }

          if (file.size === 0) {
            return new Response("The selected file is empty", {
              status: 400,
            });
          }

          if (file.size > MAX_FILE_SIZE) {
            return new Response(
              "File exceeds the 50 MB upload limit",
              {
                status: 413,
              },
            );
          }

          const tokenHash =
            writerAuth.hashWriterPortalToken(writerToken);

          const {
            data: writer,
            error: writerError,
          } = await supabase
            .from("writers")
            .select(
              "id, name, status, portal_password_hash",
            )
            .eq("portal_token_hash", tokenHash)
            .maybeSingle();

          if (writerError) {
            throw writerError;
          }

          if (!writer || writer.status !== "active") {
            return new Response(
              "Invalid or disabled Writer link",
              {
                status: 403,
              },
            );
          }

          if (writer.portal_password_hash) {
            const unlocked =
              await writerAuth.hasValidWriterPortalSession(
                writer.id,
              );

            if (!unlocked) {
              return new Response(
                "Writer Portal session has expired",
                {
                  status: 401,
                },
              );
            }
          }

          const {
            data: assignment,
            error: assignmentError,
          } = await supabase
            .from("assignments")
            .select("id")
            .eq("id", assignmentId)
            .eq("assigned_writer_id", writer.id)
            .maybeSingle();

          if (assignmentError) {
            throw assignmentError;
          }

          if (!assignment) {
            return new Response(
              "Assignment not found or no longer assigned to you",
              {
                status: 403,
              },
            );
          }

          storagePath = storage.buildStoragePath(
            assignmentId,
            "writer",
            file.name,
          );

          const buffer = Buffer.from(
            await file.arrayBuffer(),
          );

          await storage.saveFile(
            storagePath,
            buffer,
            file.type,
          );

          const {
            data: fileRow,
            error: fileError,
          } = await supabase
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

              // Do not expose Writer submissions directly
              // to the client.
              visibility: "internal",
            })
            .select("*")
            .single();

          if (fileError) {
            throw fileError;
          }

          const { error: timelineError } = await supabase
            .from("timeline_events")
            .insert({
              assignment_id: assignmentId,
              event_type: "writer_submission",
              description: `${writer.name} submitted ${file.name}`,
              actor_type: "writer",
              actor_name: writer.name,
              visibility: "internal",
            });

          if (timelineError) {
            console.error(
              "Unable to create Writer submission timeline event:",
              timelineError,
            );
          }

          return Response.json({
            ok: true,
            file: fileRow,
          });
        } catch (error) {
          // Remove the stored object when the database insert fails.
          if (storagePath) {
            try {
              await storage.deleteFiles([storagePath]);
            } catch (cleanupError) {
              console.error(
                "Unable to remove failed Writer upload:",
                cleanupError,
              );
            }
          }

          console.error("Writer upload failed:", error);

          return new Response(
            error instanceof Error
              ? error.message
              : "Writer upload failed",
            {
              status: 500,
            },
          );
        }
      },
    },
  },
});
