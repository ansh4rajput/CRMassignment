import { createFileRoute, Outlet } from "@tanstack/react-router";

export const Route = createFileRoute("/client/$token")({
  ssr: false,
  component: () => <Outlet />,
});
