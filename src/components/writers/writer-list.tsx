import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, PenTool, Trash2, TriangleAlert, X } from "lucide-react";
import { toast } from "sonner";
import type { WriterRow } from "@/lib/writerFun/writers.types";
import { deleteWriter } from "@/lib/writerFun/writers.functions";
import { WriterActionsMenu } from "@/components/writers/writer-actions-menu";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
import { formatDate } from "@/lib/format";

function WriterStatus({ status }: { status: WriterRow["status"] }) {
  return (
    <span
      className={
        status === "active"
          ? "inline-flex rounded-full border border-success/30 bg-success/15 px-2.5 py-1 text-xs font-medium"
          : "inline-flex rounded-full border border-border bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground"
      }
    >
      {status === "active" ? "Active" : "Disabled"}
    </span>
  );
}

export function WriterList({ writers }: { writers: WriterRow[] }) {
  const queryClient = useQueryClient();
  const removeWriter = useServerFn(deleteWriter);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [isBulkDeleteOpen, setIsBulkDeleteOpen] = useState(false);
  const [isBulkDeleting, setIsBulkDeleting] = useState(false);

  const allSelected = writers.length > 0 && writers.every((w) => selectedIds.has(w.id));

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
      return new Set(writers.map((w) => w.id));
    });
  }

  async function bulkDelete() {
    setIsBulkDeleting(true);
    const targets = writers.filter((w) => selectedIds.has(w.id));
    const succeeded: string[] = [];
    const failed: { name: string; reason: string }[] = [];

    for (const writer of targets) {
      try {
        await removeWriter({ data: { id: writer.id } });
        succeeded.push(writer.name);
      } catch (err) {
        failed.push({
          name: writer.name,
          reason: err instanceof Error ? err.message : "Failed",
        });
      }
    }

    setIsBulkDeleting(false);
    setIsBulkDeleteOpen(false);
    setSelectedIds(new Set());
    queryClient.invalidateQueries({ queryKey: ["writers-list"] });

    if (failed.length === 0) {
      toast.success(`Deleted ${succeeded.length} writer${succeeded.length === 1 ? "" : "s"}`);
    } else {
      const skippedList = failed.map((f) => `${f.name} (${f.reason})`).join(", ");
      toast.error(`Deleted ${succeeded.length} of ${targets.length}. Skipped: ${skippedList}`);
    }
  }

  if (writers.length === 0) {
    return (
      <div className="p-12 text-center">
        <div className="mx-auto mb-3 grid size-11 place-items-center rounded-xl bg-muted">
          <PenTool className="size-5 text-muted-foreground" />
        </div>
        <p className="text-sm text-muted-foreground">No writers found.</p>
      </div>
    );
  }

  return (
    <>
      {selectedIds.size > 0 && (
        <div className="flex items-center justify-between gap-3 border-b border-border bg-muted/40 px-5 py-2.5">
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

      <div className="hidden md:block">
        <table className="w-full text-sm">
          <thead className="bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="w-10 px-5 py-3 text-left">
                <Checkbox checked={allSelected} onCheckedChange={toggleSelectAll} aria-label="Select all" />
              </th>
              <th className="px-5 py-3 text-left">Writer ID</th>
              <th className="px-5 py-3 text-left">Name</th>
              <th className="px-5 py-3 text-left">Email</th>
              <th className="px-5 py-3 text-left">Status</th>
              <th className="px-5 py-3 text-left">Assignments</th>
              <th className="px-5 py-3 text-left">Created</th>
              <th className="px-5 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {writers.map((writer) => (
              <tr key={writer.id} className="transition-colors hover:bg-accent/40">
                <td className="px-5 py-3.5">
                  <Checkbox
                    checked={selectedIds.has(writer.id)}
                    onCheckedChange={() => toggleSelected(writer.id)}
                    aria-label={`Select ${writer.name}`}
                  />
                </td>
                <td className="px-5 py-3.5 font-mono text-xs">{writer.writer_code}</td>
                <td className="px-5 py-3.5 font-medium">
                  <Link to="/writers/$id" params={{ id: writer.id }}>
                    {writer.name}
                  </Link>
                </td>
                <td className="px-5 py-3.5 text-muted-foreground">{writer.email}</td>
                <td className="px-5 py-3.5">
                  <WriterStatus status={writer.status} />
                </td>
                <td className="px-5 py-3.5">{writer.assignment_count}</td>
                <td className="px-5 py-3.5 text-muted-foreground">
                  {formatDate(writer.created_at)}
                </td>
                <td className="px-5 py-3.5 text-right">
                  <WriterActionsMenu writer={writer} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ul className="divide-y divide-border md:hidden">
        {writers.map((writer) => (
          <li key={writer.id} className="flex items-center justify-between gap-3 px-4 py-4">
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <Checkbox
                checked={selectedIds.has(writer.id)}
                onCheckedChange={() => toggleSelected(writer.id)}
                aria-label={`Select ${writer.name}`}
              />
              <Link to="/writers/$id" params={{ id: writer.id }} className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="truncate text-sm font-medium">{writer.name}</span>
                  <WriterStatus status={writer.status} />
                </div>
                <div className="mt-1 truncate text-xs text-muted-foreground">
                  {writer.writer_code} · {writer.assignment_count} assignments
                </div>
              </Link>
            </div>
            <WriterActionsMenu writer={writer} />
          </li>
        ))}
      </ul>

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
              Delete {selectedIds.size} writer{selectedIds.size === 1 ? "" : "s"}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              This cannot be undone. Each writer&apos;s account and portal access will be
              permanently deleted. Their assignments will remain in the CRM and become unassigned.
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
    </>
  );
}
