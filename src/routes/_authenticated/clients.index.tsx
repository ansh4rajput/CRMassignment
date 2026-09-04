import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { listClients, createClient, deleteClient } from "@/lib/clients.functions";
import { UserActionsMenu } from "@/components/users/user-actions-menu";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Plus, Search, Copy, Loader2, Trash2, TriangleAlert, X } from "lucide-react";
import { toast } from "sonner";
import { formatDate } from "@/lib/format";
import { clientPortalUrl } from "@/lib/staff";

export const Route = createFileRoute("/_authenticated/clients/")({
  head: () => ({ meta: [{ title: "Clients — Assignment CRM" }] }),
  component: ClientsPage,
});

function ClientsPage() {
  const qc = useQueryClient();
  const getClients = useServerFn(listClients);
  const doDeleteClient = useServerFn(deleteClient);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [isBulkDeleteOpen, setIsBulkDeleteOpen] = useState(false);
  const [isBulkDeleting, setIsBulkDeleting] = useState(false);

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

  const allSelected = filtered.length > 0 && filtered.every((c) => selectedIds.has(c.id));
  const selectedAssignmentCount = clients
    .filter((c) => selectedIds.has(c.id))
    .reduce((sum, c) => sum + (c.assignment_count ?? 0), 0);

  function toggleSelected(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleSelectAll() {
    setSelectedIds((prev) => {
      if (allSelected) return new Set();
      return new Set(filtered.map((c) => c.id));
    });
  }

  async function bulkDelete() {
    setIsBulkDeleting(true);
    const targets = clients.filter((c) => selectedIds.has(c.id));
    const succeeded: string[] = [];
    const failed: { name: string; reason: string }[] = [];

    for (const client of targets) {
      try {
        await doDeleteClient({ data: { id: client.id } });
        succeeded.push(client.name);
      } catch (err) {
        failed.push({
          name: client.name,
          reason: err instanceof Error ? err.message : "Failed",
        });
      }
    }

    setIsBulkDeleting(false);
    setIsBulkDeleteOpen(false);
    setSelectedIds(new Set());
    qc.invalidateQueries({ queryKey: ["clients-list"] });

    if (failed.length === 0) {
      toast.success(`Deleted ${succeeded.length} client${succeeded.length === 1 ? "" : "s"}`);
    } else {
      const skippedList = failed.map((f) => `${f.name} (${f.reason})`).join(", ");
      toast.error(`Deleted ${succeeded.length} of ${targets.length}. Skipped: ${skippedList}`);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">Clients</h1>
          <p className="mt-1 text-sm text-muted-foreground">Your clients and their portals.</p>
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button className="h-10 rounded-full px-4">
              <Plus className="mr-1.5 size-4" /> New Client
            </Button>
          </DialogTrigger>
          <NewClientDialog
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

      {selectedIds.size > 0 && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-muted/40 px-4 py-2.5">
          <span className="text-sm font-medium">{selectedIds.size} selected</span>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => setSelectedIds(new Set())}>
              <X className="size-3.5" /> Clear
            </Button>
            <Button variant="destructive" size="sm" onClick={() => setIsBulkDeleteOpen(true)}>
              <Trash2 className="size-3.5" /> Delete selected
            </Button>
          </div>
        </div>
      )}

      <div className="card-soft overflow-hidden">
        {isLoading ? (
          <div className="grid place-items-center p-12">
            <Loader2 className="size-5 animate-spin text-muted-foreground" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-sm text-muted-foreground">
              {q ? "No matches." : "No clients yet. Add your first one."}
            </p>
          </div>
        ) : (
          <>
            {/* Desktop table */}
            <div className="hidden md:block">
              <table className="w-full text-sm">
                <thead className="bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="w-10 px-5 py-3 text-left">
                      <Checkbox
                        checked={allSelected}
                        onCheckedChange={toggleSelectAll}
                        aria-label="Select all"
                      />
                    </th>
                    <th className="px-5 py-3 text-left">Name</th>
                    <th className="px-5 py-3 text-left">Phone</th>
                    <th className="px-5 py-3 text-left">Email</th>
                    <th className="px-5 py-3 text-left">Assignments</th>
                    <th className="px-5 py-3 text-left">Created</th>
                    <th className="px-5 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filtered.map((c) => (
                    <tr key={c.id} className="transition-colors hover:bg-accent/40">
                      <td className="px-5 py-3.5">
                        <Checkbox
                          checked={selectedIds.has(c.id)}
                          onCheckedChange={() => toggleSelected(c.id)}
                          aria-label={`Select ${c.name}`}
                        />
                      </td>
                      <td className="px-5 py-3.5 font-medium">
                        <Link to="/clients/$id" params={{ id: c.id }}>
                          {c.name}
                        </Link>
                      </td>
                      <td className="px-5 py-3.5 text-muted-foreground">{c.phone}</td>
                      <td className="px-5 py-3.5 text-muted-foreground">{c.email ?? "—"}</td>
                      <td className="px-5 py-3.5">{c.assignment_count}</td>
                      <td className="px-5 py-3.5 text-muted-foreground">
                        {formatDate(c.created_at)}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <UserActionsMenu user={c} />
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
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <Checkbox
                      checked={selectedIds.has(c.id)}
                      onCheckedChange={() => toggleSelected(c.id)}
                      aria-label={`Select ${c.name}`}
                    />
                    <Link to="/clients/$id" params={{ id: c.id }} className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium">{c.name}</div>
                      <div className="mt-0.5 truncate text-xs text-muted-foreground">
                        {c.phone} · {c.assignment_count} assignments
                      </div>
                    </Link>
                  </div>
                  <UserActionsMenu user={c} />
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      <AlertDialog
        open={isBulkDeleteOpen}
        onOpenChange={(open) => !isBulkDeleting && setIsBulkDeleteOpen(open)}
      >
        <AlertDialogContent className="max-w-sm text-center sm:text-center">
          <div className="mx-auto grid size-11 place-items-center rounded-full bg-destructive/10 text-destructive">
            <TriangleAlert className="size-6" />
          </div>
          <AlertDialogHeader className="text-center sm:text-center">
            <AlertDialogTitle>
              Delete {selectedIds.size} client{selectedIds.size === 1 ? "" : "s"}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              This cannot be undone. Each client&apos;s account, portal access, and general chat
              will be permanently deleted.
              {selectedAssignmentCount > 0 && (
                <>
                  {" "}
                  This will also delete {selectedAssignmentCount} assignment
                  {selectedAssignmentCount === 1 ? "" : "s"} and everything attached to them
                  (payments, chats, and files).
                </>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="sm:justify-center">
            <AlertDialogCancel disabled={isBulkDeleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={isBulkDeleting}
              onClick={(event) => {
                event.preventDefault();
                void bulkDelete();
              }}
            >
              {isBulkDeleting && <Loader2 className="mr-2 size-4 animate-spin" />}
              Yes, delete selected
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function NewClientDialog({ onCreated }: { onCreated: () => void }) {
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
      const trimmedEmail = email.trim();
      const client = await doCreateClient({
        data: { name: name.trim(), phone: phone.trim(), email: trimmedEmail || null },
      });
      setCreatedToken(client.client_token);
      if (!trimmedEmail) {
        toast.success("Client created. Add an email to send the portal link automatically.");
      } else if (client.emailSent) {
        toast.success(`Client created. Portal link emailed to ${trimmedEmail}.`);
      } else {
        toast.warning("Client created, but the portal link email could not be sent.");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <DialogContent className="rounded-2xl sm:max-w-md">
      <DialogHeader>
        <DialogTitle>{createdToken ? "Share the portal link" : "New client"}</DialogTitle>
      </DialogHeader>
      {createdToken ? (
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Share this link privately with the client. No sign-up needed.
          </p>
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
            <Button className="rounded-full" onClick={onCreated}>
              Done
            </Button>
          </DialogFooter>
        </div>
      ) : (
        <form onSubmit={save} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="name">Name</Label>
            <Input
              id="name"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="h-11 rounded-xl"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="phone">Phone</Label>
            <Input
              id="phone"
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="h-11 rounded-xl"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="email">Email (optional)</Label>
            <Input
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="h-11 rounded-xl"
            />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={loading} className="h-11 w-full rounded-full">
              {loading && <Loader2 className="mr-2 size-4 animate-spin" />} Create client & generate
              link
            </Button>
          </DialogFooter>
        </form>
      )}
    </DialogContent>
  );
}
