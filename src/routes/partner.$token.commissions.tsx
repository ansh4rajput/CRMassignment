import { useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { CircleDollarSign, Info, Search } from "lucide-react";
import { PartnerPortalFrame } from "@/components/partners/partner-portal-frame";
import {
  MoneyList,
  PartnerEmpty,
  PartnerMetricCard,
  PartnerPageHeader,
  PartnerStatus,
} from "@/components/partners/partner-ui";
import { Input } from "@/components/ui/input";
import { formatDateTime, formatPrice } from "@/lib/format";

export const Route = createFileRoute("/partner/$token/commissions")({
  ssr: false,
  head: () => ({ meta: [{ title: "Commissions — Commission Partner" }] }),
  component: PartnerCommissionsPage,
});

function PartnerCommissionsPage() {
  const { token } = Route.useParams();
  const [search, setSearch] = useState("");
  return (
    <PartnerPortalFrame token={token}>
      {(data) => {
        const query = search.trim().toLocaleLowerCase();
        const assignments = data.assignments.filter((assignment) =>
          `${assignment.clientName} ${assignment.id}`.toLocaleLowerCase().includes(query),
        );
        const recentMonths = Array.from({ length: 6 }, (_, index) => {
          const date = new Date();
          date.setMonth(date.getMonth() - (5 - index));
          return {
            key: `${date.getFullYear()}-${date.getMonth()}`,
            label: date.toLocaleDateString(undefined, { month: "short" }),
          };
        });
        const monthValues = recentMonths.map((month) => ({
          ...month,
          values: data.totals.map((total) => ({
            currency: total.currency,
            amount: data.payments
              .filter(
                (payment) =>
                  payment.currency === total.currency &&
                  `${new Date(payment.createdAt).getFullYear()}-${new Date(payment.createdAt).getMonth()}` ===
                    month.key,
              )
              .reduce((sum, payment) => sum + payment.commissionEarned, 0),
          })),
        }));
        const maxMonthly = Math.max(
          1,
          ...monthValues.flatMap((month) => month.values.map((value) => value.amount)),
        );
        return (
          <>
            <PartnerPageHeader
              title="Commissions"
              description="Track potential, earned, payable, scheduled, and paid commission."
            />
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <PartnerMetricCard
                label="Potential commission"
                icon={<CircleDollarSign className="size-4" />}
                tone="gold"
                hint="Full commission if assignment balances are paid"
              >
                <MoneyList
                  values={data.totals.map((item) => ({
                    currency: item.currency,
                    amount: item.potentialCommission,
                  }))}
                />
              </PartnerMetricCard>
              <PartnerMetricCard
                label="Earned"
                icon={<CircleDollarSign className="size-4" />}
                tone="green"
                hint="Calculated only from received payments"
              >
                <MoneyList
                  values={data.totals.map((item) => ({
                    currency: item.currency,
                    amount: item.earnedCommission,
                  }))}
                />
              </PartnerMetricCard>
              <PartnerMetricCard
                label="Paid"
                icon={<CircleDollarSign className="size-4" />}
                hint="Completed transfers"
              >
                <MoneyList
                  values={data.totals.map((item) => ({
                    currency: item.currency,
                    amount: item.paidCommission,
                  }))}
                />
              </PartnerMetricCard>
              <PartnerMetricCard
                label="Payable now"
                icon={<CircleDollarSign className="size-4" />}
                tone="black"
                hint="Earned minus paid and scheduled"
              >
                <MoneyList
                  values={data.totals.map((item) => ({
                    currency: item.currency,
                    amount: item.payableCommission,
                  }))}
                />
              </PartnerMetricCard>
            </div>
            <div className="mt-6 grid gap-6 lg:grid-cols-[1.4fr_0.6fr]">
              <section className="rounded-2xl border bg-card p-5 text-card-foreground">
                <h2 className="font-semibold">Commission earned over 6 months</h2>
                <div className="mt-6 flex h-48 items-end gap-3">
                  {monthValues.map((month) => {
                    const totalHeight = Math.max(...month.values.map((value) => value.amount), 0);
                    return (
                      <div
                        key={month.key}
                        className="flex h-full flex-1 flex-col items-center justify-end gap-2"
                      >
                        <div
                          className="w-full rounded-t-lg bg-gradient-to-t from-violet-700 to-violet-400"
                          style={{ height: `${Math.max(3, (totalHeight / maxMonthly) * 100)}%` }}
                          title={month.values
                            .map((value) => formatPrice(value.amount, value.currency))
                            .join(" · ")}
                        />
                        <span className="text-[11px] text-muted-foreground">{month.label}</span>
                      </div>
                    );
                  })}
                </div>
              </section>
              <aside className="rounded-2xl border border-violet-200 bg-gradient-to-br from-violet-50 to-card p-5 dark:border-violet-800 dark:from-violet-950/40">
                <Info className="size-8 text-violet-600 dark:text-violet-300" />
                <h2 className="mt-4 font-semibold">How commission works</h2>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">
                  Commission becomes <b>earned</b> only when a client payment is recorded. Unpaid
                  assignment value remains potential. Admin controls payout scheduling and payment
                  confirmation.
                </p>
              </aside>
            </div>
            <div className="mt-6 flex items-center justify-between gap-3">
              <h2 className="font-semibold">Commission by assignment</h2>
              <div className="relative w-full max-w-sm">
                <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search client or assignment"
                  className="rounded-full bg-background pl-9 text-foreground"
                />
              </div>
            </div>
            <section className="mt-3 overflow-hidden rounded-2xl border bg-card text-card-foreground">
              {assignments.length === 0 ? (
                <PartnerEmpty>No commission records.</PartnerEmpty>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[860px] text-left text-sm">
                    <thead className="bg-muted/60 text-xs text-muted-foreground">
                      <tr>
                        <th className="px-4 py-3">Client</th>
                        <th className="px-4 py-3">Assignment</th>
                        <th className="px-4 py-3">Received</th>
                        <th className="px-4 py-3">Rate</th>
                        <th className="px-4 py-3">Earned</th>
                        <th className="px-4 py-3">Potential</th>
                        <th className="px-4 py-3">Not yet earned</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {assignments.map((assignment) => (
                        <tr key={assignment.id}>
                          <td className="px-4 py-3 font-medium">{assignment.clientName}</td>
                          <td className="px-4 py-3">
                            <Link
                              to="/partner/$token/assignment/$assignmentId"
                              params={{ token, assignmentId: assignment.id }}
                              className="text-violet-700 hover:underline dark:text-violet-300"
                              aria-label="Open assignment"
                            >
                              {assignment.id}
                            </Link>
                          </td>
                          <td className="px-4 py-3">
                            {formatPrice(assignment.paid, assignment.currency)}
                          </td>
                          <td className="px-4 py-3">{assignment.commissionRate}%</td>
                          <td className="px-4 py-3 font-semibold text-emerald-700 dark:text-emerald-300">
                            {formatPrice(assignment.earnedCommission, assignment.currency)}
                          </td>
                          <td className="px-4 py-3 font-semibold">
                            {formatPrice(assignment.potentialCommission, assignment.currency)}
                          </td>
                          <td className="px-4 py-3 text-amber-700 dark:text-amber-300">
                            {formatPrice(assignment.notYetEarned, assignment.currency)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
            <section className="mt-6 rounded-2xl border bg-card p-5 text-card-foreground">
              <h2 className="font-semibold">Payout history</h2>
              <div className="mt-4 space-y-2">
                {data.payouts.length === 0 ? (
                  <PartnerEmpty>No payouts recorded yet.</PartnerEmpty>
                ) : (
                  data.payouts.map((payout) => (
                    <div
                      key={payout.id}
                      className="flex flex-col gap-2 rounded-xl border p-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div>
                        <div className="font-semibold">
                          {formatPrice(payout.amount, payout.currency)}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {payout.reference || payout.note || "Commission payout"}
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <PartnerStatus status={payout.status} />
                        <span className="text-xs text-muted-foreground">
                          {payout.paidAt
                            ? formatDateTime(payout.paidAt)
                            : payout.scheduledFor
                              ? formatDateTime(payout.scheduledFor)
                              : formatDateTime(payout.createdAt)}
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </section>
          </>
        );
      }}
    </PartnerPortalFrame>
  );
}
