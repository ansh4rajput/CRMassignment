import { useEffect, useRef, useState } from "react";
import { AlertCircle, Loader2 } from "lucide-react";

type Props = {
  fileName: string;
  fileType: "docx" | "pptx";
  url: string;
};

export function OfficeFilePreview({ fileName, fileType, url }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState("");

  useEffect(() => {
    const abortController = new AbortController();
    let cancelled = false;
    let destroyPresentation: (() => void) | undefined;

    async function renderFile() {
      const container = containerRef.current;
      if (!container) return;

      container.replaceChildren();
      setStatus("loading");
      setError("");

      try {
        const response = await fetch(url, { signal: abortController.signal });
        if (!response.ok) throw new Error(`File request failed (${response.status})`);
        const data = await response.arrayBuffer();
        if (cancelled) return;

        if (fileType === "docx") {
          const { renderAsync } = await import("docx-preview");
          if (cancelled) return;

          await renderAsync(data, container, container, {
            breakPages: true,
            experimental: true,
            ignoreLastRenderedPageBreak: false,
            renderHeaders: true,
            renderFooters: true,
            renderFootnotes: true,
            renderEndnotes: true,
            useBase64URL: true,
          });
        } else {
          const { PptxViewer, RECOMMENDED_ZIP_LIMITS } = await import("@aiden0z/pptx-renderer");
          if (cancelled) return;

          const viewer = await PptxViewer.open(data, container, {
            fitMode: "contain",
            lazyMedia: true,
            lazySlides: true,
            listOptions: {
              batchSize: 4,
              initialSlides: 4,
              showSlideLabels: true,
              windowed: true,
            },
            pdfjs: false,
            scrollContainer: container,
            zipLimits: RECOMMENDED_ZIP_LIMITS,
          });
          destroyPresentation = () => viewer.destroy();
        }

        if (!cancelled) setStatus("ready");
      } catch (cause) {
        if (cancelled || abortController.signal.aborted) return;
        setError(cause instanceof Error ? cause.message : "The document could not be rendered.");
        setStatus("error");
      }
    }

    void renderFile();

    return () => {
      cancelled = true;
      abortController.abort();
      destroyPresentation?.();
      containerRef.current?.replaceChildren();
    };
  }, [fileType, url]);

  return (
    <div className="relative h-full min-h-0 overflow-hidden rounded-xl border bg-muted/40">
      <div
        ref={containerRef}
        role="document"
        aria-label={`Preview of ${fileName}`}
        className="h-full overflow-auto p-3 sm:p-5 [&_.docx-wrapper]:!bg-transparent [&_section.docx]:mx-auto [&_section.docx]:shadow-md"
      />

      {status === "loading" && (
        <div className="absolute inset-0 grid place-items-center bg-background/90">
          <div className="text-center">
            <Loader2 className="mx-auto size-7 animate-spin text-muted-foreground" />
            <p className="mt-3 text-sm text-muted-foreground">
              Rendering {fileType === "docx" ? "Word document" : "presentation"}…
            </p>
          </div>
        </div>
      )}

      {status === "error" && (
        <div className="absolute inset-0 grid place-items-center bg-background p-6 text-center">
          <div className="max-w-sm">
            <AlertCircle className="mx-auto size-8 text-destructive" />
            <p className="mt-3 font-medium">This document could not be previewed</p>
            <p className="mt-1 text-sm text-muted-foreground">{error}</p>
            <p className="mt-2 text-xs text-muted-foreground">
              You can still download the original file using the button above.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
