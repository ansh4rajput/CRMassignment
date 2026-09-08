import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ArrowLeft,
  CircleDollarSign,
  Clock3,
  CreditCard,
  FileText,
  Headphones,
} from "lucide-react";
import { PartnerPortalFrame } from "@/components/partners/partner-portal-frame";
import { PartnerEmpty, PartnerMetricCard, PartnerStatus } from "@/components/partners/partner-ui";
import { Button } from "@/components/ui/button";
import { formatDateTime, formatPrice } from "@/lib/format";

export const Route = createFileRoute("/partner/$token/assignment/$assignmentId")({
  ssr: false,
  head: () => ({ meta: [{ title: "Assignment Details — Commission Partner" }] }),
  component: PartnerAssignmentDetailPage,
});

function PartnerAssignmentDetailPage() {
  const { token, assignmentId } = Route.useParams();
  return (
    <PartnerPortalFrame token={token}>
      {(data) => {
        const assignment = data.assignments.find((item) => item.id === assignmentId);
        if (!assignment)
          return (
            <PartnerEmpty>
              This assignment is not available in your assigned portfolio.
            </PartnerEmpty>
          );
        const payments = data.payments.filter((payment) => payment.assignmentId === assignment.id);
        const stages = ["pending", "in_progress", "draft_ready", "revision", "completed"];
        const currentStage = Math.max(0, stages.indexOf(assignment.status));
        return (
          <>
            <Button asChild variant="ghost" size="sm" className="mb-4 gap-2 rounded-full">
              <Link
                to="/partner/$token/clients/$clientId"
                params={{ token, clientId: assignment.clientId }}
              >
                <ArrowLeft className="size-4" /> Back to {assignment.clientName}
              </Link>
            </Button>
            <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <div className="text-sm font-medium text-violet-700 dark:text-violet-300">{assignment.clientName}</div>
                <h1 className="mt-1 break-all text-3xl font-bold">{assignment.id}</h1>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <PartnerStatus status={assignment.status} />
                  <span className="rounded-full border px-3 py-1 text-xs">
                    Due {assignment.deadline ? formatDateTime(assignment.deadline) : "not set"}
                  </span>
                  <span className="rounded-full bg-muted px-3 py-1 text-xs">Read only</span>
                </div>
              </div>
              <Button asChild variant="outline" className="gap-2 rounded-full">
                <Link to="/partner/$token/contact-admin" params={{ token }}>
                  <Headphones className="size-4" /> Report an issue
                </Link>
              </Button>
            </div>
            <section className="mb-5 rounded-2xl border bg-card p-5 text-card-foreground">
              <div className="grid grid-cols-5 gap-2">
                {stages.map((stage, index) => {
                  const reached = index <= currentStage;
                  return (
                    <div key={stage} className="text-center">
                      <div
                        className={`mx-auto grid size-8 place-items-center rounded-full text-xs font-bold ${reached ? "bg-violet-600 text-white" : "bg-muted text-muted-foreground"}`}
                      >
                        {reached ? "✓" : index + 1}
                      </div>
                      <div className="mt-2 text-[11px] font-medium capitalize">
                        {stage.replaceAll("_", " ")}
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="mt-4 h-2 overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-violet-600 to-amber-400"
                  style={{ width: `${Math.max(5, assignment.progress)}%` }}
                />
              </div>
              <div className="mt-1 text-right text-xs text-muted-foreground">
                {assignment.progress}% progress
              </div>
            </section>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <PartnerMetricCard label="Assignment price" icon={<FileText className="size-4" />}>
                {formatPrice(assignment.price, assignment.currency)}
              </PartnerMetricCard>
              <PartnerMetricCard
                label="Amount paid"
                icon={<CreditCard className="size-4" />}
                tone="green"
              >
                {formatPrice(assignment.paid, assignment.currency)}
              </PartnerMetricCard>
              <PartnerMetricCard label="Remaining" icon={<Clock3 className="size-4" />} tone="gold">
                {formatPrice(assignment.balance, assignment.currency)}
              </PartnerMetricCard>
              <PartnerMetricCard
                label="Your commission"
                icon={<CircleDollarSign className="size-4" />}
              >
                {formatPrice(assignment.earnedCommission, assignment.currency)}
              </PartnerMetricCard>
            </div>
            <div className="mt-6 grid gap-6 lg:grid-cols-2">
              <section className="rounded-2xl border bg-card p-5 text-card-foreground">
                <h2 className="font-semibold">Assignment information</h2>
                <dl className="mt-4 divide-y text-sm">
                  <div className="grid grid-cols-[130px_1fr] gap-3 py-2">
                    <dt className="text-muted-foreground">Client</dt>
                    <dd>{assignment.clientName}</dd>
                  </div>
                  <div className="grid grid-cols-[130px_1fr] gap-3 py-2">
                    <dt className="text-muted-foreground">Description</dt>
                    <dd>{assignment.description || "No description provided"}</dd>
                  </div>
                  <div className="grid grid-cols-[130px_1fr] gap-3 py-2">
                    <dt className="text-muted-foreground">Commission rate</dt>
                    <dd>{assignment.commissionRate}%</dd>
                  </div>
                  <div className="grid grid-cols-[130px_1fr] gap-3 py-2">
                    <dt className="text-muted-foreground">Calculation</dt>
                    <dd>
                      {formatPrice(
                        Math.min(assignment.price, assignment.paid),
                        assignment.currency,
                      )}{" "}
                      × {assignment.commissionRate}% ={" "}
                      <b className="text-violet-700 dark:text-violet-300">
                        {formatPrice(assignment.earnedCommission, assignment.currency)}
                      </b>
                    </dd>
                  </div>
                  <div className="grid grid-cols-[130px_1fr] gap-3 py-2">
                    <dt className="text-muted-foreground">Last updated</dt>
                    <dd>{formatDateTime(assignment.updatedAt)}</dd>
                  </div>
                </dl>
              </section>
              <section className="rounded-2xl border bg-card p-5 text-card-foreground">
                <h2 className="font-semibold">Payment timeline</h2>
                <div className="mt-4 space-y-4">
                  {payments.length === 0 ? (
                    <PartnerEmpty>No payments received yet.</PartnerEmpty>
                  ) : (
                    payments.map((payment) => (
                      <div key={payment.id} className="flex gap-3">
                        <div className="mt-1 size-3 shrink-0 rounded-full bg-emerald-500 ring-4 ring-emerald-100" />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <div className="text-sm font-medium">Payment received</div>
                              <div className="text-xs text-muted-foreground">
                                {formatDateTime(payment.createdAt)}
                              </div>
                            </div>
                            <div className="text-right">
                              <div className="text-sm font-semibold">
                                {formatPrice(payment.amount, payment.currency)}
                              </div>
                              <div className="text-[10px] text-violet-700 dark:text-violet-300">
                                +{formatPrice(payment.commissionEarned, payment.currency)}
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
                {assignment.balance > 0 && (
                  <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm dark:border-amber-800 dark:bg-amber-950/40">
                    <b>Expected payment:</b> {formatPrice(assignment.balance, assignment.currency)}
                    {assignment.deadline ? ` by ${formatDateTime(assignment.deadline)}` : ""}
                  </div>
                )}
              </section>
            </div>
          </>
        );
      }}
    </PartnerPortalFrame>
  );
}
