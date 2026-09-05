import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/partner/$token/")({
  beforeLoad: ({ params }) => {
    throw redirect({ to: "/partner/$token/dashboard", params: { token: params.token } });
  },
});
