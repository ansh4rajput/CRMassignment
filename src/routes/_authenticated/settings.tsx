import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { logout } from "@/lib/staff-auth.functions";
import { Button } from "@/components/ui/button";
import { LogOut } from "lucide-react";

export const Route = createFileRoute("/_authenticated/settings")({
  head: () => ({ meta: [{ title: "Settings — Assignment CRM" }] }),
  component: SettingsPage,
});

function SettingsPage() {
  const { user } = Route.useRouteContext();
  const doLogout = useServerFn(logout);
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">Settings</h1>
        <p className="mt-1 text-sm text-muted-foreground">Your account and workspace.</p>
      </div>
      <div className="card-soft space-y-4 p-5">
        <div>
          <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Signed in as
          </div>
          <div className="mt-1 break-all text-sm">{user?.email}</div>
        </div>
        <Button
          variant="outline"
          className="rounded-full"
          onClick={async () => {
            await doLogout();
            window.location.href = "/auth";
          }}
        >
          <LogOut className="mr-1.5 size-4" /> Sign out
        </Button>
      </div>
      <div className="card-soft p-5 text-sm text-muted-foreground">
        <div className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">
          Coming soon
        </div>
        Team roles, notifications, WhatsApp integration, payments, invoices.
      </div>
    </div>
  );
}
