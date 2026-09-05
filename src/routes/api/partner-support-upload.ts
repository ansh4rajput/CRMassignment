import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/partner-support-upload")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { handlePartnerSupportUpload } = await import("@/lib/partner-support-upload.server");
        return handlePartnerSupportUpload(request);
      },
    },
  },
});
