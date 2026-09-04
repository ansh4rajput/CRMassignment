import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/writer-chat-upload")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { handleWriterDirectUpload } = await import("@/lib/writer-upload.server");
        return handleWriterDirectUpload(request, "chat");
      },
    },
  },
});
