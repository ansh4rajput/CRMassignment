import { createFileRoute, Outlet } from "@tanstack/react-router";
import { PushNotificationManager } from "@/components/push-notification-manager";
import { PresenceHeartbeat } from "@/components/presence-heartbeat";

export const Route = createFileRoute("/client/$token")({
  ssr: false,
  component: ClientPortalLayout,
});

function ClientPortalLayout() {
  const { token } = Route.useParams();
  return (
    <>
      <PresenceHeartbeat role="client" token={token} />
      <PushNotificationManager role="client" token={token} />
      <Outlet />
    </>
  );
}
