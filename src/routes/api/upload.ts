import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/upload")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { handleStaffDirectUpload } = await import("@/lib/staff-upload.server");
        return handleStaffDirectUpload(request);
      },
    },
  },
});
