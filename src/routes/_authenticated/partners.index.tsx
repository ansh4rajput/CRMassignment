import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { BadgeDollarSign, Copy, Loader2, MessageSquare, Plus, Users } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  createCommissionPartner,
  listCommissionPartners,
  recordCommissionPartnerPayout,
  updateCommissionPartnerAccess,
} from "@/features/partner-support/partner-admin.functions";
import { PartnerDetailsDialog } from "@/features/partner-support/components/partner-details-dialog";
import { CURRENCIES, type CurrencyCode } from "@/lib/format";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/partners/")({
  head: () => ({ meta: [{ title: "Commission Partners — Assignment CRM" }] }),
  component: PartnersPage,
});

function PartnersPage() {
  const loadPartners = useServerFn(listCommissionPartners);
  const createPartner = useServerFn(createCommissionPartner);
  const updateAccess = useServerFn(updateCommissionPartnerAccess);
  const recordPayout = useServerFn(recordCommissionPartnerPayout);
  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [commissionRate, setCommissionRate] = useState("10");
  const [selectedClients, setSelectedClients] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [payoutPartnerId, setPayoutPartnerId] = useState<string | null>(null);
  const [payoutAmount, setPayoutAmount] = useState("");
  const [payoutCurrency, setPayoutCurrency] = useState<CurrencyCode>("USD");
  const [payoutStatus, setPayoutStatus] = useState<"scheduled" | "paid">("scheduled");
  const [payoutDate, setPayoutDate] = useState("");
  const [payoutReference, setPayoutReference] = useState("");
  const [payoutSaving, setPayoutSaving] = useState(false);
  const [selectedPartnerId, setSelectedPartnerId] = useState<string | null>(null);
  const partners = useQuery({
    queryKey: ["commission-partners"],
    queryFn: () => loadPartners(),
  });

  function portalUrl(token: string) {
    return `${window.location.origin}/partner/${encodeURIComponent(token)}/dashboard`;
  }

  function toggleClient(clientId: string) {
    setSelectedClients((current) =>
      current.includes(clientId) ? current.filter((id) => id !== clientId) : [...current, clientId],
    );
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    try {
      const created = await createPartner({
        data: {
          name,
          email: email.trim() || null,
          phone: phone.trim() || null,
          clientIds: selectedClients,
          commissionRate: Number(commissionRate),
        },
      });
      await navigator.clipboard.writeText(portalUrl(created.token));
      toast.success("Partner created and portal link copied");
      setCreateOpen(false);
      setName("");
      setEmail("");
      setPhone("");
      setCommissionRate("10");
      setSelectedClients([]);
      await partners.refetch();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Partner could not be created");
    } finally {
      setSaving(false);
    }
  }

  async function setActive(partnerId: string, isActive: boolean) {
    try {
      await updateAccess({ data: { partnerId, isActive } });
      await partners.refetch();
      toast.success(isActive ? "Partner access enabled" : "Partner access disabled");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Access could not be updated");
    }
  }

  async function submitPayout(event: React.FormEvent) {
    event.preventDefault();
    if (!payoutPartnerId) return;
    setPayoutSaving(true);
    try {
      await recordPayout({
        data: {
          partnerId: payoutPartnerId,
          amount: Number(payoutAmount),
          currency: payoutCurrency,
          status: payoutStatus,
          scheduledFor: payoutDate || null,
          reference: payoutReference.trim() || null,
          note: null,
        },
      });
      setPayoutPartnerId(null);
      setPayoutAmount("");
      setPayoutReference("");
      toast.success(payoutStatus === "paid" ? "Payout recorded as paid" : "Payout scheduled");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Payout could not be recorded");
    } finally {
      setPayoutSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-3">
            <div className="grid size-11 place-items-center rounded-2xl bg-amber-100 text-amber-700">
              <BadgeDollarSign className="size-5" />
            </div>
            <div>
              <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">
                Commission Partners
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Restricted partner access, assigned clients, and Admin support.
              </p>
            </div>
          </div>
        </div>
        <Button onClick={() => setCreateOpen(true)} className="w-full gap-2 rounded-full sm:w-auto">
          <Plus className="size-4" /> Add partner
        </Button>
      </div>

      {partners.isLoading ? (
        <div className="grid min-h-72 place-items-center">
          <Loader2 className="size-6 animate-spin" />
        </div>
      ) : partners.isError ? (
        <div className="card-soft p-8 text-center">
          Commission Partners could not be loaded. Apply the latest database migration, then try
          again.
        </div>
      ) : !partners.data?.partners.length ? (
        <div className="card-soft grid min-h-72 place-items-center p-8 text-center">
          <div>
            <Users className="mx-auto size-9 text-muted-foreground" />
            <h2 className="mt-3 font-semibold">No Commission Partners yet</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Create a restricted account and assign its clients.
            </p>
          </div>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {partners.data.partners.map((partner) => (
            <article key={partner.id} className="card-soft p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      className="font-semibold text-left transition-colors hover:text-violet-700 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 focus-visible:ring-offset-2"
                      onClick={() => setSelectedPartnerId(partner.id)}
                    >
                      {partner.name}
                    </button>
                    {partner.unreadMessages > 0 && (
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                        {partner.unreadMessages} new
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {partner.code} · {partner.email || "No email"}
                  </p>
                </div>
                <Switch
                  checked={partner.isActive}
                  onCheckedChange={(checked) => void setActive(partner.id, checked)}
                  aria-label={`Toggle ${partner.name} access`}
                />
              </div>
              <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl bg-muted/50 p-3 text-center text-xs sm:text-sm">
                <span className="leading-snug">
                  {partner.clientIds.length} assigned client
                  {partner.clientIds.length === 1 ? "" : "s"}
                </span>
                <span className="leading-snug">Starting {partner.defaultCommissionRate}%</span>
                <span
                  className={cn(
                    "leading-snug",
                    partner.isActive ? "text-emerald-700" : "text-muted-foreground",
                  )}
                >
                  {partner.isActive ? "Active" : "Disabled"}
                </span>
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <Button asChild variant="outline" size="sm" className="gap-2 rounded-full">
                  <Link to="/partner-support/$id" params={{ id: partner.id }}>
                    <MessageSquare className="size-3.5" /> Open support
                  </Link>
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-2 rounded-full"
                  onClick={() =>
                    void navigator.clipboard
                      .writeText(portalUrl(partner.token))
                      .then(() => toast.success("Portal link copied"))
                  }
                >
                  <Copy className="size-3.5" /> Copy portal link
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-2 rounded-full border-amber-300 text-amber-800"
                  onClick={() => setPayoutPartnerId(partner.id)}
                >
                  <BadgeDollarSign className="size-3.5" /> Record payout
                </Button>
              </div>
            </article>
          ))}
        </div>
      )}

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
          <form onSubmit={submit}>
            <DialogHeader>
              <DialogTitle>Add Commission Partner</DialogTitle>
            </DialogHeader>
            <div className="mt-5 space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="partner-name">Name</Label>
                <Input
                  id="partner-name"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  required
                  maxLength={120}
                />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="partner-email">Email</Label>
                  <Input
                    id="partner-email"
                    type="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="partner-phone">Phone</Label>
                  <Input
                    id="partner-phone"
                    value={phone}
                    onChange={(event) => setPhone(event.target.value)}
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="partner-rate">Starting commission rate (%)</Label>
                <Input
                  id="partner-rate"
                  type="number"
                  min="0"
                  max="100"
                  step="0.01"
                  value={commissionRate}
                  onChange={(event) => setCommissionRate(event.target.value)}
                  required
                />
                <p className="text-xs leading-5 text-muted-foreground">
                  Existing assignments for selected clients start at this rate. Any assignment
                  created later starts at 0% until Admin edits it.
                </p>
              </div>
              <div>
                <Label>Assigned clients</Label>
                <p className="mt-1 text-xs text-muted-foreground">
                  Only unassigned clients are shown. A client can belong to one Commission Partner
                  at a time.
                </p>
                <div className="mt-2 max-h-52 space-y-1 overflow-y-auto rounded-xl border p-2">
                  {!partners.data?.clients.length ? (
                    <div className="px-3 py-6 text-center text-sm text-muted-foreground">
                      No unassigned clients available.
                    </div>
                  ) : (
                    partners.data.clients.map((client) => (
                      <label
                        key={client.id}
                        className="flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-sm hover:bg-muted"
                      >
                        <input
                          type="checkbox"
                          checked={selectedClients.includes(client.id)}
                          onChange={() => toggleClient(client.id)}
                          className="size-4 accent-violet-600"
                        />
                        {client.name}
                      </label>
                    ))
                  )}
                </div>
              </div>
            </div>
            <DialogFooter className="mt-6">
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={
                  saving ||
                  !name.trim() ||
                  !Number.isFinite(Number(commissionRate)) ||
                  Number(commissionRate) < 0 ||
                  Number(commissionRate) > 100
                }
              >
                {saving && <Loader2 className="size-4 animate-spin" />} Create and copy link
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(payoutPartnerId)}
        onOpenChange={(open) => !open && setPayoutPartnerId(null)}
      >
        <DialogContent className="sm:max-w-md">
          <form onSubmit={submitPayout}>
            <DialogHeader>
              <DialogTitle>Record commission payout</DialogTitle>
            </DialogHeader>
            <div className="mt-5 space-y-4">
              <div className="grid grid-cols-[1fr_130px] gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="payout-amount">Amount</Label>
                  <Input
                    id="payout-amount"
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={payoutAmount}
                    onChange={(event) => setPayoutAmount(event.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="payout-currency">Currency</Label>
                  <select
                    id="payout-currency"
                    value={payoutCurrency}
                    onChange={(event) => setPayoutCurrency(event.target.value as CurrencyCode)}
                    className="h-10 w-full rounded-md border bg-background px-3 text-sm"
                  >
                    {CURRENCIES.map((currency) => (
                      <option key={currency.code} value={currency.code}>
                        {currency.code}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="payout-status">Status</Label>
                <select
                  id="payout-status"
                  value={payoutStatus}
                  onChange={(event) => setPayoutStatus(event.target.value as "scheduled" | "paid")}
                  className="h-10 w-full rounded-md border bg-background px-3 text-sm"
                >
                  <option value="scheduled">Scheduled</option>
                  <option value="paid">Paid now</option>
                </select>
              </div>
              {payoutStatus === "scheduled" && (
                <div className="space-y-1.5">
                  <Label htmlFor="payout-date">Scheduled date</Label>
                  <Input
                    id="payout-date"
                    type="date"
                    value={payoutDate}
                    onChange={(event) => setPayoutDate(event.target.value)}
                  />
                </div>
              )}
              <div className="space-y-1.5">
                <Label htmlFor="payout-reference">Reference</Label>
                <Input
                  id="payout-reference"
                  value={payoutReference}
                  onChange={(event) => setPayoutReference(event.target.value)}
                  placeholder="Bank reference or internal note"
                  maxLength={200}
                />
              </div>
              <p className="text-xs leading-5 text-muted-foreground">
                The server checks that this payout does not exceed earned commission after previous
                paid and scheduled payouts.
              </p>
            </div>
            <DialogFooter className="mt-6">
              <Button type="button" variant="outline" onClick={() => setPayoutPartnerId(null)}>
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={
                  payoutSaving ||
                  !Number.isFinite(Number(payoutAmount)) ||
                  Number(payoutAmount) <= 0
                }
              >
                {payoutSaving && <Loader2 className="size-4 animate-spin" />} Save payout
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <PartnerDetailsDialog
        partnerId={selectedPartnerId}
        open={Boolean(selectedPartnerId)}
        onOpenChange={(open) => {
          if (!open) setSelectedPartnerId(null);
        }}
        onChanged={async () => {
          await partners.refetch();
        }}
      />
    </div>
  );
}
