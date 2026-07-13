import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getDashboardStats } from "@/lib/dashboard.functions";
import { Users, ClipboardList, CheckCircle2, Clock, ArrowRight } from "lucide-react";
import { StatusBadge } from "@/components/status-badge";
import { formatDate, formatPrice } from "@/lib/format";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => ({ meta: [{ title: "Dashboard — Assignment CRM" }] }),
  component: DashboardPage,
});

function DashboardPage() {
  const getStats = useServerFn(getDashboardStats);
  const stats = useQuery({
    queryKey: ["dashboard-stats"],
    queryFn: () => getStats(),
  });

  const cards = [
    { label: "Total Users", value: stats.data?.users ?? 0, icon: Users, tone: "info" },
    {
      label: "Active Assignments",
      value: stats.data?.active ?? 0,
      icon: ClipboardList,
      tone: "primary",
    },
    { label: "Completed", value: stats.data?.completed ?? 0, icon: CheckCircle2, tone: "success" },
    { label: "Pending", value: stats.data?.pending ?? 0, icon: Clock, tone: "warning" },
  ];

  const toneClass: Record<string, string> = {
    info: "bg-info/10 text-info",
    primary: "bg-primary/10 text-primary",
    success: "bg-success/10 text-success",
    warning: "bg-warning/20 text-foreground",
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">Dashboard</h1>
        <p className="mt-1 text-sm text-muted-foreground">Overview of your workspace.</p>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4">
        {cards.map((c) => (
          <div key={c.label} className="card-soft p-4 md:p-5">
            <div
              className={cn("mb-3 grid size-9 place-items-center rounded-xl", toneClass[c.tone])}
            >
              <c.icon className="size-4" />
            </div>
            <div className="text-2xl font-semibold tracking-tight md:text-3xl">{c.value}</div>
            <div className="mt-1 text-xs text-muted-foreground md:text-sm">{c.label}</div>
          </div>
        ))}
      </div>

      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-semibold">Payments due</h2>
          {stats.data && stats.data.totalDue > 0 && (
            <span className="text-sm font-medium text-warning-foreground">
              {formatPrice(stats.data.totalDue)} total
            </span>
          )}
        </div>
        <div className="card-soft divide-y divide-border overflow-hidden">
          {(stats.data?.paymentsDue ?? []).length === 0 && (
            <div className="p-8 text-center text-sm text-muted-foreground">
              No outstanding payments.
            </div>
          )}
          {stats.data?.paymentsDue.map((a) => (
            <Link
              key={a.id}
              to="/assignments/$id"
              params={{ id: a.id }}
              className="flex items-center justify-between gap-4 px-4 py-3.5 transition-colors hover:bg-accent/50 md:px-5"
            >
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium">{a.title}</div>
                <div className="mt-0.5 truncate text-xs text-muted-foreground">
                  {a.client_name} · Due {formatDate(a.deadline)}
                </div>
              </div>
              <div className="flex items-center gap-3">
                <div className="text-right text-xs">
                  <div className="font-semibold text-warning-foreground">
                    {formatPrice(a.remainingDue)}
                  </div>
                  <div className="text-muted-foreground">of {formatPrice(a.price)}</div>
                </div>
                <ArrowRight className="size-4 text-muted-foreground" />
              </div>
            </Link>
          ))}
        </div>
      </section>

      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-semibold">Recent assignments</h2>
          <Link to="/users" className="text-sm text-muted-foreground hover:text-foreground">
            View all
          </Link>
        </div>
        <div className="card-soft divide-y divide-border overflow-hidden">
          {(stats.data?.recent ?? []).length === 0 && (
            <div className="p-8 text-center text-sm text-muted-foreground">No assignments yet.</div>
          )}
          {stats.data?.recent.map((a) => (
            <Link
              key={a.id}
              to="/assignments/$id"
              params={{ id: a.id }}
              className="flex items-center justify-between gap-4 px-4 py-3.5 transition-colors hover:bg-accent/50 md:px-5"
            >
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium">{a.title}</div>
                <div className="mt-0.5 truncate text-xs text-muted-foreground">
                  {a.client_name} · Due {formatDate(a.deadline)}
                </div>
              </div>
              <div className="flex items-center gap-3">
                <StatusBadge status={a.status} />
                <ArrowRight className="size-4 text-muted-foreground" />
              </div>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
