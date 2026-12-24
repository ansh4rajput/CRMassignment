import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  CheckCircle2,
  Download,
  History,
  Loader2,
  Upload,
  Eye,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  linkDocumentVersion,
  makeDocumentVersionCurrent,
} from "@/lib/crm-admin.functions";
import { uploadStaffFile } from "@/lib/staff";
import { formatDateTime, formatBytes } from "@/lib/format";
import { MAX_STANDARD_FILE_SIZE } from "@/lib/chat-limits";
import type { VersionLabel } from "@/lib/crm-admin.types";
import type { FileItem } from "@/components/files-panel";

export function DocumentVersions({
  assignmentId,
  files,
  onRefresh,
  onDownload,
}: {
  assignmentId: string;
  files: FileItem[];
  onRefresh: () => Promise<unknown>;
  onDownload: (fileId: string, inline?: boolean) => Promise<string>;
}) {
  const qc = useQueryClient(),
    link = useServerFn(linkDocumentVersion),
    makeCurrent = useServerFn(makeDocumentVersionCurrent);
  const [open, setOpen] = useState(false),
    [selected, setSelected] = useState(""),
    [stage, setStage] = useState<VersionLabel>("revision");
  const [busy, setBusy] = useState(false),
    [pending, setPending] = useState<{
      baseId: string;
      fileId: string;
      label: VersionLabel;
    } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const base = files.find((f) => f.id === selected) ?? files[0];
  const group = base?.crm_version_group;
  const history = base
    ? (group
        ? files.filter((f) => f.crm_version_group === group)
        : [base]
      ).sort(
        (a, b) => (b.crm_version_number ?? 1) - (a.crm_version_number ?? 1),
      )
    : [];
  const current = history.find((f) => f.crm_version_current) ?? history[0];
  const representatives = files.filter(
    (f) =>
      !f.crm_version_group ||
      f.id ===
        (
          files.find(
            (x) =>
              x.crm_version_group === f.crm_version_group &&
              x.crm_version_current,
          ) ?? files.find((x) => x.crm_version_group === f.crm_version_group)
        )?.id,
  );
  async function refresh() {
    await onRefresh();
    await qc.invalidateQueries({ queryKey: ["crm-activity"] });
  }
  async function completePending(input: {
    baseId: string;
    fileId: string;
    label: VersionLabel;
  }) {
    await link({ data: { assignmentId, ...input } });
    setPending(null);
    setSelected(input.fileId);
    await refresh();
    toast.success("Document version added");
  }
  async function upload(file: File) {
    if (!base || busy || pending) return;
    if (file.size <= 0 || file.size > MAX_STANDARD_FILE_SIZE) {
      toast.error("Select a file within the existing upload limit.");
      return;
    }
    setBusy(true);
    try {
      const uploaded = (await uploadStaffFile(
        assignmentId,
        file,
        "internal",
        "file",
      )) as { id: string };
      const details = { baseId: base.id, fileId: uploaded.id, label: stage };
      setPending(details);
      await completePending(details);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Unable to upload version");
      await onRefresh();
    } finally {
      setBusy(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  }
  async function chooseCurrent(fileId: string) {
    setBusy(true);
    try {
      await makeCurrent({ data: { assignmentId, fileId } });
      await refresh();
      toast.success("Current version updated");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Unable to update version");
    } finally {
      setBusy(false);
    }
  }
  async function download(fileId: string, inline = false) {
    try {
      const url = await onDownload(fileId, inline);
      const a = document.createElement("a");
      a.href = url;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.click();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Unable to open file");
    }
  }
  return (
    <section className="card-soft mb-4 flex flex-wrap items-center justify-between gap-3 p-4">
      <div className="flex gap-3">
        <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
          <History className="size-5" />
        </div>
        <div>
          <h3 className="font-semibold text-sm">Document versions</h3>
          <p className="text-xs text-muted-foreground">
            Keep draft, revised and final files together without replacing
            originals.
          </p>
        </div>
      </div>
      <Button
        size="sm"
        variant="outline"
        disabled={!files.length}
        onClick={() => setOpen(true)}
      >
        <History className="size-4" /> Version history
      </Button>
      <Dialog
        open={open}
        onOpenChange={(value) => {
          if (!busy) setOpen(value);
        }}
      >
        <DialogContent className="w-[94vw] max-w-2xl max-h-[84dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Document version history</DialogTitle>
            <DialogDescription>
              New versions are private until explicitly shared. Secure PDF
              deliveries remain separate.
            </DialogDescription>
          </DialogHeader>
          <label className="space-y-1 text-xs text-muted-foreground">
            Document
            <select
              className="h-10 w-full rounded-md border bg-background px-3 text-sm"
              value={
                representatives.find(
                  (f) =>
                    f.id === base?.id ||
                    (f.crm_version_group && f.crm_version_group === group),
                )?.id ?? ""
              }
              disabled={busy || !!pending}
              onChange={(e) => setSelected(e.target.value)}
            >
              {representatives.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.file_name}
                </option>
              ))}
            </select>
          </label>
          <div className="divide-y rounded-xl border">
            {history.map((f) => (
              <article
                key={f.id}
                className="flex flex-wrap items-center gap-2 p-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1">
                    <p className="break-all text-sm font-medium">
                      V{f.crm_version_number ?? 1} · {f.file_name}
                    </p>
                    {current?.id === f.id && (
                      <span className="rounded-full bg-success/10 px-2 py-0.5 text-xs text-success">
                        Current
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground capitalize">
                    {f.crm_version_label ?? f.submission_type ?? "draft"} ·{" "}
                    {f.visibility} · {formatBytes(f.file_size)}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {f.uploader_name} · {formatDateTime(f.created_at)}
                  </p>
                </div>
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label="Preview version"
                  onClick={() => void download(f.id, true)}
                >
                  <Eye className="size-4" />
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label="Download version"
                  onClick={() => void download(f.id)}
                >
                  <Download className="size-4" />
                </Button>
                {current?.id !== f.id && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy || !!pending}
                    onClick={() => void chooseCurrent(f.id)}
                  >
                    <CheckCircle2 className="size-4" />
                    Make current
                  </Button>
                )}
              </article>
            ))}
          </div>
          {pending ? (
            <div className="rounded-md border border-amber-500/30 bg-amber-500/5 p-3 text-sm">
              <p>
                File uploaded but version linking did not finish. It remains an
                internal file.
              </p>
              <Button
                className="mt-2"
                size="sm"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await completePending(pending);
                  } catch (e) {
                    toast.error(e instanceof Error ? e.message : "Link failed");
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                Retry linking
              </Button>
              <Button
                className="ml-2"
                size="sm"
                variant="ghost"
                disabled={busy}
                onClick={() => setPending(null)}
              >
                Keep as separate file
              </Button>
            </div>
          ) : (
            <div className="flex flex-wrap items-end gap-2 rounded-lg border p-3">
              <label className="flex flex-1 flex-col gap-1 text-xs text-muted-foreground">
                Version stage
                <select
                  value={stage}
                  onChange={(e) => setStage(e.target.value as VersionLabel)}
                  className="h-9 rounded-md border bg-background px-2 text-sm"
                >
                  <option value="draft">Draft</option>
                  <option value="revision">Revised</option>
                  <option value="final">Final</option>
                </select>
              </label>
              <input
                ref={fileInput}
                type="file"
                className="hidden"
                onChange={(e) => {
                  if (e.target.files?.[0]) void upload(e.target.files[0]);
                }}
              />
              <Button
                disabled={busy || !base}
                onClick={() => fileInput.current?.click()}
              >
                {busy ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Upload className="size-4" />
                )}
                Upload new version
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}
