import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BadgeCheck, Clock, Gift, Loader2, Plus, Trash2, XCircle } from "lucide-react";
import { toast } from "sonner";
import { addClientContact, getClientContacts, removeClientContact } from "@/lib/contacts.functions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";

const STEPS = [
  { key: "name", title: "Contact's name", hint: "Full name of the person you're referring.", placeholder: "e.g. Priya Sharma", required: true },
  { key: "university", title: "Their university", hint: "Where they study.", placeholder: "e.g. University of Auckland", required: true },
  { key: "phone", title: "Phone number", hint: "Include the country code. We check that they're real and reachable on WhatsApp.", placeholder: "+91 98765 43210", required: true },
  { key: "email", title: "Email (optional)", hint: "You can skip this.", placeholder: "name@example.com", required: false },
] as const;

type Draft = Record<(typeof STEPS)[number]["key"], string>;
const EMPTY: Draft = { name: "", university: "", phone: "", email: "" };

function StatusPill({ status }: { status: "pending" | "verified" | "rejected" }) {
  if (status === "verified")
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-success">
        <BadgeCheck className="size-3.5" /> Verified
      </span>
    );
  if (status === "rejected")
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-destructive">
        <XCircle className="size-3.5" /> Couldn't verify
      </span>
    );
  return (
    <span className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground">
      <Clock className="size-3.5" /> Checking
    </span>
  );
}

export function ClientContactsCard({ token }: { token: string }) {
  const queryClient = useQueryClient();
  const load = useServerFn(getClientContacts);
  const add = useServerFn(addClientContact);
  const remove = useServerFn(removeClientContact);
  const queryKey = ["client-contacts", token];
  const { data } = useQuery({ queryKey, queryFn: () => load({ data: { token } }) });

  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState<Draft>(EMPTY);

  const addMutation = useMutation({
    mutationFn: () => add({ data: { token, ...draft } }),
    onSuccess: (next) => {
      queryClient.setQueryData(queryKey, next);
      toast.success("Contact added — we'll verify them shortly");
      setOpen(false);
      setStep(0);
      setDraft(EMPTY);
    },
    onError: (err: Error) => toast.error(err.message),
  });
  const removeMutation = useMutation({
    mutationFn: (contactId: string) => remove({ data: { token, contactId } }),
    onSuccess: (next) => queryClient.setQueryData(queryKey, next),
    onError: (err: Error) => toast.error(err.message),
  });

  if (!data || !data.enabled) return null;
  const current = STEPS[step];
  const value = draft[current.key];
  const last = step === STEPS.length - 1;
  const canContinue = !current.required || value.trim().length >= (current.key === "phone" ? 7 : 2);
  const unlocked = data.verifiedCount >= data.required;

  return (
    <section className="space-y-3 rounded-2xl border border-border bg-card p-5">
      <div className="flex items-start gap-3">
        <div className="grid size-9 shrink-0 place-items-center rounded-xl bg-success/15 text-success">
          <Gift className="size-4" />
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-semibold">
            {data.redeemed ? "Referral discount used" : unlocked ? `${data.percent}% discount unlocked` : `Get ${data.percent}% off`}
          </h2>
          <p className="text-sm text-muted-foreground">
            {data.redeemed
              ? "Thanks for referring your contacts."
              : unlocked
                ? "It's applied automatically when you pay online."
                : `Refer ${data.required} contacts. Once we've verified them, ${data.percent}% comes off your next payment.`}
          </p>
        </div>
      </div>

      <div className="space-y-1.5">
        <div className="flex justify-between text-xs text-muted-foreground">
          <span>{Math.min(data.verifiedCount, data.required)} of {data.required} verified</span>
          <span>{data.contacts.length} added</span>
        </div>
        <Progress value={(Math.min(data.verifiedCount, data.required) / data.required) * 100} />
      </div>

      {data.contacts.length > 0 && (
        <ul className="divide-y divide-border rounded-xl border border-border">
          {data.contacts.map((c, i) => (
            <li key={c.id} className="flex items-center gap-3 px-3 py-2.5">
              <span className="grid size-6 shrink-0 place-items-center rounded-full bg-muted text-xs font-semibold">{i + 1}</span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium">{c.name}</div>
                <div className="truncate text-xs text-muted-foreground">{c.university}</div>
              </div>
              <StatusPill status={c.status} />
              {c.status !== "verified" && (
                <Button variant="ghost" size="icon" className="size-8" aria-label={`Remove ${c.name}`} onClick={() => removeMutation.mutate(c.id)}>
                  <Trash2 className="size-4" />
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}

      {!data.redeemed && (
        <Button variant="outline" className="w-full gap-2" onClick={() => setOpen(true)}>
          <Plus className="size-4" /> Add a contact
        </Button>
      )}

      <Dialog open={open} onOpenChange={(v) => !addMutation.isPending && setOpen(v)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{current.title}</DialogTitle>
            <DialogDescription>{current.hint}</DialogDescription>
          </DialogHeader>
          <Progress value={((step + 1) / STEPS.length) * 100} />
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (!canContinue) return;
              if (last) addMutation.mutate();
              else setStep(step + 1);
            }}
          >
            <Input
              autoFocus
              key={current.key}
              type={current.key === "email" ? "email" : current.key === "phone" ? "tel" : "text"}
              value={value}
              maxLength={current.key === "email" ? 200 : 150}
              placeholder={current.placeholder}
              onChange={(e) => setDraft({ ...draft, [current.key]: e.target.value })}
            />
            <div className="flex justify-between gap-2">
              <Button type="button" variant="ghost" disabled={step === 0 || addMutation.isPending} onClick={() => setStep(step - 1)}>
                Back
              </Button>
              <Button type="submit" disabled={!canContinue || addMutation.isPending}>
                {addMutation.isPending && <Loader2 className="mr-2 size-4 animate-spin" />}
                {last ? (value.trim() ? "Add contact" : "Skip & add") : "Next"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </section>
  );
}
