import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, Copy, KeyRound, Link2, Loader2, Pencil } from "lucide-react";
import { toast } from "sonner";
import {
  getWriterById,
  regenerateWriterPortalLink,
  resetWriterAccessPassword,
  setWriterStatus,
  writerPortalUrl,
} from "@/lib/writerFun/writers.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PriorityBadge, StatusBadge } from "@/components/status-badge";
import { formatDate } from "@/lib/format";
import { WriterEditDialog } from "@/components/writers/writer-edit-dialog";

export const Route = createFileRoute("/_authenticated/writers/$id")({
  head: () => ({ meta: [{ title: "Writer — Assignment CRM" }] }),
  component: WriterDetailPage,
});

function WriterDetailPage() {
  const { id } = Route.useParams();
  const queryClient = useQueryClient();
  const getWriter = useServerFn(getWriterById);
  const regenerateLink = useServerFn(regenerateWriterPortalLink);
  const resetPassword = useServerFn(resetWriterAccessPassword);
  const changeStatus = useServerFn(setWriterStatus);
  const [newPassword, setNewPassword] = useState("");
  const [newLink, setNewLink] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [isEditOpen, setIsEditOpen] = useState(false);

  const { data: writer, isLoading } = useQuery({
    queryKey: ["writer", id],
    queryFn: () => getWriter({ data: { id } }),
  });

  async function refresh() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["writer", id] }),
      queryClient.invalidateQueries({ queryKey: ["writers-list"] }),
    ]);
  }

  if (isLoading || !writer) {
    return (
      <div className="grid h-40 place-items-center">
        <Loader2 className="size-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  const currentPortalLink =
    newLink ?? (writer.portalToken ? writerPortalUrl(writer.portalToken) : null);

  return (
    <div className="space-y-6">
      <Link
        to="/writers"
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" /> Back to writers
      </Link>

      <div className="card-soft p-5 md:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="font-mono text-xs text-muted-foreground">{writer.writer_code}</div>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight md:text-3xl">
              {writer.name}
            </h1>
            <div className="mt-2 text-sm text-muted-foreground">{writer.email}</div>
            <div className="mt-3 flex items-center gap-3 text-sm">
              <span
                className={
                  writer.status === "active"
                    ? "rounded-full border border-success/30 bg-success/15 px-2.5 py-1 text-xs font-medium"
                    : "rounded-full border border-border bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground"
                }
              >
                {writer.status === "active" ? "Active" : "Disabled"}
              </span>
              <span className="text-muted-foreground">
                {writer.assignment_count} assignments · created {formatDate(writer.created_at)}
              </span>
            </div>
          </div>

          <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap">
            <Button
              variant="outline"
              className="w-full rounded-full sm:w-auto"
              onClick={() => setIsEditOpen(true)}
            >
              <Pencil className="mr-2 size-4" /> Edit writer
            </Button>
            <Button
              variant="outline"
              className="w-full rounded-full sm:w-auto"
              disabled={saving}
              onClick={async () => {
                setSaving(true);
                try {
                  await changeStatus({
                    data: {
                      id,
                      status: writer.status === "active" ? "disabled" : "active",
                    },
                  });
                  toast.success(writer.status === "active" ? "Writer disabled" : "Writer enabled");
                  await refresh();
                } catch (error) {
                  toast.error(error instanceof Error ? error.message : "Failed");
                } finally {
                  setSaving(false);
                }
              }}
            >
              {writer.status === "active" ? "Disable writer" : "Enable writer"}
            </Button>
          </div>
        </div>
      </div>

      <WriterEditDialog writer={writer} open={isEditOpen} onOpenChange={setIsEditOpen} />

      <div className="grid gap-5 lg:grid-cols-2">
        <div className="card-soft space-y-4 p-5">
          <div>
            <h2 className="font-semibold">Private portal link</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              The current link remains available here for administrators. Regenerating it
              immediately invalidates the previous link.
            </p>
          </div>

          {currentPortalLink ? (
            <div className="break-all rounded-xl border border-border bg-muted/40 p-3 font-mono text-xs">
              {currentPortalLink}
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-border p-3 text-xs text-muted-foreground">
              This writer was created before saved links were enabled. Generate the link once, and
              it will remain visible here.
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <Button
              className="rounded-full"
              disabled={saving}
              onClick={async () => {
                setSaving(true);
                try {
                  const result = await regenerateLink({ data: { id } });
                  const link = writerPortalUrl(result.portalToken);
                  setNewLink(link);
                  await navigator.clipboard.writeText(link);
                  if (result.emailSent) {
                    toast.success("New link generated, copied, and emailed to the writer");
                  } else {
                    toast.warning(
                      "New link generated and copied, but the email could not be sent — share it manually.",
                    );
                  }
                } catch (error) {
                  toast.error(error instanceof Error ? error.message : "Failed");
                } finally {
                  setSaving(false);
                }
              }}
            >
              <Link2 className="mr-2 size-4" />{" "}
              {currentPortalLink ? "Regenerate link" : "Generate and save link"}
            </Button>
            {currentPortalLink && (
              <Button
                variant="outline"
                className="rounded-full"
                onClick={async () => {
                  await navigator.clipboard.writeText(currentPortalLink);
                  toast.success("Copied");
                }}
              >
                <Copy className="mr-2 size-4" /> Copy
              </Button>
            )}
          </div>
        </div>

        <div className="card-soft space-y-4 p-5">
          <div>
            <h2 className="font-semibold">Reset access password</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              The old password cannot be viewed. Set a new temporary password instead.
            </p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="new-writer-password">New password</Label>
            <Input
              id="new-writer-password"
              type="password"
              minLength={6}
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              className="h-11 rounded-xl"
            />
          </div>
          <Button
            className="rounded-full"
            disabled={saving || newPassword.length < 6}
            onClick={async () => {
              setSaving(true);
              try {
                const result = await resetPassword({
                  data: { id, accessPassword: newPassword },
                });
                setNewPassword("");
                if (result.emailSent) {
                  toast.success("Access password reset and emailed to the writer");
                } else {
                  toast.warning(
                    "Access password reset, but the email could not be sent — share it manually.",
                  );
                }
              } catch (error) {
                toast.error(error instanceof Error ? error.message : "Failed");
              } finally {
                setSaving(false);
              }
            }}
          >
            <KeyRound className="mr-2 size-4" /> Reset password
          </Button>
        </div>
      </div>

      <div className="card-soft overflow-hidden">
        <div className="border-b border-border px-5 py-4">
          <h2 className="font-semibold">Assigned assignments</h2>
        </div>
        {writer.assignments.length === 0 ? (
          <div className="p-10 text-center text-sm text-muted-foreground">
            No assignments are assigned to this writer.
          </div>
        ) : (
          <div className="divide-y divide-border">
            {writer.assignments.map((assignment) => (
              <Link
                key={assignment.id}
                to="/assignments/$id"
                params={{ id: assignment.id }}
                className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 hover:bg-accent/40"
              >
                <div>
                  <div className="text-sm font-medium">{assignment.title}</div>
                  <div className="mt-1 text-xs text-muted-foreground">
                    {assignment.client_name ?? "Client"} · due {formatDate(assignment.deadline)}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge status={assignment.status} />
                  <PriorityBadge priority={assignment.priority} />
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
