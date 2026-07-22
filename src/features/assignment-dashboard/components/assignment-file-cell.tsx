import { Download, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatBytes } from "@/lib/format";
import type { AssignmentDashboardRow } from "../assignment-dashboard.types";

export function AssignmentFileCell({
  row,
  onDownload,
}: {
  row: AssignmentDashboardRow;
  onDownload: (fileId: string) => Promise<void>;
}) {
  if (!row.latestFile) return <span className="text-xs text-muted-foreground">No files</span>;

  return (
    <div className="flex min-w-0 items-center gap-2">
      <div className="grid size-8 shrink-0 place-items-center rounded-lg bg-muted">
        <FileText className="size-4" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="max-w-44 truncate text-xs font-medium" title={row.latestFile.fileName}>
          {row.latestFile.fileName}
        </div>
        <div className="text-[11px] text-muted-foreground">
          {formatBytes(row.latestFile.fileSize)}
          {row.fileCount > 1 && ` · +${row.fileCount - 1} more`}
        </div>
      </div>
      <Button
        variant="ghost"
        size="icon"
        className="size-8 shrink-0"
        aria-label={`Download ${row.latestFile.fileName}`}
        onClick={(event) => {
          event.stopPropagation();
          void onDownload(row.latestFile!.id);
        }}
      >
        <Download className="size-3.5" />
      </Button>
    </div>
  );
}
