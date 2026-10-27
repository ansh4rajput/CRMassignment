import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useRef, useState } from "react";
import { WriterSubmissions } from "@/components/writers/writer-submissions";
import { ChatComplianceDialog } from "@/components/writers/chat-compliance-dialog";
import type { ResolvedComplianceAnswers } from "@/components/writers/compliance-questions";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, Calendar, LayoutDashboard, Loader2, WholeWord } from "lucide-react";
import { toast } from "sonner";
import {
  getWriterFileUrl,
  getWriterPrivateConversation,
  getWriterPortalAssignment,
  sendWriterPrivateMessage,
  deleteWriterPrivateMessage,
  restoreWriterPrivateMessage,
  editWriterPrivateMessage,
  updateWriterAssignmentStatus,
  writerMarkMessagesRead,
  writerMarkClientChatSeen,
} from "@/lib/writerFun/writer-portal.functions";
import { WriterReadonlyChat } from "@/components/writers/writer-readonly-chat";
import { ChatPanel, type ChatAttachment, type ChatMessage } from "@/components/chat-panel";
import { ChatUnreadBadge } from "@/components/chat-unread-badge";
import { WriterDocuments } from "@/components/writers/writer-documents";
import { PriorityBadge, StatusBadge } from "@/components/status-badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/format";
import type { FileRow } from "@/lib/assignments.functions";
import type { WriterPortalAssignment, WriterPortalHome } from "@/lib/writerFun/writers.types";
import { uploadWriterFileDirect } from "@/lib/writer-direct-upload";
import { PortalMessageInboxMenu } from "@/components/portal-message-inbox-menu";
import { ThemeMenu } from "@/components/theme-menu";
import { z } from "zod";

const writerAssignmentTabSchema = z.enum(["chat", "admin-chat", "documents", "submissions"]);

function safeDownloadName(value: string) {
  return value
    .replace(/[<>:"/\\|?*]/g, "-")
    .split("")
    .filter((character) => character.charCodeAt(0) >= 32)
    .join("")
    .replace(/\s+/g, " ")
    .trim();
}

function uniqueZipEntryName(fileName: string, usedNames: Set<string>) {
  const safeName = safeDownloadName(fileName) || "document";
  if (!usedNames.has(safeName.toLowerCase())) {
    usedNames.add(safeName.toLowerCase());
    return safeName;
  }

  const dotIndex = safeName.lastIndexOf(".");
  const baseName = dotIndex > 0 ? safeName.slice(0, dotIndex) : safeName;
  const extension = dotIndex > 0 ? safeName.slice(dotIndex) : "";
  let copyNumber = 2;
  let candidate = `${baseName} (${copyNumber})${extension}`;
  while (usedNames.has(candidate.toLowerCase())) {
    copyNumber += 1;
    candidate = `${baseName} (${copyNumber})${extension}`;
  }
  usedNames.add(candidate.toLowerCase());
  return candidate;
}

export const Route = createFileRoute("/writer/$token/assignment/$aid")({
  validateSearch: z.object({ tab: writerAssignmentTabSchema.optional().catch(undefined) }),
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
  const { tab: requestedTab } = Route.useSearch();
  const navigate = Route.useNavigate();
  const queryClient = useQueryClient();
  const activeTab = requestedTab ?? "chat";
  const getAssignment = useServerFn(getWriterPortalAssignment);
  const getFileUrl = useServerFn(getWriterFileUrl);
  const getPrivateConversation = useServerFn(getWriterPrivateConversation);
  const sendPrivateMessage = useServerFn(sendWriterPrivateMessage);
  const deletePrivateMessage = useServerFn(deleteWriterPrivateMessage);
  const restorePrivateMessage = useServerFn(restoreWriterPrivateMessage);
  const editPrivateMessage = useServerFn(editWriterPrivateMessage);
  const markPrivateRead = useServerFn(writerMarkMessagesRead);
  const markClientChatSeenFn = useServerFn(writerMarkClientChatSeen);
  const changeAssignmentStatus = useServerFn(updateWriterAssignmentStatus);
  const [uploading, setUploading] = useState(false);
  const [statusUpdating, setStatusUpdating] = useState(false);
  const [chatComplianceOpen, setChatComplianceOpen] = useState(false);
  const [chatCompliancePendingCount, setChatCompliancePendingCount] = useState(0);
  const chatComplianceResolveRef = useRef<((proceed: boolean) => void) | null>(null);
  const chatComplianceAnswersRef = useRef<ResolvedComplianceAnswers | null>(null);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["writer-assignment", token, aid],
    queryFn: () => getAssignment({ data: { token, assignmentId: aid } }),
    refetchInterval: 8000,
  });

  const { data: privateMessages = [], refetch: refetchPrivateMessages } = useQuery({
    queryKey: ["writer-private-chat", token, aid],
    queryFn: (): Promise<ChatMessage[]> =>
      getPrivateConversation({ data: { token, assignmentId: aid } }) as Promise<ChatMessage[]>,
    refetchInterval: 4000,
  });

  async function sendWriterMessage(
    body: string,
    fileIds?: string[],
    replyToMessageId?: string | null,
  ) {
    await sendPrivateMessage({
      data: {
        token,
        assignmentId: aid,
        body,
        fileIds: fileIds ?? [],
        replyToMessageId: replyToMessageId ?? null,
      },
    });
  }

  async function deleteWriterMessage(messageId: string) {
    await deletePrivateMessage({ data: { token, assignmentId: aid, messageId } });
    await refetchPrivateMessages();
  }

  async function restoreWriterMessage(messageId: string) {
    await restorePrivateMessage({ data: { token, assignmentId: aid, messageId } });
    await refetchPrivateMessages();
  }

  async function editWriterMessage(messageId: string, body: string) {
    await editPrivateMessage({ data: { token, assignmentId: aid, messageId, body } });
    await refetchPrivateMessages();
  }

  async function uploadChatAttachment(file: File): Promise<ChatAttachment> {
    const compliance = chatComplianceAnswersRef.current;
    return uploadWriterFileDirect({
      endpoint: "/api/writer-chat-upload",
      assignmentId: aid,
      writerToken: token,
      file,
      promptChecked: compliance?.promptChecked,
      aiContentRemoved: compliance?.aiContentRemoved,
      propertiesRemoved: compliance?.propertiesRemoved,
      figuresSourced: compliance?.figuresSourced,
    });
  }

  async function beforeChatSend(localFileCount: number): Promise<boolean> {
    setChatCompliancePendingCount(localFileCount);
    setChatComplianceOpen(true);
    return new Promise<boolean>((resolve) => {
      chatComplianceResolveRef.current = resolve;
    });
  }

  function confirmChatCompliance(answers: ResolvedComplianceAnswers) {
    chatComplianceAnswersRef.current = answers;
    setChatComplianceOpen(false);
    chatComplianceResolveRef.current?.(true);
    chatComplianceResolveRef.current = null;
  }

  function cancelChatCompliance() {
    setChatComplianceOpen(false);
    chatComplianceResolveRef.current?.(false);
    chatComplianceResolveRef.current = null;
  }

  async function previewChatAttachment(attachment: ChatAttachment) {
    const result = await getFileUrl({
      data: { token, assignmentId: aid, fileId: attachment.id, inline: true },
    });
    return result.url;
  }

  const reduceAssignmentListUnread = useCallback(
    (source: "admin" | "client", amount: number) => {
      if (amount <= 0) return;
      queryClient.setQueryData<WriterPortalHome>(["writer-portal", token], (current) => {
        if (!current) return current;
        return {
          ...current,
          assignments: current.assignments.map((assignment) => {
            if (assignment.id !== aid) return assignment;
            const adminUnread =
              source === "admin"
                ? Math.max(0, assignment.admin_unread_count - amount)
                : assignment.admin_unread_count;
            const clientUnread =
              source === "client"
                ? Math.max(0, assignment.client_unread_count - amount)
                : assignment.client_unread_count;
            return {
              ...assignment,
              admin_unread_count: adminUnread,
              client_unread_count: clientUnread,
              unread_count: adminUnread + clientUnread,
            };
          }),
        };
      });
    },
    [aid, queryClient, token],
  );

  const refreshWriterUnreadQueries = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ["writer-portal", token] });
    void queryClient.invalidateQueries({
      queryKey: ["writer", "portal-message-inbox", token],
    });
  }, [queryClient, token]);

  const markPrivateChatRead = useCallback(
    async (messageIds: string[]) => {
      const selectedIds = new Set(messageIds);
      const currentMessages =
        queryClient.getQueryData<ChatMessage[]>(["writer-private-chat", token, aid]) ?? [];
      const newlyReadCount = currentMessages.filter(
        (message) =>
          selectedIds.has(message.id) &&
          message.sender_type === "staff" &&
          !message.read_at &&
          !message.deleted_at,
      ).length;

      try {
        await markPrivateRead({ data: { token, assignmentId: aid, messageIds } });
        const readAt = new Date().toISOString();
        queryClient.setQueryData<ChatMessage[]>(["writer-private-chat", token, aid], (messages) =>
          messages?.map((message) =>
            selectedIds.has(message.id) && message.sender_type === "staff" && !message.read_at
              ? { ...message, read_at: readAt }
              : message,
          ),
        );
        reduceAssignmentListUnread("admin", newlyReadCount);
        refreshWriterUnreadQueries();
      } catch {
        toast.error("Could not update the Admin Chat unread status. Please try again.");
      }
    },
    [
      aid,
      markPrivateRead,
      queryClient,
      reduceAssignmentListUnread,
      refreshWriterUnreadQueries,
      token,
    ],
  );

  const markClientChatSeen = useCallback(
    async (messageIds: string[]) => {
      const selectedIds = new Set(messageIds);
      const currentAssignment = queryClient.getQueryData<WriterPortalAssignment>([
        "writer-assignment",
        token,
        aid,
      ]);
      const newlyReadCount = (currentAssignment?.messages ?? []).filter(
        (message) => selectedIds.has(message.id) && !message.writer_seen_at && !message.deleted_at,
      ).length;

      try {
        await markClientChatSeenFn({ data: { token, assignmentId: aid, messageIds } });
        const seenAt = new Date().toISOString();
        queryClient.setQueryData<WriterPortalAssignment>(
          ["writer-assignment", token, aid],
          (assignment) =>
            assignment
              ? {
                  ...assignment,
                  messages: assignment.messages.map((message) =>
                    selectedIds.has(message.id) && !message.writer_seen_at
                      ? { ...message, writer_seen_at: seenAt }
                      : message,
                  ),
                }
              : assignment,
        );
        reduceAssignmentListUnread("client", newlyReadCount);
        refreshWriterUnreadQueries();
      } catch {
        toast.error("Could not update the Client Requirements unread status. Please try again.");
      }
    },
    [
      aid,
      markClientChatSeenFn,
      queryClient,
      reduceAssignmentListUnread,
      refreshWriterUnreadQueries,
      token,
    ],
  );

  async function updateWriterStatus(status: "in_progress" | "draft_ready") {
    setStatusUpdating(true);
    try {
      await changeAssignmentStatus({ data: { token, assignmentId: aid, status } });
      toast.success(
        status === "in_progress" ? "Assignment is now in progress" : "Submitted for checking",
      );
      await refetch();
    } catch (statusError) {
      toast.error(statusError instanceof Error ? statusError.message : "Unable to update status");
    } finally {
      setStatusUpdating(false);
    }
  }

  async function uploadSubmission(
    file: File,
    submissionType: "draft" | "revision" | "final",
    reportedWordCount: number,
    compliance: ResolvedComplianceAnswers,
    justification: string,
    marksFiles: (File | Blob)[],
  ) {
    setUploading(true);

    try {
      await uploadWriterFileDirect({
        endpoint: "/api/writer-upload",
        assignmentId: aid,
        writerToken: token,
        file,
        submissionType,
        reportedWordCount,
        promptChecked: compliance.promptChecked,
        aiContentRemoved: compliance.aiContentRemoved,
        propertiesRemoved: compliance.propertiesRemoved,
        figuresSourced: compliance.figuresSourced,
        justification,
        marksFiles,
      });

      toast.success("Assignment submitted successfully");

      await refetch();
    } catch (uploadError) {
      toast.error(
        uploadError instanceof Error ? uploadError.message : "Unable to upload assignment",
      );

      throw uploadError;
    } finally {
      setUploading(false);
    }
  }

  // async function openFile(fileId: string) {
  //   try {
  //     const result = await getFileUrl({ data: { token, assignmentId: aid, fileId } });
  //     window.open(result.url, "_blank", "noopener,noreferrer");
  //   } catch (fileError) {
  //     toast.error(fileError instanceof Error ? fileError.message : "Unable to open file");
  //   }
  // }

  function getFileExtension(fileName: string): string {
    return fileName.split(".").pop()?.toLowerCase() ?? "";
  }

  function supportsBrowserPreview(file: FileRow): boolean {
    const mimeType = file.mime_type ?? "";
    const extension = getFileExtension(file.file_name);

    return (
      mimeType === "application/pdf" ||
      mimeType.startsWith("image/") ||
      mimeType.startsWith("text/") ||
      ["pdf", "png", "jpg", "jpeg", "gif", "webp", "txt", "csv"].includes(extension)
    );
  }

  function supportsOfficePreview(file: FileRow): boolean {
    const extension = getFileExtension(file.file_name);

    return ["doc", "docx", "xls", "xlsx", "ppt", "pptx"].includes(extension);
  }

  async function previewFile(file: FileRow) {
    const browserPreview = supportsBrowserPreview(file);
    const officePreview = supportsOfficePreview(file);

    if (!browserPreview && !officePreview) {
      toast.error("Preview is not available for this file type. Please use the download button.");
      return;
    }

    // Open immediately so the browser does not block it as a popup.
    const previewWindow = window.open("about:blank", "_blank");

    if (!previewWindow) {
      toast.error("Please allow pop-ups to preview this document.");
      return;
    }

    // Prevent the newly opened page from accessing the Writer Portal window.
    previewWindow.opener = null;

    try {
      previewWindow.document.title = "Loading preview...";

      const result = await getFileUrl({
        data: {
          token,
          assignmentId: aid,
          fileId: file.id,
          inline: true,
        },
      });

      const previewUrl = browserPreview
        ? result.url
        : `https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(result.url)}`;

      previewWindow.location.replace(previewUrl);
    } catch (fileError) {
      previewWindow.close();

      toast.error(fileError instanceof Error ? fileError.message : "Unable to preview file");
    }
  }

  async function previewReadonlyChatAttachment(attachment: { id: string }) {
    const result = await getFileUrl({
      data: { token, assignmentId: aid, fileId: attachment.id, inline: true },
    });
    return result.url;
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

  async function downloadFilesAsZip(files: FileRow[]) {
    try {
      const [zipModule, signedFiles] = await Promise.all([
        import("jszip"),
        Promise.all(
          files.map(async (file) => ({
            file,
            signed: await getFileUrl({
              data: { token, assignmentId: aid, fileId: file.id },
            }),
          })),
        ),
      ]);
      const contents = await Promise.all(
        signedFiles.map(async ({ file, signed }) => {
          const response = await fetch(signed.url);
          if (!response.ok) throw new Error(`Unable to download ${file.file_name}`);
          return { file, content: await response.arrayBuffer() };
        }),
      );

      const zip = new zipModule.default();
      const usedNames = new Set<string>();
      for (const { file, content } of contents) {
        zip.file(uniqueZipEntryName(file.file_name, usedNames), content);
      }

      const archive = await zip.generateAsync({ type: "blob", compression: "STORE" });
      const archiveUrl = URL.createObjectURL(archive);
      const anchor = document.createElement("a");
      const assignmentName =
        safeDownloadName(data?.assignment.title ?? "assignment") || "assignment";
      anchor.href = archiveUrl;
      anchor.download = `${assignmentName}-documents.zip`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(archiveUrl), 1_000);
      toast.success(`${files.length} files downloaded as one ZIP`);
      return true;
    } catch (fileError) {
      toast.error(fileError instanceof Error ? fileError.message : "Unable to create ZIP download");
      return false;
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

  const adminChatUnreadCount = privateMessages.filter(
    (m) => m.sender_type === "staff" && !m.read_at && !m.deleted_at,
  ).length;
  const clientRequirementsUnreadCount = data.messages.filter(
    (m) => !m.writer_seen_at && !m.deleted_at,
  ).length;

  return (
    <div className="min-h-screen bg-background pb-12">
      <header className="relative border-b border-border bg-background/80 backdrop-blur">
        <Button
          asChild
          variant="outline"
          size="sm"
          className="absolute left-4 top-4 hidden xl:inline-flex"
        >
          <Link to="/writer/$token" params={{ token }}>
            <LayoutDashboard className="size-4" />
            Dashboard
          </Link>
        </Button>
        <div className="mx-auto max-w-4xl px-4 py-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <Button asChild variant="outline" size="sm" className="xl:hidden">
                <Link to="/writer/$token" params={{ token }}>
                  <LayoutDashboard className="size-4" />
                  Dashboard
                </Link>
              </Button>
              <Link
                to="/writer/$token/assignments"
                params={{ token }}
                className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
              >
                <ArrowLeft className="size-4" /> Back to assignments
              </Link>
            </div>
            <div className="flex items-center gap-2">
              <PortalMessageInboxMenu role="writer" token={token} />
              <ThemeMenu role="writer" token={token} />
            </div>
          </div>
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
              {(data.assignment.status === "pending" || data.assignment.status === "revision") && (
                <Button
                  size="sm"
                  className="rounded-full"
                  disabled={statusUpdating}
                  onClick={() => updateWriterStatus("in_progress")}
                >
                  {statusUpdating && <Loader2 className="size-3.5 animate-spin" />}
                  Start work
                </Button>
              )}
              {data.assignment.status === "in_progress" && (
                <Button
                  size="sm"
                  className="rounded-full"
                  disabled={statusUpdating}
                  onClick={() => updateWriterStatus("draft_ready")}
                >
                  {statusUpdating && <Loader2 className="size-3.5 animate-spin" />}
                  Submit for checking
                </Button>
              )}
            </div>
          </div>
          <div className="mt-3 flex items-center gap-2 text-xs text-muted-foreground">
            <Calendar className="size-3.5" /> Due {formatDate(data.assignment.deadline)}
          </div>
          {data.assignment.word_count != null && (
            <div className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
              <WholeWord className="size-3.5" />
              Target {data.assignment.word_count.toLocaleString()} words
              <span className="capitalize">· {data.assignment.assessment_type}</span>
            </div>
          )}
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

        <Tabs
          value={activeTab}
          onValueChange={(tab) =>
            void navigate({
              search: { tab: writerAssignmentTabSchema.parse(tab) },
              replace: true,
            })
          }
        >
          <TabsList className="grid h-auto w-full grid-cols-2 rounded-2xl bg-muted p-1 sm:grid-cols-4">
            <TabsTrigger value="chat" className="relative rounded-full">
              Client Requirements
              <ChatUnreadBadge count={clientRequirementsUnreadCount} />
            </TabsTrigger>
            <TabsTrigger value="admin-chat" className="relative rounded-full">
              Admin Chat
              <ChatUnreadBadge count={adminChatUnreadCount} />
            </TabsTrigger>
            <TabsTrigger value="documents" className="rounded-full">
              Documents
            </TabsTrigger>
            <TabsTrigger value="submissions" className="rounded-full">
              Submit Work
            </TabsTrigger>
          </TabsList>

          <TabsContent value="chat" className="mt-5">
            <WriterReadonlyChat
              messages={data.messages}
              onPreview={previewReadonlyChatAttachment}
              onDownload={downloadFile}
              onMessagesSeen={markClientChatSeen}
            />
          </TabsContent>

          <TabsContent value="admin-chat" className="mt-5">
            <ChatPanel
              me={{ type: "writer", name: data.writer.name }}
              conversationActivity={{
                role: "writer",
                token,
                assignmentId: aid,
                conversation: "writer",
              }}
              send={sendWriterMessage}
              deleteMessage={deleteWriterMessage}
              restoreMessage={restoreWriterMessage}
              editMessage={editWriterMessage}
              initialMessages={privateMessages}
              refetch={refetchPrivateMessages}
              uploadAttachment={uploadChatAttachment}
              onPreviewAttachment={previewChatAttachment}
              onDownloadAttachment={(attachment) =>
                downloadFile(attachment.id, attachment.file_name)
              }
              onMessagesRead={markPrivateChatRead}
              beforeSend={beforeChatSend}
            />
          </TabsContent>

          <TabsContent value="documents" className="mt-5">
            <WriterDocuments
              files={data.files}
              submissions={data.submissions ?? []}
              onPreview={previewFile}
              onDownload={downloadFile}
              onDownloadSelected={downloadFilesAsZip}
            />
          </TabsContent>

          <TabsContent value="submissions" className="mt-5">
            <WriterSubmissions
              /*
               * Show the writer's own submitted work: the submitted documents plus the
               * marks screenshots attached to them. Files with neither marker are plain
               * Admin Chat attachments and belong in that tab, not here.
               *
               * Previously this excluded anything attached to a private message, but a
               * submission auto-posts a chat message carrying the document, so every real
               * submission was filtered out and only the screenshots survived.
               */
              submissions={(data.submissions ?? []).filter(
                (file) => file.submission_type != null || file.related_submission_id != null,
              )}
              uploading={uploading}
              onUpload={uploadSubmission}
              onPreview={previewFile}
              onDownload={downloadFile}
            />
          </TabsContent>
        </Tabs>
      </main>

      <ChatComplianceDialog
        open={chatComplianceOpen}
        fileCount={chatCompliancePendingCount}
        onConfirm={confirmChatCompliance}
        onCancel={cancelChatCompliance}
      />
    </div>
  );
}
