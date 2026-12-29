import { useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  Download,
  Eye,
  FileLock2,
  FileText,
  Loader2,
  Lock,
  ShieldCheck,
  Unlock,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import {
  prepareSecureDelivery,
  inspectSecureDelivery,
  discardSecureDelivery,
  sendSecureDelivery,
  updateSecureDelivery,
  previewSecureDelivery,
  downloadSecureDelivery,
} from "@/lib/secure-delivery.functions";
import {
  availablePreviewPages,
  canDownloadDelivery,
  canPreviewDeliveryPage,
  DELIVERY_FILE_TYPES,
  MAX_DELIVERY_BYTES,
  MAX_DELIVERY_FILES,
  MAX_DELIVERY_PAGES,
  deliveryFileFormat,
  describeAutomaticPreview,
  type DeliveryFileFormat,
  type SecureDelivery,
  type SecureDeliveryFile,
} from "@/lib/secure-delivery";

export type DeliveryChatContext = { assignmentId: string; token?: string };
type Refresh = () => void | Promise<unknown>;
const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : "Something went wrong.";
type StagedFile = {
  uploadId: string;
  fileName: string;
  format: DeliveryFileFormat;
  pageCount: number | null;
};

export function SecureDeliveryComposer({
  assignmentId,
  refresh,
}: {
  assignmentId: string;
  refresh?: Refresh;
}) {
  const [open, setOpen] = useState(false);
  const [working, setWorking] = useState(false);
  const [staged, setStaged] = useState<StagedFile[]>([]);
  const [paid, setPaid] = useState(false);
  const [approved, setApproved] = useState(false);
  const [body, setBody] = useState("");
  const [error, setError] = useState("");
  const prepare = useServerFn(prepareSecureDelivery);
  const inspect = useServerFn(inspectSecureDelivery);
  const discard = useServerFn(discardSecureDelivery);
  const send = useServerFn(sendSecureDelivery);

  function clearComposer() {
    setStaged([]);
    setPaid(false);
    setApproved(false);
    setBody("");
    setError("");
    setOpen(false);
  }

  async function discardFiles(files: Pick<StagedFile, "uploadId" | "format">[]) {
    if (!files.length) return;
    await discard({ data: { assignmentId, files } }).catch(() => undefined);
  }

  function close() {
    if (working) return;
    clearComposer();
    void discardFiles(staged);
  }

  function removeFile(file: StagedFile) {
    setStaged((current) => current.filter((entry) => entry.uploadId !== file.uploadId));
    setError("");
    void discardFiles([file]);
  }

  async function chooseFiles(files: File[]) {
    setError("");
    if (staged.length + files.length > MAX_DELIVERY_FILES) {
      setError(`Choose up to ${MAX_DELIVERY_FILES} files per delivery.`);
      return;
    }
    setWorking(true);
    const added: StagedFile[] = [];
    const errors: string[] = [];
    let pdfPages = staged.reduce((total, file) => total + (file.pageCount ?? 0), 0);
    try {
      for (const file of files) {
        const format = deliveryFileFormat(file.name);
        if (!format || !file.size || file.size > MAX_DELIVERY_BYTES) {
          errors.push(`${file.name}: choose a PDF, Word, or PowerPoint file up to 20 MB.`);
          continue;
        }
        let uploadId: string | undefined;
        try {
          const prepared = await prepare({ data: { assignmentId, format } });
          uploadId = prepared.uploadId;
          const form = new FormData();
          form.append("cacheControl", "0");
          form.append("", new Blob([file], { type: DELIVERY_FILE_TYPES[format] }), file.name);
          const response = await fetch(prepared.signedUrl, {
            method: "PUT",
            body: form,
            headers: { "x-upsert": "false" },
            credentials: "omit",
          });
          if (!response.ok) throw new Error("Upload failed. Please try again.");
          const { pageCount } = await inspect({ data: { assignmentId, uploadId, format } });
          if (pdfPages + (pageCount ?? 0) > MAX_DELIVERY_PAGES) {
            throw new Error(`PDFs can have up to ${MAX_DELIVERY_PAGES} pages combined.`);
          }
          pdfPages += pageCount ?? 0;
          added.push({ uploadId, fileName: file.name, format, pageCount });
        } catch (err) {
          if (uploadId) await discardFiles([{ uploadId, format }]);
          errors.push(`${file.name}: ${messageOf(err)}`);
        }
      }
      setStaged((current) => [...current, ...added]);
      setError(errors.join("\n"));
    } finally {
      setWorking(false);
    }
  }

  async function deliver() {
    if (!staged.length) return;
    setWorking(true);
    setError("");
    try {
      await send({
        data: {
          assignmentId,
          files: staged.map(({ uploadId, fileName, format }) => ({ uploadId, fileName, format })),
          body,
          paid,
          approved,
        },
      });
      clearComposer();
      toast.success("Secure delivery sent.");
      await Promise.resolve()
        .then(() => refresh?.())
        .catch(() => toast.error("Could not refresh the chat."));
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setWorking(false);
    }
  }

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="shrink-0 rounded-full"
        title="Send secure files"
        onClick={() => setOpen(true)}
      >
        <FileLock2 className="size-4" /> Secure delivery
      </Button>
      <Dialog
        open={open}
        onOpenChange={(value) => {
          if (!value) close();
        }}
      >
        <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Secure delivery</DialogTitle>
            <DialogDescription>
              Clients can preview up to the first 30% of each PDF with a watermark. All originals
              unlock after payment and admin approval.
            </DialogDescription>
          </DialogHeader>
          <label className="space-y-2 text-sm font-medium">
            <span>PDF, Word, or PowerPoint ({MAX_DELIVERY_FILES} files, up to 20 MB each)</span>
            <input
              type="file"
              accept=".pdf,.doc,.docx,.ppt,.pptx"
              multiple
              disabled={working || staged.length >= MAX_DELIVERY_FILES}
              className="block w-full rounded-md border p-2 text-sm"
              onChange={(event) => {
                const files = Array.from(event.target.files ?? []);
                if (files.length) void chooseFiles(files);
                event.target.value = "";
              }}
            />
          </label>
          {working && (
            <p role="status" className="text-sm text-muted-foreground">
              Processing secure files…
            </p>
          )}
          {staged.length > 0 && (
            <div className="space-y-3">
              <ul className="space-y-2">
                {staged.map((file) => (
                  <li
                    key={file.uploadId}
                    className="flex items-center gap-2 rounded-lg bg-muted p-3"
                  >
                    <div className="min-w-0 flex-1 break-all">
                      <p className="text-sm font-medium">{file.fileName}</p>
                      <p className="text-xs text-muted-foreground">
                        {file.pageCount === null
                          ? "Download after approval"
                          : `${file.pageCount} pages · ${describeAutomaticPreview(file.pageCount)} available for preview`}
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      disabled={working}
                      aria-label={`Remove ${file.fileName}`}
                      onClick={() => removeFile(file)}
                    >
                      <X className="size-4" />
                    </Button>
                  </li>
                ))}
              </ul>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={paid}
                  disabled={working}
                  onChange={(e) => {
                    setPaid(e.target.checked);
                    if (!e.target.checked) setApproved(false);
                  }}
                />
                Payment received (verified manually)
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={approved}
                  disabled={!paid || working}
                  onChange={(e) => setApproved(e.target.checked)}
                />
                Approve downloads for all files
              </label>
              <label className="block space-y-1 text-sm">
                <span>Message (optional)</span>
                <Textarea
                  value={body}
                  maxLength={3000}
                  disabled={working}
                  onChange={(e) => setBody(e.target.value)}
                />
              </label>
            </div>
          )}
          {error && (
            <p role="alert" className="whitespace-pre-line break-words text-sm text-destructive">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={working} onClick={close}>
              Cancel
            </Button>
            <Button
              type="button"
              disabled={working || !staged.length}
              onClick={() => void deliver()}
            >
              Send secure delivery
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function SecureDeliveryCard({
  delivery,
  context,
  refresh,
  isStaff,
}: {
  delivery: SecureDelivery;
  context: DeliveryChatContext;
  refresh?: Refresh;
  isStaff: boolean;
}) {
  const [working, setWorking] = useState(false);
  const update = useServerFn(updateSecureDelivery);
  const unlocked = canDownloadDelivery(delivery);

  async function changeStatus(action: "mark_paid" | "mark_unpaid" | "approve" | "revoke") {
    setWorking(true);
    try {
      await update({
        data: { assignmentId: context.assignmentId, messageId: delivery.message_id, action },
      });
      await refresh?.();
      toast.success(action === "approve" ? "Files unlocked." : "Delivery status updated.");
    } catch (error) {
      toast.error(messageOf(error));
    } finally {
      setWorking(false);
    }
  }

  return (
    <div className="mt-2 min-w-0 space-y-3 rounded-xl border border-border bg-background p-3 text-foreground">
      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        <span className="mr-auto text-sm font-medium">
          {delivery.files.length} secure {delivery.files.length === 1 ? "file" : "files"}
        </span>
        <span
          className={
            delivery.paid
              ? "rounded-full bg-emerald-500/15 px-2 py-1 text-emerald-700 dark:text-emerald-300"
              : "rounded-full bg-amber-500/15 px-2 py-1 text-amber-700 dark:text-amber-300"
          }
        >
          {delivery.paid ? "Paid" : "Payment pending"}
        </span>
        <span className="flex items-center gap-1 rounded-full bg-muted px-2 py-1">
          {unlocked ? <ShieldCheck className="size-3" /> : <Lock className="size-3" />}
          {unlocked ? "Unlocked" : "Locked"}
        </span>
      </div>
      <ul className="space-y-2">
        {delivery.files.map((file) => (
          <SecureDeliveryFileRow
            key={file.id}
            file={file}
            context={context}
            messageId={delivery.message_id}
            unlocked={unlocked}
            isStaff={isStaff}
          />
        ))}
      </ul>
      {!isStaff && !unlocked && (
        <p className="text-xs text-muted-foreground">
          {delivery.paid
            ? "Payment received. Waiting for admin approval."
            : "Downloads require payment and admin approval."}
        </p>
      )}
      {isStaff && (
        <div className="flex flex-wrap gap-1.5 border-t border-border pt-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={working}
            onClick={() => void changeStatus(delivery.paid ? "mark_unpaid" : "mark_paid")}
          >
            {delivery.paid ? "Mark unpaid & lock" : "Mark paid"}
          </Button>
          <Button
            type="button"
            size="sm"
            variant={delivery.approved ? "outline" : "default"}
            disabled={working || !delivery.paid}
            onClick={() => void changeStatus(delivery.approved ? "revoke" : "approve")}
          >
            {delivery.approved ? <Lock className="size-4" /> : <Unlock className="size-4" />}
            {delivery.approved ? "Lock downloads" : "Approve downloads"}
          </Button>
        </div>
      )}
    </div>
  );
}

type FileRowProps = {
  file: SecureDeliveryFile;
  context: DeliveryChatContext;
  messageId: string;
  unlocked: boolean;
  isStaff: boolean;
};

function SecureDeliveryFileRow({ file, context, messageId, unlocked, isStaff }: FileRowProps) {
  const [downloading, setDownloading] = useState(false);
  const download = useServerFn(downloadSecureDelivery);
  const mayAccessOriginal = unlocked || isStaff;
  const pdf = file.format === "pdf" ? file : null;
  const previewCount = pdf ? availablePreviewPages(pdf).length : 0;

  async function downloadOriginal() {
    if (!mayAccessOriginal) return;
    setDownloading(true);
    try {
      const { url } = await download({
        data: { ...context, messageId, fileId: file.id, disposition: "download" },
      });
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.rel = "noopener noreferrer";
      anchor.referrerPolicy = "no-referrer";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
    } catch (error) {
      toast.error(messageOf(error));
    } finally {
      setDownloading(false);
    }
  }

  return (
    <li className="space-y-2 rounded-lg border p-2.5">
      <div className="flex items-start gap-2">
        <FileText className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
        <div className="min-w-0">
          <p className="break-all text-sm font-semibold">{file.file_name}</p>
          <p className="text-xs text-muted-foreground">
            {pdf
              ? `${pdf.page_count} ${pdf.page_count === 1 ? "page" : "pages"}${unlocked ? "" : ` · ${previewCount} available to preview`}`
              : file.format === "doc" || file.format === "docx"
                ? "Word document"
                : "PowerPoint presentation"}
          </p>
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {pdf && (
          <SecureDeliveryPdfActions
            key={String(mayAccessOriginal)}
            file={pdf}
            context={context}
            messageId={messageId}
            unlocked={unlocked}
            isStaff={isStaff}
            downloadOriginal={downloadOriginal}
            downloading={downloading}
          />
        )}
        <Button
          type="button"
          size="sm"
          disabled={downloading || !mayAccessOriginal}
          aria-label={
            mayAccessOriginal
              ? `Download ${file.file_name}`
              : `Download locked for ${file.file_name}`
          }
          onClick={() => void downloadOriginal()}
        >
          {mayAccessOriginal ? <Download className="size-4" /> : <Lock className="size-4" />}
          {mayAccessOriginal ? "Download" : "Download locked"}
        </Button>
      </div>
    </li>
  );
}

function SecureDeliveryPdfActions({
  file,
  context,
  messageId,
  unlocked,
  isStaff,
  downloadOriginal,
  downloading,
}: Omit<FileRowProps, "file"> & {
  file: Extract<SecureDeliveryFile, { format: "pdf" }>;
  downloadOriginal: () => Promise<void>;
  downloading: boolean;
}) {
  const [working, setWorking] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [selectedPage, setSelectedPage] = useState(1);
  const [previewItem, setPreviewItem] = useState<{ page: number; url: string } | null>(null);
  const [previewFailed, setPreviewFailed] = useState(false);
  const [originalUrl, setOriginalUrl] = useState<string | null>(null);
  const previewRequest = useRef(0);
  const preview = useServerFn(previewSecureDelivery);
  const download = useServerFn(downloadSecureDelivery);
  const visiblePages = availablePreviewPages(file);
  const visibleSet = new Set(visiblePages);
  const lockedCount = file.page_count - visiblePages.length;
  const selectedVisible = visibleSet.has(selectedPage);
  const access = { ...context, messageId, fileId: file.id };
  const mayAccessOriginal = unlocked || isStaff;

  async function selectPage(page: number) {
    if (page < 1 || page > file.page_count) return;
    const request = ++previewRequest.current;
    setSelectedPage(page);
    setPreviewItem(null);
    setPreviewFailed(false);
    if (!canPreviewDeliveryPage(file, page)) return;
    setWorking(true);
    try {
      const { url } = await preview({ data: { ...access, page } });
      if (previewRequest.current === request) setPreviewItem({ page, url });
    } catch (error) {
      if (previewRequest.current === request) {
        setPreviewFailed(true);
        toast.error(messageOf(error));
      }
    } finally {
      setWorking(false);
    }
  }

  function openPreview() {
    setPreviewOpen(true);
    void selectPage(visiblePages[0] ?? 1);
  }

  function closePreview() {
    previewRequest.current++;
    setPreviewOpen(false);
    setPreviewItem(null);
    setPreviewFailed(false);
  }

  async function viewOriginal() {
    if (!mayAccessOriginal) return;
    setWorking(true);
    try {
      const { url } = await download({ data: { ...access, disposition: "inline" } });
      closePreview();
      setOriginalUrl(url);
    } catch (error) {
      toast.error(messageOf(error));
    } finally {
      setWorking(false);
    }
  }

  return (
    <>
      {(!unlocked || isStaff) && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={working}
          onClick={openPreview}
          aria-label={`Preview ${file.file_name}`}
        >
          <Eye className="size-4" /> {isStaff ? "Client preview" : "Preview pages"}
        </Button>
      )}
      {mayAccessOriginal && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={working}
          aria-label={`View full PDF for ${file.file_name}`}
          onClick={() => void viewOriginal()}
        >
          <Eye className="size-4" /> View full PDF
        </Button>
      )}

      <Dialog open={previewOpen} onOpenChange={(value) => !value && closePreview()}>
        <DialogContent className="max-h-[84dvh] w-[94vw] max-w-[700px] gap-3 overflow-y-auto p-3 sm:p-5">
          <DialogHeader>
            <DialogTitle className="pr-6">{file.file_name}</DialogTitle>
            <DialogDescription>
              {unlocked && !isStaff
                ? "The admin has unlocked your full PDF."
                : `${visiblePages.length} watermarked pages available. ${lockedCount} pages locked in this preview.`}
            </DialogDescription>
          </DialogHeader>

          {unlocked && !isStaff ? (
            <div className="space-y-3 rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-6 text-center">
              <ShieldCheck className="mx-auto size-10 text-emerald-600" />
              <p className="font-medium">All {file.page_count} pages unlocked</p>
              <Button disabled={working} onClick={() => void viewOriginal()}>
                <Eye className="size-4" /> View full PDF
              </Button>
            </div>
          ) : (
            <>
              <div className="space-y-2 rounded-xl border p-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span className="font-medium text-foreground">Pages</span>
                  <span className="flex items-center gap-3">
                    <span className="flex items-center gap-1">
                      <FileText className="size-3.5 text-emerald-600" /> Available
                    </span>
                    <span className="flex items-center gap-1">
                      <Lock className="size-3.5" /> Locked
                    </span>
                  </span>
                </div>
                <div className="grid max-h-36 grid-cols-5 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-8">
                  {Array.from({ length: file.page_count }, (_, i) => {
                    const page = i + 1;
                    const available = visibleSet.has(page);
                    return (
                      <button
                        key={page}
                        type="button"
                        disabled={working}
                        aria-label={`Page ${page}, ${available ? "available" : "locked"}`}
                        aria-pressed={selectedPage === page}
                        onClick={() => void selectPage(page)}
                        className={`flex min-h-11 flex-col items-center justify-center gap-0.5 rounded-md border p-1 text-xs font-medium transition-colors hover:border-primary disabled:opacity-70 ${available ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" : "bg-muted/70 text-muted-foreground"} ${selectedPage === page ? "ring-2 ring-primary ring-offset-1 ring-offset-background" : ""}`}
                      >
                        {available ? <FileText className="size-4" /> : <Lock className="size-4" />}
                        <span>{page}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-between gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={working || selectedPage === 1}
                  onClick={() => void selectPage(selectedPage - 1)}
                >
                  Previous
                </Button>
                <span className="text-xs font-medium text-muted-foreground">
                  Page {selectedPage} of {file.page_count}
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={working || selectedPage === file.page_count}
                  onClick={() => void selectPage(selectedPage + 1)}
                >
                  Next
                </Button>
              </div>

              {!selectedVisible ? (
                <div
                  className="mx-auto flex min-h-[220px] w-full max-w-md flex-col items-center justify-center gap-3 rounded-lg border-2 border-dashed bg-muted/40 p-8 text-center"
                  aria-label={`Page ${selectedPage} is locked`}
                >
                  <Lock className="size-12 text-muted-foreground" />
                  <p className="text-lg font-semibold">Page {selectedPage} locked</p>
                  <p className="text-sm text-muted-foreground">
                    This page is protected until payment and admin approval.
                  </p>
                </div>
              ) : (
                <figure className="mx-auto w-full max-w-[560px] space-y-1 rounded-md border p-2">
                  <figcaption className="text-xs font-medium text-muted-foreground">
                    Watermarked preview · Page {selectedPage}
                  </figcaption>
                  {working ? (
                    <div className="flex min-h-48 flex-col items-center justify-center gap-2 text-muted-foreground">
                      <Loader2 className="size-6 animate-spin" />
                      <span className="text-sm">Loading preview…</span>
                    </div>
                  ) : previewFailed || !previewItem || previewItem.page !== selectedPage ? (
                    <div className="space-y-2 p-6 text-center">
                      <p className="text-sm text-muted-foreground">Preview could not be loaded.</p>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => void selectPage(selectedPage)}
                      >
                        Retry
                      </Button>
                    </div>
                  ) : (
                    <img
                      key={previewItem.url}
                      src={previewItem.url}
                      alt={`Watermarked preview of page ${selectedPage}`}
                      className="mx-auto h-auto w-full max-w-[540px] select-none object-contain"
                      draggable={false}
                      referrerPolicy="no-referrer"
                      onError={() => setPreviewFailed(true)}
                      onContextMenu={(event) => event.preventDefault()}
                    />
                  )}
                </figure>
              )}
            </>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={closePreview}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={originalUrl !== null} onOpenChange={(value) => !value && setOriginalUrl(null)}>
        <DialogContent className="grid h-[90dvh] w-[96vw] max-w-6xl grid-rows-[auto_minmax(0,1fr)_auto] overflow-hidden">
          <DialogHeader>
            <DialogTitle className="break-all pr-6">{file.file_name}</DialogTitle>
            <DialogDescription>Original PDF · {file.page_count} pages</DialogDescription>
          </DialogHeader>
          {originalUrl && mayAccessOriginal && (
            <iframe
              src={originalUrl}
              title="Full original PDF"
              referrerPolicy="no-referrer"
              className="h-full min-h-0 w-full rounded-md border bg-muted"
            />
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOriginalUrl(null)}>
              Close
            </Button>
            <Button type="button" disabled={downloading} onClick={() => void downloadOriginal()}>
              <Download className="size-4" /> Download full PDF
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
