import { useRef } from "react";
import {
  Download,
  Eye,
  FileText,
  Loader2,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import type { FileRow } from "@/lib/assignments.functions";
import { Button } from "@/components/ui/button";
import {
  formatBytes,
  formatDateTime,
} from "@/lib/format";

type WriterSubmissionsProps = {
  submissions: FileRow[];
  uploading: boolean;
  onUpload: (file: File) => Promise<void>;
  onPreview: (file: FileRow) => Promise<void>;
  onDownload: (
    fileId: string,
    fileName: string,
  ) => Promise<void>;
};

const MAX_FILE_SIZE = 50 * 1024 * 1024;

export function WriterSubmissions({
  submissions,
  uploading,
  onUpload,
  onPreview,
  onDownload,
}: WriterSubmissionsProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  async function selectFile(file: File | undefined) {
    if (!file) return;

    if (file.size === 0) {
      toast.error("The selected file is empty.");
      return;
    }

    if (file.size > MAX_FILE_SIZE) {
      toast.error("The selected file exceeds 50 MB.");
      return;
    }

    await onUpload(file);
  }

  return (
    <div className="space-y-5">
      <div className="card-soft p-5">
        <div className="flex flex-col items-center rounded-2xl border-2 border-dashed border-border px-5 py-8 text-center">
          <input
            ref={inputRef}
            type="file"
            className="hidden"
            disabled={uploading}
            accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.zip,.rar,.txt,.csv,image/*"
            onChange={async (event) => {
              const file =
                event.target.files?.[0];

              event.target.value = "";

              try {
                await selectFile(file);
              } catch (error) {
                toast.error(
                  error instanceof Error
                    ? error.message
                    : "Upload failed",
                );
              }
            }}
          />

          <div className="grid size-12 place-items-center rounded-xl bg-accent">
            {uploading ? (
              <Loader2 className="size-5 animate-spin" />
            ) : (
              <Upload className="size-5" />
            )}
          </div>

          <h2 className="mt-3 text-base font-semibold">
            Submit completed work
          </h2>

          <p className="mt-1 max-w-md text-sm text-muted-foreground">
            Upload your completed assignment for the
            administrator to review.
          </p>

          <p className="mt-2 text-xs text-muted-foreground">
            PDF, DOCX, Excel, PowerPoint, ZIP and images ·
            Maximum 50 MB
          </p>

          <Button
            type="button"
            className="mt-4"
            disabled={uploading}
            onClick={() => inputRef.current?.click()}
          >
            {uploading ? (
              <>
                <Loader2 className="size-4 animate-spin" />
                Uploading…
              </>
            ) : (
              <>
                <Upload className="size-4" />
                Choose file
              </>
            )}
          </Button>
        </div>
      </div>

      <div>
        <h2 className="mb-3 text-sm font-semibold">
          Your submissions
        </h2>

        {submissions.length === 0 ? (
          <div className="card-soft p-8 text-center text-sm text-muted-foreground">
            You have not submitted any files yet.
          </div>
        ) : (
          <div className="card-soft divide-y divide-border overflow-hidden">
            {submissions.map((file) => (
              <div
                key={file.id}
                className="flex items-center gap-3 px-4 py-4"
              >
                <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent">
                  <FileText className="size-5" />
                </div>

                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">
                    {file.file_name}
                  </div>

                  <div className="mt-0.5 truncate text-xs text-muted-foreground">
                    {formatBytes(file.file_size)} ·{" "}
                    {formatDateTime(file.created_at)}
                  </div>
                </div>

                <div className="flex gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => onPreview(file)}
                  >
                    <Eye className="size-4" />
                    <span className="sr-only">
                      Preview
                    </span>
                  </Button>

                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      onDownload(
                        file.id,
                        file.file_name,
                      )
                    }
                  >
                    <Download className="size-4" />
                    <span className="sr-only">
                      Download
                    </span>
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}