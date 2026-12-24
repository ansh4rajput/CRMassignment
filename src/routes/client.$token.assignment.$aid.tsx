import { useRef, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import {
  getClientAssignment,
  clientSendMessage,
  clientGetFileUrl,
  clientMarkMessagesRead,
  clientDeleteMessage,
  clientEditMessage,
} from "@/lib/portal.functions";
import { StatusBadge } from "@/components/status-badge";
import { PayNowCard } from "@/components/pay-now-card";
import { ChatPanel, type ChatAttachment } from "@/components/chat-panel";
import { ChatUnreadBadge } from "@/components/chat-unread-badge";
import { FilesPanel } from "@/components/files-panel";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ArrowLeft, Loader2, Clock, Calendar, User, Upload, FileIcon } from "lucide-react";
import { formatDate, formatDateTime, formatBytes, formatPrice } from "@/lib/format";
import { toast } from "sonner";
import { PortalMessageInboxMenu } from "@/components/portal-message-inbox-menu";
import { ThemeMenu } from "@/components/theme-menu";

export const Route = createFileRoute("/client/$token/assignment/$aid")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Assignment — Assignment CRM" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: ClientAssignmentPage,
});

function ClientAssignmentPage() {
  const { token, aid } = Route.useParams();
  const fetchAssignment = useServerFn(getClientAssignment);
  const sendMsg = useServerFn(clientSendMessage);
  const getUrl = useServerFn(clientGetFileUrl);
  const markRead = useServerFn(clientMarkMessagesRead);
  const deleteMsg = useServerFn(clientDeleteMessage);
  const editMsg = useServerFn(clientEditMessage);
  const [tab, setTab] = useState("chat");
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["client-assignment", token, aid],
    queryFn: () => fetchAssignment({ data: { token, assignmentId: aid } }),
    refetchInterval: 8000,
  });

  if (error || (!isLoading && !data)) {
    return <div className="grid min-h-screen place-items-center p-6"><div className="max-w-sm space-y-3 text-center"><h1 className="text-xl font-semibold">This page is unavailable</h1><p className="text-sm text-muted-foreground">The record may have been removed or your link is no longer valid.</p><button className="text-sm font-medium underline" onClick={()=>void refetch()}>Try again</button></div></div>;
  }
  if (isLoading || !data) {
    return (
      <div className="grid min-h-screen place-items-center">
        <Loader2 className="size-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  const { assignment, client, messages, files, timeline } = data;
  const lastEvent = timeline[timeline.length - 1];
  const chatUnreadCount = messages.filter(
    (m) => m.sender_type === "staff" && !m.read_at && !m.deleted_at,
  ).length;

  async function responseMessage(response: Response, fallback: string) {
    const text = await response.text().catch(() => "");
    if (!text) return fallback;
    try {
      const parsed = JSON.parse(text) as { message?: string; error?: string };
      return parsed.message || parsed.error || fallback;
    } catch {
      return text;
    }
  }

  async function uploadClientFile(
    file: File,
    uploadPurpose: "file" | "chat" = "chat",
  ): Promise<ChatAttachment> {
    const prepareResponse = await fetch("/api/upload", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "prepare",
        assignmentId: aid,
        clientToken: token,
        fileName: file.name,
        fileSize: file.size,
        mimeType: file.type || null,
        uploadPurpose,
      }),
    });
    if (!prepareResponse.ok) {
      throw new Error(await responseMessage(prepareResponse, "Unable to prepare upload"));
    }
    const prepared = (await prepareResponse.json()) as { signedUrl: string; storagePath: string };

    const uploadBody = new FormData();
    uploadBody.append("cacheControl", "3600");
    uploadBody.append("", file, file.name);
    const uploadResponse = await fetch(prepared.signedUrl, {
      method: "PUT",
      headers: { "x-upsert": "false" },
      body: uploadBody,
    });
    if (!uploadResponse.ok) {
      throw new Error(await responseMessage(uploadResponse, "File upload failed"));
    }

    const finalizeResponse = await fetch("/api/upload", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "finalize",
        assignmentId: aid,
        clientToken: token,
        fileName: file.name,
        fileSize: file.size,
        mimeType: file.type || null,
        storagePath: prepared.storagePath,
        uploadPurpose,
      }),
    });
    if (!finalizeResponse.ok) {
      throw new Error(await responseMessage(finalizeResponse, "Unable to save upload record"));
    }
    const uploaded = (await finalizeResponse.json()) as {
      id: string;
      fileName: string;
      fileSize: number;
      mimeType: string | null;
    };
    return {
      id: uploaded.id,
      file_name: uploaded.fileName,
      file_size: uploaded.fileSize,
      mime_type: uploaded.mimeType,
    };
  }

  async function previewChatAttachment(attachment: ChatAttachment) {
    const result = await getUrl({ data: { token, fileId: attachment.id, inline: true } });
    return result.url;
  }

  async function downloadChatAttachment(attachment: ChatAttachment) {
    const result = await getUrl({ data: { token, fileId: attachment.id } });
    const anchor = document.createElement("a");
    anchor.href = result.url;
    anchor.download = attachment.file_name;
    anchor.target = "_blank";
    anchor.rel = "noopener noreferrer";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  }

  async function markMessagesRead(messageIds: string[]) {
    await markRead({ data: { token, assignmentId: aid, messageIds } });
  }

  async function uploadFile(file: File) {
    setUploading(true);
    try {
      await uploadClientFile(file, "file");
      await refetch();
      toast.success("Uploaded");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="min-h-screen bg-background pb-12">
      <header className="border-b border-border bg-background/80 backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3">
          <div className="flex min-w-0 flex-1 items-center gap-3">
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
                {assignment.price != null && (
                  <> · {formatPrice(assignment.price, assignment.currency)}</>
                )}
              </div>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <PortalMessageInboxMenu role="client" token={token} />
            <ThemeMenu role="client" token={token} />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-5">
        <input
          ref={fileInputRef}
          type="file"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) uploadFile(file);
          }}
        />
        <div className="mb-5"><PayNowCard token={token} assignmentId={aid} /></div>

        <Tabs value={tab} onValueChange={setTab}>
          <TabsList className="w-full justify-start rounded-full bg-muted p-1">
            <TabsTrigger value="chat" className="relative flex-1 rounded-full">
              Chat
              <ChatUnreadBadge count={chatUnreadCount} />
            </TabsTrigger>
            <TabsTrigger value="files" className="flex-1 rounded-full">
              Files
            </TabsTrigger>
            <TabsTrigger value="status" className="flex-1 rounded-full">
              Status
            </TabsTrigger>
          </TabsList>

          <TabsContent value="chat" className="mt-5 space-y-4">
            <ChatPanel
              secureDeliveryContext={{ assignmentId: aid, token }}
              me={{ type: "client", name: client.name }}
              conversationActivity={{
                role: "client",
                token,
                assignmentId: aid,
                conversation: "client",
              }}
              initialMessages={messages as never}
              refetch={refetch}
              send={async (body, fileIds, replyToMessageId) => {
                await sendMsg({
                  data: {
                    token,
                    assignmentId: aid,
                    body,
                    fileIds: fileIds ?? [],
                    replyToMessageId: replyToMessageId ?? null,
                  },
                });
              }}
              deleteMessage={async (messageId) => {
                await deleteMsg({ data: { token, assignmentId: aid, messageId } });
                await refetch();
              }}
              editMessage={async (messageId, body) => {
                await editMsg({ data: { token, assignmentId: aid, messageId, body } });
                await refetch();
              }}
              uploadAttachment={uploadClientFile}
              onPreviewAttachment={previewChatAttachment}
              onDownloadAttachment={downloadChatAttachment}
              onMessagesRead={markMessagesRead}
            />

            <div className="grid grid-cols-2 gap-3">
              <div className="card-soft p-4">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium">Files</span>
                  <button
                    onClick={() => setTab("files")}
                    className="text-xs text-muted-foreground hover:text-foreground"
                  >
                    See all
                  </button>
                </div>
                <button
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploading}
                  className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed border-border py-3 text-xs font-medium text-muted-foreground hover:border-primary/40 hover:text-foreground disabled:opacity-60"
                >
                  {uploading ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <Upload className="size-3.5" />
                  )}
                  Upload File
                </button>
                <div className="mt-3 space-y-2">
                  {files.slice(0, 2).map((f) => (
                    <div key={f.id} className="flex min-w-0 items-center gap-2 text-xs">
                      <FileIcon className="size-3.5 shrink-0 text-muted-foreground" />
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-medium">{f.file_name}</div>
                        <div className="text-muted-foreground">
                          {formatBytes(f.file_size)} · {formatDate(f.created_at)}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="card-soft p-4">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium">Status</span>
                  <button
                    onClick={() => setTab("status")}
                    className="text-xs text-muted-foreground hover:text-foreground"
                  >
                    View all
                  </button>
                </div>
                <div className="mt-3">
                  <StatusBadge status={assignment.status} />
                </div>
                <div className="mt-3 space-y-2 text-xs">
                  {assignment.writer_code && (
                    <div className="flex items-center gap-2">
                      <User className="size-3.5 shrink-0 text-muted-foreground" />
                      <span className="text-muted-foreground">Writer ID:</span>
                      <span className="font-medium">{assignment.writer_code}</span>
                    </div>
                  )}
                  <div className="flex items-center gap-2">
                    <Calendar className="size-3.5 shrink-0 text-muted-foreground" />
                    <span className="text-muted-foreground">Deadline:</span>
                    <span className="font-medium">{formatDate(assignment.deadline)}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Clock className="size-3.5 shrink-0 text-muted-foreground" />
                    <span className="text-muted-foreground">Updated:</span>
                    <span className="font-medium">
                      {formatDateTime(lastEvent?.created_at ?? assignment.updated_at)}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </TabsContent>

          <TabsContent value="files" className="mt-5">
            <FilesPanel
              files={files}
              canUpload
              onUpload={uploadFile}
              onPreview={async (f) => {
                const r = await getUrl({ data: { token, fileId: f.id, inline: true } });
                return r.url;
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
                    <div className="font-medium">
                      {formatDateTime(lastEvent?.created_at ?? assignment.updated_at)}
                    </div>
                  </div>
                </div>
                {assignment.writer_code && (
                  <div className="flex items-center gap-3 pt-3 text-sm">
                    <User className="size-4 shrink-0 text-muted-foreground" />
                    <div>
                      <div className="text-xs text-muted-foreground">Assigned to</div>
                      <div className="font-medium">{assignment.writer_code}</div>
                    </div>
                  </div>
                )}
              </div>
              {assignment.remainingDue != null && (
                <div className="mt-4 flex items-center justify-between border-t border-border pt-3 text-sm">
                  <span className="text-muted-foreground">Payment due</span>
                  <span
                    className={`font-medium ${assignment.remainingDue > 0 ? "text-warning-foreground" : "text-success"}`}
                  >
                    {assignment.remainingDue > 0
                      ? formatPrice(assignment.remainingDue, assignment.currency)
                      : "Paid in full"}
                  </span>
                </div>
              )}
            </div>

            {timeline.length > 0 && (
              <div className="card-soft divide-y divide-border">
                {[...timeline].reverse().map((e) => (
                  <div key={e.id} className="px-4 py-3">
                    <div className="text-sm">{e.description}</div>
                    <div className="mt-0.5 text-xs text-muted-foreground">
                      {formatDateTime(e.created_at)}
                    </div>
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
