import { createFileRoute, Link } from "@tanstack/react-router";
import { Calendar, Headphones, Mail, Phone, ShieldCheck, UserRound } from "lucide-react";
import { PartnerPortalFrame } from "@/components/partners/partner-portal-frame";
import { PartnerPageHeader } from "@/components/partners/partner-ui";
import { Button } from "@/components/ui/button";
import { formatDateTime } from "@/lib/format";

export const Route = createFileRoute("/partner/$token/profile")({
  ssr: false,
  head: () => ({ meta: [{ title: "Profile — Commission Partner" }] }),
  component: PartnerProfilePage,
});

function PartnerProfilePage() {
  const { token } = Route.useParams();
  return (
    <PartnerPortalFrame token={token}>
      {(data) => (
        <>
          <PartnerPageHeader
            title="Partner Profile"
            description="Your restricted Commission Partner account details."
          />
          <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
            <section className="rounded-2xl border bg-card p-6 text-card-foreground shadow-sm">
              <div className="flex items-center gap-4">
                <div className="grid size-16 place-items-center rounded-2xl bg-gradient-to-br from-violet-600 to-violet-400 text-xl font-bold text-white">
                  {data.partner.name
                    .split(/\s+/)
                    .slice(0, 2)
                    .map((part) => part[0])
                    .join("")
                    .toUpperCase()}
                </div>
                <div>
                  <h2 className="text-xl font-semibold">{data.partner.name}</h2>
                  <p className="text-sm text-amber-700 dark:text-amber-300">{data.partner.code}</p>
                </div>
              </div>
              <dl className="mt-6 divide-y">
                <div className="flex items-center gap-3 py-4">
                  <Mail className="size-4 text-violet-600 dark:text-violet-300" />
                  <div>
                    <dt className="text-xs text-muted-foreground">Email</dt>
                    <dd className="text-sm">{data.partner.email || "Not provided"}</dd>
                  </div>
                </div>
                <div className="flex items-center gap-3 py-4">
                  <Phone className="size-4 text-violet-600 dark:text-violet-300" />
                  <div>
                    <dt className="text-xs text-muted-foreground">Phone</dt>
                    <dd className="text-sm">{data.partner.phone || "Not provided"}</dd>
                  </div>
                </div>
                <div className="flex items-center gap-3 py-4">
                  <Calendar className="size-4 text-violet-600 dark:text-violet-300" />
                  <div>
                    <dt className="text-xs text-muted-foreground">Partner since</dt>
                    <dd className="text-sm">{formatDateTime(data.partner.createdAt)}</dd>
                  </div>
                </div>
                <div className="flex items-center gap-3 py-4">
                  <UserRound className="size-4 text-violet-600 dark:text-violet-300" />
                  <div>
                    <dt className="text-xs text-muted-foreground">Default commission rate</dt>
                    <dd className="text-sm">{data.partner.defaultCommissionRate}%</dd>
                  </div>
                </div>
              </dl>
            </section>
            <aside className="space-y-4">
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 dark:border-emerald-800 dark:bg-emerald-950/40">
                <ShieldCheck className="size-7 text-emerald-700 dark:text-emerald-300" />
                <h2 className="mt-3 font-semibold">Restricted read-only access</h2>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">
                  You can monitor assigned clients, assignments, payments, and commission. You
                  cannot change operational or financial records.
                </p>
              </div>
              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 dark:border-amber-800 dark:bg-amber-950/40">
                <Headphones className="size-7 text-amber-700 dark:text-amber-300" />
                <h2 className="mt-3 font-semibold">Need to update your details?</h2>
                <p className="mt-2 text-sm text-muted-foreground">
                  Contact Admin so the change remains verified and auditable.
                </p>
                <Button
                  asChild
                  className="mt-4 w-full gap-2 rounded-xl bg-violet-600 text-white hover:bg-violet-700"
                >
                  <Link to="/partner/$token/contact-admin" params={{ token }}>
                    <Headphones className="size-4" /> Contact Admin
                  </Link>
                </Button>
              </div>
            </aside>
          </div>
        </>
      )}
    </PartnerPortalFrame>
  );
}
