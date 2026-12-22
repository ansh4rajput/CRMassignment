import { useEffect, useRef, useState } from "react";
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
  MAX_DELIVERY_BYTES,
  automaticPreviewPlan,
  describeAutomaticPreview,
  type SecureDelivery,
} from "@/lib/secure-delivery";

export type DeliveryChatContext = { assignmentId: string; token?: string };
type Refresh = () => void | Promise<unknown>;
const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : "Something went wrong.";

export function SecureDeliveryComposer({
  assignmentId,
  refresh,
}: {
  assignmentId: string;
  refresh?: Refresh;
}) {
  const [open, setOpen] = useState(false);
  const [working, setWorking] = useState(false);
  const [staged, setStaged] = useState<{
    uploadId: string;
    fileName: string;
    pageCount: number;
  } | null>(null);
  const [paid, setPaid] = useState(false);
  const [approved, setApproved] = useState(false);
  const [body, setBody] = useState("");
  const [error, setError] = useState("");
  const prepare = useServerFn(prepareSecureDelivery);
  const inspect = useServerFn(inspectSecureDelivery);
  const discard = useServerFn(discardSecureDelivery);
  const send = useServerFn(sendSecureDelivery);

  async function close() {
    if (working) return;
    if (staged)
      await discard({
        data: { assignmentId, uploadId: staged.uploadId },
      }).catch(() => undefined);
    setStaged(null);
    setPaid(false);
    setApproved(false);
    setBody("");
    setError("");
    setOpen(false);
  }

  async function choosePdf(file: File) {
    setError("");
    if (
      !/\.pdf$/i.test(file.name) ||
      file.size === 0 ||
      file.size > MAX_DELIVERY_BYTES
    ) {
      setError("Select a PDF up to 20 MB.");
      return;
    }
    setWorking(true);
    let uploadId: string | undefined;
    try {
      if (staged)
        await discard({ data: { assignmentId, uploadId: staged.uploadId } });
      setStaged(null);
      const prepared = await prepare({ data: { assignmentId } });
      uploadId = prepared.uploadId;
      const form = new FormData();
      form.append("cacheControl", "0");
      form.append("", new Blob([file], { type: "application/pdf" }), file.name);
      const response = await fetch(prepared.signedUrl, {
        method: "PUT",
        body: form,
        headers: { "x-upsert": "false" },
        credentials: "omit",
      });
      if (!response.ok) throw new Error("PDF upload failed. Please try again.");
      const result = await inspect({ data: { assignmentId, uploadId } });
      setStaged({ uploadId, fileName: file.name, pageCount: result.pageCount });
    } catch (err) {
      if (uploadId)
        await discard({ data: { assignmentId, uploadId } }).catch(
          () => undefined,
        );
      setError(messageOf(err));
    } finally {
      setWorking(false);
    }
  }

  async function deliver() {
    if (!staged) return;
    setWorking(true);
    setError("");
    try {
      await send({
        data: {
          assignmentId,
          uploadId: staged.uploadId,
          fileName: staged.fileName,
          body,
          paid,
          approved,
        },
      });
      setOpen(false);
      setStaged(null);
      setPaid(false);
      setApproved(false);
      setBody("");
      toast.success("Secure delivery sent.");
      await refresh?.();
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
        title="Send secure PDF delivery"
        aria-label="Send secure PDF delivery"
        onClick={() => setOpen(true)}
      >
        <FileLock2 className="size-4" /> Secure delivery
      </Button>
      <Dialog
        open={open}
        onOpenChange={(value) => {
          if (!value) void close();
        }}
      >
        <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Secure PDF delivery</DialogTitle>
            <DialogDescription>
              Up to the first 30% of whole pages are available with a watermark.
              All remaining pages and the original PDF stay locked until payment
              and admin approval.
            </DialogDescription>
          </DialogHeader>
          <label className="space-y-2 text-sm font-medium">
            <span>Final PDF (up to 20 MB)</span>
            <input
              type="file"
              accept=".pdf,application/pdf"
              disabled={working}
              className="block w-full rounded-md border p-2 text-sm"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void choosePdf(file);
                event.target.value = "";
              }}
            />
          </label>
          {working && (
            <p role="status" className="text-sm text-muted-foreground">
              Processing PDF securely…
            </p>
          )}
          {staged && (
            <div className="space-y-3">
              <div className="rounded-lg bg-muted p-3 text-sm break-all">
                <strong>{staged.fileName}</strong> · {staged.pageCount} pages
              </div>
              <div className="space-y-1 rounded-lg border p-3">
                <div className="flex items-center gap-2 text-sm font-medium">
                  <Eye className="size-4" /> Automatic 30% preview
                </div>
                <p className="text-xs text-muted-foreground">
                  {describeAutomaticPreview(staged.pageCount)} available before
                  approval.{" "}
                  {staged.pageCount -
                    automaticPreviewPlan(staged.pageCount).length}{" "}
                  pages locked.
                </p>
              </div>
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
                Unlock full PDF now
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
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={working}
              onClick={() => void close()}
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={working || !staged}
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
  const [previewOpen, setPreviewOpen] = useState(false);
  const [selectedPage, setSelectedPage] = useState(1);
  const [previewItem, setPreviewItem] = useState<{
    page: number;
    url: string;
  } | null>(null);
  const [previewFailed, setPreviewFailed] = useState(false);
  const [originalUrl, setOriginalUrl] = useState<string | null>(null);
  const previewRequest = useRef(0);
  const preview = useServerFn(previewSecureDelivery);
  const download = useServerFn(downloadSecureDelivery);
  const update = useServerFn(updateSecureDelivery);
  const unlocked = canDownloadDelivery(delivery);
  const mayAccessOriginal = unlocked || isStaff;
  // A later status refresh may revoke access while the full viewer is open.
  // Discard its signed URL instead of reopening it if the admin re-approves.
  useEffect(() => {
    if (!mayAccessOriginal) setOriginalUrl(null);
  }, [mayAccessOriginal]);
  const visiblePages = availablePreviewPages(delivery);
  const visibleSet = new Set(visiblePages);
  const lockedCount = delivery.page_count - visiblePages.length;
  const selectedVisible = visibleSet.has(selectedPage);
  const access = { ...context, messageId: delivery.message_id };

  // A locked page has only a page number and placeholder. Never request its content.
  async function selectPage(page: number) {
    if (page < 1 || page > delivery.page_count) return;
    const request = ++previewRequest.current;
    setSelectedPage(page);
    setPreviewItem(null);
    setPreviewFailed(false);
    if (!canPreviewDeliveryPage(delivery, page)) return;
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

  async function accessOriginal(disposition: "download" | "inline") {
    if (!mayAccessOriginal) return;
    setWorking(true);
    try {
      // The server checks payment AND approval when issuing either URL.
      const { url } = await download({ data: { ...access, disposition } });
      if (disposition === "inline") {
        closePreview();
        setOriginalUrl(url);
        return;
      }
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
      setWorking(false);
    }
  }

  async function changeStatus(
    action: "mark_paid" | "mark_unpaid" | "approve" | "revoke",
  ) {
    setWorking(true);
    try {
      await update({
        data: {
          assignmentId: context.assignmentId,
          messageId: delivery.message_id,
          action,
        },
      });
      await refresh?.();
      toast.success(
        action === "approve"
          ? "Full PDF unlocked."
          : "Delivery status updated.",
      );
    } catch (error) {
      toast.error(messageOf(error));
    } finally {
      setWorking(false);
    }
  }

  return (
    <div className="mt-2 min-w-0 space-y-3 rounded-xl border border-border bg-background p-3 text-foreground">
      <div className="flex items-start gap-2">
        {unlocked ? (
          <FileText className="mt-0.5 size-5 shrink-0 text-emerald-600" />
        ) : (
          <FileLock2 className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
        )}
        <div className="min-w-0 flex-1">
          <p className="break-all text-sm font-semibold">
            {delivery.file_name}
          </p>
          <p className="text-xs text-muted-foreground">
            {delivery.page_count} pages ·{" "}
            {unlocked
              ? "All pages unlocked"
              : `${visiblePages.length} available · ${lockedCount} locked`}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5 text-xs">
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
          {unlocked ? (
            <ShieldCheck className="size-3" />
          ) : (
            <Lock className="size-3" />
          )}
          {unlocked ? "Unlocked" : "Locked"}
        </span>
      </div>

      {!unlocked && (
        <div className="space-y-1.5">
          <div
            role="progressbar"
            aria-label="Available preview pages"
            aria-valuemin={0}
            aria-valuemax={delivery.page_count}
            aria-valuenow={visiblePages.length}
            className="h-2 overflow-hidden rounded-full bg-muted"
          >
            <div
              className="h-full rounded-full bg-emerald-600"
              style={{
                width: `${(visiblePages.length / delivery.page_count) * 100}%`,
              }}
            />
          </div>
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>
              {visiblePages.length} of {delivery.page_count} pages visible
            </span>
            <span className="flex items-center gap-1">
              <Lock className="size-3" />
              {lockedCount} locked
            </span>
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-1.5">
        {(!unlocked || isStaff) && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={working}
            onClick={openPreview}
          >
            <Eye className="size-4" />{" "}
            {isStaff ? "Client preview" : "Preview pages"}
          </Button>
        )}
        {mayAccessOriginal && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={working}
            onClick={() => void accessOriginal("inline")}
          >
            <Eye className="size-4" />{" "}
            {isStaff ? "View original" : "View full PDF"}
          </Button>
        )}
        <Button
          type="button"
          size="sm"
          disabled={working || !mayAccessOriginal}
          onClick={() => void accessOriginal("download")}
        >
          {mayAccessOriginal ? (
            <Download className="size-4" />
          ) : (
            <Lock className="size-4" />
          )}
          {isStaff ? "Original (staff)" : "Download full PDF"}
        </Button>
      </div>

      {!isStaff && !unlocked && (
        <p className="text-xs text-muted-foreground">
          {delivery.paid
            ? "Payment received. Waiting for admin to unlock the full PDF."
            : "Pay and contact the admin to unlock the full PDF."}
        </p>
      )}
      {isStaff && (
        <div className="flex flex-wrap gap-1.5 border-t border-border pt-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={working}
            onClick={() =>
              void changeStatus(delivery.paid ? "mark_unpaid" : "mark_paid")
            }
          >
            {delivery.paid ? "Mark unpaid & lock" : "Mark paid"}
          </Button>
          <Button
            type="button"
            size="sm"
            variant={delivery.approved ? "outline" : "default"}
            disabled={working || !delivery.paid}
            onClick={() =>
              void changeStatus(delivery.approved ? "revoke" : "approve")
            }
          >
            {delivery.approved ? (
              <>
                <Lock className="size-4" /> Lock full PDF
              </>
            ) : (
              <>
                <Unlock className="size-4" /> Unlock full PDF
              </>
            )}
          </Button>
        </div>
      )}

      <Dialog
        open={previewOpen}
        onOpenChange={(value) => !value && closePreview()}
      >
        <DialogContent className="max-h-[84dvh] w-[94vw] max-w-[700px] gap-3 overflow-y-auto p-3 sm:p-5">
          <DialogHeader>
            <DialogTitle className="pr-6">Document preview</DialogTitle>
            <DialogDescription>
              {unlocked && !isStaff
                ? "The admin has unlocked your full PDF."
                : `${visiblePages.length} watermarked pages available. ${lockedCount} pages locked in this preview.`}
            </DialogDescription>
          </DialogHeader>

          {unlocked && !isStaff ? (
            <div className="space-y-3 rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-6 text-center">
              <ShieldCheck className="mx-auto size-10 text-emerald-600" />
              <p className="font-medium">
                All {delivery.page_count} pages unlocked
              </p>
              <Button
                disabled={working}
                onClick={() => void accessOriginal("inline")}
              >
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
                      <FileText className="size-3.5 text-emerald-600" />{" "}
                      Available
                    </span>
                    <span className="flex items-center gap-1">
                      <Lock className="size-3.5" /> Locked
                    </span>
                  </span>
                </div>
                <div className="grid max-h-36 grid-cols-5 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-8">
                  {Array.from({ length: delivery.page_count }, (_, i) => {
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
                        {available ? (
                          <FileText className="size-4" />
                        ) : (
                          <Lock className="size-4" />
                        )}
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
                  Page {selectedPage} of {delivery.page_count}
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={working || selectedPage === delivery.page_count}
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
                  <p className="text-lg font-semibold">
                    Page {selectedPage} locked
                  </p>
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
                  ) : previewFailed ||
                    !previewItem ||
                    previewItem.page !== selectedPage ? (
                    <div className="space-y-2 p-6 text-center">
                      <p className="text-sm text-muted-foreground">
                        Preview could not be loaded.
                      </p>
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

      <Dialog
        open={originalUrl !== null && mayAccessOriginal}
        onOpenChange={(value) => !value && setOriginalUrl(null)}
      >
        <DialogContent className="grid h-[90dvh] w-[96vw] max-w-6xl grid-rows-[auto_minmax(0,1fr)_auto] overflow-hidden">
          <DialogHeader>
            <DialogTitle className="break-all pr-6">
              {delivery.file_name}
            </DialogTitle>
            <DialogDescription>
              Original PDF · {delivery.page_count} pages
            </DialogDescription>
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
            <Button
              type="button"
              variant="outline"
              onClick={() => setOriginalUrl(null)}
            >
              Close
            </Button>
            <Button
              type="button"
              disabled={working}
              onClick={() => void accessOriginal("download")}
            >
              <Download className="size-4" /> Download full PDF
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
