import { useEffect, useState } from "react";
import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  ArrowLeft,
  BadgePercent,
  BriefcaseBusiness,
  Loader2,
  Pencil,
  Save,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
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
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  getCommissionPartnerClientAssignments,
  getCommissionPartnerDetails,
  removeCommissionPartnerAssignment,
  removeCommissionPartnerClient,
  updateCommissionPartnerAssignmentRate,
  type CommissionPartnerClientAssignmentsResult,
  type CommissionPartnerClientSummary,
} from "@/features/partner-support/partner-admin.functions";
import { formatPrice } from "@/lib/format";

type RemovalTarget =
  | { kind: "client"; id: string; label: string }
  | { kind: "assignment"; id: string; label: string }
  | null;

interface PartnerDetailsDialogProps {
  partnerId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onChanged?: () => void | Promise<void>;
}

export function PartnerDetailsDialog({
  partnerId,
  open,
  onOpenChange,
  onChanged,
}: PartnerDetailsDialogProps) {
  const loadDetails = useServerFn(getCommissionPartnerDetails);
  const loadAssignments = useServerFn(getCommissionPartnerClientAssignments);
  const saveAssignmentRate = useServerFn(updateCommissionPartnerAssignmentRate);
  const removeAssignment = useServerFn(removeCommissionPartnerAssignment);
  const removeClient = useServerFn(removeCommissionPartnerClient);

  const [selectedClient, setSelectedClient] = useState<CommissionPartnerClientSummary | null>(null);
  const [editingAssignmentId, setEditingAssignmentId] = useState<string | null>(null);
  const [rateDraft, setRateDraft] = useState("");
  const [savingRate, setSavingRate] = useState(false);
  const [removalTarget, setRemovalTarget] = useState<RemovalTarget>(null);
  const [removing, setRemoving] = useState(false);

  useEffect(() => {
    setSelectedClient(null);
    setEditingAssignmentId(null);
    setRateDraft("");
    setRemovalTarget(null);
  }, [partnerId, open]);

  const details = useQuery({
    queryKey: ["commission-partner-details", partnerId],
    enabled: open && Boolean(partnerId),
    queryFn: () => loadDetails({ data: { partnerId: partnerId! } }),
  });

  const assignments = useQuery({
    queryKey: ["commission-partner-client-assignments", partnerId, selectedClient?.id],
    enabled: open && Boolean(partnerId) && Boolean(selectedClient),
    queryFn: () =>
      loadAssignments({
        data: {
          partnerId: partnerId!,
          clientId: selectedClient!.id,
        },
      }),
  });

  function handleOpenChange(nextOpen: boolean) {
    if (!nextOpen) {
      setSelectedClient(null);
      setEditingAssignmentId(null);
      setRateDraft("");
      setRemovalTarget(null);
    }
    onOpenChange(nextOpen);
  }

  function startEditing(assignmentId: string, commissionRate: number) {
    setEditingAssignmentId(assignmentId);
    setRateDraft(String(commissionRate));
  }

  function cancelEditing() {
    setEditingAssignmentId(null);
    setRateDraft("");
  }

  async function submitRate(assignmentId: string) {
    if (!partnerId) return;
    const commissionRate = Number(rateDraft);
    if (!Number.isFinite(commissionRate) || commissionRate < 0 || commissionRate > 100) {
      toast.error("Commission must be between 0% and 100%");
      return;
    }

    setSavingRate(true);
    try {
      await saveAssignmentRate({
        data: {
          partnerId,
          assignmentId,
          commissionRate,
        },
      });
      cancelEditing();
      await Promise.all([assignments.refetch(), details.refetch()]);
      await onChanged?.();
      toast.success("Assignment commission updated");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Commission could not be updated");
    } finally {
      setSavingRate(false);
    }
  }

  async function confirmRemoval() {
    if (!partnerId || !removalTarget) return;
    setRemoving(true);

    try {
      if (removalTarget.kind === "assignment") {
        await removeAssignment({
          data: {
            partnerId,
            assignmentId: removalTarget.id,
          },
        });
        cancelEditing();
        await Promise.all([assignments.refetch(), details.refetch()]);
        toast.success("Assignment removed from this partner");
      } else {
        await removeClient({
          data: {
            partnerId,
            clientId: removalTarget.id,
          },
        });
        setSelectedClient(null);
        await details.refetch();
        toast.success("Client removed from this partner");
      }

      await onChanged?.();
      setRemovalTarget(null);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The item could not be removed");
    } finally {
      setRemoving(false);
    }
  }

  const detailData = details.data;
  const partner = detailData?.partner;

  return (
    <>
      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent className="max-h-[92dvh] overflow-hidden p-0 sm:max-w-5xl">
          <div className="flex max-h-[92dvh] flex-col">
            <DialogHeader className="border-b px-4 py-4 text-left sm:px-6 sm:py-5">
              {selectedClient ? (
                <div className="space-y-3">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="-ml-2 w-fit gap-2 rounded-full"
                    onClick={() => {
                      setSelectedClient(null);
                      cancelEditing();
                    }}
                  >
                    <ArrowLeft className="size-4" /> Back to clients
                  </Button>
                  <div>
                    <DialogTitle className="text-xl">{selectedClient.name}</DialogTitle>
                    <DialogDescription className="mt-1">
                      Assignment-specific commission for {partner?.name ?? "this partner"}.
                    </DialogDescription>
                  </div>
                </div>
              ) : (
                <div>
                  <DialogTitle className="text-xl">Partner Details</DialogTitle>
                  <DialogDescription className="mt-1">
                    Assigned clients and their Commission Partner access.
                  </DialogDescription>
                </div>
              )}
            </DialogHeader>

            <div className="overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">
              {details.isLoading ? (
                <div className="grid min-h-72 place-items-center">
                  <Loader2 className="size-6 animate-spin text-muted-foreground" />
                </div>
              ) : details.isError ? (
                <div className="rounded-2xl border border-destructive/20 bg-destructive/5 p-6 text-sm text-destructive">
                  {details.error instanceof Error
                    ? details.error.message
                    : "Partner details could not be loaded."}
                </div>
              ) : !detailData || !partner ? (
                <div className="rounded-2xl border p-6 text-sm text-muted-foreground">
                  Partner not found.
                </div>
              ) : selectedClient ? (
                <AssignmentView
                  query={assignments}
                  editingAssignmentId={editingAssignmentId}
                  rateDraft={rateDraft}
                  savingRate={savingRate}
                  onRateDraftChange={setRateDraft}
                  onStartEditing={startEditing}
                  onCancelEditing={cancelEditing}
                  onSaveRate={(assignmentId) => void submitRate(assignmentId)}
                  onRemove={(assignmentId, label) =>
                    setRemovalTarget({ kind: "assignment", id: assignmentId, label })
                  }
                />
              ) : (
                <div className="space-y-5">
                  <section className="rounded-2xl border bg-muted/20 p-4">
                    <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="text-xl font-semibold">{partner.name}</h2>
                          <span
                            className={
                              partner.isActive
                                ? "rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-semibold text-emerald-700"
                                : "rounded-full bg-muted px-2.5 py-1 text-xs font-semibold text-muted-foreground"
                            }
                          >
                            {partner.isActive ? "Active" : "Disabled"}
                          </span>
                        </div>
                        <p className="mt-1 text-sm text-muted-foreground">
                          {partner.code} · {partner.email || "No email"} ·{" "}
                          {partner.phone || "No phone"}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 rounded-xl border bg-background px-3 py-2 text-sm">
                        <BadgePercent className="size-4 text-violet-600" />
                        <span className="text-muted-foreground">Creation default</span>
                        <strong>{partner.defaultCommissionRate}%</strong>
                      </div>
                    </div>
                  </section>

                  <section>
                    <div className="mb-3 flex items-center justify-between gap-3">
                      <div>
                        <h3 className="flex items-center gap-2 font-semibold">
                          <Users className="size-4 text-violet-600" /> Assigned Clients
                        </h3>
                        <p className="mt-1 text-xs text-muted-foreground">
                          Click View Assignments to manage commission at assignment level.
                        </p>
                      </div>
                      <span className="rounded-full bg-violet-50 px-3 py-1 text-xs font-semibold text-violet-700">
                        {detailData.clients.length} client
                        {detailData.clients.length === 1 ? "" : "s"}
                      </span>
                    </div>

                    {detailData.clients.length === 0 ? (
                      <div className="rounded-2xl border border-dashed p-8 text-center">
                        <Users className="mx-auto size-8 text-muted-foreground" />
                        <p className="mt-3 text-sm font-medium">No clients assigned</p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          This partner currently has no client portfolio.
                        </p>
                      </div>
                    ) : (
                      <>
                        <div className="divide-y rounded-2xl border md:hidden">
                          {detailData.clients.map((client) => (
                            <article key={client.id} className="space-y-3 p-4">
                              <div className="flex items-center justify-between gap-3">
                                <div className="min-w-0">
                                  <h4 className="truncate text-sm font-semibold">{client.name}</h4>
                                  <p className="mt-1 text-xs text-muted-foreground">
                                    {client.assignmentCount} assignment
                                    {client.assignmentCount === 1 ? "" : "s"}
                                  </p>
                                </div>
                                <span className="inline-flex min-w-8 justify-center rounded-full bg-muted px-2.5 py-1 text-xs font-semibold">
                                  {client.assignmentCount}
                                </span>
                              </div>
                              <div className="grid grid-cols-2 gap-2">
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  className="gap-1.5 rounded-full"
                                  onClick={() => setSelectedClient(client)}
                                >
                                  <BriefcaseBusiness className="size-3.5" /> Assignments
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  className="gap-1.5 rounded-full text-destructive hover:bg-destructive/10 hover:text-destructive"
                                  onClick={() =>
                                    setRemovalTarget({
                                      kind: "client",
                                      id: client.id,
                                      label: client.name,
                                    })
                                  }
                                >
                                  <Trash2 className="size-3.5" /> Remove
                                </Button>
                              </div>
                            </article>
                          ))}
                        </div>
                        <div className="hidden overflow-x-auto rounded-2xl border md:block">
                          <table className="w-full min-w-[720px] text-sm">
                            <thead className="bg-muted/50 text-left text-xs uppercase tracking-wide text-muted-foreground">
                              <tr>
                                <th className="px-4 py-3 font-medium">Client Name</th>
                                <th className="px-4 py-3 text-center font-medium">
                                  No. of Assignments
                                </th>
                                <th className="px-4 py-3 font-medium">Assignments</th>
                                <th className="px-4 py-3 text-right font-medium">Action</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y">
                              {detailData.clients.map((client) => (
                                <tr key={client.id} className="hover:bg-muted/20">
                                  <td className="px-4 py-4">
                                    <div className="font-medium">{client.name}</div>
                                  </td>
                                  <td className="px-4 py-4 text-center">
                                    <span className="inline-flex min-w-8 justify-center rounded-full bg-muted px-2.5 py-1 text-xs font-semibold">
                                      {client.assignmentCount}
                                    </span>
                                  </td>
                                  <td className="px-4 py-4">
                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="sm"
                                      className="gap-2 rounded-full"
                                      onClick={() => setSelectedClient(client)}
                                    >
                                      <BriefcaseBusiness className="size-3.5" /> View Assignments
                                    </Button>
                                  </td>
                                  <td className="px-4 py-4 text-right">
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="sm"
                                      className="gap-2 rounded-full text-destructive hover:bg-destructive/10 hover:text-destructive"
                                      onClick={() =>
                                        setRemovalTarget({
                                          kind: "client",
                                          id: client.id,
                                          label: client.name,
                                        })
                                      }
                                    >
                                      <Trash2 className="size-3.5" /> Remove
                                    </Button>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </>
                    )}
                  </section>
                </div>
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={Boolean(removalTarget)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen && !removing) setRemovalTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {removalTarget?.kind === "client"
                ? "Remove client from this partner?"
                : "Remove assignment from this partner?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {removalTarget?.kind === "client"
                ? `${removalTarget.label} will become available for another Commission Partner. The client and its CRM assignments will not be deleted.`
                : `${removalTarget?.label ?? "This assignment"} will be excluded from this partner's portfolio and commission calculations. The CRM assignment itself will not be deleted.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={removing}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={removing}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={(event) => {
                event.preventDefault();
                void confirmRemoval();
              }}
            >
              {removing && <Loader2 className="size-4 animate-spin" />} Remove
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

interface AssignmentViewProps {
  query: UseQueryResult<CommissionPartnerClientAssignmentsResult, Error>;
  editingAssignmentId: string | null;
  rateDraft: string;
  savingRate: boolean;
  onRateDraftChange: (value: string) => void;
  onStartEditing: (assignmentId: string, commissionRate: number) => void;
  onCancelEditing: () => void;
  onSaveRate: (assignmentId: string) => void;
  onRemove: (assignmentId: string, label: string) => void;
}

function AssignmentView({
  query,
  editingAssignmentId,
  rateDraft,
  savingRate,
  onRateDraftChange,
  onStartEditing,
  onCancelEditing,
  onSaveRate,
  onRemove,
}: AssignmentViewProps) {
  if (query.isLoading) {
    return (
      <div className="grid min-h-64 place-items-center">
        <Loader2 className="size-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (query.isError) {
    return (
      <div className="rounded-2xl border border-destructive/20 bg-destructive/5 p-6 text-sm text-destructive">
        {query.error instanceof Error ? query.error.message : "Assignments could not be loaded."}
      </div>
    );
  }

  const rows = query.data?.assignments ?? [];

  if (rows.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed p-8 text-center">
        <BriefcaseBusiness className="mx-auto size-8 text-muted-foreground" />
        <p className="mt-3 text-sm font-medium">No included assignments</p>
        <p className="mt-1 text-xs text-muted-foreground">
          New assignments for this client will appear automatically at 0% commission.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 className="font-semibold">Client Assignments</h3>
          <p className="mt-1 text-xs text-muted-foreground">
            Every assignment has its own commission percentage.
          </p>
        </div>
        <span className="rounded-full bg-violet-50 px-3 py-1 text-xs font-semibold text-violet-700">
          {rows.length} assignment{rows.length === 1 ? "" : "s"}
        </span>
      </div>

      <div className="divide-y rounded-2xl border md:hidden">
        {rows.map((assignment) => {
          const isEditing = editingAssignmentId === assignment.id;
          return (
            <article key={assignment.id} className="space-y-3 p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h4 className="line-clamp-2 text-sm font-semibold">{assignment.title}</h4>
                  <p className="mt-1 text-xs capitalize text-muted-foreground">
                    {String(assignment.status).replaceAll("_", " ")}
                  </p>
                </div>
                <span className="shrink-0 text-sm font-semibold">
                  {assignment.price == null
                    ? "No price"
                    : formatPrice(assignment.price, assignment.currency)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3 rounded-xl bg-muted/40 p-3">
                <span className="text-xs text-muted-foreground">Commission</span>
                {isEditing ? (
                  <div className="flex items-center gap-2">
                    <Input
                      type="number"
                      min="0"
                      max="100"
                      step="0.01"
                      value={rateDraft}
                      onChange={(event) => onRateDraftChange(event.target.value)}
                      className="h-9 w-24"
                      aria-label={`Commission rate for ${assignment.title}`}
                    />
                    <span className="text-muted-foreground">%</span>
                  </div>
                ) : (
                  <span className="rounded-full bg-violet-50 px-2.5 py-1 text-xs font-semibold text-violet-700">
                    {assignment.commissionRate}%
                  </span>
                )}
              </div>
              <div className="flex flex-wrap justify-end gap-1">
                {isEditing ? (
                  <>
                    <Button
                      type="button"
                      size="sm"
                      className="gap-1.5 rounded-full"
                      disabled={savingRate}
                      onClick={() => onSaveRate(assignment.id)}
                    >
                      {savingRate ? (
                        <Loader2 className="size-3.5 animate-spin" />
                      ) : (
                        <Save className="size-3.5" />
                      )}
                      Save
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="gap-1.5 rounded-full"
                      disabled={savingRate}
                      onClick={onCancelEditing}
                    >
                      <X className="size-3.5" /> Cancel
                    </Button>
                  </>
                ) : (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="gap-1.5 rounded-full"
                    onClick={() => onStartEditing(assignment.id, assignment.commissionRate)}
                  >
                    <Pencil className="size-3.5" /> Edit rate
                  </Button>
                )}
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="gap-1.5 rounded-full text-destructive hover:bg-destructive/10 hover:text-destructive"
                  onClick={() => onRemove(assignment.id, assignment.title)}
                >
                  <Trash2 className="size-3.5" /> Remove
                </Button>
              </div>
            </article>
          );
        })}
      </div>
      <div className="hidden overflow-x-auto rounded-2xl border md:block">
        <table className="w-full min-w-[760px] text-sm">
          <thead className="bg-muted/50 text-left text-xs uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="px-4 py-3 font-medium">Assignment</th>
              <th className="px-4 py-3 font-medium">Price</th>
              <th className="px-4 py-3 font-medium">Commission on Assignment</th>
              <th className="px-4 py-3 text-right font-medium">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.map((assignment) => {
              const isEditing = editingAssignmentId === assignment.id;
              return (
                <tr key={assignment.id} className="hover:bg-muted/20">
                  <td className="px-4 py-4">
                    <div className="font-medium">{assignment.title}</div>
                    <div className="mt-1 text-xs capitalize text-muted-foreground">
                      {String(assignment.status).replaceAll("_", " ")}
                    </div>
                  </td>
                  <td className="px-4 py-4 font-medium">
                    {assignment.price == null
                      ? "No price"
                      : formatPrice(assignment.price, assignment.currency)}
                  </td>
                  <td className="px-4 py-4">
                    {isEditing ? (
                      <div className="flex items-center gap-2">
                        <Input
                          type="number"
                          min="0"
                          max="100"
                          step="0.01"
                          value={rateDraft}
                          onChange={(event) => onRateDraftChange(event.target.value)}
                          className="h-9 w-24"
                          aria-label={`Commission rate for ${assignment.title}`}
                        />
                        <span className="text-muted-foreground">%</span>
                      </div>
                    ) : (
                      <span className="inline-flex rounded-full bg-violet-50 px-2.5 py-1 text-xs font-semibold text-violet-700">
                        {assignment.commissionRate}%
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-4">
                    <div className="flex justify-end gap-1">
                      {isEditing ? (
                        <>
                          <Button
                            type="button"
                            size="sm"
                            className="gap-1.5 rounded-full"
                            disabled={savingRate}
                            onClick={() => onSaveRate(assignment.id)}
                          >
                            {savingRate ? (
                              <Loader2 className="size-3.5 animate-spin" />
                            ) : (
                              <Save className="size-3.5" />
                            )}
                            Save
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="gap-1.5 rounded-full"
                            disabled={savingRate}
                            onClick={onCancelEditing}
                          >
                            <X className="size-3.5" /> Cancel
                          </Button>
                        </>
                      ) : (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="gap-1.5 rounded-full"
                          onClick={() => onStartEditing(assignment.id, assignment.commissionRate)}
                        >
                          <Pencil className="size-3.5" /> Edit
                        </Button>
                      )}
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="gap-1.5 rounded-full text-destructive hover:bg-destructive/10 hover:text-destructive"
                        onClick={() => onRemove(assignment.id, assignment.title)}
                      >
                        <Trash2 className="size-3.5" /> Remove
                      </Button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
