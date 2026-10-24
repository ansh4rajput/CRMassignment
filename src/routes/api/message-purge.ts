import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/message-purge")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { handleMessagePurgeRequest } = await import("@/lib/message-purge.server");
        return handleMessagePurgeRequest(request);
      },
    },
  },
});
