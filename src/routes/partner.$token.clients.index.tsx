import { createFileRoute } from "@tanstack/react-router";
import { PartnerClientsPage } from "@/routes/partner.$token.clients";

export const Route = createFileRoute("/partner/$token/clients/")({
  ssr: false,
  component: PartnerClientsPage,
});
