import { useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Search } from "lucide-react";
import { PartnerPortalFrame } from "@/components/partners/partner-portal-frame";
import { MoneyList, PartnerEmpty, PartnerPageHeader } from "@/components/partners/partner-ui";
import { Input } from "@/components/ui/input";
import { formatDateTime, formatPrice } from "@/lib/format";

export const Route = createFileRoute("/partner/$token/payments")({
  ssr: false,
  head: () => ({ meta: [{ title: "Payments — Commission Partner" }] }),
  component: PartnerPaymentsPage,
});

function PartnerPaymentsPage() {
  const { token } = Route.useParams();
  const [search, setSearch] = useState("");
  return (
    <PartnerPortalFrame token={token}>
      {(data) => {
        const query = search.trim().toLocaleLowerCase();
        const payments = data.payments.filter((payment) =>
          `${payment.clientName} ${payment.assignmentId} ${payment.note ?? ""}`
            .toLocaleLowerCase()
            .includes(query),
        );
        return (
          <>
            <PartnerPageHeader
              title="Payments"
              description="Read-only timeline of payments received from your assigned clients."
            />
            <div className="mb-5 grid gap-4 sm:grid-cols-3">
              <div className="rounded-2xl border bg-card p-4 text-card-foreground">
                <div className="text-xs text-muted-foreground">Total collected</div>
                <div className="mt-1 text-lg font-bold text-emerald-700 dark:text-emerald-300">
                  <MoneyList
                    values={data.totals.map((item) => ({
                      currency: item.currency,
                      amount: item.collected,
                    }))}
                  />
                </div>
              </div>
              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 dark:border-amber-800 dark:bg-amber-950/40">
                <div className="text-xs text-muted-foreground">Outstanding</div>
                <div className="mt-1 text-lg font-bold text-amber-800 dark:text-amber-300">
                  <MoneyList
                    values={data.totals.map((item) => ({
                      currency: item.currency,
                      amount: item.outstanding,
                    }))}
                  />
                </div>
              </div>
              <div className="rounded-2xl border border-violet-200 bg-violet-50 p-4 dark:border-violet-800 dark:bg-violet-950/40">
                <div className="text-xs text-muted-foreground">Commission earned</div>
                <div className="mt-1 text-lg font-bold text-violet-700 dark:text-violet-300">
                  <MoneyList
                    values={data.totals.map((item) => ({
                      currency: item.currency,
                      amount: item.earnedCommission,
                    }))}
                  />
                </div>
              </div>
            </div>
            <div className="relative mb-4 max-w-lg">
              <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search client, assignment, or note"
                className="rounded-full bg-background pl-9 text-foreground"
              />
            </div>
            <section className="overflow-hidden rounded-2xl border bg-card text-card-foreground shadow-sm">
              {payments.length === 0 ? (
                <PartnerEmpty>No matching payments.</PartnerEmpty>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[760px] text-left text-sm">
                    <thead className="bg-muted/60 text-xs text-muted-foreground">
                      <tr>
                        <th className="px-4 py-3">Client</th>
                        <th className="px-4 py-3">Assignment</th>
                        <th className="px-4 py-3">Payment</th>
                        <th className="px-4 py-3">Rate</th>
                        <th className="px-4 py-3">Commission earned</th>
                        <th className="px-4 py-3">Received</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {payments.map((payment) => (
                        <tr key={payment.id} className="hover:bg-muted/30">
                          <td className="px-4 py-3 font-medium">{payment.clientName}</td>
                          <td className="px-4 py-3">
                            <Link
                              to="/partner/$token/assignment/$assignmentId"
                              params={{ token, assignmentId: payment.assignmentId }}
                              className="text-violet-700 hover:underline dark:text-violet-300"
                            >
                              {payment.assignmentId}
                            </Link>
                          </td>
                          <td className="px-4 py-3 font-semibold text-emerald-700 dark:text-emerald-300">
                            {formatPrice(payment.amount, payment.currency)}
                          </td>
                          <td className="px-4 py-3">{payment.commissionRate}%</td>
                          <td className="px-4 py-3 font-semibold text-violet-700 dark:text-violet-300">
                            {formatPrice(payment.commissionEarned, payment.currency)}
                          </td>
                          <td className="px-4 py-3 text-xs text-muted-foreground">
                            {formatDateTime(payment.createdAt)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        );
      }}
    </PartnerPortalFrame>
  );
}
