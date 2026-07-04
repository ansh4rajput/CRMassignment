import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { getClientAssignment, clientSendMessage, clientGetFileUrl } from "@/lib/portal.functions";
import { StatusBadge } from "@/components/status-badge";
import { ChatPanel } from "@/components/chat-panel";
import { FilesPanel } from "@/components/files-panel";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ArrowLeft, Loader2, Clock, Calendar, User } from "lucide-react";
import { formatDate, formatDateTime, formatPrice } from "@/lib/format";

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
  const lastEvent = timeline[timeline.length - 1];

  return (
    <div className="min-h-screen bg-background pb-12">
      <header className="border-b border-border bg-background/80 backdrop-blur">
        <div className="mx-auto flex items-center gap-3 max-w-3xl px-4 py-3">
          <Link
            to="/client/$token"
            params={{ token }}
            className="grid size-8 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            <ArrowLeft className="size-4" />
          </Link>
          <div className="min-w-0">
            <div className="truncate text-base font-semibold">{assignment.title}</div>
            <div className="text-xs text-muted-foreground">
              Due {formatDate(assignment.deadline)}
              {assignment.price != null && <> · {formatPrice(assignment.price)}</>}
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-5">
        <Tabs defaultValue="chat">
          <TabsList className="w-full justify-start rounded-full bg-muted p-1">
            <TabsTrigger value="chat" className="flex-1 rounded-full">Chat</TabsTrigger>
            <TabsTrigger value="files" className="flex-1 rounded-full">Files</TabsTrigger>
            <TabsTrigger value="status" className="flex-1 rounded-full">Status</TabsTrigger>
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

          <TabsContent value="status" className="mt-5 space-y-4">
            <div className="card-soft p-5">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium">Current status</span>
                <StatusBadge status={assignment.status} />
              </div>
              <div className="mt-4 space-y-3 divide-y divide-border">
                <div className="flex items-center gap-3 pt-0 text-sm">
                  <Calendar className="size-4 shrink-0 text-muted-foreground" />
                  <div>
                    <div className="text-xs text-muted-foreground">Deadline</div>
                    <div className="font-medium">{formatDate(assignment.deadline)}</div>
                  </div>
                </div>
                <div className="flex items-center gap-3 pt-3 text-sm">
                  <Clock className="size-4 shrink-0 text-muted-foreground" />
                  <div>
                    <div className="text-xs text-muted-foreground">Last updated</div>
                    <div className="font-medium">{formatDateTime(lastEvent?.created_at ?? assignment.updated_at)}</div>
                  </div>
                </div>
                {assignment.assigned_staff && (
                  <div className="flex items-center gap-3 pt-3 text-sm">
                    <User className="size-4 shrink-0 text-muted-foreground" />
                    <div>
                      <div className="text-xs text-muted-foreground">Assigned to</div>
                      <div className="font-medium">{assignment.assigned_staff}</div>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {timeline.length > 0 && (
              <div className="card-soft divide-y divide-border">
                {[...timeline].reverse().map((e) => (
                  <div key={e.id} className="px-4 py-3">
                    <div className="text-sm">{e.description}</div>
                    <div className="mt-0.5 text-xs text-muted-foreground">{formatDateTime(e.created_at)}</div>
                  </div>
                ))}
              </div>
            )}
          </TabsContent>
        </Tabs>
      </main>
    </div>
  );
}
