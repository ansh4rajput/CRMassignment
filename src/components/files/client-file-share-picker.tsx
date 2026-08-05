import { useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  Eye,
  FileText,
  HardDriveUpload,
  ShieldCheck,
  Upload,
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

const MAX_FILE_SIZE = 50 * 1024 * 1024;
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
  const [localFile, setLocalFile] = useState<File | null>(null);

  const visibleFiles = useMemo(
    () => (filter === "all" ? files : files.filter((file) => file.uploader_type === filter)),
    [files, filter],
  );
  const selectedFile = files.find((file) => file.id === selectedId) ?? null;

  function close() {
    onOpenChange(false);
    setSelectedId(null);
    setLocalFile(null);
  }

  function selectLocalFile(file: File | undefined) {
    if (!file) return;
    if (file.size === 0) {
      toast.error("The selected file is empty");
      return;
    }
    if (file.size > MAX_FILE_SIZE) {
      toast.error("The selected file exceeds 50 MB");
      return;
    }
    setLocalFile(file);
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
    if (tab === "computer" && localFile) {
      onSelect({ kind: "local", file: localFile });
      close();
    }
  }

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => (nextOpen ? onOpenChange(true) : close())}>
      <DialogContent className="max-h-[88vh] overflow-hidden rounded-2xl sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Share a file with the client</DialogTitle>
          <DialogDescription>
            Choose an assignment file or attach a new file from your computer.
          </DialogDescription>
        </DialogHeader>

        <Tabs value={tab} onValueChange={setTab} className="min-h-0">
          <TabsList className="grid w-full grid-cols-2 rounded-xl">
            <TabsTrigger value="files" className="rounded-lg">
              <FileText className="mr-2 size-4" /> From Files
            </TabsTrigger>
            <TabsTrigger value="computer" className="rounded-lg">
              <HardDriveUpload className="mr-2 size-4" /> From My Computer
            </TabsTrigger>
          </TabsList>

          <TabsContent value="files" className="mt-4 space-y-3">
            <div className="flex gap-2 overflow-x-auto pb-1">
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

            <div className="max-h-[42vh] space-y-2 overflow-y-auto pr-1">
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
                        "flex items-center gap-3 rounded-xl border p-3 transition-colors",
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
                            "rounded-full border px-2 py-0.5 text-[10px] font-medium",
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

          <TabsContent value="computer" className="mt-4">
            <input
              ref={inputRef}
              type="file"
              className="hidden"
              onChange={(event) => {
                selectLocalFile(event.target.files?.[0]);
                event.target.value = "";
              }}
            />
            <button
              type="button"
              className="flex w-full flex-col items-center rounded-2xl border-2 border-dashed border-primary/30 p-10 text-center hover:bg-accent/30"
              onClick={() => inputRef.current?.click()}
            >
              <div className="grid size-12 place-items-center rounded-xl bg-primary/10 text-primary">
                <Upload className="size-6" />
              </div>
              <div className="mt-3 font-medium">
                {localFile ? localFile.name : "Choose a file from your computer"}
              </div>
              <div className="mt-1 text-xs text-muted-foreground">
                {localFile
                  ? `${formatBytes(localFile.size)} · Uploaded as an Admin File`
                  : "PDF, DOCX, images, ZIP and other documents · Maximum 50 MB"}
              </div>
            </button>
            {localFile && (
              <div className="mt-3 flex items-center gap-2 rounded-xl bg-success/10 p-3 text-xs text-success">
                <ShieldCheck className="size-4" /> This file will be shared with the client when the
                message is sent.
              </div>
            )}
          </TabsContent>
        </Tabs>

        <DialogFooter className="gap-2 sm:gap-0">
          <Button type="button" variant="outline" onClick={close}>
            Cancel
          </Button>
          <Button
            type="button"
            disabled={tab === "files" ? !selectedFile : !localFile}
            onClick={attachSelection}
          >
            Attach to message
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
