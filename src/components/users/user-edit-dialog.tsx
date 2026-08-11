import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { updateClient, type ClientRow } from "@/lib/clients.functions";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface UserEditDialogProps {
  user: ClientRow;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function UserEditDialog({ user, open, onOpenChange }: UserEditDialogProps) {
  const queryClient = useQueryClient();
  const saveUser = useServerFn(updateClient);
  const [name, setName] = useState(user.name);
  const [phone, setPhone] = useState(user.phone);
  const [email, setEmail] = useState(user.email ?? "");
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(user.name);
    setPhone(user.phone);
    setEmail(user.email ?? "");
  }, [open, user.email, user.name, user.phone]);

  const normalizedName = name.trim();
  const normalizedPhone = phone.trim();
  const normalizedEmail = email.trim().toLowerCase();
  const hasChanges =
    normalizedName !== user.name ||
    normalizedPhone !== user.phone ||
    normalizedEmail !== (user.email ?? "").toLowerCase();
  const canSave = normalizedName.length > 0 && normalizedPhone.length > 0 && hasChanges;

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSave) return;
    setIsSaving(true);
    try {
      await saveUser({
        data: {
          id: user.id,
          name: normalizedName,
          phone: normalizedPhone,
          email: normalizedEmail || null,
        },
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["clients-list"] }),
        queryClient.invalidateQueries({ queryKey: ["client", user.id] }),
        queryClient.invalidateQueries({ queryKey: ["assignments"] }),
      ]);
      onOpenChange(false);
      toast.success("Client details updated");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to update client");
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => !isSaving && onOpenChange(nextOpen)}>
      <DialogContent className="rounded-2xl sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Edit client</DialogTitle>
          <DialogDescription>Update this client&apos;s contact details.</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor={`user-name-${user.id}`}>Name</Label>
            <Input
              id={`user-name-${user.id}`}
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={120}
              required
              disabled={isSaving}
              className="h-11 rounded-xl"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor={`user-phone-${user.id}`}>Phone</Label>
            <Input
              id={`user-phone-${user.id}`}
              type="tel"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              maxLength={50}
              required
              disabled={isSaving}
              className="h-11 rounded-xl"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor={`user-email-${user.id}`}>Email (optional)</Label>
            <Input
              id={`user-email-${user.id}`}
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              maxLength={200}
              disabled={isSaving}
              className="h-11 rounded-xl"
            />
          </div>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="outline"
              disabled={isSaving}
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={isSaving || !canSave}>
              {isSaving && <Loader2 className="mr-2 size-4 animate-spin" />}
              Save changes
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
