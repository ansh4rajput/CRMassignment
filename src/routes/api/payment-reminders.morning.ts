import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/payment-reminders/morning")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { handlePaymentReminderRequest } = await import("@/lib/payment-reminders.server");
        return handlePaymentReminderRequest(request, "morning");
      },
    },
  },
});
