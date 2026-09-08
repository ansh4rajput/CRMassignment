import { useEffect, useState } from "react";
import { AlertCircle, Download, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { OfficeFilePreview } from "@/components/office-file-preview";
import { previewType } from "@/lib/preview-type";
import { formatBytes } from "@/lib/format";
import type { FilePreviewState } from "@/hooks/use-file-preview";

type PreviewFile = { id: string; file_name: string; file_size: number; mime_type: string | null };

const MAX_TEXT_PREVIEW_BYTES = 2 * 1024 * 1024;

function MarkdownPreview({ url }: { url: string }) {
  const [content, setContent] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      setContent(null);
      setError(null);
      try {
        const response = await fetch(url, { signal: controller.signal });
        if (!response.ok) throw new Error("Markdown preview could not be loaded");

        const declaredSize = Number(response.headers.get("content-length") ?? 0);
        if (declaredSize > MAX_TEXT_PREVIEW_BYTES) {
          throw new Error(
            "This Markdown file is too large to preview. Download it to view the full file.",
          );
        }

        if (!response.body) {
          const text = await response.text();
          if (new TextEncoder().encode(text).byteLength > MAX_TEXT_PREVIEW_BYTES) {
            throw new Error(
              "This Markdown file is too large to preview. Download it to view the full file.",
            );
          }
          setContent(text);
          return;
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let received = 0;
        let text = "";
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          received += value.byteLength;
          if (received > MAX_TEXT_PREVIEW_BYTES) {
            await reader.cancel();
            throw new Error(
              "This Markdown file is too large to preview. Download it to view the full file.",
            );
          }
          text += decoder.decode(value, { stream: true });
        }
        text += decoder.decode();
        setContent(text);
      } catch (previewError) {
        if (controller.signal.aborted) return;
        setError(previewError instanceof Error ? previewError.message : "Markdown preview failed");
      }
    }

    void load();
    return () => controller.abort();
  }, [url]);

  if (error) {
    return (
      <div className="grid h-full place-items-center rounded-xl border bg-background p-6 text-center">
        <div className="max-w-md">
          <AlertCircle className="mx-auto size-8 text-destructive" />
          <p className="mt-3 font-medium">Preview unavailable</p>
          <p className="mt-1 text-sm text-muted-foreground">{error}</p>
        </div>
      </div>
    );
  }

  if (content === null) {
    return (
      <div className="grid h-full place-items-center rounded-xl border bg-background">
        <Loader2 className="size-7 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="h-full overflow-auto rounded-xl border bg-background p-4 sm:p-6">
      <pre className="whitespace-pre-wrap break-words font-mono text-sm leading-6 text-foreground">
        {content}
      </pre>
    </div>
  );
}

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
  const activeType = preview
    ? previewType(preview.file.file_name, preview.file.mime_type)
    : "unsupported";

  return (
    <Dialog open={preview !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="grid h-[92vh] w-[96vw] max-w-6xl grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)] gap-0 overflow-hidden p-0 sm:rounded-2xl">
        {preview && (
          <>
            <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 border-b px-5 py-4">
              <div className="min-w-0">
                <DialogTitle className="truncate text-base">{preview.file.file_name}</DialogTitle>
                <DialogDescription className="mt-1 truncate text-xs">
                  {formatBytes(preview.file.file_size)}
                </DialogDescription>
              </div>
              {preview.url && onDownload && (
                <div className="col-start-2 flex shrink-0 items-center gap-2 justify-self-center">
                  <Button size="sm" onClick={() => onDownload(preview.file)}>
                    <Download className="size-4" />
                    Download
                  </Button>
                </div>
              )}
              <div aria-hidden="true" className="col-start-3" />
            </div>

            <div className="min-h-0 min-w-0 bg-muted/50 p-2 sm:p-4">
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
                    <Button
                      className="mt-4"
                      variant="outline"
                      onClick={() => onRetry(preview.file)}
                    >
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
              ) : preview.url && activeType === "text" ? (
                <MarkdownPreview url={preview.url} />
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
