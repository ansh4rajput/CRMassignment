import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BadgeCheck, Clock, Loader2, XCircle } from "lucide-react";
import { toast } from "sonner";
import { listClientContacts, reviewClientContact, type StaffContactRow } from "@/lib/contacts.functions";
import { REQUIRED_VERIFIED_CONTACTS } from "@/lib/discount";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";

function ContactReview({ contact, onDone }: { contact: StaffContactRow; onDone: () => void }) {
  const review = useServerFn(reviewClientContact);
  const [profile, setProfile] = useState(contact.profile_checked);
  const [whatsapp, setWhatsapp] = useState(contact.whatsapp_active);
  const [note, setNote] = useState(contact.verification_note ?? "");

  const mutation = useMutation({
    mutationFn: (decision: "verify" | "reject" | "reset") =>
      review({ data: { contactId: contact.id, decision, profileChecked: profile, whatsappActive: whatsapp, note } }),
    onSuccess: (res) => {
      toast.success(res.unlocked ? "Verified — the client's discount is now unlocked" : "Saved");
      onDone();
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const search = encodeURIComponent(`${contact.name} ${contact.university}`);
  return (
    <li className="space-y-3 px-4 py-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="font-medium">{contact.name}</span>
        <span className="text-sm text-muted-foreground">{contact.university}</span>
        {contact.status === "verified" && (
          <span className="inline-flex items-center gap-1 text-xs font-medium text-success"><BadgeCheck className="size-3.5" /> Verified</span>
        )}
        {contact.status === "rejected" && (
          <span className="inline-flex items-center gap-1 text-xs font-medium text-destructive"><XCircle className="size-3.5" /> Rejected</span>
        )}
        {contact.status === "pending" && (
          <span className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground"><Clock className="size-3.5" /> To check</span>
        )}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
        <a className="underline" target="_blank" rel="noreferrer" href={`https://wa.me/${contact.phone.replace(/\D/g, "")}`}>
          {contact.phone} (WhatsApp)
        </a>
        {contact.email && <span className="text-muted-foreground">{contact.email}</span>}
        <a className="underline" target="_blank" rel="noreferrer" href={`https://www.google.com/search?q=${search}`}>Google</a>
        <a className="underline" target="_blank" rel="noreferrer" href={`https://www.linkedin.com/search/results/people/?keywords=${search}`}>LinkedIn</a>
      </div>
      {contact.status !== "verified" && (
        <>
          <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
            <label className="flex items-center gap-2">
              <Checkbox checked={profile} onCheckedChange={(v) => setProfile(v === true)} /> Real profile found (LinkedIn/Google)
            </label>
            <label className="flex items-center gap-2">
              <Checkbox checked={whatsapp} onCheckedChange={(v) => setWhatsapp(v === true)} /> WhatsApp account is active
            </label>
          </div>
          <Textarea rows={1} value={note} maxLength={500} placeholder="Note (optional)" onChange={(e) => setNote(e.target.value)} />
          <div className="flex gap-2">
            <Button size="sm" disabled={!profile || !whatsapp || mutation.isPending} onClick={() => mutation.mutate("verify")}>
              {mutation.isPending && <Loader2 className="mr-1.5 size-3.5 animate-spin" />} Verify
            </Button>
            {contact.status === "pending" ? (
              <Button size="sm" variant="outline" disabled={mutation.isPending} onClick={() => mutation.mutate("reject")}>Reject</Button>
            ) : (
              <Button size="sm" variant="outline" disabled={mutation.isPending} onClick={() => mutation.mutate("reset")}>Back to "to check"</Button>
            )}
          </div>
        </>
      )}
      {contact.status === "verified" && (
        <Button size="sm" variant="ghost" disabled={mutation.isPending} onClick={() => mutation.mutate("reset")}>Undo verification</Button>
      )}
    </li>
  );
}

export function StaffContactVerification({ clientId }: { clientId: string }) {
  const queryClient = useQueryClient();
  const load = useServerFn(listClientContacts);
  const queryKey = ["staff-client-contacts", clientId];
  const { data } = useQuery({ queryKey, queryFn: () => load({ data: { clientId } }) });
  if (!data || data.length === 0) return null;

  const verified = data.filter((c) => c.status === "verified").length;
  return (
    <section className="space-y-3">
      <div className="flex items-baseline justify-between">
        <h2 className="text-lg font-semibold">Referred contacts</h2>
        <span className="text-sm text-muted-foreground">{verified} of {REQUIRED_VERIFIED_CONTACTS} verified</span>
      </div>
      <ul className="divide-y divide-border rounded-2xl border border-border bg-card">
        {data.map((c) => (
          <ContactReview key={`${c.id}-${c.status}`} contact={c} onDone={() => queryClient.invalidateQueries({ queryKey })} />
        ))}
      </ul>
    </section>
  );
}
