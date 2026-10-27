import { useMemo, useState } from "react";
import {
  ArrowUpDown,
  CheckSquare,
  Download,
  Eye,
  File as FileIcon,
  FileText,
  ImageIcon,
  Loader2,
  Search,
  X,
} from "lucide-react";
import type { FileRow } from "@/lib/assignments.functions";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { formatBytes, formatDateTime } from "@/lib/format";

const PAGE_SIZE = 10;

type SourceFilter = "all" | "client" | "staff" | "mine";

function iconForFile(file: FileRow) {
  if (file.mime_type?.startsWith("image/")) return ImageIcon;
  if (file.mime_type === "application/pdf") return FileText;
  return FileIcon;
}

function badgeForFile(file: FileRow) {
  if (file.uploader_type === "staff")
    return { label: "Admin file", className: "bg-violet-100 text-violet-800" };
  if (file.uploader_type === "writer")
    return { label: "Your file", className: "bg-emerald-100 text-emerald-800" };
  return { label: "Client file", className: "bg-blue-100 text-blue-800" };
}

export function WriterDocuments({
  files,
  submissions,
  onPreview,
  onDownload,
  onDownloadSelected,
}: {
  files: FileRow[];
  submissions: FileRow[];
  onPreview: (file: FileRow) => Promise<void>;
  onDownload: (fileId: string, fileName: string) => Promise<void>;
  onDownloadSelected: (files: FileRow[]) => Promise<boolean>;
}) {
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>("all");
  const [search, setSearch] = useState("");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState(1);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [downloading, setDownloading] = useState(false);

  const allDocuments = useMemo(
    () => [...new Map([...files, ...submissions].map((file) => [file.id, file])).values()],
    [files, submissions],
  );

  const counts = useMemo(
    () => ({
      all: allDocuments.length,
      client: allDocuments.filter((file) => file.uploader_type === "client").length,
      staff: allDocuments.filter((file) => file.uploader_type === "staff").length,
      mine: allDocuments.filter((file) => file.uploader_type === "writer").length,
    }),
    [allDocuments],
  );

  const filtered = useMemo(() => {
    const result =
      sourceFilter === "all"
        ? allDocuments
        : allDocuments.filter((file) =>
            sourceFilter === "mine"
              ? file.uploader_type === "writer"
              : file.uploader_type === sourceFilter,
          );

    const query = search.trim().toLowerCase();
    const searched = query
      ? result.filter((file) => file.file_name.toLowerCase().includes(query))
      : result;
    return [...searched].sort((a, b) => {
      const diff = new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
      return sortDir === "asc" ? diff : -diff;
    });
  }, [allDocuments, sourceFilter, search, sortDir]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pageItems = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const selectedFiles = allDocuments.filter((file) => selectedIds.has(file.id));
  const allFilteredSelected =
    filtered.length > 0 && filtered.every((file) => selectedIds.has(file.id));

  function toggleSelected(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function exitSelectMode() {
    setSelectMode(false);
    setSelectedIds(new Set());
  }

  function toggleAllFiltered() {
    setSelectedIds((previous) => {
      const next = new Set(previous);
      if (allFilteredSelected) {
        for (const file of filtered) next.delete(file.id);
      } else {
        for (const file of filtered) next.add(file.id);
      }
      return next;
    });
  }

  async function downloadSelected() {
    if (selectedFiles.length === 0) return;
    setDownloading(true);
    try {
      const downloaded = await onDownloadSelected(selectedFiles);
      if (downloaded) exitSelectMode();
    } finally {
      setDownloading(false);
    }
  }

  if (allDocuments.length === 0) {
    return (
      <div className="card-soft p-10 text-center text-sm text-muted-foreground">
        No documents have been assigned to you yet.
      </div>
    );
  }

  return (
    <div className="card-soft overflow-hidden">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border p-4">
        <div>
          <h2 className="text-base font-semibold">Documents</h2>
          <p className="text-sm text-muted-foreground">All files shared in this assignment</p>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-sm text-muted-foreground">{allDocuments.length} files</span>
          {selectMode ? (
            <div className="flex flex-wrap items-center justify-end gap-2">
              <span className="text-sm text-muted-foreground">{selectedFiles.length} selected</span>
              <Button
                variant="outline"
                size="sm"
                disabled={downloading}
                onClick={toggleAllFiltered}
              >
                {allFilteredSelected ? "Clear shown" : `Select all ${filtered.length}`}
              </Button>
              <Button variant="outline" size="sm" disabled={downloading} onClick={exitSelectMode}>
                <X className="size-3.5" /> Cancel
              </Button>
              <Button
                size="sm"
                disabled={selectedFiles.length === 0 || downloading}
                onClick={downloadSelected}
              >
                {downloading ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <Download className="size-3.5" />
                )}
                {downloading ? "Creating ZIP..." : "Download selected"}
              </Button>
            </div>
          ) : (
            <Button variant="outline" size="sm" onClick={() => setSelectMode(true)}>
              <CheckSquare className="size-3.5" /> Select
            </Button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-4">
        <div className="flex gap-2 overflow-x-auto">
          {(
            [
              { key: "all", label: "All Files" },
              { key: "client", label: "Client Files" },
              { key: "staff", label: "Admin Files" },
              { key: "mine", label: "Your Files" },
            ] as const
          ).map((tab) => (
            <Button
              key={tab.key}
              type="button"
              size="sm"
              variant={sourceFilter === tab.key ? "default" : "outline"}
              className="shrink-0 rounded-full"
              onClick={() => {
                setSourceFilter(tab.key);
                setPage(1);
              }}
            >
              {tab.label} <span className="ml-1 opacity-70">{counts[tab.key]}</span>
            </Button>
          ))}
        </div>
        <div className="relative w-full sm:w-64">
          <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search files..."
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
            className="pl-8"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="p-10 text-center text-sm text-muted-foreground">
          No files match your search.
        </div>
      ) : (
        <>
          <div className="hidden grid-cols-[1fr_120px_100px_140px_auto] gap-3 border-b border-border px-4 py-2 text-xs font-medium text-muted-foreground sm:grid">
            <span>File name</span>
            <span>Type</span>
            <span>Size</span>
            <button
              type="button"
              className="flex items-center gap-1 text-left hover:text-foreground"
              onClick={() => setSortDir((d) => (d === "asc" ? "desc" : "asc"))}
            >
              Uploaded <ArrowUpDown className="size-3" />
            </button>
            <span />
          </div>

          <div className="divide-y divide-border">
            {pageItems.map((file) => {
              const Icon = iconForFile(file);
              const badge = badgeForFile(file);
              const isMine = file.uploader_type === "writer";
              return (
                <div
                  key={file.id}
                  className="grid grid-cols-1 items-center gap-3 px-4 py-3 sm:grid-cols-[1fr_120px_100px_140px_auto]"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    {selectMode && (
                      <Checkbox
                        checked={selectedIds.has(file.id)}
                        onCheckedChange={() => toggleSelected(file.id)}
                      />
                    )}
                    <div className="grid size-9 shrink-0 place-items-center rounded-lg bg-accent">
                      <Icon className="size-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium">{file.file_name}</div>
                      {!isMine && (
                        <div className="truncate text-xs text-muted-foreground">
                          {file.uploader_type === "staff" ? "Shared by" : "Uploaded by"}{" "}
                          {file.uploader_name}
                        </div>
                      )}
                    </div>
                  </div>
                  <span>
                    <span
                      className={cn(
                        "rounded-full px-2 py-0.5 text-[10px] font-medium",
                        badge.className,
                      )}
                    >
                      {badge.label}
                    </span>
                  </span>
                  <span className="text-sm text-muted-foreground">
                    {formatBytes(file.file_size)}
                  </span>
                  <span className="text-sm text-muted-foreground">
                    {formatDateTime(file.created_at)}
                  </span>
                  <div className="flex justify-end gap-1">
                    <Button variant="ghost" size="sm" onClick={() => onPreview(file)}>
                      <Eye className="size-4" />
                      <span className="sr-only">Preview</span>
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => onDownload(file.id, file.file_name)}
                    >
                      <Download className="size-4" />
                      <span className="sr-only">Download</span>
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-2 border-t border-border p-3">
              <Button
                variant="outline"
                size="sm"
                disabled={currentPage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Prev
              </Button>
              <span className="rounded-full bg-primary px-3 py-1 text-xs font-medium text-primary-foreground">
                {currentPage}
              </span>
              <span className="text-xs text-muted-foreground">of {totalPages}</span>
              <Button
                variant="outline"
                size="sm"
                disabled={currentPage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                Next
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
