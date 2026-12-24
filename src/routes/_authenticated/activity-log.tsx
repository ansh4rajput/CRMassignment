import { createFileRoute } from "@tanstack/react-router";
import { CrmActivityPage } from "@/features/crm-admin/components/crm-admin-pages";
export const Route = createFileRoute("/_authenticated/activity-log")({
  head: () => ({ meta: [{ title: "Activity Log — Assignment CRM" }] }),
  component: CrmActivityPage,
});
