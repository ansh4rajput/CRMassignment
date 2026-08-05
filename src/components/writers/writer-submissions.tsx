import { useRef, useState } from "react";
import { Download, Eye, FileText, Loader2, Upload } from "lucide-react";
import { toast } from "sonner";
import type { FileRow } from "@/lib/assignments.functions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatBytes, formatDateTime } from "@/lib/format";

type SubmissionType = "draft" | "revision" | "final";

type WriterSubmissionsProps = {
  submissions: FileRow[];
  uploading: boolean;
  onUpload: (
    file: File,
    submissionType: SubmissionType,
    reportedWordCount: number,
  ) => Promise<void>;
  onPreview: (file: FileRow) => Promise<void>;
  onDownload: (fileId: string, fileName: string) => Promise<void>;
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
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [submissionType, setSubmissionType] = useState<SubmissionType>("draft");
  const [reportedWordCount, setReportedWordCount] = useState("");

  function selectFile(file: File | undefined) {
    if (!file) return;
    if (file.size === 0) return toast.error("The selected file is empty.");
    if (file.size > MAX_FILE_SIZE) return toast.error("The selected file exceeds 50 MB.");
    setPendingFile(file);
    setSubmissionType("draft");
    setReportedWordCount("");
  }

  async function submitPendingFile() {
    const words = Number(reportedWordCount);
    if (!pendingFile || !Number.isInteger(words) || words <= 0) {
      toast.error("Enter the word count contained in this file.");
      return;
    }
    try {
      await onUpload(pendingFile, submissionType, words);
      setPendingFile(null);
    } catch {
      // The parent displays the upload error.
    }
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
            onChange={(event) => {
              selectFile(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
          <div className="grid size-12 place-items-center rounded-xl bg-accent">
            {uploading ? (
              <Loader2 className="size-5 animate-spin" />
            ) : (
              <Upload className="size-5" />
            )}
          </div>
          <h2 className="mt-3 text-base font-semibold">Submit completed work</h2>
          <p className="mt-1 max-w-md text-sm text-muted-foreground">
            Upload your work and report the words contained in that specific file.
          </p>
          <p className="mt-2 text-xs text-muted-foreground">
            PDF, DOCX, Excel, PowerPoint, ZIP and images · Maximum 50 MB
          </p>
          <Button
            type="button"
            className="mt-4"
            disabled={uploading}
            onClick={() => inputRef.current?.click()}
          >
            {uploading ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Upload className="size-4" />
            )}
            {uploading ? "Uploading…" : "Choose file"}
          </Button>
        </div>
      </div>

      <div>
        <h2 className="mb-3 text-sm font-semibold">Your submissions</h2>
        {submissions.length === 0 ? (
          <div className="card-soft p-8 text-center text-sm text-muted-foreground">
            You have not submitted any files yet.
          </div>
        ) : (
          <div className="card-soft divide-y divide-border overflow-hidden">
            {submissions.map((file) => (
              <div key={file.id} className="flex items-center gap-3 px-4 py-4">
                <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent">
                  <FileText className="size-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">{file.file_name}</div>
                  <div className="mt-0.5 truncate text-xs text-muted-foreground">
                    {formatBytes(file.file_size)} · {formatDateTime(file.created_at)}
                  </div>
                  {file.reported_word_count != null && (
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                      <span className="rounded-full bg-muted px-2 py-0.5 capitalize">
                        {file.submission_type ?? "submission"}
                      </span>
                      <span>Reported: {file.reported_word_count.toLocaleString()} words</span>
                      {file.verified_word_count != null ? (
                        <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-emerald-800">
                          Verified: {file.verified_word_count.toLocaleString()}
                        </span>
                      ) : (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-amber-800">
                          Awaiting verification
                        </span>
                      )}
                    </div>
                  )}
                </div>
                <div className="flex gap-1">
                  <Button type="button" variant="ghost" size="icon" onClick={() => onPreview(file)}>
                    <Eye className="size-4" />
                    <span className="sr-only">Preview</span>
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => onDownload(file.id, file.file_name)}
                  >
                    <Download className="size-4" />
                    <span className="sr-only">Download</span>
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <Dialog open={Boolean(pendingFile)} onOpenChange={(open) => !open && setPendingFile(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Submission details</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="rounded-xl bg-muted p-3 text-sm font-medium break-all">
              {pendingFile?.name}
            </div>
            <div className="space-y-2">
              <Label>Submission type</Label>
              <Select
                value={submissionType}
                onValueChange={(value) => setSubmissionType(value as SubmissionType)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="draft">Draft</SelectItem>
                  <SelectItem value="revision">Revision</SelectItem>
                  <SelectItem value="final">Final</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="reported-file-words">Words in this file</Label>
              <Input
                id="reported-file-words"
                type="number"
                min={1}
                step={1}
                placeholder="e.g. 8500"
                value={reportedWordCount}
                onChange={(event) => setReportedWordCount(event.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                This remains writer-reported until an administrator verifies it.
              </p>
            </div>
            <Button className="w-full" disabled={uploading} onClick={submitPendingFile}>
              {uploading && <Loader2 className="size-4 animate-spin" />} Upload submission
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
