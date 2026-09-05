export type PreviewType = "pdf" | "image" | "docx" | "pptx" | "text" | "unsupported";

export function previewType(fileName: string, mimeType: string | null): PreviewType {
  const extension = fileName.split(".").pop()?.toLowerCase();

  if (mimeType === "application/pdf" || extension === "pdf") return "pdf";
  if (
    mimeType?.startsWith("image/") ||
    ["png", "jpg", "jpeg", "gif", "webp", "bmp", "avif"].includes(extension ?? "")
  ) {
    return "image";
  }
  if (
    mimeType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
    extension === "docx"
  ) {
    return "docx";
  }
  if (
    mimeType === "application/vnd.openxmlformats-officedocument.presentationml.presentation" ||
    extension === "pptx"
  ) {
    return "pptx";
  }
  if (
    mimeType === "text/markdown" ||
    mimeType === "text/x-markdown" ||
    ["md", "markdown"].includes(extension ?? "")
  ) {
    return "text";
  }

  return "unsupported";
}
