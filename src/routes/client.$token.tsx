import { createFileRoute, Outlet } from "@tanstack/react-router";
import { PushNotificationManager } from "@/components/push-notification-manager";

export const Route = createFileRoute("/client/$token")({
  ssr: false,
  component: ClientPortalLayout,
});

function ClientPortalLayout() {
  const { token } = Route.useParams();
  return (
    <>
      <PushNotificationManager role="client" token={token} />
      <Outlet />
    </>
  );
}
