import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { GraduationCap, Loader2, LockKeyhole, LogOut } from "lucide-react";
import { toast } from "sonner";
import {
  getWriterPortalHome,
  logoutWriterPortal,
  unlockWriterPortal,
} from "@/lib/writerFun/writer-portal.functions";
import { WriterAssignmentCard } from "@/components/writers/writer-assignment-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const Route = createFileRoute("/writer/$token/")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Writer Portal — Assignment CRM" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: WriterPortalPage,
});

function WriterPortalPage() {
  const { token } = Route.useParams();
  const getPortal = useServerFn(getWriterPortalHome);
  const unlockPortal = useServerFn(unlockWriterPortal);
  const logoutPortal = useServerFn(logoutWriterPortal);
  const [password, setPassword] = useState("");
  const [unlocking, setUnlocking] = useState(false);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["writer-portal", token],
    queryFn: () => getPortal({ data: { token } }),
  });

  if (isLoading) {
    return (
      <div className="grid min-h-screen place-items-center bg-background">
        <Loader2 className="size-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="grid min-h-screen place-items-center bg-background px-4">
        <div className="max-w-md text-center">
          <h1 className="text-xl font-semibold">Writer link unavailable</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {error instanceof Error ? error.message : "This link is invalid or disabled."}
          </p>
        </div>
      </div>
    );
  }

  if (data.locked) {
    return (
      <div className="grid min-h-screen place-items-center bg-background px-4">
        <form
          className="card-soft w-full max-w-sm space-y-5 p-6"
          onSubmit={async (event) => {
            event.preventDefault();
            setUnlocking(true);
            try {
              await unlockPortal({ data: { token, password } });
              setPassword("");
              await refetch();
              toast.success("Writer portal unlocked");
            } catch (unlockError) {
              toast.error(
                unlockError instanceof Error ? unlockError.message : "Unable to unlock portal",
              );
            } finally {
              setUnlocking(false);
            }
          }}
        >
          <div className="mx-auto grid size-12 place-items-center rounded-xl bg-primary text-primary-foreground">
            <LockKeyhole className="size-5" />
          </div>
          <div className="text-center">
            <div className="font-mono text-xs text-muted-foreground">{data.writer.writer_code}</div>
            <h1 className="mt-1 text-xl font-semibold">Welcome, {data.writer.name}</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Enter the access password supplied by the administrator.
            </p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="writer-access-password">Access password</Label>
            <Input
              id="writer-access-password"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
              className="h-11 rounded-xl"
            />
          </div>
          <Button className="h-11 w-full rounded-full" disabled={unlocking || !password}>
            {unlocking && <Loader2 className="mr-2 size-4 animate-spin" />}
            Open writer portal
          </Button>
        </form>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background pb-12">
      <header className="border-b border-border bg-background/80 backdrop-blur">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-4 px-4 py-4">
          <div className="flex items-center gap-3">
            <div className="grid size-10 place-items-center rounded-xl bg-primary text-primary-foreground">
              <GraduationCap className="size-5" />
            </div>
            <div>
              <div className="text-sm font-semibold">Writer Portal</div>
              <div className="text-xs text-muted-foreground">
                {data.writer.writer_code} · {data.writer.name}
              </div>
            </div>
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={async () => {
              await logoutPortal();
              await refetch();
            }}
          >
            <LogOut className="mr-2 size-4" /> Lock
          </Button>
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-6 px-4 py-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">My assignments</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            You can read assignment chats and access only the documents selected for you.
          </p>
        </div>

        {data.assignments.length === 0 ? (
          <div className="card-soft p-10 text-center text-sm text-muted-foreground">
            No assignments are currently assigned to you.
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {data.assignments.map((assignment) => (
              <WriterAssignmentCard key={assignment.id} token={token} assignment={assignment} />
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
