import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  Copy,
  ExternalLink,
  Loader2,
  MoreVertical,
  Pencil,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import { toast } from "sonner";
import { clientPortalUrl } from "@/lib/staff";
import { deleteClient, type ClientRow } from "@/lib/clients.functions";
import { UserEditDialog } from "@/components/users/user-edit-dialog";
import { Button } from "@/components/ui/button";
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

export function UserActionsMenu({ user }: { user: ClientRow }) {
  const queryClient = useQueryClient();
  const removeUser = useServerFn(deleteClient);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  async function handleDelete() {
    setIsDeleting(true);
    try {
      await removeUser({ data: { id: user.id } });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["clients-list"] }),
        queryClient.invalidateQueries({ queryKey: ["assignments", "filter-options"] }),
      ]);
      setIsDeleteOpen(false);
      toast.success("Client deleted");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to delete client");
    } finally {
      setIsDeleting(false);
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
            aria-label={`Actions for ${user.name}`}
          >
            <MoreVertical className="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-48">
          <DropdownMenuItem asChild>
            <Link to="/clients/$id" params={{ id: user.id }}>
              <ExternalLink className="size-4" /> Go to client page
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setIsEditOpen(true)}>
            <Pencil className="size-4" /> Edit client
          </DropdownMenuItem>
          <DropdownMenuItem
            onSelect={() => {
              void navigator.clipboard.writeText(clientPortalUrl(user.client_token));
              toast.success("Portal link copied");
            }}
          >
            <Copy className="size-4" /> Copy portal link
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            className="text-destructive focus:text-destructive"
            onSelect={() => setIsDeleteOpen(true)}
          >
            <Trash2 className="size-4" /> Delete client
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <UserEditDialog user={user} open={isEditOpen} onOpenChange={setIsEditOpen} />

      <AlertDialog
        open={isDeleteOpen}
        onOpenChange={(open) => !isDeleting && setIsDeleteOpen(open)}
      >
        <AlertDialogContent className="max-w-sm text-center sm:text-center">
          <div className="mx-auto grid size-11 place-items-center rounded-full bg-destructive/10 text-destructive">
            <TriangleAlert className="size-6" />
          </div>
          <AlertDialogHeader className="text-center sm:text-center">
            <AlertDialogTitle>Delete this client?</AlertDialogTitle>
            <AlertDialogDescription>
              This cannot be undone. {user.name}&apos;s account, portal access, and general chat
              will be permanently deleted.
              {(user.assignment_count ?? 0) > 0 && (
                <>
                  {" "}
                  This will also delete {user.assignment_count} assignment
                  {user.assignment_count === 1 ? "" : "s"} and everything attached to them
                  (payments, chats, and files).
                </>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="sm:justify-center">
            <AlertDialogCancel disabled={isDeleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={isDeleting}
              onClick={(event) => {
                event.preventDefault();
                void handleDelete();
              }}
            >
              {isDeleting && <Loader2 className="mr-2 size-4 animate-spin" />}
              Yes, delete client
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
