import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { listAllFiles } from "@/lib/files.functions";
import { deleteAssignmentFile, getStaffFileDownloadUrl } from "@/lib/assignments.functions";
import { FilesPanel, type FileItem } from "@/components/files-panel";
import { Loader2 } from "lucide-react";

export const Route = createFileRoute("/_authenticated/files")({
  head: () => ({ meta: [{ title: "Files — Assignment CRM" }] }),
  component: FilesPage,
});

function FilesPage() {
  const getFiles = useServerFn(listAllFiles);
  const doDeleteFile = useServerFn(deleteAssignmentFile);
  const doGetDownloadUrl = useServerFn(getStaffFileDownloadUrl);

  const { data: files = [], isLoading, refetch } = useQuery({
    queryKey: ["all-files"],
    queryFn: (): Promise<FileItem[]> => getFiles() as Promise<FileItem[]>,
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">Files</h1>
        <p className="mt-1 text-sm text-muted-foreground">All files across assignments.</p>
      </div>
      {isLoading ? (
        <div className="grid h-40 place-items-center"><Loader2 className="size-5 animate-spin text-muted-foreground" /></div>
      ) : (
        <FilesPanel
          files={files}
          canUpload={false}
          onUpload={async () => {}}
          onDownload={async (f) => (await doGetDownloadUrl({ data: { fileId: f.id } })).url}
          onDelete={async (f) => {
            await doDeleteFile({ data: { fileId: f.id } });
            refetch();
          }}
        />
      )}
    </div>
  );
}
