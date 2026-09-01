import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { getClient } from "@/lib/clients.functions";
import {
  listClientAssignments,
  createAssignment,
  updateAssignment,
  deleteAssignment,
  type AssignmentRow,
} from "@/lib/assignments.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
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
import { StatusBadge, PriorityBadge } from "@/components/status-badge";
import {
  ArrowLeft,
  Plus,
  Copy,
  Phone,
  Mail,
  Loader2,
  Pencil,
  MoreVertical,
  ExternalLink,
  Trash2,
  TriangleAlert,
  UserRound,
} from "lucide-react";
import { toast } from "sonner";
import {
  formatDate,
  formatPrice,
  minimumFutureDateTimeLocal,
  ASSIGNMENT_STATUSES,
  STATUS_LABEL,
  PRIORITIES,
  CURRENCIES,
  DEFAULT_CURRENCY,
  type CurrencyCode,
} from "@/lib/format";
import { clientPortalUrl } from "@/lib/staff";
import { invalidateAssignmentDashboards } from "@/lib/dashboard-invalidation";
import { UserEditDialog } from "@/components/users/user-edit-dialog";
import { listActiveWriters } from "@/lib/writerFun/writer-assignments.functions";

export const Route = createFileRoute("/_authenticated/clients/$id")({
  head: () => ({ meta: [{ title: "Client — Assignment CRM" }] }),
  component: UserDetailPage,
});

function UserDetailPage() {
  const { id } = Route.useParams();
  const qc = useQueryClient();
  const getClientFn = useServerFn(getClient);
  const getClientAssignments = useServerFn(listClientAssignments);
  const [open, setOpen] = useState(false);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [updatingAssignment, setUpdatingAssignment] = useState<AssignmentRow | null>(null);

  const { data: client } = useQuery({
    queryKey: ["client", id],
    queryFn: () => getClientFn({ data: { id } }),
  });

  const { data: assignments = [] } = useQuery({
    queryKey: ["client-assignments", id],
    queryFn: () => getClientAssignments({ data: { clientId: id } }),
  });

  return (
    <div className="space-y-6">
      <Link
        to="/clients"
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" /> All clients
      </Link>

      {client && (
        <div className="card-soft p-5 md:p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">{client.name}</h1>
              <div className="mt-2 flex flex-wrap gap-4 text-sm text-muted-foreground">
                <span className="inline-flex items-center gap-1.5">
                  <Phone className="size-3.5" />
                  {client.phone}
                </span>
                {client.email && (
                  <span className="inline-flex items-center gap-1.5">
                    <Mail className="size-3.5" />
                    {client.email}
                  </span>
                )}
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                className="rounded-full"
                onClick={() => setIsEditOpen(true)}
              >
                <Pencil className="mr-1.5 size-4" /> Edit client
              </Button>
              <Button
                variant="outline"
                className="rounded-full"
                onClick={() => {
                  navigator.clipboard.writeText(clientPortalUrl(client.client_token));
                  toast.success("Portal link copied");
                }}
              >
                <Copy className="mr-1.5 size-4" /> Copy portal link
              </Button>
            </div>
          </div>
          <div className="mt-4 rounded-xl border border-border bg-muted/40 p-3 font-mono text-xs break-all text-muted-foreground">
            {clientPortalUrl(client.client_token)}
          </div>
        </div>
      )}

      {client && <UserEditDialog user={client} open={isEditOpen} onOpenChange={setIsEditOpen} />}

      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">Assignments</h2>
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button className="rounded-full">
                <Plus className="mr-1.5 size-4" /> Create Assignment
              </Button>
            </DialogTrigger>
            <CreateAssignmentDialog
              clientId={id}
              clientName={client?.name ?? ""}
              onCreated={() => {
                setOpen(false);
                qc.invalidateQueries({ queryKey: ["client-assignments", id] });
                void invalidateAssignmentDashboards(qc);
              }}
            />
          </Dialog>
        </div>

        <div className="card-soft divide-y divide-border overflow-hidden">
          {assignments.length === 0 && (
            <div className="p-12 text-center text-sm text-muted-foreground">
              No assignments yet.
            </div>
          )}
          {assignments.map((a) => (
            <Link
              key={a.id}
              to="/assignments/$id"
              params={{ id: a.id }}
              className="flex items-center justify-between gap-4 px-4 py-4 transition-colors hover:bg-accent/40 md:px-5"
            >
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium">{a.title}</div>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <span>Due {formatDate(a.deadline)}</span>
                  <span>·</span>
                  <span>{formatPrice(a.price, a.currency)}</span>
                  <PriorityBadge priority={a.priority} />
                  <span
                    className={`inline-flex min-w-0 items-center gap-1 rounded-full border px-2 py-0.5 font-medium ${
                      a.writer_name
                        ? "border-violet-200 bg-violet-100 text-violet-700 dark:border-violet-800 dark:bg-violet-950/60 dark:text-violet-300"
                        : "border-border bg-muted text-muted-foreground"
                    }`}
                  >
                    <UserRound className="size-3.5 shrink-0" />
                    <span className="truncate">
                      {a.writer_name ?? "Unassigned"}
                      {a.writer_code ? ` (${a.writer_code})` : ""}
                    </span>
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <StatusBadge status={a.status} />
                <AssignmentRowMenu
                  assignment={a}
                  onUpdate={() => setUpdatingAssignment(a)}
                  onDeleted={() => {
                    qc.invalidateQueries({ queryKey: ["client-assignments", id] });
                    void invalidateAssignmentDashboards(qc);
                  }}
                />
              </div>
            </Link>
          ))}
        </div>
      </section>

      {updatingAssignment && (
        <Dialog open onOpenChange={(open) => !open && setUpdatingAssignment(null)}>
          <UpdateAssignmentDialog
            assignment={updatingAssignment}
            onUpdated={() => {
              setUpdatingAssignment(null);
              qc.invalidateQueries({ queryKey: ["client-assignments", id] });
              void invalidateAssignmentDashboards(qc);
            }}
          />
        </Dialog>
      )}
    </div>
  );
}

function AssignmentRowMenu({
  assignment,
  onUpdate,
  onDeleted,
}: {
  assignment: AssignmentRow;
  onUpdate: () => void;
  onDeleted: () => void;
}) {
  const navigate = useNavigate();
  const removeAssignment = useServerFn(deleteAssignment);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  async function handleDelete() {
    setIsDeleting(true);
    try {
      await removeAssignment({ data: { id: assignment.id } });
      setIsDeleteOpen(false);
      toast.success("Assignment deleted");
      onDeleted();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to delete assignment");
    } finally {
      setIsDeleting(false);
    }
  }

  return (
    <div onClick={(event) => event.stopPropagation()}>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            className="size-8"
            aria-label={`Actions for ${assignment.title}`}
            onClick={(event) => event.stopPropagation()}
          >
            <MoreVertical className="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" onClick={(event) => event.stopPropagation()}>
          <DropdownMenuItem
            onSelect={() =>
              void navigate({ to: "/assignments/$id", params: { id: assignment.id } })
            }
          >
            <ExternalLink /> Open
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={onUpdate}>
            <Pencil /> Update
          </DropdownMenuItem>
          <DropdownMenuItem
            className="text-destructive focus:text-destructive"
            onSelect={() => setIsDeleteOpen(true)}
          >
            <Trash2 /> Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <AlertDialog
        open={isDeleteOpen}
        onOpenChange={(open) => !isDeleting && setIsDeleteOpen(open)}
      >
        <AlertDialogContent
          className="max-w-sm text-center sm:text-center"
          onClick={(event) => event.stopPropagation()}
        >
          <div className="mx-auto grid size-11 place-items-center rounded-full bg-destructive/10 text-destructive">
            <TriangleAlert className="size-6" />
          </div>
          <AlertDialogHeader className="text-center sm:text-center">
            <AlertDialogTitle>Delete this assignment?</AlertDialogTitle>
            <AlertDialogDescription>
              This cannot be undone. &quot;{assignment.title}&quot;, its chats, payments, timeline,
              and files will be permanently deleted.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="sm:justify-center">
            <AlertDialogCancel disabled={isDeleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={isDeleting}
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                void handleDelete();
              }}
            >
              {isDeleting && <Loader2 className="mr-2 size-4 animate-spin" />}
              Yes, delete assignment
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function CreateAssignmentDialog({
  clientId,
  clientName,
  onCreated,
}: {
  clientId: string;
  clientName: string;
  onCreated: () => void;
}) {
  const doCreateAssignment = useServerFn(createAssignment);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [price, setPrice] = useState("");
  const [currency, setCurrency] = useState<CurrencyCode>(DEFAULT_CURRENCY);
  const [deadline, setDeadline] = useState("");
  const [minimumDeadline, setMinimumDeadline] = useState("");
  const [status, setStatus] = useState("pending");
  const [priority, setPriority] = useState("normal");
  const [writerId, setWriterId] = useState("none");
  const [wordCount, setWordCount] = useState("");
  const [assessmentType, setAssessmentType] = useState("other");
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(false);
  const listWriters = useServerFn(listActiveWriters);
  const { data: writers = [] } = useQuery({
    queryKey: ["active-writers"],
    queryFn: () => listWriters(),
  });

  useEffect(() => {
    setMinimumDeadline(minimumFutureDateTimeLocal());
  }, []);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      await doCreateAssignment({
        data: {
          clientId,
          clientName,
          title: title.trim(),
          description: description.trim() || null,
          price: price ? parseFloat(price) : null,
          currency,
          deadline: deadline ? new Date(deadline).toISOString() : null,
          status,
          priority,
          assignedStaff: null,
          writerId: writerId === "none" ? null : writerId,
          wordCount: wordCount ? Number(wordCount) : null,
          assessmentType: assessmentType as "dissertation" | "ppt" | "poster" | "other",
          internalNotes: notes.trim() || null,
        },
      });
      toast.success("Assignment created");
      onCreated();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <DialogContent className="max-h-[90vh] overflow-y-auto rounded-2xl sm:max-w-lg">
      <DialogHeader>
        <DialogTitle>New assignment</DialogTitle>
      </DialogHeader>
      <form onSubmit={save} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="title">Title</Label>
          <Input
            id="title"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="h-11 rounded-xl"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="desc">Description</Label>
          <Textarea
            id="desc"
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="rounded-xl"
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-2">
            <Label htmlFor="price">Price</Label>
            <div className="flex gap-2">
              <Select value={currency} onValueChange={(v) => setCurrency(v as CurrencyCode)}>
                <SelectTrigger className="h-11 w-24 shrink-0 rounded-xl">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CURRENCIES.map((c) => (
                    <SelectItem key={c.code} value={c.code}>
                      {c.code}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Input
                id="price"
                type="number"
                step="0.01"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                className="h-11 rounded-xl"
              />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="deadline">Deadline</Label>
            <Input
              id="deadline"
              type="datetime-local"
              min={minimumDeadline || undefined}
              value={deadline}
              onFocus={() => setMinimumDeadline(minimumFutureDateTimeLocal())}
              onChange={(e) => setDeadline(e.target.value)}
              className="h-11 rounded-xl"
            />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-2">
            <Label>Status</Label>
            <Select value={status} onValueChange={setStatus}>
              <SelectTrigger className="h-11 rounded-xl">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ASSIGNMENT_STATUSES.map((s) => (
                  <SelectItem key={s} value={s}>
                    {STATUS_LABEL[s]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>Priority</Label>
            <Select value={priority} onValueChange={setPriority}>
              <SelectTrigger className="h-11 rounded-xl">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PRIORITIES.map((p) => (
                  <SelectItem key={p} value={p} className="capitalize">
                    {p}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <div className="space-y-2">
          <Label>Writer (optional)</Label>
          <Select value={writerId} onValueChange={setWriterId}>
            <SelectTrigger className="h-11 rounded-xl">
              <SelectValue placeholder="Select a writer" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">Assign later</SelectItem>
              {writers.map((writer) => (
                <SelectItem key={writer.id} value={writer.id}>
                  {writer.name} · {writer.writer_code}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-2">
            <Label htmlFor="word-count">Estimated words (optional)</Label>
            <Input
              id="word-count"
              type="number"
              min={1}
              step={1}
              placeholder="e.g. 5000"
              value={wordCount}
              onChange={(e) => setWordCount(e.target.value)}
              className="h-11 rounded-xl"
            />
          </div>
          <div className="space-y-2">
            <Label>Assessment type</Label>
            <Select value={assessmentType} onValueChange={setAssessmentType}>
              <SelectTrigger className="h-11 rounded-xl">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="dissertation">Dissertation</SelectItem>
                <SelectItem value="ppt">PPT</SelectItem>
                <SelectItem value="poster">Poster</SelectItem>
                <SelectItem value="other">Other</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor="notes">Internal notes</Label>
          <Textarea
            id="notes"
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Only staff can see this"
            className="rounded-xl"
          />
        </div>
        <DialogFooter>
          <Button type="submit" disabled={loading} className="h-11 w-full rounded-full">
            {loading && <Loader2 className="mr-2 size-4 animate-spin" />} Create assignment
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}

function dateTimeLocalValue(iso: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function UpdateAssignmentDialog({
  assignment,
  onUpdated,
}: {
  assignment: AssignmentRow;
  onUpdated: () => void;
}) {
  const doUpdateAssignment = useServerFn(updateAssignment);
  const [title, setTitle] = useState(assignment.title);
  const [description, setDescription] = useState(assignment.description ?? "");
  const [price, setPrice] = useState(assignment.price != null ? String(assignment.price) : "");
  const [currency, setCurrency] = useState<CurrencyCode>(assignment.currency ?? DEFAULT_CURRENCY);
  const [deadline, setDeadline] = useState(dateTimeLocalValue(assignment.deadline));
  const [status, setStatus] = useState(assignment.status);
  const [priority, setPriority] = useState(assignment.priority);
  const [wordCount, setWordCount] = useState(
    assignment.word_count != null ? String(assignment.word_count) : "",
  );
  const [assessmentType, setAssessmentType] = useState<string>(assignment.assessment_type);
  const [notes, setNotes] = useState(assignment.internal_notes ?? "");
  const [loading, setLoading] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      await doUpdateAssignment({
        data: {
          id: assignment.id,
          title: title.trim(),
          description: description.trim() || null,
          price: price ? parseFloat(price) : null,
          currency,
          deadline: deadline ? new Date(deadline).toISOString() : null,
          status,
          priority,
          wordCount: wordCount ? Number(wordCount) : null,
          assessmentType: assessmentType as "dissertation" | "ppt" | "poster" | "other",
          internalNotes: notes.trim() || null,
        },
      });
      toast.success("Assignment updated");
      onUpdated();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <DialogContent className="max-h-[90vh] overflow-y-auto rounded-2xl sm:max-w-lg">
      <DialogHeader>
        <DialogTitle>Update assignment</DialogTitle>
      </DialogHeader>
      <form onSubmit={save} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="update-title">Title</Label>
          <Input
            id="update-title"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="h-11 rounded-xl"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="update-desc">Description</Label>
          <Textarea
            id="update-desc"
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="rounded-xl"
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-2">
            <Label htmlFor="update-price">Price</Label>
            <div className="flex gap-2">
              <Select value={currency} onValueChange={(v) => setCurrency(v as CurrencyCode)}>
                <SelectTrigger className="h-11 w-24 shrink-0 rounded-xl">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CURRENCIES.map((c) => (
                    <SelectItem key={c.code} value={c.code}>
                      {c.code}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Input
                id="update-price"
                type="number"
                step="0.01"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                className="h-11 rounded-xl"
              />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="update-deadline">Deadline</Label>
            <Input
              id="update-deadline"
              type="datetime-local"
              value={deadline}
              onChange={(e) => setDeadline(e.target.value)}
              className="h-11 rounded-xl"
            />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-2">
            <Label>Status</Label>
            <Select value={status} onValueChange={setStatus}>
              <SelectTrigger className="h-11 rounded-xl">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ASSIGNMENT_STATUSES.map((s) => (
                  <SelectItem key={s} value={s}>
                    {STATUS_LABEL[s]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>Priority</Label>
            <Select value={priority} onValueChange={setPriority}>
              <SelectTrigger className="h-11 rounded-xl">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PRIORITIES.map((p) => (
                  <SelectItem key={p} value={p} className="capitalize">
                    {p}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-2">
            <Label htmlFor="update-word-count">Estimated words (optional)</Label>
            <Input
              id="update-word-count"
              type="number"
              min={1}
              step={1}
              placeholder="e.g. 5000"
              value={wordCount}
              onChange={(e) => setWordCount(e.target.value)}
              className="h-11 rounded-xl"
            />
          </div>
          <div className="space-y-2">
            <Label>Assessment type</Label>
            <Select value={assessmentType} onValueChange={setAssessmentType}>
              <SelectTrigger className="h-11 rounded-xl">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="dissertation">Dissertation</SelectItem>
                <SelectItem value="ppt">PPT</SelectItem>
                <SelectItem value="poster">Poster</SelectItem>
                <SelectItem value="other">Other</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor="update-notes">Internal notes</Label>
          <Textarea
            id="update-notes"
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Only staff can see this"
            className="rounded-xl"
          />
        </div>
        <DialogFooter>
          <Button type="submit" disabled={loading} className="h-11 w-full rounded-full">
            {loading && <Loader2 className="mr-2 size-4 animate-spin" />} Save changes
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}
