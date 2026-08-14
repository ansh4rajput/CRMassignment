import { useState } from "react";

export type FilePreviewState<T> = {
  file: T;
  url: string | null;
  loading: boolean;
  error: string | null;
} | null;

export function useFilePreview<T extends { id: string }>(fetchUrl: (file: T) => Promise<string>) {
  const [preview, setPreview] = useState<FilePreviewState<T>>(null);

  async function openPreview(file: T) {
    setPreview({ file, url: null, loading: true, error: null });
    try {
      const url = await fetchUrl(file);
      setPreview((current) =>
        current?.file.id === file.id ? { ...current, url, loading: false } : current,
      );
    } catch (err) {
      setPreview((current) =>
        current?.file.id === file.id
          ? {
              ...current,
              loading: false,
              error: err instanceof Error ? err.message : "Preview failed",
            }
          : current,
      );
    }
  }

  function closePreview() {
    setPreview(null);
  }

  return { preview, openPreview, closePreview };
}
