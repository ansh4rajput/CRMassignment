import { useState } from "react";
import {
  Download,
  ExternalLink,
  Loader2,
  MoreVertical,
  Trash2,
  TriangleAlert,
  Truck,
  UserPlus,
} from "lucide-react";
import { useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { deleteAssignment } from "@/lib/assignments.functions";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
import type { AssignmentDashboardRow } from "../assignment-dashboard.types";

type WriterOption = { id: string; name: string; writerCode: string };

export function AssignmentActionsMenu({
  row,
  onDownload,
  writers,
  onQuickAssign,
  onMoveToDelivery,
  showMoveToDelivery,
}: {
  row: AssignmentDashboardRow;
  onDownload: (fileId: string) => Promise<void>;
  writers?: WriterOption[];
  onQuickAssign?: (assignmentId: string, writerId: string) => Promise<void>;
  onMoveToDelivery?: (assignmentId: string) => Promise<void>;
  showMoveToDelivery?: boolean;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const removeAssignment = useServerFn(deleteAssignment);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  async function handleDelete() {
    setIsDeleting(true);
    try {
      await removeAssignment({ data: { id: row.id } });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["assignments"] }),
        queryClient.invalidateQueries({ queryKey: ["clients-list"] }),
      ]);
      setIsDeleteOpen(false);
      toast.success("Assignment deleted");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to delete assignment");
    } finally {
      setIsDeleting(false);
    }
  }

  return (
    <>
      <div
        className="flex items-center justify-end gap-1.5"
        onClick={(event) => event.stopPropagation()}
      >
        {onQuickAssign && (
          <AssignPopover row={row} writers={writers ?? []} onQuickAssign={onQuickAssign} />
        )}
        {showMoveToDelivery && onMoveToDelivery && (
          <MoveToDeliveryButton row={row} onMoveToDelivery={onMoveToDelivery} />
        )}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="size-8"
              aria-label={`Actions for ${row.title}`}
              onClick={(event) => event.stopPropagation()}
            >
              <MoreVertical className="size-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" onClick={(event) => event.stopPropagation()}>
            <DropdownMenuItem
              onSelect={() => void navigate({ to: "/assignments/$id", params: { id: row.id } })}
            >
              <ExternalLink /> Open assignment
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={!row.latestFile}
              onSelect={() => row.latestFile && void onDownload(row.latestFile.id)}
            >
              <Download /> Download latest file
            </DropdownMenuItem>
            <DropdownMenuItem
              className="text-destructive focus:text-destructive"
              onSelect={() => setIsDeleteOpen(true)}
            >
              <Trash2 /> Delete assignment
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <AlertDialog open={isDeleteOpen} onOpenChange={(open) => !isDeleting && setIsDeleteOpen(open)}>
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
              This cannot be undone. &quot;{row.title}&quot;, its chats, payments, timeline, and
              files will be permanently deleted.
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
    </>
  );
}

function AssignPopover({
  row,
  writers,
  onQuickAssign,
}: {
  row: AssignmentDashboardRow;
  writers: WriterOption[];
  onQuickAssign: (assignmentId: string, writerId: string) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [writerId, setWriterId] = useState(row.writer?.id ?? "");
  const [saving, setSaving] = useState(false);

  async function assign() {
    if (!writerId) {
      toast.error("Select a writer");
      return;
    }
    setSaving(true);
    try {
      await onQuickAssign(row.id, writerId);
      toast.success("Writer assigned");
      setOpen(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to assign writer");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" className="h-8 rounded-full px-2.5 text-xs">
          <UserPlus className="size-3.5" /> Assign
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-64 space-y-3 p-3">
        <div className="text-sm font-medium">Assign a writer</div>
        <Select value={writerId || undefined} onValueChange={setWriterId}>
          <SelectTrigger className="h-9 rounded-lg">
            <SelectValue placeholder="Select a writer" />
          </SelectTrigger>
          <SelectContent>
            {writers.map((writer) => (
              <SelectItem key={writer.id} value={writer.id}>
                {writer.writerCode} · {writer.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button
          type="button"
          size="sm"
          className="w-full rounded-full"
          disabled={saving || !writerId}
          onClick={assign}
        >
          {saving && <Loader2 className="mr-2 size-3.5 animate-spin" />} Assign
        </Button>
      </PopoverContent>
    </Popover>
  );
}

function MoveToDeliveryButton({
  row,
  onMoveToDelivery,
}: {
  row: AssignmentDashboardRow;
  onMoveToDelivery: (assignmentId: string) => Promise<void>;
}) {
  const [saving, setSaving] = useState(false);

  async function move() {
    if (
      !window.confirm(
        `Move "${row.title}" to Delivery? It will disappear from the Assignments list.`,
      )
    ) {
      return;
    }
    setSaving(true);
    try {
      await onMoveToDelivery(row.id);
      toast.success("Moved to Delivery");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to move to delivery");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className="h-8 rounded-full px-2.5 text-xs"
      disabled={saving}
      onClick={move}
    >
      {saving ? <Loader2 className="size-3.5 animate-spin" /> : <Truck className="size-3.5" />}
      Move Delivery
    </Button>
  );
}
