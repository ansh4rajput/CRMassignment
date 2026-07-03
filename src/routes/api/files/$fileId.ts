import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/files/$fileId")({
  server: {
    handlers: {
      GET: async ({ params, request }) => {
        const { db } = await import("@/lib/db.server");
        const { readFile, verifyDownloadToken } = await import("@/lib/storage.server");

        const token = new URL(request.url).searchParams.get("token");
        const verifiedFileId = token ? verifyDownloadToken(token) : null;
        if (!verifiedFileId || verifiedFileId !== params.fileId) {
          return new Response("Forbidden", { status: 403 });
        }

        const file = db
          .prepare("SELECT file_name, storage_path, mime_type FROM files WHERE id = ?")
          .get(params.fileId) as { file_name: string; storage_path: string; mime_type: string | null } | undefined;
        if (!file) return new Response("Not found", { status: 404 });

        let buf: Buffer;
        try {
          buf = await readFile(file.storage_path);
        } catch {
          return new Response("Not found", { status: 404 });
        }

        return new Response(new Uint8Array(buf), {
          headers: {
            "Content-Type": file.mime_type || "application/octet-stream",
            "Content-Disposition": `attachment; filename="${encodeURIComponent(file.file_name)}"`,
            "Content-Length": String(buf.byteLength),
          },
        });
      },
    },
  },
});
