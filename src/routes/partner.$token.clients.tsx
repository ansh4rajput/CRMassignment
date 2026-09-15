import { useState } from "react";
import { createFileRoute, Link, Outlet } from "@tanstack/react-router";
import { ChevronRight, Search, Users } from "lucide-react";
import { PartnerPortalFrame } from "@/components/partners/partner-portal-frame";
import {
  MoneyList,
  PartnerEmpty,
  PartnerPageHeader,
  PartnerStatus,
} from "@/components/partners/partner-ui";
import { Input } from "@/components/ui/input";

export const Route = createFileRoute("/partner/$token/clients")({
  ssr: false,
  head: () => ({ meta: [{ title: "My Clients — Commission Partner" }] }),
  component: PartnerClientsLayout,
});

function PartnerClientsLayout() {
  return <Outlet />;
}

export function PartnerClientsPage() {
  const { token } = Route.useParams();
  const [search, setSearch] = useState("");
  return (
    <PartnerPortalFrame token={token}>
      {(data) => {
        const query = search.trim().toLocaleLowerCase();
        const clients = data.clients.filter((client) =>
          [
            client.name,
            client.email ?? "",
            ...client.assignments.map((assignment) => assignment.id),
          ]
            .join(" ")
            .toLocaleLowerCase()
            .includes(query),
        );
        return (
          <>
            <PartnerPageHeader
              title="My Clients"
              description="Clients assigned to your commission portfolio."
            />
            <div className="mb-5 grid gap-4 sm:grid-cols-3">
              <div className="rounded-2xl border bg-card p-4 text-card-foreground">
                <div className="text-xs text-muted-foreground">Assigned clients</div>
                <div className="mt-1 text-2xl font-bold text-violet-700 dark:text-violet-300">
                  {data.clients.length}
                </div>
              </div>
              <div className="rounded-2xl border bg-card p-4 text-card-foreground">
                <div className="text-xs text-muted-foreground">Active assignments</div>
                <div className="mt-1 text-2xl font-bold">
                  {data.assignments.filter((item) => item.status !== "completed").length}
                </div>
              </div>
              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 dark:border-amber-800 dark:bg-amber-950/40">
                <div className="text-xs text-muted-foreground">Outstanding balance</div>
                <div className="mt-1 text-lg font-bold text-amber-800 dark:text-amber-300">
                  <MoneyList
                    values={data.totals.map((total) => ({
                      currency: total.currency,
                      amount: total.outstanding,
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
                placeholder="Search clients or assignments"
                className="rounded-full bg-background pl-9 text-foreground"
              />
            </div>
            {clients.length === 0 ? (
              <PartnerEmpty>
                <div>
                  <Users className="mx-auto mb-2 size-8" />
                  No matching assigned clients.
                </div>
              </PartnerEmpty>
            ) : (
              <div className="grid gap-4 lg:grid-cols-2">
                {clients.map((client) => {
                  const currencies = [
                    ...new Set(client.assignments.map((assignment) => assignment.currency)),
                  ];
                  const singleAssignment =
                    client.assignments.length === 1 ? client.assignments[0] : null;
                  return (
                    <Link
                      key={client.id}
                      to={
                        singleAssignment
                          ? "/partner/$token/assignment/$assignmentId"
                          : "/partner/$token/clients/$clientId"
                      }
                      params={
                        singleAssignment
                          ? { token, assignmentId: singleAssignment.id }
                          : { token, clientId: client.id }
                      }
                      className="group rounded-2xl border bg-card p-5 text-card-foreground shadow-sm transition hover:-translate-y-0.5 hover:border-violet-300 hover:shadow-md dark:hover:border-violet-700"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <h2 className="font-semibold group-hover:text-violet-700 dark:group-hover:text-violet-300">
                            {client.name}
                          </h2>
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            {client.email || client.phone}
                          </p>
                        </div>
                        <ChevronRight className="size-5 text-violet-600 dark:text-violet-300" />
                      </div>
                      <div className="mt-4 grid grid-cols-3 gap-3 text-sm">
                        <div>
                          <div className="text-[11px] text-muted-foreground">Assignments</div>
                          <div className="mt-1 font-semibold">{client.assignments.length}</div>
                        </div>
                        <div>
                          <div className="text-[11px] text-muted-foreground">Balance</div>
                          <div className="mt-1 font-semibold text-amber-700 dark:text-amber-300">
                            <MoneyList
                              values={currencies.map((currency) => ({
                                currency,
                                amount: client.assignments
                                  .filter((item) => item.currency === currency)
                                  .reduce((sum, item) => sum + item.balance, 0),
                              }))}
                            />
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] text-muted-foreground">Earned</div>
                          <div className="mt-1 font-semibold text-violet-700 dark:text-violet-300">
                            <MoneyList
                              values={currencies.map((currency) => ({
                                currency,
                                amount: client.assignments
                                  .filter((item) => item.currency === currency)
                                  .reduce((sum, item) => sum + item.earnedCommission, 0),
                              }))}
                            />
                          </div>
                        </div>
                      </div>
                      <div className="mt-4 flex flex-wrap gap-1.5">
                        {client.assignments.slice(0, 3).map((assignment) => (
                          <PartnerStatus key={assignment.id} status={assignment.status} />
                        ))}
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}
          </>
        );
      }}
    </PartnerPortalFrame>
  );
}
