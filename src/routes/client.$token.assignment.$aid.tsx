import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { getClientAssignment, clientSendMessage, clientGetFileUrl } from "@/lib/portal.functions";
import { StatusBadge } from "@/components/status-badge";
import { ChatPanel } from "@/components/chat-panel";
import { FilesPanel } from "@/components/files-panel";
import { TimelinePanel } from "@/components/timeline-panel";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Progress } from "@/components/ui/progress";
import { ArrowLeft, Loader2 } from "lucide-react";
import { formatDate, STATUS_PROGRESS } from "@/lib/format";

export const Route = createFileRoute("/client/$token/assignment/$aid")({
  ssr: false,
  head: () => ({ meta: [{ title: "Assignment — Assignment CRM" }, { name: "robots", content: "noindex, nofollow" }] }),
  component: ClientAssignmentPage,
});

function ClientAssignmentPage() {
  const { token, aid } = Route.useParams();
  const fetchAssignment = useServerFn(getClientAssignment);
  const sendMsg = useServerFn(clientSendMessage);
  const getUrl = useServerFn(clientGetFileUrl);

  const { data, isLoading, refetch } = useQuery({
    queryKey: ["client-assignment", token, aid],
    queryFn: () => fetchAssignment({ data: { token, assignmentId: aid } }),
    refetchInterval: 8000,
  });

  if (isLoading || !data) {
    return (
      <div className="grid min-h-screen place-items-center">
        <Loader2 className="size-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  const { assignment, client, messages, files, timeline } = data;
  const progress = assignment.progress || STATUS_PROGRESS[assignment.status] || 0;

  return (
    <div className="min-h-screen bg-background pb-12">
      <header className="border-b border-border bg-background/80 backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-3">
          <Link to="/client/$token" params={{ token }} className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
            <ArrowLeft className="size-4" /> Home
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-6 px-4 py-6">
        <div className="card-soft p-5 md:p-6">
          <h1 className="text-xl font-semibold tracking-tight md:text-2xl">{assignment.title}</h1>
          <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
            <StatusBadge status={assignment.status} />
            <span className="text-muted-foreground">Due {formatDate(assignment.deadline)}</span>
          </div>
          <div className="mt-4">
            <div className="mb-1.5 flex items-center justify-between text-xs text-muted-foreground">
              <span>Progress</span>
              <span>{progress}%</span>
            </div>
            <Progress value={progress} className="h-2 rounded-full" />
          </div>
        </div>

        <Tabs defaultValue="chat">
          <TabsList className="w-full justify-start rounded-full bg-muted p-1">
            <TabsTrigger value="chat" className="flex-1 rounded-full">Chat</TabsTrigger>
            <TabsTrigger value="files" className="flex-1 rounded-full">Files</TabsTrigger>
            <TabsTrigger value="timeline" className="flex-1 rounded-full">Timeline</TabsTrigger>
          </TabsList>

          <TabsContent value="chat" className="mt-5">
            <ChatPanel
              me={{ type: "client", name: client.name }}
              initialMessages={messages as never}
              refetch={refetch}
              send={async (body) => { await sendMsg({ data: { token, assignmentId: aid, body } }); }}
            />
          </TabsContent>

          <TabsContent value="files" className="mt-5">
            <FilesPanel
              files={files}
              canUpload
              onUpload={async (file) => {
                const formData = new FormData();
                formData.append("file", file);
                formData.append("assignmentId", aid);
                formData.append("clientToken", token);
                const res = await fetch("/api/upload", { method: "POST", body: formData });
                if (!res.ok) throw new Error(await res.text().catch(() => "Upload failed"));
                refetch();
              }}
              onDownload={async (f) => {
                const r = await getUrl({ data: { token, fileId: f.id } });
                return r.url;
              }}
            />
          </TabsContent>

          <TabsContent value="timeline" className="mt-5">
            <TimelinePanel events={timeline} />
          </TabsContent>
        </Tabs>
      </main>
    </div>
  );
}
