import { createFileRoute, Outlet } from "@tanstack/react-router";

export const Route = createFileRoute("/writer/$token")({
  ssr: false,
  component: () => <Outlet />,
});
