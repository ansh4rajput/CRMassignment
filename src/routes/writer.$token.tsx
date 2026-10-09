import { createFileRoute, Outlet } from "@tanstack/react-router";
import { PresenceHeartbeat } from "@/components/presence-heartbeat";

export const Route = createFileRoute("/writer/$token")({
  ssr: false,
  component: WriterPortalLayout,
});

function WriterPortalLayout() {
  const { token } = Route.useParams();
  return (
    <>
      <PresenceHeartbeat role="writer" token={token} />
      <Outlet />
    </>
  );
}
