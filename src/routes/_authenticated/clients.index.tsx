import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";

import {
  listClients,
  createClient,
  deleteClient,
  type ClientRow,
} from "@/lib/clients.functions";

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

import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";

import {
  Plus,
  Search,
  Copy,
  Loader2,
  Trash2,
  TriangleAlert,
  X,
  CircleHelp,
  Check,
} from "lucide-react";

import { toast } from "sonner";

import {
  formatDate,
  STATUS_LABEL,
} from "@/lib/format";

import { clientPortalUrl } from "@/lib/staff";

export const Route = createFileRoute("/_authenticated/clients/")({
  head: () => ({
    meta: [
      {
        title: "Clients — Assignment CRM",
      },
    ],
  }),

  component: ClientsPage,
});

/*
 * Standard active workflow statuses.
 *
 * Completed is shown in its own column.
 * Cancelled is shown separately and is NOT considered remaining.
 */
const REMAINING_STATUS_ORDER = [
  "pending",
  "in_progress",
  "draft_ready",
  "revision",
] as const;

const STATUS_DOT_CLASS: Record<string, string> = {
  pending: "bg-warning",
  in_progress: "bg-info",
  draft_ready: "bg-chart-5",
  revision: "bg-warning",
  completed: "bg-success",
  cancelled: "bg-muted-foreground",
};

function statusLabel(status: string) {
  return (
    STATUS_LABEL[status] ??
    status
      .replaceAll("_", " ")
      .replace(/\b\w/g, (letter) => letter.toUpperCase())
  );
}

/*
 * Tooltip for the Assignments column.
 *
 * Shows:
 * - total assignment count
 * - remaining count
 * - completed count
 * - Open
 * - In Progress
 * - In Checking
 * - Revision
 * - future/unknown active statuses
 * - Cancelled separately
 */
function AssignmentStatusTooltip({
  client,
}: {
  client: ClientRow;
}) {
  const counts = client.assignment_status_counts ?? {};

  const total = client.assignment_count ?? 0;

  const completed =
    client.completed_assignment_count ??
    counts.completed ??
    0;

  const cancelled = counts.cancelled ?? 0;

  const remaining = Math.max(
    total - completed - cancelled,
    0,
  );

  const knownStatuses = new Set<string>([
    ...REMAINING_STATUS_ORDER,
    "completed",
    "cancelled",
  ]);

  /*
   * If another workflow status is added in the future,
   * it will automatically appear here.
   */
  const extraRemainingStatuses = Object.entries(counts)
    .filter(
      ([status, count]) =>
        !knownStatuses.has(status) &&
        count > 0,
    )
    .sort(([statusA], [statusB]) =>
      statusA.localeCompare(statusB),
    );

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          className="
            inline-flex
            items-center
            gap-1.5
            rounded-lg
            px-2
            py-1
            font-semibold
            tabular-nums
            transition-colors
            hover:bg-muted
            focus-visible:outline-none
            focus-visible:ring-2
            focus-visible:ring-ring
          "
          aria-label={`${total} assignments, ${remaining} remaining`}
        >
          <span>{total}</span>

          <CircleHelp className="size-3.5 text-muted-foreground" />
        </button>
      </TooltipTrigger>

      <TooltipContent
        side="top"
        align="center"
        sideOffset={8}
        className="
          w-72
          rounded-xl
          border
          border-border
          bg-popover
          p-3
          text-popover-foreground
          shadow-xl
        "
      >
        <div className="space-y-3">
          <div>
            <div className="text-sm font-semibold">
              Assignment status
            </div>

            <div className="mt-0.5 truncate text-[11px] text-muted-foreground">
              {client.name}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-lg bg-muted/50 p-2">
              <div className="text-[10px] uppercase tracking-wide text-muted-foreground">
                Total
              </div>

              <div className="mt-0.5 text-sm font-semibold tabular-nums">
                {total}
              </div>
            </div>

            <div className="rounded-lg bg-muted/50 p-2">
              <div className="text-[10px] uppercase tracking-wide text-muted-foreground">
                Remaining
              </div>

              <div className="mt-0.5 text-sm font-semibold tabular-nums">
                {remaining}
              </div>
            </div>

            <div className="rounded-lg bg-success/10 p-2">
              <div className="text-[10px] uppercase tracking-wide text-muted-foreground">
                Completed
              </div>

              <div className="mt-0.5 text-sm font-semibold tabular-nums text-success">
                {completed}
              </div>
            </div>
          </div>

          <div className="border-t border-border pt-2">
            <div className="mb-2 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
              Remaining breakdown
            </div>

            <div className="space-y-2">
              {REMAINING_STATUS_ORDER.map((status) => (
                <div
                  key={status}
                  className="flex items-center justify-between gap-4"
                >
                  <div className="flex items-center gap-2">
                    <span
                      className={`size-2 rounded-full ${
                        STATUS_DOT_CLASS[status] ??
                        "bg-muted-foreground"
                      }`}
                    />

                    <span className="text-xs">
                      {statusLabel(status)}
                    </span>
                  </div>

                  <span className="text-xs font-semibold tabular-nums">
                    {counts[status] ?? 0}
                  </span>
                </div>
              ))}

              {extraRemainingStatuses.map(([status, count]) => (
                <div
                  key={status}
                  className="flex items-center justify-between gap-4"
                >
                  <div className="flex items-center gap-2">
                    <span className="size-2 rounded-full bg-primary" />

                    <span className="text-xs">
                      {statusLabel(status)}
                    </span>
                  </div>

                  <span className="text-xs font-semibold tabular-nums">
                    {count}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {cancelled > 0 && (
            <div className="flex items-center justify-between border-t border-border pt-2">
              <div className="flex items-center gap-2">
                <span className="size-2 rounded-full bg-muted-foreground" />

                <span className="text-xs text-muted-foreground">
                  Cancelled
                </span>
              </div>

              <span className="text-xs font-semibold tabular-nums text-muted-foreground">
                {cancelled}
              </span>
            </div>
          )}
        </div>
      </TooltipContent>
    </Tooltip>
  );
}

/*
 * Tooltip for the Completed Assignments column.
 *
 * Hovering the completed number shows the title of every
 * assignment currently marked completed.
 */
function CompletedAssignmentsTooltip({
  client,
}: {
  client: ClientRow;
}) {
  const completedAssignments =
    client.completed_assignments ?? [];

  const completedCount =
    client.completed_assignment_count ??
    completedAssignments.length;

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          className="
            inline-flex
            items-center
            gap-1.5
            rounded-lg
            px-2
            py-1
            font-semibold
            tabular-nums
            transition-colors
            hover:bg-success/10
            focus-visible:outline-none
            focus-visible:ring-2
            focus-visible:ring-ring
          "
          aria-label={`${completedCount} completed assignments`}
        >
          <span
            className={
              completedCount > 0
                ? "text-success"
                : ""
            }
          >
            {completedCount}
          </span>

          <CircleHelp className="size-3.5 text-muted-foreground" />
        </button>
      </TooltipTrigger>

      <TooltipContent
        side="top"
        align="center"
        sideOffset={8}
        className="
          w-80
          rounded-xl
          border
          border-border
          bg-popover
          p-0
          text-popover-foreground
          shadow-xl
        "
      >
        <div className="border-b border-border px-4 py-3">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-sm font-semibold">
                Completed assignments
              </div>

              <div className="mt-0.5 truncate text-[11px] text-muted-foreground">
                {client.name}
              </div>
            </div>

            <span
              className="
                inline-flex
                min-w-7
                shrink-0
                items-center
                justify-center
                rounded-full
                bg-success/15
                px-2
                py-1
                text-xs
                font-semibold
                tabular-nums
                text-success
              "
            >
              {completedCount}
            </span>
          </div>
        </div>

        {completedAssignments.length === 0 ? (
          <div className="px-4 py-4 text-xs text-muted-foreground">
            No completed assignments yet.
          </div>
        ) : (
          <div className="max-h-72 overflow-y-auto p-2">
            {completedAssignments.map((assignment) => (
              <div
                key={assignment.id}
                className="
                  flex
                  items-start
                  gap-2.5
                  rounded-lg
                  px-2.5
                  py-2
                  hover:bg-muted/50
                "
              >
                <div
                  className="
                    mt-0.5
                    grid
                    size-5
                    shrink-0
                    place-items-center
                    rounded-full
                    bg-success/15
                    text-success
                  "
                >
                  <Check className="size-3" />
                </div>

                <div className="min-w-0 flex-1">
                  <div className="break-words text-xs font-medium leading-5">
                    {assignment.title}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </TooltipContent>
    </Tooltip>
  );
}

function ClientsPage() {
  const qc = useQueryClient();

  const getClients = useServerFn(listClients);

  const doDeleteClient = useServerFn(deleteClient);

  const [q, setQ] = useState("");

  const [open, setOpen] = useState(false);

  const [selectedIds, setSelectedIds] =
    useState<Set<string>>(new Set());

  const [isBulkDeleteOpen, setIsBulkDeleteOpen] =
    useState(false);

  const [isBulkDeleting, setIsBulkDeleting] =
    useState(false);

  const {
    data: clients = [],
    isLoading,
  } = useQuery({
    queryKey: ["clients-list"],

    queryFn: () => getClients(),
  });

  const filtered = useMemo(() => {
    if (!q.trim()) {
      return clients;
    }

    const search = q.toLowerCase();

    return clients.filter(
      (client) =>
        client.name
          .toLowerCase()
          .includes(search) ||
        client.phone
          .toLowerCase()
          .includes(search) ||
        (client.email
          ?.toLowerCase()
          .includes(search) ??
          false),
    );
  }, [clients, q]);

  const allSelected =
    filtered.length > 0 &&
    filtered.every((client) =>
      selectedIds.has(client.id),
    );

  const selectedAssignmentCount =
    clients
      .filter((client) =>
        selectedIds.has(client.id),
      )
      .reduce(
        (sum, client) =>
          sum +
          (client.assignment_count ?? 0),
        0,
      );

  function toggleSelected(id: string) {
    setSelectedIds((previous) => {
      const next = new Set(previous);

      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }

      return next;
    });
  }

  function toggleSelectAll() {
    setSelectedIds(() => {
      if (allSelected) {
        return new Set();
      }

      return new Set(
        filtered.map((client) => client.id),
      );
    });
  }

  async function bulkDelete() {
    setIsBulkDeleting(true);

    const targets =
      clients.filter((client) =>
        selectedIds.has(client.id),
      );

    const succeeded: string[] = [];

    const failed: {
      name: string;
      reason: string;
    }[] = [];

    for (const client of targets) {
      try {
        await doDeleteClient({
          data: {
            id: client.id,
          },
        });

        succeeded.push(client.name);
      } catch (error) {
        failed.push({
          name: client.name,

          reason:
            error instanceof Error
              ? error.message
              : "Failed",
        });
      }
    }

    setIsBulkDeleting(false);

    setIsBulkDeleteOpen(false);

    setSelectedIds(new Set());

    qc.invalidateQueries({
      queryKey: ["clients-list"],
    });

    if (failed.length === 0) {
      toast.success(
        `Deleted ${succeeded.length} client${
          succeeded.length === 1
            ? ""
            : "s"
        }`,
      );
    } else {
      const skippedList =
        failed
          .map(
            (item) =>
              `${item.name} (${item.reason})`,
          )
          .join(", ");

      toast.error(
        `Deleted ${succeeded.length} of ${targets.length}. Skipped: ${skippedList}`,
      );
    }
  }

  return (
    <div className="space-y-6">
      {/* Page header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">
            Clients
          </h1>

          <p className="mt-1 text-sm text-muted-foreground">
            Your clients and their portals.
          </p>
        </div>

        <Dialog
          open={open}
          onOpenChange={setOpen}
        >
          <DialogTrigger asChild>
            <Button className="h-10 rounded-full px-4">
              <Plus className="mr-1.5 size-4" />

              New Client
            </Button>
          </DialogTrigger>

          <NewClientDialog
            onCreated={() => {
              setOpen(false);

              qc.invalidateQueries({
                queryKey: ["clients-list"],
              });
            }}
          />
        </Dialog>
      </div>

      {/* Search */}
      <div className="relative">
        <Search className="absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />

        <Input
          placeholder="Search by name, phone, or email"
          value={q}
          onChange={(event) =>
            setQ(event.target.value)
          }
          className="h-11 rounded-xl pl-10"
        />
      </div>

      {/* Bulk selection toolbar */}
      {selectedIds.size > 0 && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-muted/40 px-4 py-2.5">
          <span className="text-sm font-medium">
            {selectedIds.size} selected
          </span>

          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                setSelectedIds(new Set())
              }
            >
              <X className="size-3.5" />

              Clear
            </Button>

            <Button
              variant="destructive"
              size="sm"
              onClick={() =>
                setIsBulkDeleteOpen(true)
              }
            >
              <Trash2 className="size-3.5" />

              Delete selected
            </Button>
          </div>
        </div>
      )}

      {/* Client table/card */}
      <div className="card-soft overflow-hidden">
        {isLoading ? (
          <div className="grid place-items-center p-12">
            <Loader2 className="size-5 animate-spin text-muted-foreground" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-sm text-muted-foreground">
              {q
                ? "No matches."
                : "No clients yet. Add your first one."}
            </p>
          </div>
        ) : (
          <>
            {/* Desktop table */}
            <div className="hidden md:block">
              <TooltipProvider delayDuration={150}>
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

                      <th className="px-5 py-3 text-left">
                        Name
                      </th>

                      <th className="px-5 py-3 text-left">
                        Phone
                      </th>

                      <th className="px-5 py-3 text-left">
                        Email
                      </th>

                      <th className="px-5 py-3 text-left">
                        Assignments
                      </th>

                      <th className="whitespace-nowrap px-5 py-3 text-left">
                        Completed Assignments
                      </th>

                      <th className="px-5 py-3 text-right">
                        Actions
                      </th>
                    </tr>
                  </thead>

                  <tbody className="divide-y divide-border">
                    {filtered.map((client) => (
                      <tr
                        key={client.id}
                        className="transition-colors hover:bg-accent/40"
                      >
                        {/* Selection */}
                        <td className="px-5 py-3.5">
                          <Checkbox
                            checked={selectedIds.has(client.id)}
                            onCheckedChange={() =>
                              toggleSelected(client.id)
                            }
                            aria-label={`Select ${client.name}`}
                          />
                        </td>

                        {/* Name + Created Date */}
                        <td className="px-5 py-3.5">
                          <Link
                            to="/clients/$id"
                            params={{
                              id: client.id,
                            }}
                            className="font-medium hover:underline"
                          >
                            {client.name}
                          </Link>

                          <div className="mt-1 text-xs text-muted-foreground">
                            Created{" "}
                            {formatDate(client.created_at)}
                          </div>
                        </td>

                        {/* Phone */}
                        <td className="px-5 py-3.5 text-muted-foreground">
                          {client.phone}
                        </td>

                        {/* Email */}
                        <td className="px-5 py-3.5 text-muted-foreground">
                          {client.email ?? "—"}
                        </td>

                        {/* Assignments */}
                        <td className="px-5 py-3.5">
                          <AssignmentStatusTooltip
                            client={client}
                          />
                        </td>

                        {/* Completed Assignments */}
                        <td className="px-5 py-3.5">
                          <CompletedAssignmentsTooltip
                            client={client}
                          />
                        </td>

                        {/* Actions */}
                        <td className="px-5 py-3.5 text-right">
                          <UserActionsMenu
                            user={client}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TooltipProvider>
            </div>

            {/* Mobile list */}
            <ul className="divide-y divide-border md:hidden">
              {filtered.map((client) => {
                const total =
                  client.assignment_count ?? 0;

                const completed =
                  client.completed_assignment_count ?? 0;

                const cancelled =
                  client.assignment_status_counts?.cancelled ?? 0;

                const remaining = Math.max(
                  total - completed - cancelled,
                  0,
                );

                return (
                  <li
                    key={client.id}
                    className="flex items-start justify-between gap-3 px-4 py-3.5"
                  >
                    <div className="flex min-w-0 flex-1 items-start gap-3">
                      <Checkbox
                        checked={selectedIds.has(client.id)}
                        onCheckedChange={() =>
                          toggleSelected(client.id)
                        }
                        aria-label={`Select ${client.name}`}
                        className="mt-1"
                      />

                      <Link
                        to="/clients/$id"
                        params={{
                          id: client.id,
                        }}
                        className="min-w-0 flex-1"
                      >
                        <div className="truncate text-sm font-medium">
                          {client.name}
                        </div>

                        <div className="mt-0.5 text-xs text-muted-foreground">
                          Created{" "}
                          {formatDate(client.created_at)}
                        </div>

                        <div className="mt-1 truncate text-xs text-muted-foreground">
                          {client.phone}

                          {client.email && (
                            <>
                              {" · "}
                              {client.email}
                            </>
                          )}
                        </div>

                        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                          <span>
                            <span className="font-semibold text-foreground">
                              {total}
                            </span>{" "}
                            assignments
                          </span>

                          <span>
                            <span className="font-semibold text-success">
                              {completed}
                            </span>{" "}
                            completed
                          </span>

                          <span>
                            <span className="font-semibold text-foreground">
                              {remaining}
                            </span>{" "}
                            remaining
                          </span>
                        </div>
                      </Link>
                    </div>

                    <UserActionsMenu
                      user={client}
                    />
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>

      {/* Bulk delete confirmation */}
      <AlertDialog
        open={isBulkDeleteOpen}
        onOpenChange={(nextOpen) => {
          if (!isBulkDeleting) {
            setIsBulkDeleteOpen(nextOpen);
          }
        }}
      >
        <AlertDialogContent className="max-w-sm text-center sm:text-center">
          <div className="mx-auto grid size-11 place-items-center rounded-full bg-destructive/10 text-destructive">
            <TriangleAlert className="size-6" />
          </div>

          <AlertDialogHeader className="text-center sm:text-center">
            <AlertDialogTitle>
              Delete {selectedIds.size} client
              {selectedIds.size === 1 ? "" : "s"}?
            </AlertDialogTitle>

            <AlertDialogDescription>
              This cannot be undone. Each client&apos;s account,
              portal access, and general chat will be permanently deleted.

              {selectedAssignmentCount > 0 && (
                <>
                  {" "}
                  This will also delete {selectedAssignmentCount} assignment
                  {selectedAssignmentCount === 1 ? "" : "s"} and everything
                  attached to them (payments, chats, and files).
                </>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>

          <AlertDialogFooter className="sm:justify-center">
            <AlertDialogCancel
              disabled={isBulkDeleting}
            >
              Cancel
            </AlertDialogCancel>

            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={isBulkDeleting}
              onClick={(event) => {
                event.preventDefault();

                void bulkDelete();
              }}
            >
              {isBulkDeleting && (
                <Loader2 className="mr-2 size-4 animate-spin" />
              )}

              Yes, delete selected
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function NewClientDialog({
  onCreated,
}: {
  onCreated: () => void;
}) {
  const doCreateClient =
    useServerFn(createClient);

  const [name, setName] =
    useState("");

  const [phone, setPhone] =
    useState("");

  const [email, setEmail] =
    useState("");

  const [loading, setLoading] =
    useState(false);

  const [createdToken, setCreatedToken] =
    useState<string | null>(null);

  async function save(
    event: React.FormEvent,
  ) {
    event.preventDefault();

    setLoading(true);

    try {
      const trimmedEmail =
        email.trim();

      const client =
        await doCreateClient({
          data: {
            name: name.trim(),

            phone: phone.trim(),

            email:
              trimmedEmail || null,
          },
        });

      setCreatedToken(
        client.client_token,
      );

      if (!trimmedEmail) {
        toast.success(
          "Client created. Add an email to send the portal link automatically.",
        );
      } else if (client.emailSent) {
        toast.success(
          `Client created. Portal link emailed to ${trimmedEmail}.`,
        );
      } else {
        toast.warning(
          "Client created, but the portal link email could not be sent.",
        );
      }
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Failed",
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <DialogContent className="rounded-2xl sm:max-w-md">
      <DialogHeader>
        <DialogTitle>
          {createdToken
            ? "Share the portal link"
            : "New client"}
        </DialogTitle>
      </DialogHeader>

      {createdToken ? (
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Share this link privately with the client. No sign-up needed.
          </p>

          <div className="break-all rounded-xl border border-border bg-muted/40 p-3 font-mono text-xs">
            {clientPortalUrl(createdToken)}
          </div>

          <DialogFooter className="gap-2">
            <Button
              variant="outline"
              className="rounded-full"
              onClick={() => {
                navigator.clipboard.writeText(
                  clientPortalUrl(createdToken),
                );

                toast.success("Copied");
              }}
            >
              <Copy className="mr-1.5 size-4" />

              Copy link
            </Button>

            <Button
              className="rounded-full"
              onClick={onCreated}
            >
              Done
            </Button>
          </DialogFooter>
        </div>
      ) : (
        <form
          onSubmit={save}
          className="space-y-4"
        >
          <div className="space-y-2">
            <Label htmlFor="name">
              Name
            </Label>

            <Input
              id="name"
              required
              value={name}
              onChange={(event) =>
                setName(event.target.value)
              }
              className="h-11 rounded-xl"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="phone">
              Phone
            </Label>

            <Input
              id="phone"
              required
              value={phone}
              onChange={(event) =>
                setPhone(event.target.value)
              }
              className="h-11 rounded-xl"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="email">
              Email (optional)
            </Label>

            <Input
              id="email"
              type="email"
              value={email}
              onChange={(event) =>
                setEmail(event.target.value)
              }
              className="h-11 rounded-xl"
            />
          </div>

          <DialogFooter>
            <Button
              type="submit"
              disabled={loading}
              className="h-11 w-full rounded-full"
            >
              {loading && (
                <Loader2 className="mr-2 size-4 animate-spin" />
              )}

              Create client & generate link
            </Button>
          </DialogFooter>
        </form>
      )}
    </DialogContent>
  );
}