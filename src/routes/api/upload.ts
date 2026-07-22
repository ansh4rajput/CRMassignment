import { createFileRoute } from "@tanstack/react-router";

const MAX_FILE_SIZE = 50 * 1024 * 1024;

export const Route = createFileRoute("/api/upload")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { supabase } = await import("@/lib/supabase.server");
        const { readSessionCookie, findValidSession } = await import("@/lib/auth.server");
        const { buildStoragePath, saveFile } = await import("@/lib/storage.server");

        const formData = await request.formData();
        const file = formData.get("file");
        const assignmentId = formData.get("assignmentId");
        const clientToken = formData.get("clientToken");
        const visibility = formData.get("visibility") === "internal" ? "internal" : "shared";

        if (!(file instanceof File)) return new Response("Missing file", { status: 400 });
        if (typeof assignmentId !== "string" || !assignmentId) {
          return new Response("Missing assignmentId", { status: 400 });
        }
        if (file.size > MAX_FILE_SIZE) return new Response("File too large", { status: 413 });

        let uploaderType: "staff" | "client";
        let uploaderName: string;

        if (typeof clientToken === "string" && clientToken) {
          const { data: client } = await supabase
            .from("clients")
            .select("id, name")
            .eq("client_token", clientToken)
            .maybeSingle();
          if (!client) return new Response("Invalid or expired link", { status: 403 });
          const { data: assignment } = await supabase
            .from("assignments")
            .select("id")
            .eq("id", assignmentId)
            .eq("client_id", client.id)
            .maybeSingle();
          if (!assignment) return new Response("Assignment not found", { status: 404 });
          uploaderType = "client";
          uploaderName = client.name;
        } else {
          const token = readSessionCookie();
          const staffUser = token ? await findValidSession(token) : null;
          if (!staffUser) return new Response("Unauthorized", { status: 401 });
          uploaderType = "staff";
          uploaderName = staffUser.name;
        }

        const storagePath = buildStoragePath(assignmentId, uploaderType, file.name);
        const buffer = Buffer.from(await file.arrayBuffer());
        await saveFile(storagePath, buffer, file.type);

        const { data: fileRow, error } = await supabase
          .from("files")
          .insert({
            assignment_id: assignmentId,
            uploader_type: uploaderType,
            uploader_name: uploaderName,
            file_name: file.name,
            storage_path: storagePath,
            file_size: file.size,
            mime_type: file.type || null,
            visibility,
          })
          .select("id, created_at")
          .single();
        if (error) throw error;

        await supabase.from("timeline_events").insert({
          assignment_id: assignmentId,
          event_type: "file_uploaded",
          description: `${uploaderName} uploaded ${file.name}`,
          actor_type: uploaderType,
          actor_name: uploaderName,
          visibility,
        });

        return Response.json({
          id: fileRow.id,
          assignmentId,
          fileName: file.name,
          storagePath,
          fileSize: file.size,
          mimeType: file.type || null,
          uploaderType,
          uploaderName,
          visibility,
          createdAt: fileRow.created_at,
        });
      },
    },
  },
});
