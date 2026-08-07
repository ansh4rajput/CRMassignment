import { useRef, useState } from "react";
import { Download, Eye, FileText, FolderOpen, ImagePlus, Loader2, Upload, X } from "lucide-react";
import { toast } from "sonner";
import type { FileRow } from "@/lib/assignments.functions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatBytes, formatDateTime } from "@/lib/format";

type SubmissionType = "draft" | "revision" | "final";

type MarksFile = {
  file: File | Blob;
  previewUrl: string | null;
};

type WriterSubmissionsProps = {
  submissions: FileRow[];
  uploading: boolean;
  onUpload: (
    file: File,
    submissionType: SubmissionType,
    reportedWordCount: number,
    promptChecked: boolean,
    aiContentRemoved: boolean,
    justification: string,
    marksFiles: (File | Blob)[],
  ) => Promise<void>;
  onPreview: (file: FileRow) => Promise<void>;
  onDownload: (fileId: string, fileName: string) => Promise<void>;
};

const MAX_FILE_SIZE = 50 * 1024 * 1024;
const MARKS_MAX_FILE_SIZE = 10 * 1024 * 1024;

export function WriterSubmissions({
  submissions,
  uploading,
  onUpload,
  onPreview,
  onDownload,
}: WriterSubmissionsProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const marksInputRef = useRef<HTMLInputElement>(null);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [submissionType, setSubmissionType] = useState<SubmissionType>("draft");
  const [reportedWordCount, setReportedWordCount] = useState("");
  const [promptChecked, setPromptChecked] = useState<boolean | null>(null);
  const [aiContentRemoved, setAiContentRemoved] = useState<boolean | null>(null);
  const [justification, setJustification] = useState("");
  const [marksFiles, setMarksFiles] = useState<MarksFile[]>([]);

  function selectFile(file: File | undefined) {
    if (!file) return;
    if (file.size === 0) return toast.error("The selected file is empty.");
    if (file.size > MAX_FILE_SIZE) return toast.error("The selected file exceeds 50 MB.");
    setPendingFile(file);
    setSubmissionType("draft");
    setReportedWordCount("");
    setPromptChecked(null);
    setAiContentRemoved(null);
    setJustification("");
    clearAllMarksFiles();
  }

  function clearAllMarksFiles() {
    setMarksFiles((prev) => {
      for (const m of prev) if (m.previewUrl) URL.revokeObjectURL(m.previewUrl);
      return [];
    });
  }

  function removeMarksFile(index: number) {
    setMarksFiles((prev) => {
      const target = prev[index];
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((_, i) => i !== index);
    });
  }

  function addMarksFile(file: File | Blob) {
    if (file.size > MARKS_MAX_FILE_SIZE) {
      toast.error("This file is larger than 10 MB. Upload a file under 10 MB.");
      return;
    }
    const previewUrl = file.type.startsWith("image/") ? URL.createObjectURL(file) : null;
    setMarksFiles((prev) => [...prev, { file, previewUrl }]);
  }

  function handlePasteScreenshot(event: React.ClipboardEvent<HTMLDivElement>) {
    const item = Array.from(event.clipboardData.items).find((i) => i.type.startsWith("image/"));
    const file = item?.getAsFile();
    if (!file) {
      toast.error("Copy an image to your clipboard first, then paste it here.");
      return;
    }
    event.preventDefault();
    addMarksFile(file);
  }

  const canSubmit =
    Boolean(pendingFile) &&
    Number.isInteger(Number(reportedWordCount)) &&
    Number(reportedWordCount) > 0 &&
    promptChecked !== null &&
    aiContentRemoved !== null &&
    marksFiles.length > 0;

  async function submitPendingFile() {
    const words = Number(reportedWordCount);
    if (!pendingFile || !Number.isInteger(words) || words <= 0) {
      toast.error("Enter the word count contained in this file.");
      return;
    }
    if (promptChecked === null || aiContentRemoved === null) {
      toast.error("Answer both questions before submitting.");
      return;
    }
    if (marksFiles.length === 0) {
      toast.error("Attach at least one marks file.");
      return;
    }
    try {
      await onUpload(
        pendingFile,
        submissionType,
        words,
        promptChecked,
        aiContentRemoved,
        justification.trim(),
        marksFiles.map((m) => m.file),
      );
      setPendingFile(null);
      clearAllMarksFiles();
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

            <div className="space-y-3 rounded-xl border border-border p-3">
              <div className="space-y-1.5">
                <p className="text-sm font-medium">
                  Has this file been checked against the prompt?
                </p>
                <RadioGroup
                  value={promptChecked === null ? undefined : promptChecked ? "yes" : "no"}
                  onValueChange={(value) => setPromptChecked(value === "yes")}
                  className="gap-1.5"
                >
                  <label className="flex items-start gap-2 text-sm">
                    <RadioGroupItem value="yes" className="mt-0.5" />
                    This file has been checked against the prompt
                  </label>
                  <label className="flex items-start gap-2 text-sm">
                    <RadioGroupItem value="no" className="mt-0.5" />
                    This file has not been checked against the prompt
                  </label>
                </RadioGroup>
              </div>

              <div className="space-y-1.5">
                <p className="text-sm font-medium">
                  Has AI-generated content been checked and removed?
                </p>
                <RadioGroup
                  value={aiContentRemoved === null ? undefined : aiContentRemoved ? "yes" : "no"}
                  onValueChange={(value) => setAiContentRemoved(value === "yes")}
                  className="gap-1.5"
                >
                  <label className="flex items-start gap-2 text-sm">
                    <RadioGroupItem value="yes" className="mt-0.5" />
                    AI-generated content has been removed
                  </label>
                  <label className="flex items-start gap-2 text-sm">
                    <RadioGroupItem value="no" className="mt-0.5" />
                    AI-generated content has not been removed
                  </label>
                </RadioGroup>
              </div>
            </div>

            <div className="space-y-2">
              <Label>Marks files</Label>
              <input
                ref={marksInputRef}
                type="file"
                multiple
                className="hidden"
                accept=".pdf,.doc,.docx,image/*"
                onChange={(event) => {
                  for (const file of event.target.files ?? []) addMarksFile(file);
                  event.target.value = "";
                }}
              />
              <div
                tabIndex={0}
                onPaste={handlePasteScreenshot}
                className="flex flex-col items-center gap-2 rounded-xl border-2 border-dashed border-border p-4 text-center text-sm text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring"
              >
                <ImagePlus className="size-5" />
                Paste a screenshot, or browse for image/PDF/Word files (max 10 MB each)
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => marksInputRef.current?.click()}
                >
                  <FolderOpen className="size-3.5" /> Browse files
                </Button>
              </div>

              {marksFiles.length > 0 && (
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {marksFiles.map((m, index) => (
                    <div key={index} className="relative">
                      {m.previewUrl ? (
                        <img
                          src={m.previewUrl}
                          alt="Pasted marks screenshot"
                          className="h-24 w-full rounded-lg border border-border object-cover"
                        />
                      ) : (
                        <div className="flex h-24 flex-col items-center justify-center gap-1 rounded-lg border border-border bg-muted p-2 text-center">
                          <FileText className="size-5 shrink-0" />
                          <div className="w-full truncate text-xs font-medium">
                            {m.file instanceof File ? m.file.name : "Marks file"}
                          </div>
                          <div className="text-[10px] text-muted-foreground">
                            {formatBytes(m.file.size)}
                          </div>
                        </div>
                      )}
                      <Button
                        type="button"
                        variant="secondary"
                        size="icon"
                        className="absolute -right-2 -top-2 size-6 rounded-full"
                        onClick={() => removeMarksFile(index)}
                      >
                        <X className="size-3.5" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="justification">Justification (optional)</Label>
              <Textarea
                id="justification"
                rows={2}
                placeholder="Briefly justify the marks/results"
                value={justification}
                onChange={(event) => setJustification(event.target.value)}
              />
            </div>

            <Button className="w-full" disabled={uploading || !canSubmit} onClick={submitPendingFile}>
              {uploading && <Loader2 className="size-4 animate-spin" />} Upload submission
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
