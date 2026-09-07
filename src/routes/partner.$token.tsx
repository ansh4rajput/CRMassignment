import { createFileRoute, Outlet } from "@tanstack/react-router";

export const Route = createFileRoute("/partner/$token")({
  ssr: false,
  component: () => <Outlet />,
});
