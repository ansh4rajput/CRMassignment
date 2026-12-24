import { useCallback, useState } from "react";
import { useDropzone } from "react-dropzone";
import { Button } from "@/components/ui/button";
import {
  Upload,
  File as FileIcon,
  Download,
  Trash2,
  Loader2,
  ImageIcon,
  FileText,
  Eye,
  ExternalLink,
  AlertCircle,
  ChevronDown,
  ChevronUp,
  Pin,
  PenTool,
  UserRound,
  ShieldCheck,
  Send,
  CheckCircle2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { formatBytes, formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Textarea } from "@/components/ui/textarea";
import { OfficeFilePreview } from "@/components/office-file-preview";
import { MAX_STANDARD_FILE_SIZE } from "@/lib/chat-limits";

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
  submission_type?: "draft" | "revision" | "final" | null;
  reported_word_count?: number | null;
  verified_word_count?: number | null;
  counts_toward_completed_total?: boolean;
  word_count_verified_at?: string | null;
  prompt_checked?: boolean | null;
  ai_content_removed?: boolean | null;
  properties_removed?: boolean | null;
  figures_sourced?: boolean | null;
  justification?: string | null;
  related_submission_id?: string | null;
  crm_version_group?: string | null;
  crm_version_number?: number | null;
  crm_version_label?: "draft" | "revision" | "final" | null;
  crm_version_current?: boolean;
};

type Props = {
  files: FileItem[];
  onUpload: (file: File) => Promise<void>;
  onDownload: (file: FileItem) => Promise<string>;
  onPreview?: (file: FileItem) => Promise<string>;
  onDelete?: (file: FileItem) => Promise<void>;
  canUpload?: boolean;
  groupedByUploader?: boolean;
  uploadLabel?: string;
  writerChatAttachmentIds?: string[];
  onVerifyWriterSubmission?: (file: FileItem) => Promise<void>;
  onShareWithClient?: (file: FileItem, note: string) => Promise<void>;
};

type UploaderFilter = "all" | "client" | "writer" | "staff";

const UPLOADER_GROUPS: Array<{
  type: Exclude<UploaderFilter, "all">;
  label: string;
  singular: string;
  icon: typeof FileIcon;
  className: string;
}> = [
  {
    type: "writer",
    label: "Writer Submissions",
    singular: "Writer submission",
    icon: PenTool,
    className: "border-emerald-200 bg-emerald-50/60 text-emerald-800",
  },
  {
    type: "client",
    label: "Client Uploads",
    singular: "Client upload",
    icon: UserRound,
    className: "border-blue-200 bg-blue-50/60 text-blue-800",
  },
  {
    type: "staff",
    label: "Admin Files",
    singular: "Admin file",
    icon: ShieldCheck,
    className: "border-violet-200 bg-violet-50/60 text-violet-800",
  },
];

type PreviewState = {
  file: FileItem;
  url: string | null;
  loading: boolean;
  error: string | null;
};

function fileIcon(f: FileItem) {
  const isImage = f.mime_type?.startsWith("image/");
  const isPdf = f.mime_type === "application/pdf";
  return isImage ? ImageIcon : isPdf ? FileText : FileIcon;
}

function previewType(file: FileItem): "pdf" | "image" | "docx" | "pptx" | "unsupported" {
  const extension = file.file_name.split(".").pop()?.toLowerCase();

  if (file.mime_type === "application/pdf" || extension === "pdf") return "pdf";
  if (
    file.mime_type?.startsWith("image/") ||
    ["png", "jpg", "jpeg", "gif", "webp", "bmp", "avif"].includes(extension ?? "")
  ) {
    return "image";
  }
  if (
    file.mime_type === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
    extension === "docx"
  ) {
    return "docx";
  }
  if (
    file.mime_type ===
      "application/vnd.openxmlformats-officedocument.presentationml.presentation" ||
    extension === "pptx"
  ) {
    return "pptx";
  }

  return "unsupported";
}

function FileRow({
  f,
  onPreview,
  onDownload,
  onDelete,
}: {
  f: FileItem;
  onPreview?: (f: FileItem) => Promise<void>;
  onDownload: (f: FileItem) => Promise<void>;
  onDelete?: (f: FileItem) => Promise<void>;
}) {
  const Icon = fileIcon(f);
  return (
    <div className="flex items-center gap-3 px-4 py-3">
      <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent">
        <Icon className="size-5" />
      </div>
      <div className="min-w-0 flex-1">
        {onPreview ? (
          <button
            type="button"
            className="block max-w-full truncate text-left text-sm font-medium hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            onClick={() => onPreview(f)}
            title={`Preview ${f.file_name}`}
          >
            {f.file_name}
          </button>
        ) : (
          <div className="truncate text-sm font-medium">{f.file_name}</div>
        )}
        <div className="mt-0.5 truncate text-xs text-muted-foreground">
          {formatBytes(f.file_size)} · {f.uploader_name} · {formatDateTime(f.created_at)}
        </div>
      </div>
      <div className="flex items-center gap-1">
        {onPreview && (
          <Button
            variant="ghost"
            size="icon"
            onClick={() => onPreview(f)}
            aria-label={`Preview ${f.file_name}`}
            title="Preview"
          >
            <Eye className="size-4" />
          </Button>
        )}
        <Button
          variant="ghost"
          size="icon"
          onClick={() => onDownload(f)}
          aria-label={`Download ${f.file_name}`}
          title="Download"
        >
          <Download className="size-4" />
        </Button>
        {onDelete && (
          <Button
            variant="ghost"
            size="icon"
            onClick={async () => {
              if (!confirm(`Move ${f.file_name} to the Recycle Bin?`)) return;
              try {
                await onDelete(f);
                toast.success("Deleted");
              } catch (err) {
                toast.error(err instanceof Error ? err.message : "Failed");
              }
            }}
            aria-label={`Delete ${f.file_name}`}
            title="Delete"
          >
            <Trash2 className="size-4 text-destructive" />
          </Button>
        )}
      </div>
    </div>
  );
}

function ShareBadgeMenu({
  file,
  onOpenShare,
}: {
  file: FileItem;
  onOpenShare: (file: FileItem) => void;
}) {
  const isShared = file.visibility === "shared";
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className={cn(
            "rounded-full border px-2 py-0.5 text-[10px] font-medium",
            isShared
              ? "border-success/30 bg-success/10 text-success hover:bg-success/20"
              : "border-amber-300 bg-amber-50 text-amber-700 hover:bg-amber-100",
          )}
        >
          {isShared ? "Shared" : "Internal"}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem
          onSelect={(event) => {
            event.preventDefault();
            setTimeout(() => onOpenShare(file), 0);
          }}
        >
          <Send /> {isShared ? "Share again" : "Share to client"}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function GroupedFileRow({
  file,
  sourceLabel,
  screenshots,
  onPreview,
  onDownload,
  onDelete,
  onVerifyWriterSubmission,
  onOpenShare,
}: {
  file: FileItem;
  sourceLabel: string;
  screenshots?: FileItem[];
  onPreview?: (file: FileItem) => Promise<void>;
  onDownload: (file: FileItem) => Promise<void>;
  onDelete?: (file: FileItem) => Promise<void>;
  onVerifyWriterSubmission?: (file: FileItem) => Promise<void>;
  onOpenShare?: (file: FileItem) => void;
}) {
  const Icon = fileIcon(file);
  const [justificationExpanded, setJustificationExpanded] = useState(false);
  const isSubmission = file.uploader_type === "writer" && file.submission_type != null;
  const hasCompliance =
    file.uploader_type === "writer" &&
    (file.prompt_checked != null ||
      file.ai_content_removed != null ||
      file.properties_removed != null ||
      file.figures_sourced != null);
  return (
    <div className="flex flex-wrap items-center gap-3 px-4 py-3 sm:flex-nowrap">
      <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent">
        <Icon className="size-5" />
      </div>
      <div className="min-w-0 flex-1">
        <button
          type="button"
          disabled={!onPreview}
          className="block max-w-full truncate text-left text-sm font-medium enabled:hover:underline"
          onClick={() => onPreview?.(file)}
        >
          {file.file_name}
        </button>
        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          <span>{formatBytes(file.file_size)}</span>
          <span>·</span>
          <span>{file.uploader_name}</span>
          <span>·</span>
          <span>{formatDateTime(file.created_at)}</span>
        </div>
        {file.uploader_type === "writer" && file.reported_word_count != null && (
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs">
            <span className="rounded-full bg-muted px-2 py-0.5 capitalize">
              {file.submission_type ?? "submission"}
            </span>
            <span>Reported {file.reported_word_count.toLocaleString()}</span>
            {file.verified_word_count != null ? (
              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-emerald-800">
                Verified {file.verified_word_count.toLocaleString()}
                {file.counts_toward_completed_total ? " · official" : ""}
              </span>
            ) : (
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-amber-800">
                Awaiting verification
              </span>
            )}
          </div>
        )}
        {hasCompliance && (
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs">
            <span
              className={cn(
                "rounded-full px-2 py-0.5",
                file.prompt_checked
                  ? "bg-emerald-100 text-emerald-800"
                  : "bg-muted text-muted-foreground",
              )}
            >
              {file.prompt_checked ? "✓" : "✗"} Prompt checked
            </span>
            <span
              className={cn(
                "rounded-full px-2 py-0.5",
                file.ai_content_removed
                  ? "bg-emerald-100 text-emerald-800"
                  : "bg-muted text-muted-foreground",
              )}
            >
              {file.ai_content_removed ? "✓" : "✗"} AI removed
            </span>
            <span
              className={cn(
                "rounded-full px-2 py-0.5",
                file.properties_removed
                  ? "bg-emerald-100 text-emerald-800"
                  : "bg-muted text-muted-foreground",
              )}
            >
              {file.properties_removed ? "✓" : "✗"} Properties removed
            </span>
            <span
              className={cn(
                "rounded-full px-2 py-0.5",
                file.figures_sourced
                  ? "bg-emerald-100 text-emerald-800"
                  : "bg-muted text-muted-foreground",
              )}
            >
              {file.figures_sourced ? "✓" : "✗"} Figures sourced
            </span>
            {onPreview &&
              screenshots?.map((screenshot) => (
                <button
                  key={screenshot.id}
                  type="button"
                  className="flex items-center gap-1 rounded-full border border-border px-2 py-0.5 text-muted-foreground hover:text-foreground"
                  onClick={() => onPreview(screenshot)}
                  title={`View ${screenshot.file_name}`}
                >
                  <ImageIcon className="size-3.5" /> Marks file
                </button>
              ))}
          </div>
        )}
        {isSubmission && file.justification && (
          <p
            className={cn(
              "mt-1.5 text-xs text-muted-foreground",
              !justificationExpanded && "line-clamp-2",
            )}
          >
            <button
              type="button"
              className="mr-1 font-medium text-foreground hover:underline"
              onClick={() => setJustificationExpanded((v) => !v)}
            >
              Justification:
            </button>
            {file.justification}
          </p>
        )}
      </div>
      <div className="flex items-center gap-1.5">
        {file.uploader_type === "writer" &&
          file.reported_word_count != null &&
          onVerifyWriterSubmission && (
            <Button variant="outline" size="sm" onClick={() => onVerifyWriterSubmission(file)}>
              <ShieldCheck className="size-3.5" /> Verify
            </Button>
          )}
        <span className="hidden rounded-full border border-border bg-muted px-2 py-0.5 text-[10px] font-medium sm:inline-flex">
          {sourceLabel}
        </span>
        {onOpenShare ? (
          <ShareBadgeMenu file={file} onOpenShare={onOpenShare} />
        ) : file.visibility === "shared" ? (
          <span className="rounded-full border border-success/30 bg-success/10 px-2 py-0.5 text-[10px] font-medium text-success">
            Shared
          </span>
        ) : (
          <span className="rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-700">
            Internal
          </span>
        )}
        {onPreview && (
          <Button variant="ghost" size="icon" onClick={() => onPreview(file)}>
            <Eye className="size-4" />
            <span className="sr-only">Preview {file.file_name}</span>
          </Button>
        )}
        <Button variant="ghost" size="icon" onClick={() => onDownload(file)}>
          <Download className="size-4" />
          <span className="sr-only">Download {file.file_name}</span>
        </Button>
        {onDelete && (
          <Button
            variant="ghost"
            size="icon"
            onClick={async () => {
              if (!confirm(`Move ${file.file_name} to the Recycle Bin?`)) return;
              try {
                await onDelete(file);
                toast.success("Deleted");
              } catch (error) {
                toast.error(error instanceof Error ? error.message : "Failed");
              }
            }}
          >
            <Trash2 className="size-4 text-destructive" />
            <span className="sr-only">Delete {file.file_name}</span>
          </Button>
        )}
      </div>
    </div>
  );
}

export function FilesPanel({
  files,
  onUpload,
  onDownload,
  onPreview,
  onDelete,
  canUpload = true,
  groupedByUploader = false,
  uploadLabel = "Drop files or click to browse",
  writerChatAttachmentIds = [],
  onVerifyWriterSubmission,
  onShareWithClient,
}: Props) {
  const [uploading, setUploading] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [preview, setPreview] = useState<PreviewState | null>(null);
  const [uploaderFilter, setUploaderFilter] = useState<UploaderFilter>("all");
  const [shareTarget, setShareTarget] = useState<FileItem | null>(null);
  const [shareNote, setShareNote] = useState("");
  const [sharing, setSharing] = useState(false);
  const [shareBanner, setShareBanner] = useState<string | null>(null);

  async function confirmShare() {
    if (!shareTarget || !onShareWithClient) return;
    setSharing(true);
    try {
      await onShareWithClient(shareTarget, shareNote.trim());
      setShareBanner("File has been shared with the client successfully.");
      setShareTarget(null);
      setShareNote("");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to share with client");
    } finally {
      setSharing(false);
    }
  }

  const screenshotsBySubmissionId = new Map<string, FileItem[]>();
  for (const file of files) {
    if (file.related_submission_id) {
      const existing = screenshotsBySubmissionId.get(file.related_submission_id);
      if (existing) existing.push(file);
      else screenshotsBySubmissionId.set(file.related_submission_id, [file]);
    }
  }
  const visibleFiles = files.filter((file) => !file.related_submission_id);
  const displayedFiles = groupedByUploader
    ? visibleFiles.filter(
        (file) =>
          file.uploader_type !== "writer" ||
          file.submission_type != null ||
          !writerChatAttachmentIds.includes(file.id),
      )
    : visibleFiles;

  const onDrop = useCallback(
    async (accepted: File[]) => {
      if (!accepted.length) return;
      setUploading(true);
      try {
        for (const f of accepted) {
          if (f.size > MAX_STANDARD_FILE_SIZE) {
            toast.error(`${f.name} exceeds 500 MB`);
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

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    disabled: !canUpload || uploading,
  });

  async function download(f: FileItem) {
    try {
      const url = await onDownload(f);
      window.open(url, "_blank", "noopener");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed");
    }
  }

  async function openPreview(file: FileItem) {
    if (!onPreview) return;

    setPreview({ file, url: null, loading: true, error: null });
    try {
      const url = await onPreview(file);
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

  const activePreviewType = preview ? previewType(preview.file) : "unsupported";

  return (
    <>
      <div className="space-y-4">
        {groupedByUploader && (
          <div className="flex gap-2 overflow-x-auto pb-1">
            <Button
              type="button"
              size="sm"
              variant={uploaderFilter === "all" ? "default" : "outline"}
              className="shrink-0 rounded-full"
              onClick={() => setUploaderFilter("all")}
            >
              All Files <span className="ml-1 opacity-70">{displayedFiles.length}</span>
            </Button>
            {UPLOADER_GROUPS.map((group) => {
              const count = displayedFiles.filter(
                (file) => file.uploader_type === group.type,
              ).length;
              return (
                <Button
                  key={group.type}
                  type="button"
                  size="sm"
                  variant={uploaderFilter === group.type ? "default" : "outline"}
                  className="shrink-0 rounded-full"
                  onClick={() => setUploaderFilter(group.type)}
                >
                  {group.label} <span className="ml-1 opacity-70">{count}</span>
                </Button>
              );
            })}
          </div>
        )}

        {shareBanner && (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-success/30 bg-success/10 px-4 py-2.5 text-sm text-success">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="size-4 shrink-0" />
              {shareBanner}
            </div>
            <button
              type="button"
              onClick={() => setShareBanner(null)}
              aria-label="Dismiss"
              className="shrink-0 text-success/70 hover:text-success"
            >
              <X className="size-4" />
            </button>
          </div>
        )}

        {canUpload && (!groupedByUploader || uploaderFilter === "staff") && (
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
              {uploading ? (
                <Loader2 className="size-5 animate-spin" />
              ) : (
                <Upload className="size-5" />
              )}
            </div>
            <p className="mt-3 text-sm font-medium">
              {isDragActive ? "Drop to upload" : uploadLabel}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              PDF, DOCX, images, ZIP · up to 500 MB
            </p>
          </div>
        )}

        {groupedByUploader ? (
          <div className="space-y-3">
            {UPLOADER_GROUPS.filter(
              (group) => uploaderFilter === "all" || uploaderFilter === group.type,
            ).map((group) => {
              const groupFiles = displayedFiles.filter((file) => file.uploader_type === group.type);
              const GroupIcon = group.icon;
              return (
                <section key={group.type} className="card-soft overflow-hidden">
                  <div
                    className={cn(
                      "flex items-center justify-between border-b px-4 py-3",
                      group.className,
                    )}
                  >
                    <div className="flex items-center gap-2">
                      <GroupIcon className="size-4" />
                      <h3 className="text-sm font-semibold">{group.label}</h3>
                    </div>
                    <span className="rounded-full bg-background/70 px-2 py-0.5 text-xs font-medium">
                      {groupFiles.length}
                    </span>
                  </div>
                  {groupFiles.length === 0 ? (
                    <div className="p-7 text-center text-sm text-muted-foreground">
                      No {group.label.toLowerCase()} yet.
                    </div>
                  ) : (
                    <div className="divide-y divide-border">
                      {groupFiles.map((file) => (
                        <GroupedFileRow
                          key={file.id}
                          file={file}
                          sourceLabel={group.singular}
                          screenshots={screenshotsBySubmissionId.get(file.id)}
                          onPreview={onPreview ? openPreview : undefined}
                          onDownload={download}
                          onDelete={onDelete}
                          onVerifyWriterSubmission={onVerifyWriterSubmission}
                          onOpenShare={onShareWithClient ? setShareTarget : undefined}
                        />
                      ))}
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        ) : visibleFiles.length === 0 ? (
          <div className="card-soft p-8 text-center text-sm text-muted-foreground">
            No files yet.
          </div>
        ) : (
          (() => {
            const [latest, ...rest] = visibleFiles;
            const LatestIcon = fileIcon(latest);
            return (
              <div className="space-y-3">
                <div className="card-soft overflow-hidden border-2 border-primary/20">
                  <div className="flex items-center gap-1 bg-accent/50 px-4 py-1.5 text-xs font-medium text-muted-foreground">
                    <Pin className="size-3" />
                    Latest file
                  </div>
                  <div className="flex items-center gap-3 px-4 py-3.5">
                    <div className="grid size-12 shrink-0 place-items-center rounded-xl bg-accent">
                      <LatestIcon className="size-6" />
                    </div>
                    <div className="min-w-0 flex-1">
                      {onPreview ? (
                        <button
                          type="button"
                          className="block max-w-full truncate text-left text-sm font-semibold hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          onClick={() => openPreview(latest)}
                          title={`Preview ${latest.file_name}`}
                        >
                          {latest.file_name}
                        </button>
                      ) : (
                        <div className="truncate text-sm font-semibold">{latest.file_name}</div>
                      )}
                      <div className="mt-0.5 truncate text-xs text-muted-foreground">
                        {formatBytes(latest.file_size)} · {latest.uploader_name} ·{" "}
                        {formatDateTime(latest.created_at)}
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      {onPreview && (
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => openPreview(latest)}
                          aria-label={`Preview ${latest.file_name}`}
                          title="Preview"
                        >
                          <Eye className="size-4" />
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => download(latest)}
                        aria-label={`Download ${latest.file_name}`}
                        title="Download"
                      >
                        <Download className="size-4" />
                      </Button>
                      {onDelete && (
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={async () => {
                            if (!confirm(`Move ${latest.file_name} to the Recycle Bin?`)) return;
                            try {
                              await onDelete(latest);
                              toast.success("Deleted");
                            } catch (err) {
                              toast.error(err instanceof Error ? err.message : "Failed");
                            }
                          }}
                          aria-label={`Delete ${latest.file_name}`}
                          title="Delete"
                        >
                          <Trash2 className="size-4 text-destructive" />
                        </Button>
                      )}
                    </div>
                  </div>
                </div>

                {rest.length > 0 && (
                  <>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="w-full justify-center text-xs text-muted-foreground"
                      onClick={() => setShowAll((v) => !v)}
                    >
                      {showAll ? (
                        <>
                          <ChevronUp className="size-3.5" /> Hide older files
                        </>
                      ) : (
                        <>
                          <ChevronDown className="size-3.5" /> Show {rest.length} more file
                          {rest.length === 1 ? "" : "s"}
                        </>
                      )}
                    </Button>
                    {showAll && (
                      <div className="card-soft divide-y divide-border overflow-hidden">
                        {rest.map((f) => (
                          <FileRow
                            key={f.id}
                            f={f}
                            onPreview={onPreview ? openPreview : undefined}
                            onDownload={download}
                            onDelete={onDelete}
                          />
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>
            );
          })()
        )}
      </div>

      <Dialog
        open={shareTarget !== null}
        onOpenChange={(open) => {
          if (!open && !sharing) {
            setShareTarget(null);
            setShareNote("");
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          {shareTarget && (
            <>
              <DialogHeader>
                <DialogTitle>Share file to client</DialogTitle>
                <DialogDescription>
                  You are about to share this file with the client.
                </DialogDescription>
              </DialogHeader>
              <div className="flex items-center gap-3 rounded-xl border border-border bg-muted/40 p-3">
                <div className="grid size-9 shrink-0 place-items-center rounded-lg bg-accent">
                  {(() => {
                    const Icon = fileIcon(shareTarget);
                    return <Icon className="size-4" />;
                  })()}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">{shareTarget.file_name}</div>
                  <div className="mt-0.5 truncate text-xs text-muted-foreground">
                    {formatBytes(shareTarget.file_size)} · {formatDateTime(shareTarget.created_at)}
                  </div>
                </div>
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium">
                  Add a message for the client (optional)
                </label>
                <Textarea
                  rows={3}
                  maxLength={500}
                  placeholder="Type your message here..."
                  value={shareNote}
                  onChange={(event) => setShareNote(event.target.value)}
                />
                <div className="text-right text-xs text-muted-foreground">
                  {shareNote.length}/500
                </div>
              </div>
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  disabled={sharing}
                  onClick={() => {
                    setShareTarget(null);
                    setShareNote("");
                  }}
                >
                  Cancel
                </Button>
                <Button type="button" disabled={sharing} onClick={confirmShare}>
                  {sharing ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <Send className="size-4" />
                  )}
                  Share to client
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={preview !== null} onOpenChange={(open) => !open && setPreview(null)}>
        <DialogContent className="grid h-[92vh] w-[96vw] max-w-6xl grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)] gap-0 overflow-hidden p-0 sm:rounded-2xl">
          {preview && (
            <>
              <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 border-b px-5 py-4">
                <div className="min-w-0">
                  <DialogTitle className="truncate text-base">{preview.file.file_name}</DialogTitle>
                  <DialogDescription className="mt-1 truncate text-xs">
                    {formatBytes(preview.file.file_size)} · Uploaded by {preview.file.uploader_name}
                  </DialogDescription>
                </div>
                {preview.url && (
                  <div className="col-start-2 flex shrink-0 items-center gap-2 justify-self-center">
                    <Button size="sm" onClick={() => download(preview.file)}>
                      <Download className="size-4" />
                      Download
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => window.open(preview.url!, "_blank", "noopener")}
                    >
                      <ExternalLink className="size-4" />
                      <span className="hidden sm:inline">Open in new tab</span>
                      <span className="sm:hidden">Open</span>
                    </Button>
                  </div>
                )}
                <div aria-hidden="true" className="col-start-3" />
              </div>

              <div className="min-h-0 min-w-0 bg-muted/50 p-2 sm:p-4">
                {preview.loading ? (
                  <div className="grid h-full place-items-center rounded-xl bg-background">
                    <div className="text-center">
                      <Loader2 className="mx-auto size-7 animate-spin text-muted-foreground" />
                      <p className="mt-3 text-sm text-muted-foreground">Loading preview…</p>
                    </div>
                  </div>
                ) : preview.error ? (
                  <div className="grid h-full place-items-center rounded-xl bg-background p-6 text-center">
                    <div>
                      <AlertCircle className="mx-auto size-8 text-destructive" />
                      <p className="mt-3 font-medium">Preview could not be loaded</p>
                      <p className="mt-1 text-sm text-muted-foreground">{preview.error}</p>
                      <Button
                        className="mt-4"
                        variant="outline"
                        onClick={() => openPreview(preview.file)}
                      >
                        Try again
                      </Button>
                    </div>
                  </div>
                ) : preview.url && activePreviewType === "pdf" ? (
                  <iframe
                    src={preview.url}
                    title={`Preview of ${preview.file.file_name}`}
                    className="h-full w-full rounded-xl border bg-background"
                  />
                ) : preview.url && activePreviewType === "image" ? (
                  <div className="flex h-full items-center justify-center overflow-auto rounded-xl border bg-background p-4">
                    <img
                      src={preview.url}
                      alt={preview.file.file_name}
                      className="max-h-full max-w-full object-contain"
                    />
                  </div>
                ) : preview.url &&
                  (activePreviewType === "docx" || activePreviewType === "pptx") ? (
                  <OfficeFilePreview
                    fileName={preview.file.file_name}
                    fileType={activePreviewType}
                    url={preview.url}
                  />
                ) : (
                  <div className="grid h-full place-items-center rounded-xl border bg-background p-6 text-center">
                    <div className="max-w-sm">
                      <FileIcon className="mx-auto size-12 text-muted-foreground" />
                      <p className="mt-4 font-medium">This file type cannot be previewed here</p>
                      <p className="mt-1 text-sm text-muted-foreground">
                        Download the file to open it with the appropriate application.
                      </p>
                      <Button className="mt-4" onClick={() => download(preview.file)}>
                        <Download className="size-4" />
                        Download file
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
