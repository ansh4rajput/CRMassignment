import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, CircleDollarSign, ClipboardList, CreditCard, Wallet } from "lucide-react";
import { PartnerPortalFrame } from "@/components/partners/partner-portal-frame";
import {
  MoneyList,
  PartnerEmpty,
  PartnerMetricCard,
  PartnerStatus,
} from "@/components/partners/partner-ui";
import { Button } from "@/components/ui/button";
import { formatDateTime, formatPrice } from "@/lib/format";

export const Route = createFileRoute("/partner/$token/clients/$clientId")({
  ssr: false,
  head: () => ({ meta: [{ title: "Client Details — Commission Partner" }] }),
  component: PartnerClientDetailPage,
});

function PartnerClientDetailPage() {
  const { token, clientId } = Route.useParams();

  return (
    <PartnerPortalFrame token={token}>
      {(data) => {
        const client = data.clients.find((item) => item.id === clientId);
        if (!client) {
          return <PartnerEmpty>This client is not assigned to your portfolio.</PartnerEmpty>;
        }

        const currencies = [...new Set(client.assignments.map((item) => item.currency))];
        const values = (field: "price" | "paid" | "balance" | "earnedCommission") =>
          currencies.map((currency) => ({
            currency,
            amount: client.assignments
              .filter((item) => item.currency === currency)
              .reduce((sum, item) => sum + item[field], 0),
          }));
        const payments = data.payments.filter((payment) => payment.clientId === client.id);

        return (
          <>
            <Button asChild variant="ghost" size="sm" className="mb-4 gap-2 rounded-full">
              <Link to="/partner/$token/clients" params={{ token }}>
                <ArrowLeft className="size-4" /> Back to clients
              </Link>
            </Button>

            <div className="mb-6">
              <div className="flex items-center gap-3">
                <h1 className="text-3xl font-bold">{client.name}</h1>
                <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                  {client.status}
                </span>
              </div>
              <p className="mt-1 text-sm text-muted-foreground">
                {client.email || "No email"} · {client.phone || "No phone"} ·{" "}
                {client.assignments.length} assignment{client.assignments.length === 1 ? "" : "s"} ·
                Commission varies by assignment
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <PartnerMetricCard
                label="Assignment value"
                icon={<ClipboardList className="size-4" />}
              >
                <MoneyList values={values("price")} />
              </PartnerMetricCard>
              <PartnerMetricCard
                label="Amount paid"
                icon={<CreditCard className="size-4" />}
                tone="green"
              >
                <MoneyList values={values("paid")} />
              </PartnerMetricCard>
              <PartnerMetricCard label="Remaining" icon={<Wallet className="size-4" />} tone="gold">
                <MoneyList values={values("balance")} />
              </PartnerMetricCard>
              <PartnerMetricCard
                label="Commission earned"
                icon={<CircleDollarSign className="size-4" />}
              >
                <MoneyList values={values("earnedCommission")} />
              </PartnerMetricCard>
            </div>

            <div className="mt-6 grid gap-6 lg:grid-cols-[1.35fr_0.65fr]">
              <section className="rounded-2xl border bg-card p-5 text-card-foreground">
                <h2 className="font-semibold">Assignments</h2>
                <div className="mt-4 space-y-3">
                  {client.assignments.length === 0 ? (
                    <PartnerEmpty>No assignments.</PartnerEmpty>
                  ) : (
                    client.assignments.map((assignment) => (
                      <Link
                        key={assignment.id}
                        to="/partner/$token/assignment/$assignmentId"
                        params={{ token, assignmentId: assignment.id }}
                        className="block rounded-xl border p-4 hover:border-violet-300"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <div className="break-all font-medium">{assignment.id}</div>
                            <div className="mt-1 text-xs text-muted-foreground">
                              Due {assignment.deadline ? formatDateTime(assignment.deadline) : "not set"}
                            </div>
                          </div>
                          <PartnerStatus status={assignment.status} />
                        </div>

                        <div className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                          <div>
                            Price
                            <br />
                            <b>{formatPrice(assignment.price, assignment.currency)}</b>
                          </div>
                          <div>
                            Paid
                            <br />
                            <b className="text-emerald-700 dark:text-emerald-300">
                              {formatPrice(assignment.paid, assignment.currency)}
                            </b>
                          </div>
                          <div>
                            Commission rate
                            <br />
                            <b className="text-violet-700 dark:text-violet-300">{assignment.commissionRate}%</b>
                          </div>
                          <div>
                            Commission earned
                            <br />
                            <b className="text-violet-700 dark:text-violet-300">
                              {formatPrice(assignment.earnedCommission, assignment.currency)}
                            </b>
                          </div>
                        </div>
                      </Link>
                    ))
                  )}
                </div>
              </section>

              <section className="rounded-2xl border bg-card p-5 text-card-foreground">
                <h2 className="font-semibold">Payment timeline</h2>
                <div className="mt-4 space-y-4">
                  {payments.length === 0 ? (
                    <PartnerEmpty>No payments yet.</PartnerEmpty>
                  ) : (
                    payments.slice(0, 8).map((payment) => (
                      <div key={payment.id} className="border-l-2 border-emerald-400 pl-3">
                        <div className="text-sm font-medium">
                          {formatPrice(payment.amount, payment.currency)} received
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {formatDateTime(payment.createdAt)}
                        </div>
                        <div className="mt-1 text-[11px] text-violet-700 dark:text-violet-300">
                          {payment.commissionRate}% ·{" "}
                          {formatPrice(payment.commissionEarned, payment.currency)} earned
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </section>
            </div>
          </>
        );
      }}
    </PartnerPortalFrame>
  );
}
