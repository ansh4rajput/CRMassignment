import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { getClientPortal } from "@/lib/portal.functions";
import { ClientBottomNav } from "@/components/client-bottom-nav";
import { Loader2, User } from "lucide-react";
import { PortalMessageInboxMenu } from "@/components/portal-message-inbox-menu";
import { ThemeMenu } from "@/components/theme-menu";

export const Route = createFileRoute("/client/$token/profile")({
  ssr: false,
  head: () => ({
    meta: [{ title: "Profile — Assignment CRM" }, { name: "robots", content: "noindex, nofollow" }],
  }),
  component: ClientProfilePage,
});

function ClientProfilePage() {
  const { token } = Route.useParams();
  const fetchPortal = useServerFn(getClientPortal);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["client-portal", token],
    queryFn: () => fetchPortal({ data: { token } }),
  });

  if (error || (!isLoading && !data)) {
    return <div className="grid min-h-screen place-items-center p-6"><div className="max-w-sm space-y-3 text-center"><h1 className="text-xl font-semibold">This page is unavailable</h1><p className="text-sm text-muted-foreground">The record may have been removed or your link is no longer valid.</p><button className="text-sm font-medium underline" onClick={()=>void refetch()}>Try again</button></div></div>;
  }
  if (isLoading || !data) {
    return (
      <div className="grid min-h-screen place-items-center">
        <Loader2 className="size-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background pb-24">
      <header className="border-b border-border bg-background/80 backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-4">
          <h1 className="text-xl font-semibold tracking-tight">Profile</h1>
          <div className="flex items-center gap-2">
            <PortalMessageInboxMenu role="client" token={token} />
            <ThemeMenu role="client" token={token} />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-6">
        <div className="card-soft flex items-center gap-4 p-5">
          <div className="grid size-14 shrink-0 place-items-center rounded-full bg-accent text-foreground">
            <User className="size-6" />
          </div>
          <div className="min-w-0">
            <div className="truncate text-lg font-semibold">{data.client.name}</div>
            {data.client.email && (
              <div className="truncate text-sm text-muted-foreground">{data.client.email}</div>
            )}
          </div>
        </div>

        <div className="card-soft mt-4 divide-y divide-border">
          {data.client.phone && (
            <div className="flex items-center justify-between px-5 py-3.5 text-sm">
              <span className="text-muted-foreground">Phone</span>
              <span className="font-medium">{data.client.phone}</span>
            </div>
          )}
          <div className="flex items-center justify-between px-5 py-3.5 text-sm">
            <span className="text-muted-foreground">Active assignments</span>
            <span className="font-medium">{data.assignments.length}</span>
          </div>
        </div>
      </main>

      <ClientBottomNav token={token} active="profile" />
    </div>
  );
}
