// Shared metadata only. Never include a storage key, original URL, or PDF data here.
export const MAX_DELIVERY_BYTES = 20 * 1024 * 1024;
export const MAX_DELIVERY_PAGES = 200;
export const PREVIEW_PERCENT = 30;
export const PREVIEW_WATERMARK = "ASSESSMENT COMPANY 3@M";

export type SecureDelivery = {
  message_id: string;
  file_name: string;
  page_count: number;
  preview_pages: number[];
  // Legacy manual records are supported, subject to the current preview cap.
  preview_mode: "manual" | "automatic_30";
  paid: boolean;
  approved: boolean;
};

export type PreviewPage = { page: number; percent: number };

// Whole pages only. Round down so even short PDFs never expose more than 30%.
export function automaticPreviewPlan(pageCount: number): PreviewPage[] {
  if (
    !Number.isInteger(pageCount) ||
    pageCount < 1 ||
    pageCount > MAX_DELIVERY_PAGES
  ) {
    throw new Error("PDF must have between 1 and 200 pages.");
  }
  const visible = Math.floor((pageCount * PREVIEW_PERCENT) / 100);
  return Array.from({ length: visible }, (_, i) => ({
    page: i + 1,
    percent: 100,
  }));
}

export function describeAutomaticPreview(pageCount: number): string {
  const visible = automaticPreviewPlan(pageCount).length;
  if (visible === 0) return "No complete pages";
  return visible === 1 ? "Page 1" : `Pages 1–${visible}`;
}

export function canDownloadDelivery(
  delivery: Pick<SecureDelivery, "paid" | "approved">,
): boolean {
  return delivery.paid === true && delivery.approved === true;
}

export function canPreviewDeliveryPage(
  delivery: SecureDelivery,
  page: number,
): boolean {
  if (
    !Number.isInteger(delivery.page_count) ||
    delivery.page_count < 1 ||
    delivery.page_count > MAX_DELIVERY_PAGES ||
    !Number.isInteger(page) ||
    page < 1 ||
    page > delivery.page_count ||
    !delivery.preview_pages.includes(page)
  )
    return false;
  // The previous database RPC records ceil(30%) candidate page numbers,
  // including a formerly cropped last page. Never authorize that extra page.
  // Legacy manual previews are also limited to the first 30% of the PDF.
  if (
    delivery.preview_mode !== "automatic_30" &&
    delivery.preview_mode !== "manual"
  )
    return false;
  return page <= Math.floor((delivery.page_count * PREVIEW_PERCENT) / 100);
}

export function availablePreviewPages(delivery: SecureDelivery): number[] {
  return [...new Set(delivery.preview_pages)]
    .filter((page) => canPreviewDeliveryPage(delivery, page))
    .sort((a, b) => a - b);
}
