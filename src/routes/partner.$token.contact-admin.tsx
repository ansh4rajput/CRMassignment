import { createFileRoute } from "@tanstack/react-router";
import { PartnerSupportChat } from "@/components/partners/partner-support-chat";

export const Route = createFileRoute("/partner/$token/contact-admin")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Contact Admin — Commission Partner" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: PartnerContactAdminPage,
});

function PartnerContactAdminPage() {
  const { token } = Route.useParams();
  return <PartnerSupportChat token={token} />;
}
