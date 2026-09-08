import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/deadline-reminders/morning")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { handleDeadlineReminderRequest } = await import("@/lib/deadline-reminders.server");
        return handleDeadlineReminderRequest(request, "morning");
      },
    },
  },
});
