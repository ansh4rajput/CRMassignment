import { createFileRoute } from "@tanstack/react-router";

const MAX_FILE_SIZE = 50 * 1024 * 1024;

export const Route = createFileRoute("/api/upload")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { db, newId, nowIso } = await import("@/lib/db.server");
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
          const client = db.prepare("SELECT id, name FROM clients WHERE client_token = ?").get(clientToken) as
            | { id: string; name: string }
            | undefined;
          if (!client) return new Response("Invalid or expired link", { status: 403 });
          const assignment = db
            .prepare("SELECT id FROM assignments WHERE id = ? AND client_id = ?")
            .get(assignmentId, client.id);
          if (!assignment) return new Response("Assignment not found", { status: 404 });
          uploaderType = "client";
          uploaderName = client.name;
        } else {
          const token = readSessionCookie();
          const staffUser = token ? findValidSession(token) : null;
          if (!staffUser) return new Response("Unauthorized", { status: 401 });
          uploaderType = "staff";
          uploaderName = staffUser.name;
        }

        const storagePath = buildStoragePath(assignmentId, uploaderType, file.name);
        const buffer = Buffer.from(await file.arrayBuffer());
        await saveFile(storagePath, buffer);

        const id = newId();
        const now = nowIso();
        const tx = db.transaction(() => {
          db.prepare(
            `INSERT INTO files (id, assignment_id, uploader_type, uploader_name, file_name, storage_path, file_size, mime_type, visibility, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          ).run(id, assignmentId, uploaderType, uploaderName, file.name, storagePath, file.size, file.type || null, visibility, now);
          db.prepare(
            `INSERT INTO timeline_events (id, assignment_id, event_type, description, actor_type, actor_name, visibility, created_at)
             VALUES (?, ?, 'file_uploaded', ?, ?, ?, ?, ?)`,
          ).run(newId(), assignmentId, `${uploaderName} uploaded ${file.name}`, uploaderType, uploaderName, visibility, now);
        });
        tx();

        return Response.json({
          id,
          assignmentId,
          fileName: file.name,
          storagePath,
          fileSize: file.size,
          mimeType: file.type || null,
          uploaderType,
          uploaderName,
          visibility,
          createdAt: now,
        });
      },
    },
  },
});
