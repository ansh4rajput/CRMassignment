import { createFileRoute } from "@tanstack/react-router";
import { AdminPaymentsPage } from "@/features/payments/components/admin-payments-page";

export const Route = createFileRoute("/_authenticated/payments")({
  head: () => ({ meta: [{ title: "Payments — Assignment CRM" }] }),
  component: AdminPaymentsPage,
});
