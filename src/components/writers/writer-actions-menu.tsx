import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  Ban,
  ExternalLink,
  Loader2,
  MoreVertical,
  Pencil,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import { toast } from "sonner";
import type { WriterRow } from "@/lib/writerFun/writers.types";
import { deleteWriter, setWriterStatus } from "@/lib/writerFun/writers.functions";
import { Button } from "@/components/ui/button";
import { WriterEditDialog } from "@/components/writers/writer-edit-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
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

type PendingAction = "status" | "delete" | null;

export function WriterActionsMenu({ writer }: { writer: WriterRow }) {
  const queryClient = useQueryClient();
  const changeStatus = useServerFn(setWriterStatus);
  const removeWriter = useServerFn(deleteWriter);
  const [pendingAction, setPendingAction] = useState<PendingAction>(null);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const isDisabling = writer.status === "active";

  async function refreshWriters() {
    await queryClient.invalidateQueries({ queryKey: ["writers-list"] });
  }

  async function handleStatusChange() {
    setIsSaving(true);
    try {
      await changeStatus({
        data: { id: writer.id, status: isDisabling ? "disabled" : "active" },
      });
      await refreshWriters();
      setPendingAction(null);
      toast.success(isDisabling ? "Writer disabled" : "Writer enabled");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to update writer");
    } finally {
      setIsSaving(false);
    }
  }

  async function handleDelete() {
    setIsSaving(true);
    try {
      await removeWriter({ data: { id: writer.id } });
      await refreshWriters();
      setPendingAction(null);
      toast.success("Writer deleted");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to delete writer");
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            className="size-8 rounded-full"
            aria-label={`Actions for ${writer.name}`}
          >
            <MoreVertical className="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-48">
          <DropdownMenuItem asChild>
            <Link to="/writers/$id" params={{ id: writer.id }}>
              <ExternalLink className="size-4" />
              Go to writer page
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setIsEditOpen(true)}>
            <Pencil className="size-4" />
            Edit writer
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setPendingAction("status")}>
            <Ban className="size-4" />
            {isDisabling ? "Disable writer" : "Enable writer"}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            className="text-destructive focus:text-destructive"
            onSelect={() => setPendingAction("delete")}
          >
            <Trash2 className="size-4" />
            Delete writer
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <WriterEditDialog writer={writer} open={isEditOpen} onOpenChange={setIsEditOpen} />

      <AlertDialog
        open={pendingAction === "status"}
        onOpenChange={(open) => !open && !isSaving && setPendingAction(null)}
      >
        <AlertDialogContent className="max-w-sm text-center sm:text-center">
          <div className="mx-auto grid size-11 place-items-center rounded-full bg-amber-50 text-amber-500">
            <TriangleAlert className="size-6" />
          </div>
          <AlertDialogHeader className="text-center sm:text-center">
            <AlertDialogTitle>
              {isDisabling ? "Disable this writer?" : "Enable this writer?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {isDisabling
                ? `${writer.name} will lose access to their writer portal and will not be able to log in or access assignments.`
                : `${writer.name} will regain access to their writer portal and assigned work.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="sm:justify-center">
            <AlertDialogCancel disabled={isSaving}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className={isDisabling ? "bg-amber-500 text-white hover:bg-amber-600" : ""}
              disabled={isSaving}
              onClick={(event) => {
                event.preventDefault();
                void handleStatusChange();
              }}
            >
              {isSaving && <Loader2 className="mr-2 size-4 animate-spin" />}
              {isDisabling ? "Yes, disable writer" : "Yes, enable writer"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={pendingAction === "delete"}
        onOpenChange={(open) => !open && !isSaving && setPendingAction(null)}
      >
        <AlertDialogContent className="max-w-sm text-center sm:text-center">
          <div className="mx-auto grid size-11 place-items-center rounded-full bg-destructive/10 text-destructive">
            <TriangleAlert className="size-6" />
          </div>
          <AlertDialogHeader className="text-center sm:text-center">
            <AlertDialogTitle>Delete this writer?</AlertDialogTitle>
            <AlertDialogDescription>
              This cannot be undone. {writer.name}&apos;s writer account and portal access will be
              permanently deleted. Their assignments will remain in the CRM and become unassigned.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="sm:justify-center">
            <AlertDialogCancel disabled={isSaving}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={isSaving}
              onClick={(event) => {
                event.preventDefault();
                void handleDelete();
              }}
            >
              {isSaving && <Loader2 className="mr-2 size-4 animate-spin" />}
              Yes, delete writer
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
