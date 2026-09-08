import { createFileRoute, Link } from "@tanstack/react-router";
import { BellRing, CircleDollarSign, ClipboardList, CreditCard, Users } from "lucide-react";
import { PartnerPortalFrame } from "@/components/partners/partner-portal-frame";
import {
  MoneyList,
  PartnerEmpty,
  PartnerMetricCard,
  PartnerPageHeader,
  PartnerStatus,
} from "@/components/partners/partner-ui";
import { Button } from "@/components/ui/button";
import { formatDateTime, formatPrice } from "@/lib/format";

export const Route = createFileRoute("/partner/$token/dashboard")({
  ssr: false,
  head: () => ({ meta: [{ title: "Partner Dashboard — Assignment CRM" }] }),
  component: PartnerDashboardPage,
});

function PartnerDashboardPage() {
  const { token } = Route.useParams();
  return (
    <PartnerPortalFrame token={token}>
      {(data) => {
        const activeAssignments = data.assignments.filter(
          (assignment) => assignment.status !== "completed",
        );
        const recentPayments = data.payments.slice(0, 5);
        const upcomingPayouts = data.payouts
          .filter((payout) => payout.status === "scheduled")
          .slice(0, 5);
        return (
          <>
            <PartnerPageHeader
              title={`Good to see you, ${data.partner.name.split(" ")[0]}`}
              description="Here is the latest activity across your assigned portfolio."
              action={
                data.unreadSupportMessages > 0 ? (
                  <Button
                    asChild
                    variant="outline"
                    className="gap-2 rounded-full border-amber-300 bg-amber-50 dark:border-amber-700 dark:bg-amber-950/40"
                  >
                    <Link to="/partner/$token/contact-admin" params={{ token }}>
                      <BellRing className="size-4" /> {data.unreadSupportMessages} Admin reply
                      {data.unreadSupportMessages === 1 ? "" : "s"}
                    </Link>
                  </Button>
                ) : undefined
              }
            />
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <PartnerMetricCard
                label="Assigned clients"
                icon={<Users className="size-4" />}
                hint="Clients in your portfolio"
              >
                {data.clients.length}
              </PartnerMetricCard>
              <PartnerMetricCard
                label="Active assignments"
                icon={<ClipboardList className="size-4" />}
                tone="green"
                hint="Across assigned clients"
              >
                {activeAssignments.length}
              </PartnerMetricCard>
              <PartnerMetricCard
                label="Payments collected"
                icon={<CreditCard className="size-4" />}
                tone="black"
                hint="All recorded client payments"
              >
                <MoneyList
                  values={data.totals.map((total) => ({
                    currency: total.currency,
                    amount: total.collected,
                  }))}
                />
              </PartnerMetricCard>
              <PartnerMetricCard
                label="Commission payable"
                icon={<CircleDollarSign className="size-4" />}
                tone="gold"
                hint="Earned, excluding paid and scheduled payouts"
              >
                <MoneyList
                  values={data.totals.map((total) => ({
                    currency: total.currency,
                    amount: total.payableCommission,
                  }))}
                />
              </PartnerMetricCard>
            </div>

            <div className="mt-6 grid gap-6 lg:grid-cols-2">
              <section className="rounded-2xl border bg-card p-5 text-card-foreground shadow-sm">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="font-semibold">Assignment progress</h2>
                    <p className="text-xs text-muted-foreground">Current assigned work</p>
                  </div>
                  <Button asChild variant="ghost" size="sm">
                    <Link to="/partner/$token/clients" params={{ token }}>
                      View clients
                    </Link>
                  </Button>
                </div>
                <div className="mt-4 space-y-3">
                  {activeAssignments.length === 0 ? (
                    <PartnerEmpty>No active assignments.</PartnerEmpty>
                  ) : (
                    activeAssignments.slice(0, 6).map((assignment) => (
                      <Link
                        key={assignment.id}
                        to="/partner/$token/assignment/$assignmentId"
                        params={{ token, assignmentId: assignment.id }}
                        className="block rounded-xl border p-3 transition-colors hover:border-violet-300 hover:bg-violet-50/40 dark:hover:border-violet-700 dark:hover:bg-violet-950/30"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="truncate text-sm font-semibold">{assignment.id}</div>
                            <div className="mt-0.5 text-xs text-muted-foreground">
                              {assignment.clientName}
                            </div>
                          </div>
                          <PartnerStatus status={assignment.status} />
                        </div>
                        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-muted">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-violet-600 to-amber-400"
                            style={{ width: `${Math.min(100, Math.max(0, assignment.progress))}%` }}
                          />
                        </div>
                      </Link>
                    ))
                  )}
                </div>
              </section>

              <section className="rounded-2xl border bg-card p-5 text-card-foreground shadow-sm">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="font-semibold">Recent payments</h2>
                    <p className="text-xs text-muted-foreground">
                      Commission is earned when payment is received
                    </p>
                  </div>
                  <Button asChild variant="ghost" size="sm">
                    <Link to="/partner/$token/payments" params={{ token }}>
                      View all
                    </Link>
                  </Button>
                </div>
                <div className="mt-4 divide-y">
                  {recentPayments.length === 0 ? (
                    <PartnerEmpty>No payments recorded yet.</PartnerEmpty>
                  ) : (
                    recentPayments.map((payment) => (
                      <div
                        key={payment.id}
                        className="flex items-center justify-between gap-3 py-3"
                      >
                        <div className="min-w-0">
                          <div className="truncate text-sm font-medium">{payment.clientName}</div>
                          <div className="truncate text-xs text-muted-foreground">
                            {payment.assignmentId} · {formatDateTime(payment.createdAt)}
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="text-sm font-semibold text-emerald-700 dark:text-emerald-300">
                            {formatPrice(payment.amount, payment.currency)}
                          </div>
                          <div className="text-[10px] text-violet-700 dark:text-violet-300">
                            +{formatPrice(payment.commissionEarned, payment.currency)} commission
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </section>
            </div>

            {upcomingPayouts.length > 0 && (
              <section className="mt-6 rounded-2xl border border-amber-200 bg-gradient-to-r from-card to-amber-50 p-5 text-card-foreground shadow-sm dark:border-amber-800 dark:to-amber-950/40">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="font-semibold">Upcoming payouts</h2>
                    <p className="text-xs text-muted-foreground">
                      Approved commission scheduled by Admin
                    </p>
                  </div>
                  <Button asChild variant="outline" size="sm">
                    <Link to="/partner/$token/commissions" params={{ token }}>
                      Open commissions
                    </Link>
                  </Button>
                </div>
                <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {upcomingPayouts.map((payout) => (
                    <div key={payout.id} className="rounded-xl bg-background p-3 text-foreground">
                      <div className="font-semibold text-amber-800 dark:text-amber-300">
                        {formatPrice(payout.amount, payout.currency)}
                      </div>
                      <div className="mt-1 text-xs text-muted-foreground">
                        Scheduled{" "}
                        {payout.scheduledFor ? formatDateTime(payout.scheduledFor) : "date pending"}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </>
        );
      }}
    </PartnerPortalFrame>
  );
}
