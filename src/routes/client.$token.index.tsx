import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { getClientPortal } from "@/lib/portal.functions";
import { StatusBadge } from "@/components/status-badge";
import { ClientContactsCard } from "@/components/client-contacts-card";
import { ClientBottomNav } from "@/components/client-bottom-nav";
import { Input } from "@/components/ui/input";
import { formatDate, formatPrice } from "@/lib/format";
import { ArrowRight, Loader2, PieChart, BarChart3, FileText, Search } from "lucide-react";
import { PortalMessageInboxMenu } from "@/components/portal-message-inbox-menu";
import { ThemeMenu } from "@/components/theme-menu";

export const Route = createFileRoute("/client/$token/")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Your Portal — Assignment CRM" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: ClientPortalPage,
});

const ICONS = [PieChart, BarChart3, FileText];
const ICON_BG = [
  "bg-info/15 text-info",
  "bg-success/15 text-success",
  "bg-warning/15 text-warning-foreground",
];

function ClientPortalPage() {
  const { token } = Route.useParams();
  const fetchPortal = useServerFn(getClientPortal);
  const [search, setSearch] = useState("");

  const { data, isLoading, error } = useQuery({
    queryKey: ["client-portal", token],
    queryFn: () => fetchPortal({ data: { token } }),
  });

  const filteredAssignments = useMemo(() => {
    if (!data) return [];
    const query = search.trim().toLowerCase();
    if (!query) return data.assignments;
    return data.assignments.filter((a) => a.title.toLowerCase().includes(query));
  }, [data, search]);

  if (isLoading) {
    return (
      <div className="grid min-h-screen place-items-center">
        <Loader2 className="size-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="grid min-h-screen place-items-center px-4">
        <div className="max-w-sm text-center">
          <h1 className="text-xl font-semibold">This link doesn't work</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            The link may be incorrect or has been revoked. Please contact us for a new one.
          </p>
        </div>
      </div>
    );
  }

  const firstName = data.client.name.split(" ")[0];

  return (
    <div className="min-h-screen bg-background pb-24">
      <header className="border-b border-border bg-background/80 backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-4">
          <div className="flex items-center gap-2.5">
            <div className="grid size-9 place-items-center rounded-xl bg-primary text-primary-foreground">
              <img src="/images/logo.jpeg" className="size-9" />
            </div>
            <div>
              <div className="text-sm font-semibold">Assignment CRM</div>
              <div className="text-xs text-muted-foreground">Your workspace</div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <PortalMessageInboxMenu role="client" token={token} />
            <ThemeMenu role="client" token={token} />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-6 px-4 py-8">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">
            Welcome, {firstName} <span aria-hidden>👋</span>
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">Choose an assignment to continue.</p>
        </div>

        <ClientContactsCard token={token} />

        <section className="space-y-3">
          <h2 className="text-sm font-medium uppercase tracking-wide text-muted-foreground">
            Your assignments
          </h2>
          {data.assignments.length > 0 && (
            <label className="relative block">
              <span className="sr-only">Search assignments</span>
              <Search className="absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search assignments..."
                className="h-11 rounded-xl pl-10"
              />
            </label>
          )}
          {data.assignments.length === 0 && (
            <div className="card-soft p-8 text-center text-sm text-muted-foreground">
              No assignments yet. We'll add them here as we start.
            </div>
          )}
          {data.assignments.length > 0 && filteredAssignments.length === 0 && (
            <div className="card-soft p-8 text-center text-sm text-muted-foreground">
              No assignments match your search.
            </div>
          )}
          <div className="grid gap-3">
            {filteredAssignments.map((a, i) => {
              const Icon = ICONS[i % ICONS.length];
              return (
                <Link
                  key={a.id}
                  to="/client/$token/assignment/$aid"
                  params={{ token, aid: a.id }}
                  className="card-soft group block p-4 transition-shadow hover:shadow-[var(--shadow-elevated)] md:p-5"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <div
                        className={`grid size-10 shrink-0 place-items-center rounded-xl ${ICON_BG[i % ICON_BG.length]}`}
                      >
                        <Icon className="size-5" />
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-base font-medium">{a.title}</div>
                        <div className="mt-0.5 text-xs text-muted-foreground">
                          {formatDate(a.created_at)}
                        </div>
                      </div>
                    </div>
                    <div className="grid size-9 shrink-0 place-items-center rounded-full bg-accent text-foreground transition-transform group-hover:translate-x-0.5">
                      <ArrowRight className="size-4" />
                    </div>
                  </div>
                  <div className="mt-3 flex items-center justify-between border-t border-border pt-3 text-xs">
                    <div>
                      <div className="text-muted-foreground">Amount</div>
                      <div className="mt-0.5 font-medium">
                        {a.price != null ? formatPrice(a.price, a.currency) : "—"}
                      </div>
                    </div>
                    <div>
                      <div className="text-muted-foreground">Deadline</div>
                      <div className="mt-0.5 font-medium">{formatDate(a.deadline)}</div>
                    </div>
                    <StatusBadge status={a.status} />
                  </div>
                  {a.remainingDue != null && (
                    <div className="mt-2 flex items-center justify-between border-t border-border pt-2 text-xs">
                      <span className="text-muted-foreground">Payment due</span>
                      <span
                        className={`font-medium ${a.remainingDue > 0 ? "text-warning-foreground" : "text-success"}`}
                      >
                        {a.remainingDue > 0
                          ? formatPrice(a.remainingDue, a.currency)
                          : "Paid in full"}
                      </span>
                    </div>
                  )}
                </Link>
              );
            })}
          </div>
        </section>
      </main>

      <ClientBottomNav token={token} active="home" />
    </div>
  );
}
