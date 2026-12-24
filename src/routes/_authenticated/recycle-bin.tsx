import { createFileRoute } from "@tanstack/react-router";
import { CrmRecyclePage } from "@/features/crm-admin/components/crm-admin-pages";
export const Route = createFileRoute("/_authenticated/recycle-bin")({
  head: () => ({ meta: [{ title: "Recycle Bin — Assignment CRM" }] }),
  component: CrmRecyclePage,
});
