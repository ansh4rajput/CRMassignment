import { AlertCircle, Download, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { OfficeFilePreview } from "@/components/office-file-preview";
import { previewType } from "@/lib/preview-type";
import { formatBytes } from "@/lib/format";
import type { FilePreviewState } from "@/hooks/use-file-preview";

type PreviewFile = { id: string; file_name: string; file_size: number; mime_type: string | null };

export function FilePreviewDialog<T extends PreviewFile>({
  preview,
  onClose,
  onRetry,
  onDownload,
}: {
  preview: FilePreviewState<T>;
  onClose: () => void;
  onRetry: (file: T) => void;
  onDownload?: (file: T) => void;
}) {
  const activeType = preview ? previewType(preview.file.file_name, preview.file.mime_type) : "unsupported";

  return (
    <Dialog open={preview !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="grid h-[92vh] w-[96vw] max-w-6xl grid-rows-[auto_minmax(0,1fr)] gap-0 overflow-hidden p-0 sm:rounded-2xl">
        {preview && (
          <>
            <div className="flex min-w-0 flex-col gap-3 border-b px-5 py-4 pr-12 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <DialogTitle className="truncate text-base">{preview.file.file_name}</DialogTitle>
                <DialogDescription className="mt-1 truncate text-xs">
                  {formatBytes(preview.file.file_size)}
                </DialogDescription>
              </div>
              {preview.url && onDownload && (
                <div className="flex shrink-0 items-center gap-2">
                  <Button size="sm" onClick={() => onDownload(preview.file)}>
                    <Download className="size-4" />
                    Download
                  </Button>
                </div>
              )}
            </div>

            <div className="min-h-0 bg-muted/50 p-2 sm:p-4">
              {preview.loading ? (
                <div className="grid h-full place-items-center rounded-xl bg-background">
                  <div className="text-center">
                    <Loader2 className="mx-auto size-7 animate-spin text-muted-foreground" />
                    <p className="mt-3 text-sm text-muted-foreground">Loading preview…</p>
                  </div>
                </div>
              ) : preview.error ? (
                <div className="grid h-full place-items-center rounded-xl bg-background p-6 text-center">
                  <div>
                    <AlertCircle className="mx-auto size-8 text-destructive" />
                    <p className="mt-3 font-medium">Preview could not be loaded</p>
                    <p className="mt-1 text-sm text-muted-foreground">{preview.error}</p>
                    <Button className="mt-4" variant="outline" onClick={() => onRetry(preview.file)}>
                      Try again
                    </Button>
                  </div>
                </div>
              ) : preview.url && activeType === "pdf" ? (
                <iframe
                  src={preview.url}
                  title={`Preview of ${preview.file.file_name}`}
                  className="h-full w-full rounded-xl border bg-background"
                />
              ) : preview.url && activeType === "image" ? (
                <div className="flex h-full items-center justify-center overflow-auto rounded-xl border bg-background p-4">
                  <img
                    src={preview.url}
                    alt={preview.file.file_name}
                    className="max-h-full max-w-full object-contain"
                  />
                </div>
              ) : preview.url && (activeType === "docx" || activeType === "pptx") ? (
                <OfficeFilePreview
                  fileName={preview.file.file_name}
                  fileType={activeType}
                  url={preview.url}
                />
              ) : (
                <div className="grid h-full place-items-center rounded-xl border bg-background p-6 text-center">
                  <div className="max-w-sm">
                    <p className="font-medium">This file type cannot be previewed here</p>
                    <p className="mt-1 text-sm text-muted-foreground">
                      Download the file to open it with the appropriate application.
                    </p>
                    {preview.url && onDownload && (
                      <Button className="mt-4" onClick={() => onDownload(preview.file)}>
                        <Download className="size-4" />
                        Download file
                      </Button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
