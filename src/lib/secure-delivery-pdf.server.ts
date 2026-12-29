import { createCanvas, GlobalFonts } from "@napi-rs/canvas";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import {
  MAX_DELIVERY_BYTES,
  MAX_DELIVERY_PAGES,
  PREVIEW_WATERMARK,
  automaticPreviewPlan,
} from "./secure-delivery.ts";

const require = createRequire(import.meta.url);
const pdfRoot = dirname(require.resolve("pdfjs-dist/package.json"));

// Windows, Linux and macOS compatible PDF.js resource paths.
function pdfAssetPath(folder: string) {
  return join(pdfRoot, folder).replace(/\\/g, "/") + "/";
}

async function openPdf(bytes: Uint8Array) {
  if (
    bytes.length === 0 ||
    bytes.length > MAX_DELIVERY_BYTES ||
    new TextDecoder().decode(bytes.subarray(0, 5)) !== "%PDF-"
  ) {
    throw new Error("Select a valid PDF of up to 20 MB.");
  }

  const task = getDocument({
    data: new Uint8Array(bytes),
    standardFontDataUrl: pdfAssetPath("standard_fonts"),
    cMapUrl: pdfAssetPath("cmaps"),
    cMapPacked: true,
    wasmUrl: pdfAssetPath("wasm"),
    enableXfa: false,
    maxImageSize: 16_000_000,
    stopAtErrors: true,
  });

  try {
    const pdf = await task.promise;

    if (pdf.numPages < 1 || pdf.numPages > MAX_DELIVERY_PAGES) {
      throw new Error("PDF must have between 1 and 200 pages.");
    }

    return { pdf, task };
  } catch (error) {
    await task.destroy();
    throw error;
  }
}

export async function inspectDeliveryPdf(bytes: Uint8Array) {
  const { pdf, task } = await openPdf(bytes);

  try {
    return pdf.numPages;
  } finally {
    await task.destroy();
  }
}

export async function renderDeliveryPreviews(
  bytes: Uint8Array,
  remainingPages = MAX_DELIVERY_PAGES,
) {
  const { pdf, task } = await openPdf(bytes);

  try {
    if (pdf.numPages > remainingPages) {
      throw new Error(`PDFs can have up to ${MAX_DELIVERY_PAGES} pages combined.`);
    }
    const selected = automaticPreviewPlan(pdf.numPages);

    if (selected.length === 0) {
      return { pageCount: pdf.numPages, previews: [] };
    }

    if (
      !GlobalFonts.has("SecurePreview") &&
      !GlobalFonts.registerFromPath(
        join(pdfRoot, "standard_fonts", "LiberationSans-Bold.ttf"),
        "SecurePreview",
      )
    ) {
      throw new Error("Preview watermark font unavailable.");
    }

    const previews: { page: number; bytes: Buffer }[] = [];

    for (const { page: pageNumber } of selected) {
      const page = await pdf.getPage(pageNumber);
      const original = page.getViewport({ scale: 1 });
      const longestSide = Math.max(original.width, original.height);

      if (!Number.isFinite(longestSide) || longestSide <= 0) {
        throw new Error("Invalid PDF page.");
      }

      const viewport = page.getViewport({
        scale: 1400 / longestSide,
      });

      const rendered = createCanvas(
        Math.max(1, Math.ceil(viewport.width)),
        Math.max(1, Math.ceil(viewport.height)),
      );

      const renderContext = rendered.getContext("2d");

      await page.render({
        canvas: null,
        canvasContext: renderContext as unknown as CanvasRenderingContext2D,
        viewport,
        annotationMode: 0,
        background: "#ffffff",
      }).promise;

      // Only permitted whole pages are rendered. No locked page is encoded.
      const canvas = rendered;
      const context = renderContext;

      // Permanently embed the watermark into the preview image.
      context.save();
      context.translate(canvas.width / 2, canvas.height / 2);
      context.rotate(-Math.PI / 7);
      context.textAlign = "center";
      context.textBaseline = "middle";

      const fontSize = Math.max(13, Math.min(34, canvas.width / 24));

      context.font = `${fontSize}px SecurePreview`;
      context.fillStyle = "rgba(130, 20, 20, 0.33)";

      const step = Math.max(90, canvas.height / 5);

      for (let y = -canvas.height; y <= canvas.height; y += step) {
        context.fillText(PREVIEW_WATERMARK, 0, y, canvas.width * 0.91);
      }

      context.restore();

      previews.push({
        page: pageNumber,
        bytes: canvas.toBuffer("image/jpeg", 85),
      });

      page.cleanup();
    }

    return {
      pageCount: pdf.numPages,
      previews,
    };
  } finally {
    await task.destroy();
  }
}
