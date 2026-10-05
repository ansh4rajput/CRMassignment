import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { getCurrentStaffUser } from "@/lib/staff-auth.functions";
import { AppShell } from "@/components/app-shell";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    const user = await getCurrentStaffUser();
    if (!user) throw redirect({ to: "/auth" });
    return { user };
  },
  component: AuthedLayout,
});

function AuthedLayout() {
  const { user } = Route.useRouteContext();

  return (
    <AppShell userEmail={user?.email ?? null} userId={user?.id ?? null}>
      <Outlet />
    </AppShell>
  );
}
