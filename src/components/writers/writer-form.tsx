import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Copy, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { createWriter, writerPortalUrl } from "@/lib/writerFun/writers.functions";
import { Button } from "@/components/ui/button";
import { DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function WriterForm({ onCreated, onDone }: { onCreated: () => void; onDone: () => void }) {
  const doCreateWriter = useServerFn(createWriter);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [created, setCreated] = useState<{
    writerCode: string;
    portalToken: string;
  } | null>(null);

  function getErrorMessage(error: unknown): string {
    if (error instanceof Error) {
      return error.message;
    }

    if (
      typeof error === "object" &&
      error !== null &&
      "message" in error &&
      typeof error.message === "string"
    ) {
      return error.message;
    }

    if (typeof error === "string") {
      return error;
    }

    return "Failed to create writer";
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setLoading(true);
    try {
      const result = await doCreateWriter({
        data: {
          name: name.trim(),
          email: email.trim(),
          accessPassword: password,
        },
      });
      setCreated({
        writerCode: result.writer.writer_code,
        portalToken: result.portalToken,
      });
      onCreated();
      if (result.emailSent) {
        toast.success(`Writer created. Portal link and password emailed to ${email.trim()}.`);
      } else {
        toast.warning("Writer created, but the welcome email could not be sent.");
      }
    } catch (error) {
      console.error("Create Writer request failed", error);
      toast.error(getErrorMessage(error));
    } finally {
      setLoading(false);
    }
  }

  const portalLink = created ? writerPortalUrl(created.portalToken) : "";

  return (
    <DialogContent className="rounded-2xl sm:max-w-md">
      <DialogHeader>
        <DialogTitle>{created ? "Share writer access" : "New writer"}</DialogTitle>
      </DialogHeader>

      {created ? (
        <div className="space-y-4">
          <div className="rounded-xl border border-border bg-muted/40 p-4 text-sm">
            <div className="font-medium">{created.writerCode}</div>
            <p className="mt-1 text-muted-foreground">
              Copy this private link now. For security, the existing link cannot be viewed again; it
              can only be regenerated.
            </p>
          </div>

          <div className="space-y-2">
            <Label>Private portal link</Label>
            <div className="break-all rounded-xl border border-border bg-muted/40 p-3 font-mono text-xs">
              {portalLink}
            </div>
          </div>

          <div className="space-y-2">
            <Label>Access password</Label>
            <div className="rounded-xl border border-border bg-muted/40 p-3 font-mono text-sm">
              {password}
            </div>
            <p className="text-xs text-muted-foreground">
              Send the password separately from the private link.
            </p>
          </div>

          <DialogFooter className="gap-2">
            <Button
              variant="outline"
              className="rounded-full"
              onClick={async () => {
                await navigator.clipboard.writeText(portalLink);
                toast.success("Writer link copied");
              }}
            >
              <Copy className="mr-1.5 size-4" /> Copy link
            </Button>
            <Button className="rounded-full" onClick={onDone}>
              Done
            </Button>
          </DialogFooter>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="writer-name">Name</Label>
            <Input
              id="writer-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              required
              className="h-11 rounded-xl"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="writer-email">Email</Label>
            <Input
              id="writer-email"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
              className="h-11 rounded-xl"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="writer-password">Access password</Label>
            <Input
              id="writer-password"
              type="password"
              minLength={6}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
              className="h-11 rounded-xl"
            />
            <p className="text-xs text-muted-foreground">
              At least six characters. This unlocks the private writer link; it is not an admin
              login.
            </p>
          </div>

          <DialogFooter>
            <Button type="submit" disabled={loading} className="h-11 w-full rounded-full">
              {loading && <Loader2 className="mr-2 size-4 animate-spin" />}
              Create writer and generate link
            </Button>
          </DialogFooter>
        </form>
      )}
    </DialogContent>
  );
}
