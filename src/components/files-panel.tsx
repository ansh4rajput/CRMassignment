import { useCallback, useState } from "react";
import { useDropzone } from "react-dropzone";
import { Button } from "@/components/ui/button";
import { Upload, File as FileIcon, Download, Trash2, Loader2, ImageIcon, FileText } from "lucide-react";
import { toast } from "sonner";
import { formatBytes, formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

export type FileItem = {
  id: string;
  file_name: string;
  storage_path: string;
  file_size: number;
  mime_type: string | null;
  uploader_name: string;
  uploader_type: string;
  visibility: string;
  created_at: string;
};

type Props = {
  files: FileItem[];
  onUpload: (file: File) => Promise<void>;
  onDownload: (file: FileItem) => Promise<string>;
  onDelete?: (file: FileItem) => Promise<void>;
  canUpload?: boolean;
};

export function FilesPanel({ files, onUpload, onDownload, onDelete, canUpload = true }: Props) {
  const [uploading, setUploading] = useState(false);

  const onDrop = useCallback(
    async (accepted: File[]) => {
      if (!accepted.length) return;
      setUploading(true);
      try {
        for (const f of accepted) {
          if (f.size > 50 * 1024 * 1024) {
            toast.error(`${f.name} exceeds 50 MB`);
            continue;
          }
          await onUpload(f);
        }
        toast.success("Uploaded");
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Upload failed");
      } finally {
        setUploading(false);
      }
    },
    [onUpload],
  );

  const { getRootProps, getInputProps, isDragActive } = useDropzone({ onDrop, disabled: !canUpload || uploading });

  async function download(f: FileItem) {
    try {
      const url = await onDownload(f);
      window.open(url, "_blank", "noopener");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed");
    }
  }

  return (
    <div className="space-y-4">
      {canUpload && (
        <div
          {...getRootProps()}
          className={cn(
            "flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-border p-8 text-center transition-colors",
            isDragActive && "border-primary bg-accent/50",
            uploading && "opacity-60",
          )}
        >
          <input {...getInputProps()} />
          <div className="grid size-11 place-items-center rounded-xl bg-accent">
            {uploading ? <Loader2 className="size-5 animate-spin" /> : <Upload className="size-5" />}
          </div>
          <p className="mt-3 text-sm font-medium">
            {isDragActive ? "Drop to upload" : "Drop files or click to browse"}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">PDF, DOCX, images, ZIP · up to 50 MB</p>
        </div>
      )}

      <div className="card-soft divide-y divide-border overflow-hidden">
        {files.length === 0 && (
          <div className="p-8 text-center text-sm text-muted-foreground">No files yet.</div>
        )}
        {files.map((f) => {
          const isImage = f.mime_type?.startsWith("image/");
          const isPdf = f.mime_type === "application/pdf";
          const Icon = isImage ? ImageIcon : isPdf ? FileText : FileIcon;
          return (
            <div key={f.id} className="flex items-center gap-3 px-4 py-3">
              <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent">
                <Icon className="size-5" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium">{f.file_name}</div>
                <div className="mt-0.5 truncate text-xs text-muted-foreground">
                  {formatBytes(f.file_size)} · {f.uploader_name} · {formatDateTime(f.created_at)}
                </div>
              </div>
              <div className="flex items-center gap-1">
                <Button variant="ghost" size="sm" onClick={() => download(f)}>
                  <Download className="size-4" />
                </Button>
                {onDelete && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={async () => {
                      if (!confirm(`Delete ${f.file_name}?`)) return;
                      try {
                        await onDelete(f);
                        toast.success("Deleted");
                      } catch (err) {
                        toast.error(err instanceof Error ? err.message : "Failed");
                      }
                    }}
                  >
                    <Trash2 className="size-4 text-destructive" />
                  </Button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
