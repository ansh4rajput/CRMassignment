import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import type { WriterRow } from "@/lib/writerFun/writers.types";
import { updateWriter } from "@/lib/writerFun/writers.functions";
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

interface WriterEditDialogProps {
  writer: WriterRow;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function WriterEditDialog({ writer, open, onOpenChange }: WriterEditDialogProps) {
  const queryClient = useQueryClient();
  const saveWriter = useServerFn(updateWriter);
  const [name, setName] = useState(writer.name);
  const [email, setEmail] = useState(writer.email);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(writer.name);
    setEmail(writer.email);
  }, [open, writer.email, writer.name]);

  const normalizedName = name.trim();
  const normalizedEmail = email.trim().toLowerCase();
  const hasChanges =
    normalizedName !== writer.name || normalizedEmail !== writer.email.toLowerCase();
  const canSave = normalizedName.length >= 2 && normalizedEmail.length > 0 && hasChanges;

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSave) return;

    setIsSaving(true);
    try {
      await saveWriter({
        data: {
          id: writer.id,
          name: normalizedName,
          email: normalizedEmail,
          status: writer.status,
        },
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["writers-list"] }),
        queryClient.invalidateQueries({ queryKey: ["writer", writer.id] }),
      ]);
      onOpenChange(false);
      toast.success("Writer details updated");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to update writer");
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => !isSaving && onOpenChange(nextOpen)}>
      <DialogContent className="rounded-2xl sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Edit writer</DialogTitle>
          <DialogDescription>Update this writer&apos;s name and email address.</DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor={`writer-name-${writer.id}`}>Name</Label>
            <Input
              id={`writer-name-${writer.id}`}
              value={name}
              onChange={(event) => setName(event.target.value)}
              minLength={2}
              maxLength={120}
              autoComplete="name"
              required
              disabled={isSaving}
              className="h-11 rounded-xl"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor={`writer-email-${writer.id}`}>Email</Label>
            <Input
              id={`writer-email-${writer.id}`}
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              maxLength={200}
              autoComplete="email"
              required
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
