import { Download, Eye, File as FileIcon, FileText, ImageIcon } from "lucide-react";
import type { FileRow } from "@/lib/assignments.functions";
import { Button } from "@/components/ui/button";
import { formatBytes, formatDateTime } from "@/lib/format";

function iconForFile(file: FileRow) {
  if (file.mime_type?.startsWith("image/")) return ImageIcon;
  if (file.mime_type === "application/pdf") return FileText;
  return FileIcon;
}

export function WriterDocuments({
  files,
  onPreview,
  onDownload,
}: {
  files: FileRow[];
  onPreview: (fileId: string) => Promise<void>;
  onDownload: (fileId: string, fileName: string) => Promise<void>;
}) {
  if (files.length === 0) {
    return (
      <div className="card-soft p-10 text-center text-sm text-muted-foreground">
        No documents have been assigned to you yet.
      </div>
    );
  }

  return (
    <div className="card-soft divide-y divide-border overflow-hidden">
      {files.map((file) => {
        const Icon = iconForFile(file);
        return (
          <div key={file.id} className="flex items-center gap-3 px-4 py-4">
            <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent">
              <Icon className="size-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-medium">{file.file_name}</div>
              <div className="mt-0.5 truncate text-xs text-muted-foreground">
                {formatBytes(file.file_size)} · {formatDateTime(file.created_at)}
              </div>
            </div>
            <div className="flex gap-1">
              <Button variant="ghost" size="sm" onClick={() => onPreview(file.id)}>
                <Eye className="size-4" />
                <span className="sr-only">Preview</span>
              </Button>
              <Button variant="ghost" size="sm" onClick={() => onDownload(file.id, file.file_name)}>
                <Download className="size-4" />
                <span className="sr-only">Download</span>
              </Button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
