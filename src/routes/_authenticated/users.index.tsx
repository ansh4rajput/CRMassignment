import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { listClients, createClient, type ClientRow } from "@/lib/clients.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "@/components/ui/dialog";
import { Plus, Search, Copy, ArrowRight, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { formatDate } from "@/lib/format";
import { clientPortalUrl } from "@/lib/staff";

export const Route = createFileRoute("/_authenticated/users/")({
  head: () => ({ meta: [{ title: "Users — Assignment CRM" }] }),
  component: UsersPage,
});

function UsersPage() {
  const qc = useQueryClient();
  const getClients = useServerFn(listClients);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);

  const { data: clients = [], isLoading } = useQuery({
    queryKey: ["clients-list"],
    queryFn: () => getClients(),
  });

  const filtered = useMemo(() => {
    if (!q.trim()) return clients;
    const s = q.toLowerCase();
    return clients.filter(
      (c) =>
        c.name.toLowerCase().includes(s) ||
        c.phone.toLowerCase().includes(s) ||
        (c.email?.toLowerCase().includes(s) ?? false),
    );
  }, [clients, q]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">Users</h1>
          <p className="mt-1 text-sm text-muted-foreground">Your clients and their portals.</p>
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button className="h-10 rounded-full px-4">
              <Plus className="mr-1.5 size-4" /> New User
            </Button>
          </DialogTrigger>
          <NewUserDialog
            onCreated={() => {
              setOpen(false);
              qc.invalidateQueries({ queryKey: ["clients-list"] });
            }}
          />
        </Dialog>
      </div>

      <div className="relative">
        <Search className="absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          placeholder="Search by name, phone, or email"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="h-11 rounded-xl pl-10"
        />
      </div>

      <div className="card-soft overflow-hidden">
        {isLoading ? (
          <div className="grid place-items-center p-12">
            <Loader2 className="size-5 animate-spin text-muted-foreground" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-sm text-muted-foreground">{q ? "No matches." : "No users yet. Add your first one."}</p>
          </div>
        ) : (
          <>
            {/* Desktop table */}
            <div className="hidden md:block">
              <table className="w-full text-sm">
                <thead className="bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="px-5 py-3 text-left">Name</th>
                    <th className="px-5 py-3 text-left">Phone</th>
                    <th className="px-5 py-3 text-left">Email</th>
                    <th className="px-5 py-3 text-left">Assignments</th>
                    <th className="px-5 py-3 text-left">Created</th>
                    <th className="px-5 py-3"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filtered.map((c) => (
                    <tr key={c.id} className="transition-colors hover:bg-accent/40">
                      <td className="px-5 py-3.5 font-medium">
                        <Link to="/users/$id" params={{ id: c.id }}>{c.name}</Link>
                      </td>
                      <td className="px-5 py-3.5 text-muted-foreground">{c.phone}</td>
                      <td className="px-5 py-3.5 text-muted-foreground">{c.email ?? "—"}</td>
                      <td className="px-5 py-3.5">{c.assignment_count}</td>
                      <td className="px-5 py-3.5 text-muted-foreground">{formatDate(c.created_at)}</td>
                      <td className="px-5 py-3.5 text-right">
                        <div className="flex justify-end gap-2">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              navigator.clipboard.writeText(clientPortalUrl(c.client_token));
                              toast.success("Portal link copied");
                            }}
                          >
                            <Copy className="size-4" />
                          </Button>
                          <Link to="/users/$id" params={{ id: c.id }}>
                            <Button variant="ghost" size="sm"><ArrowRight className="size-4" /></Button>
                          </Link>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {/* Mobile list */}
            <ul className="divide-y divide-border md:hidden">
              {filtered.map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-3 px-4 py-3.5">
                  <Link to="/users/$id" params={{ id: c.id }} className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium">{c.name}</div>
                    <div className="mt-0.5 truncate text-xs text-muted-foreground">
                      {c.phone} · {c.assignment_count} assignments
                    </div>
                  </Link>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      navigator.clipboard.writeText(clientPortalUrl(c.client_token));
                      toast.success("Portal link copied");
                    }}
                  >
                    <Copy className="size-4" />
                  </Button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  );
}

function NewUserDialog({ onCreated }: { onCreated: () => void }) {
  const doCreateClient = useServerFn(createClient);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [createdToken, setCreatedToken] = useState<string | null>(null);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      const client = await doCreateClient({
        data: { name: name.trim(), phone: phone.trim(), email: email.trim() || null },
      });
      setCreatedToken(client.client_token);
      toast.success("Client created");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <DialogContent className="rounded-2xl sm:max-w-md">
      <DialogHeader>
        <DialogTitle>{createdToken ? "Share the portal link" : "New user"}</DialogTitle>
      </DialogHeader>
      {createdToken ? (
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">Share this link privately with the client. No sign-up needed.</p>
          <div className="rounded-xl border border-border bg-muted/40 p-3 font-mono text-xs break-all">
            {clientPortalUrl(createdToken)}
          </div>
          <DialogFooter className="gap-2">
            <Button
              variant="outline"
              className="rounded-full"
              onClick={() => {
                navigator.clipboard.writeText(clientPortalUrl(createdToken));
                toast.success("Copied");
              }}
            >
              <Copy className="mr-1.5 size-4" /> Copy link
            </Button>
            <Button className="rounded-full" onClick={onCreated}>Done</Button>
          </DialogFooter>
        </div>
      ) : (
        <form onSubmit={save} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="name">Name</Label>
            <Input id="name" required value={name} onChange={(e) => setName(e.target.value)} className="h-11 rounded-xl" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="phone">Phone</Label>
            <Input id="phone" required value={phone} onChange={(e) => setPhone(e.target.value)} className="h-11 rounded-xl" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="email">Email (optional)</Label>
            <Input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="h-11 rounded-xl" />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={loading} className="h-11 w-full rounded-full">
              {loading && <Loader2 className="mr-2 size-4 animate-spin" />} Create user & generate link
            </Button>
          </DialogFooter>
        </form>
      )}
    </DialogContent>
  );
}
