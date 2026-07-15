import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, Calendar, Loader2 } from "lucide-react";
import { toast } from "sonner";
import {
  getWriterFileUrl,
  getWriterPortalAssignment,
} from "@/lib/writerFun/writer-portal.functions";
import { WriterReadonlyChat } from "@/components/writers/writer-readonly-chat";
import { WriterDocuments } from "@/components/writers/writer-documents";
import { PriorityBadge, StatusBadge } from "@/components/status-badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatDate } from "@/lib/format";

export const Route = createFileRoute("/writer/$token/assignment/$aid")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Writer Assignment — Assignment CRM" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: WriterAssignmentPage,
});

function WriterAssignmentPage() {
  const { token, aid } = Route.useParams();
  const getAssignment = useServerFn(getWriterPortalAssignment);
  const getFileUrl = useServerFn(getWriterFileUrl);

  const { data, isLoading, error } = useQuery({
    queryKey: ["writer-assignment", token, aid],
    queryFn: () => getAssignment({ data: { token, assignmentId: aid } }),
    refetchInterval: 8000,
  });

  async function openFile(fileId: string) {
    try {
      const result = await getFileUrl({ data: { token, assignmentId: aid, fileId } });
      window.open(result.url, "_blank", "noopener,noreferrer");
    } catch (fileError) {
      toast.error(fileError instanceof Error ? fileError.message : "Unable to open file");
    }
  }

  async function downloadFile(fileId: string, fileName: string) {
    try {
      const result = await getFileUrl({ data: { token, assignmentId: aid, fileId } });
      const anchor = document.createElement("a");
      anchor.href = result.url;
      anchor.download = fileName;
      anchor.target = "_blank";
      anchor.rel = "noopener noreferrer";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
    } catch (fileError) {
      toast.error(fileError instanceof Error ? fileError.message : "Unable to download file");
    }
  }

  if (isLoading) {
    return (
      <div className="grid min-h-screen place-items-center bg-background">
        <Loader2 className="size-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="grid min-h-screen place-items-center bg-background px-4">
        <div className="max-w-md text-center">
          <h1 className="text-xl font-semibold">Assignment unavailable</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {error instanceof Error ? error.message : "This assignment is unavailable."}
          </p>
          <Link
            to="/writer/$token"
            params={{ token }}
            className="mt-5 inline-flex text-sm font-medium underline"
          >
            Return to writer portal
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background pb-12">
      <header className="border-b border-border bg-background/80 backdrop-blur">
        <div className="mx-auto max-w-4xl px-4 py-4">
          <Link
            to="/writer/$token"
            params={{ token }}
            className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="size-4" /> Back to assignments
          </Link>
          <div className="mt-4 flex flex-wrap items-start justify-between gap-3">
            <div>
              <h1 className="text-2xl font-semibold tracking-tight">{data.assignment.title}</h1>
              {data.assignment.client_name && (
                <p className="mt-1 text-sm text-muted-foreground">
                  Client: {data.assignment.client_name}
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={data.assignment.status} />
              <PriorityBadge priority={data.assignment.priority} />
            </div>
          </div>
          <div className="mt-3 flex items-center gap-2 text-xs text-muted-foreground">
            <Calendar className="size-3.5" /> Due {formatDate(data.assignment.deadline)}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-5 px-4 py-6">
        {data.assignment.description && (
          <div className="card-soft p-5">
            <div className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Description
            </div>
            <div className="whitespace-pre-wrap text-sm">{data.assignment.description}</div>
          </div>
        )}

        <Tabs defaultValue="chat">
          <TabsList className="w-full rounded-full bg-muted p-1">
            <TabsTrigger value="chat" className="flex-1 rounded-full">
              Read-only chat
            </TabsTrigger>
            <TabsTrigger value="documents" className="flex-1 rounded-full">
              Documents
            </TabsTrigger>
          </TabsList>

          <TabsContent value="chat" className="mt-5">
            <WriterReadonlyChat messages={data.messages} onPreview={openFile} />
          </TabsContent>

          <TabsContent value="documents" className="mt-5">
            <WriterDocuments files={data.files} onPreview={openFile} onDownload={downloadFile} />
          </TabsContent>
        </Tabs>
      </main>
    </div>
  );
}