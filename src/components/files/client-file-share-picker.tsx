import { useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  Eye,
  FileText,
  HardDriveUpload,
  ShieldCheck,
  Upload,
  X,
} from "lucide-react";
import { toast } from "sonner";
import type { ChatAttachmentSelection } from "@/components/chat-panel";
import type { FileItem } from "@/components/files-panel";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatBytes, formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { MAX_CHAT_FILE_SIZE } from "@/lib/chat-limits";

type FileFilter = "all" | "client" | "writer" | "staff";

const FILTERS: Array<{ value: FileFilter; label: string }> = [
  { value: "all", label: "All files" },
  { value: "client", label: "Client" },
  { value: "writer", label: "Writer" },
  { value: "staff", label: "Admin" },
];

function sourceLabel(type: string) {
  if (type === "writer") return "Writer submission";
  if (type === "client") return "Client upload";
  return "Admin file";
}

export function ClientFileSharePicker({
  open,
  onOpenChange,
  files,
  onSelect,
  onPreview,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  files: FileItem[];
  onSelect: (selection: ChatAttachmentSelection) => void;
  onPreview: (file: FileItem) => Promise<void> | void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [tab, setTab] = useState("files");
  const [filter, setFilter] = useState<FileFilter>("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [localFiles, setLocalFiles] = useState<File[]>([]);

  const visibleFiles = useMemo(
    () => (filter === "all" ? files : files.filter((file) => file.uploader_type === filter)),
    [files, filter],
  );
  const selectedFile = files.find((file) => file.id === selectedId) ?? null;
  const localFilesTotalSize = useMemo(
    () => localFiles.reduce((total, file) => total + file.size, 0),
    [localFiles],
  );

  function close() {
    onOpenChange(false);
    setSelectedId(null);
    setLocalFiles([]);
  }

  function selectLocalFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    const accepted: File[] = [];
    for (const file of Array.from(fileList)) {
      if (file.size === 0) {
        toast.error(`${file.name} is empty`);
        continue;
      }
      if (file.size > MAX_CHAT_FILE_SIZE) {
        toast.error(`${file.name} exceeds the 1 GB chat upload limit`);
        continue;
      }
      accepted.push(file);
    }
    if (accepted.length > 0) setLocalFiles((prev) => [...prev, ...accepted]);
  }

  function removeLocalFile(index: number) {
    setLocalFiles((prev) => prev.filter((_, i) => i !== index));
  }

  function attachSelection() {
    if (tab === "files" && selectedFile) {
      onSelect({
        kind: "existing",
        attachment: {
          id: selectedFile.id,
          file_name: selectedFile.file_name,
          file_size: selectedFile.file_size,
          mime_type: selectedFile.mime_type,
        },
      });
      close();
      return;
    }
    if (tab === "computer" && localFiles.length > 0) {
      for (const file of localFiles) {
        onSelect({ kind: "local", file });
      }
      close();
    }
  }

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => (nextOpen ? onOpenChange(true) : close())}>
      <DialogContent className="flex h-[min(88dvh,46rem)] w-[calc(100vw-2rem)] min-w-0 flex-col overflow-hidden rounded-2xl sm:max-w-2xl">
        <DialogHeader className="shrink-0">
          <DialogTitle>Share a file with the client</DialogTitle>
          <DialogDescription>
            Choose an assignment file or attach a new file from your computer.
          </DialogDescription>
        </DialogHeader>

        <Tabs
          value={tab}
          onValueChange={setTab}
          className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden"
        >
          <TabsList className="grid w-full min-w-0 shrink-0 grid-cols-2 rounded-xl">
            <TabsTrigger value="files" className="min-w-0 rounded-lg px-2 sm:px-3">
              <FileText className="mr-2 size-4 shrink-0" />
              <span className="sm:hidden">Files</span>
              <span className="hidden sm:inline">From Files</span>
            </TabsTrigger>
            <TabsTrigger value="computer" className="min-w-0 rounded-lg px-2 sm:px-3">
              <HardDriveUpload className="mr-2 size-4 shrink-0" />
              <span className="sm:hidden">Upload</span>
              <span className="hidden sm:inline">From My Computer</span>
            </TabsTrigger>
          </TabsList>

          <TabsContent
            value="files"
            className="mt-4 flex min-h-0 min-w-0 flex-1 flex-col gap-3 overflow-hidden"
          >
            <div className="flex min-w-0 shrink-0 gap-2 overflow-x-auto pb-1">
              {FILTERS.map((item) => {
                const count =
                  item.value === "all"
                    ? files.length
                    : files.filter((file) => file.uploader_type === item.value).length;
                return (
                  <Button
                    key={item.value}
                    type="button"
                    size="sm"
                    variant={filter === item.value ? "default" : "outline"}
                    className="shrink-0 rounded-full"
                    onClick={() => setFilter(item.value)}
                  >
                    {item.label} <span className="ml-1 opacity-70">{count}</span>
                  </Button>
                );
              })}
            </div>

            <div className="min-h-0 min-w-0 flex-1 space-y-2 overflow-y-auto pr-1">
              {visibleFiles.length === 0 ? (
                <div className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
                  No files in this category.
                </div>
              ) : (
                visibleFiles.map((file) => {
                  const selected = selectedId === file.id;
                  return (
                    <div
                      key={file.id}
                      className={cn(
                        "flex min-w-0 items-center gap-3 overflow-hidden rounded-xl border p-3 transition-colors",
                        selected
                          ? "border-primary bg-primary/5"
                          : "border-border hover:bg-accent/40",
                      )}
                    >
                      <button
                        type="button"
                        className="flex min-w-0 flex-1 items-center gap-3 text-left"
                        onClick={() => setSelectedId(file.id)}
                      >
                        <span
                          className={cn(
                            "grid size-5 shrink-0 place-items-center rounded-full border",
                            selected && "border-primary bg-primary text-primary-foreground",
                          )}
                        >
                          {selected && <Check className="size-3" />}
                        </span>
                        <FileText className="size-5 shrink-0 text-muted-foreground" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium">
                            {file.file_name}
                          </span>
                          <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                            {sourceLabel(file.uploader_type)} · {formatBytes(file.file_size)} ·{" "}
                            {formatDateTime(file.created_at)}
                          </span>
                        </span>
                        <span
                          className={cn(
                            "hidden shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-medium sm:inline-flex",
                            file.visibility === "shared"
                              ? "border-success/30 bg-success/10 text-success"
                              : "border-amber-300 bg-amber-50 text-amber-700",
                          )}
                        >
                          {file.visibility === "shared" ? "Shared" : "Internal"}
                        </span>
                      </button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-8 shrink-0"
                        onClick={() => void onPreview(file)}
                        aria-label={`Preview ${file.file_name}`}
                      >
                        <Eye className="size-4" />
                      </Button>
                    </div>
                  );
                })
              )}
            </div>

            {selectedFile?.visibility !== "shared" && selectedFile && (
              <div className="flex gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                This file is internal. Sending the message will make it visible and downloadable in
                the client portal.
              </div>
            )}
          </TabsContent>

          <TabsContent
            value="computer"
            className="mt-4 min-h-0 min-w-0 flex-1 flex-col overflow-hidden data-[state=active]:flex"
          >
            <input
              ref={inputRef}
              type="file"
              multiple
              className="hidden"
              onChange={(event) => {
                selectLocalFiles(event.target.files);
                event.target.value = "";
              }}
            />
            <button
              type="button"
              className={cn(
                "flex w-full shrink-0 flex-col items-center rounded-2xl border-2 border-dashed border-primary/30 text-center hover:bg-accent/30",
                localFiles.length > 0 ? "p-5" : "p-10",
              )}
              onClick={() => inputRef.current?.click()}
            >
              <div
                className={cn(
                  "grid place-items-center rounded-xl bg-primary/10 text-primary",
                  localFiles.length > 0 ? "size-10" : "size-12",
                )}
              >
                <Upload className="size-6" />
              </div>
              <div className="mt-3 font-medium">
                {localFiles.length > 0
                  ? `${localFiles.length} file${localFiles.length === 1 ? "" : "s"} selected`
                  : "Choose files from your computer"}
              </div>
              <div className="mt-1 text-xs text-muted-foreground">
                {localFiles.length > 0
                  ? "Click to add more"
                  : "Any file type, including Markdown (.md) · Maximum 1 GB each"}
              </div>
            </button>
            {localFiles.length > 0 && (
              <div className="mt-3 flex min-h-0 min-w-0 flex-1 flex-col gap-2">
                <div className="flex shrink-0 items-center justify-between gap-3 text-xs text-muted-foreground">
                  <span>
                    {localFiles.length} file{localFiles.length === 1 ? "" : "s"} ·{" "}
                    {formatBytes(localFilesTotalSize)}
                  </span>
                  <button
                    type="button"
                    className="shrink-0 font-medium text-destructive hover:underline"
                    onClick={() => setLocalFiles([])}
                  >
                    Remove all
                  </button>
                </div>
                <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto overscroll-contain pr-1">
                  {localFiles.map((file, index) => (
                    <div
                      key={`${file.name}-${index}`}
                      className="flex min-w-0 items-center gap-2 rounded-xl border border-border bg-muted/40 px-3 py-2 text-xs"
                    >
                      <FileText className="size-4 shrink-0 text-muted-foreground" />
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-medium">{file.name}</div>
                        <div className="text-[10px] text-muted-foreground">
                          {formatBytes(file.size)}
                        </div>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-6 shrink-0"
                        onClick={() => removeLocalFile(index)}
                        aria-label={`Remove ${file.name}`}
                      >
                        <X className="size-3.5" />
                      </Button>
                    </div>
                  ))}
                </div>
                <div className="flex shrink-0 items-center gap-2 rounded-xl bg-success/10 p-3 text-xs text-success">
                  <ShieldCheck className="size-4 shrink-0" /> These files will be shared with the
                  client when the message is sent.
                </div>
              </div>
            )}
          </TabsContent>
        </Tabs>

        <DialogFooter className="min-w-0 shrink-0 gap-2 sm:gap-0">
          <Button type="button" variant="outline" className="w-full sm:w-auto" onClick={close}>
            Cancel
          </Button>
          <Button
            type="button"
            className="w-full sm:w-auto"
            disabled={tab === "files" ? !selectedFile : localFiles.length === 0}
            onClick={attachSelection}
          >
            {tab === "computer" && localFiles.length > 1
              ? `Attach ${localFiles.length} files`
              : "Attach to message"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
