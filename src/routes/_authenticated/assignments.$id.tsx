import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  getAssignmentDetail,
  getMessages,
  getAssignmentFiles,
  getTimeline,
  updateAssignmentStatus,
  sendStaffMessage,
  deleteStaffMessage,
  editStaffMessage,
  deleteAssignment as deleteAssignmentFn,
  updateAssignmentNotes,
  updateMessageWriterVisibility,
  deleteAssignmentFile,
  getStaffFileDownloadUrl,
  getStaffFileInlineUrls,
  getAssignmentPayments,
  recordPayment,
  updatePayment,
  deletePayment,
  updateAssignmentDeadline,
  updateAssignmentPrice,
  updateAssignmentTitle,
  updateClientChatWriterVisibility,
  markClientChatMessagesRead,
  type PaymentRow,
} from "@/lib/assignments.functions";
import { WriterChatReassignControl } from "@/components/writers/writer-chat-reassign-control";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { StatusBadge, PriorityBadge } from "@/components/status-badge";
import {
  ChatPanel,
  type ChatAttachment,
  type ChatAttachmentSelection,
  type ChatMessage,
} from "@/components/chat-panel";
import { FilesPanel, type FileItem } from "@/components/files-panel";
import { ChatUnreadBadge } from "@/components/chat-unread-badge";
import { ClientFileSharePicker } from "@/components/files/client-file-share-picker";
import { TimelinePanel } from "@/components/timeline-panel";
import { WriterAccessPanel } from "@/components/writers/writer-access-panel";
import { ArrowLeft, Trash2, Loader2, Lock, CalendarClock, Save, Pencil } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";
import {
  formatDate,
  formatDateTime,
  formatPrice,
  minimumFutureDateTimeLocal,
  toDateTimeLocalValue,
  ASSIGNMENT_STATUSES,
  STATUS_LABEL,
  CURRENCIES,
  DEFAULT_CURRENCY,
  type CurrencyCode,
} from "@/lib/format";
import { previewType } from "@/lib/preview-type";
import { uploadStaffFile } from "@/lib/staff";
import { invalidateAssignmentDashboards } from "@/lib/dashboard-invalidation";
import {
  getStaffWriterConversation,
  sendStaffWriterMessage,
  deleteStaffWriterMessage,
  editStaffWriterMessage,
  markWriterChatMessagesRead,
  type WriterConversationMessage,
} from "@/lib/writer-chat.functions";
import { verifySubmissionWordCount } from "@/lib/word-count.functions";
import { z } from "zod";

const assignmentTabSchema = z.enum([
  "overview",
  "chat",
  "writer-chat",
  "files",
  "payments",
  "timeline",
  "notes",
]);
type AssignmentTab = z.infer<typeof assignmentTabSchema>;

export const Route = createFileRoute("/_authenticated/assignments/$id")({
  validateSearch: z.object({ tab: assignmentTabSchema.optional().catch(undefined) }),
  head: () => ({ meta: [{ title: "Assignment — Assignment CRM" }] }),
  component: AssignmentDetailPage,
});

function AssignmentDetailPage() {
  const { id } = Route.useParams();
  const { tab: requestedTab } = Route.useSearch();
  const activeTab = requestedTab ?? "overview";
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { user } = Route.useRouteContext();
  const staffName = user?.name ?? "Staff";

  const getDetail = useServerFn(getAssignmentDetail);
  const getMessagesFn = useServerFn(getMessages);
  const getFiles = useServerFn(getAssignmentFiles);
  const getTimelineFn = useServerFn(getTimeline);
  const doUpdateStatus = useServerFn(updateAssignmentStatus);
  const doUpdateAssignmentTitle = useServerFn(updateAssignmentTitle);
  const doSendMessage = useServerFn(sendStaffMessage);
  const doDeleteStaffMessage = useServerFn(deleteStaffMessage);
  const doEditStaffMessage = useServerFn(editStaffMessage);
  const doDeleteAssignment = useServerFn(deleteAssignmentFn);
  const doUpdateNotes = useServerFn(updateAssignmentNotes);
  const doUpdateChatVisibility = useServerFn(updateClientChatWriterVisibility);
  const doDeleteFile = useServerFn(deleteAssignmentFile);
  const doGetDownloadUrl = useServerFn(getStaffFileDownloadUrl);
  const doGetInlineUrls = useServerFn(getStaffFileInlineUrls);
  const doVerifySubmission = useServerFn(verifySubmissionWordCount);
  const getWriterConversation = useServerFn(getStaffWriterConversation);
  const doSendWriterMessage = useServerFn(sendStaffWriterMessage);
  const doDeleteStaffWriterMessage = useServerFn(deleteStaffWriterMessage);
  const doEditStaffWriterMessage = useServerFn(editStaffWriterMessage);
  const doMarkClientChatRead = useServerFn(markClientChatMessagesRead);
  const doMarkWriterChatRead = useServerFn(markWriterChatMessagesRead);
  const [isClientFilePickerOpen, setIsClientFilePickerOpen] = useState(false);
  const [clientAttachments, setClientAttachments] = useState<ChatAttachmentSelection[]>([]);
  const [isTitleEditOpen, setIsTitleEditOpen] = useState(false);
  const [titleDraft, setTitleDraft] = useState("");
  const [titleUpdating, setTitleUpdating] = useState(false);

  const { data: a, refetch: refetchA } = useQuery({
    queryKey: ["assignment", id],
    queryFn: () => getDetail({ data: { id } }),
  });

  const { data: messages = [], refetch: refetchMessages } = useQuery({
    queryKey: ["assignment-messages", id],
    queryFn: (): Promise<ChatMessage[]> =>
      getMessagesFn({ data: { assignmentId: id } }) as Promise<ChatMessage[]>,
    refetchInterval: 4000,
  });

  const { data: writerMessages = [], refetch: refetchWriterMessages } = useQuery({
    queryKey: ["assignment-writer-messages", id],
    queryFn: (): Promise<WriterConversationMessage[]> =>
      getWriterConversation({ data: { assignmentId: id } }) as Promise<WriterConversationMessage[]>,
    refetchInterval: 4000,
  });
  const writerChatAttachmentIds = writerMessages.flatMap((message) =>
    (message.attachments ?? (message.attachment ? [message.attachment] : [])).map((a) => a.id),
  );

  /*
   * Signed URLs for image attachments in the writer chat, so submission screenshots
   * render as thumbnails. Kept in its own query because the conversation refetches
   * every 4s while these URLs stay valid for 600s — re-signing on every poll would
   * be wasteful and would make the images flicker.
   */
  const writerChatImageIds = writerMessages
    .flatMap((message) => message.attachments ?? (message.attachment ? [message.attachment] : []))
    .filter((a) => previewType(a.file_name, a.mime_type) === "image")
    .map((a) => a.id)
    .sort();
  const { data: writerChatImageUrls = {} } = useQuery({
    queryKey: ["writer-chat-image-urls", id, writerChatImageIds.join(",")],
    queryFn: async () => {
      const result = await doGetInlineUrls({ data: { fileIds: writerChatImageIds } });
      return result.urls;
    },
    enabled: writerChatImageIds.length > 0,
    staleTime: 8 * 60 * 1000,
  });
  const clientChatUnreadCount = messages.filter(
    (m) => m.sender_type === "client" && !m.read_at && !m.deleted_at,
  ).length;
  const writerChatUnreadCount = writerMessages.filter(
    (m) => m.sender_type === "writer" && !m.read_at && !m.deleted_at,
  ).length;

  const { data: files = [], refetch: refetchFiles } = useQuery({
    queryKey: ["assignment-files", id],
    queryFn: (): Promise<FileItem[]> =>
      getFiles({ data: { assignmentId: id } }) as Promise<FileItem[]>,
  });

  const { data: timeline = [] } = useQuery({
    queryKey: ["assignment-timeline", id],
    queryFn: () => getTimelineFn({ data: { assignmentId: id } }),
  });

  const getPayments = useServerFn(getAssignmentPayments);
  const doRecordPayment = useServerFn(recordPayment);
  const doUpdatePayment = useServerFn(updatePayment);
  const doDeletePayment = useServerFn(deletePayment);
  const doUpdatePrice = useServerFn(updateAssignmentPrice);

  const { data: payments = [], refetch: refetchPayments } = useQuery({
    queryKey: ["assignment-payments", id],
    queryFn: () => getPayments({ data: { assignmentId: id } }),
  });

  const doUpdateMessageWriterVisibility = useServerFn(updateMessageWriterVisibility);

  async function updateStatus(newStatus: string) {
    if (!a) return;
    try {
      await doUpdateStatus({ data: { id, status: newStatus } });
      toast.success("Status updated");
      qc.invalidateQueries({ queryKey: ["assignment", id] });
      qc.invalidateQueries({ queryKey: ["assignment-timeline", id] });
      qc.invalidateQueries({ queryKey: ["client-assignments"] });
      await invalidateAssignmentDashboards(qc);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed");
    }
  }

  async function saveAssignmentTitle(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const title = titleDraft.trim();

    if (!title) {
      toast.error("Enter an assignment name");
      return;
    }

    setTitleUpdating(true);
    try {
      await doUpdateAssignmentTitle({ data: { id, title } });
      toast.success("Assignment name updated");
      setIsTitleEditOpen(false);
      await Promise.all([
        refetchA(),
        qc.invalidateQueries({ queryKey: ["assignment-timeline", id] }),
        qc.invalidateQueries({ queryKey: ["client-assignments"] }),
        invalidateAssignmentDashboards(qc),
      ]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update assignment name");
    } finally {
      setTitleUpdating(false);
    }
  }

  async function sendMessage(body: string, fileIds?: string[], replyToMessageId?: string | null) {
    await doSendMessage({
      data: {
        assignmentId: id,
        body,
        fileIds: fileIds ?? [],
        replyToMessageId: replyToMessageId ?? null,
      },
    });
    await Promise.all([
      refetchFiles(),
      qc.invalidateQueries({ queryKey: ["assignment-timeline", id] }),
    ]);
  }

  async function deleteClientChatMessage(messageId: string) {
    await doDeleteStaffMessage({ data: { assignmentId: id, messageId } });
    await Promise.all([
      refetchMessages(),
      qc.invalidateQueries({ queryKey: ["assignment-timeline", id] }),
      qc.invalidateQueries({ queryKey: ["staff-message-inbox"] }),
    ]);
  }

  async function editClientChatMessage(messageId: string, body: string) {
    await doEditStaffMessage({ data: { assignmentId: id, messageId, body } });
    await Promise.all([
      refetchMessages(),
      qc.invalidateQueries({ queryKey: ["assignment-timeline", id] }),
      qc.invalidateQueries({ queryKey: ["staff-message-inbox"] }),
    ]);
  }

  async function shareFileWithClient(file: FileItem, note: string) {
    await sendMessage(note, [file.id]);
    await refetchMessages();
  }

  async function uploadClientChatAttachment(file: File): Promise<ChatAttachment> {
    const uploaded = (await uploadStaffFile(id, file, "internal", "chat")) as {
      id: string;
      fileName: string;
      fileSize: number;
      mimeType: string | null;
    };
    await refetchFiles();
    return {
      id: uploaded.id,
      file_name: uploaded.fileName,
      file_size: uploaded.fileSize,
      mime_type: uploaded.mimeType,
    };
  }

  async function previewClientChatAttachment(attachment: ChatAttachment) {
    const { url } = await doGetDownloadUrl({ data: { fileId: attachment.id, inline: true } });
    return url;
  }

  async function downloadClientChatAttachment(attachment: ChatAttachment) {
    const { url } = await doGetDownloadUrl({ data: { fileId: attachment.id } });
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = attachment.file_name;
    anchor.target = "_blank";
    anchor.rel = "noopener noreferrer";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  }

  async function markClientChatRead(messageIds: string[]) {
    await doMarkClientChatRead({ data: { assignmentId: id, messageIds } });
    await qc.invalidateQueries({ queryKey: ["staff-message-inbox"] });
  }

  async function sendWriterMessage(
    body: string,
    fileIds?: string[],
    replyToMessageId?: string | null,
  ) {
    await doSendWriterMessage({
      data: {
        assignmentId: id,
        body,
        fileIds: fileIds ?? [],
        replyToMessageId: replyToMessageId ?? null,
      },
    });
    qc.invalidateQueries({ queryKey: ["assignment-timeline", id] });
  }

  async function deleteWriterChatMessage(messageId: string) {
    await doDeleteStaffWriterMessage({ data: { assignmentId: id, messageId } });
    await Promise.all([
      refetchWriterMessages(),
      qc.invalidateQueries({ queryKey: ["assignment-timeline", id] }),
      qc.invalidateQueries({ queryKey: ["staff-message-inbox"] }),
    ]);
  }

  async function editWriterChatMessage(messageId: string, body: string) {
    await doEditStaffWriterMessage({ data: { assignmentId: id, messageId, body } });
    await Promise.all([
      refetchWriterMessages(),
      qc.invalidateQueries({ queryKey: ["assignment-timeline", id] }),
      qc.invalidateQueries({ queryKey: ["staff-message-inbox"] }),
    ]);
  }

  async function uploadWriterChatAttachment(file: File) {
    const uploaded = (await uploadStaffFile(id, file, "internal", "chat")) as {
      id: string;
      fileName: string;
      fileSize: number;
      mimeType: string | null;
    };
    await refetchFiles();
    return {
      id: uploaded.id,
      file_name: uploaded.fileName,
      file_size: uploaded.fileSize,
      mime_type: uploaded.mimeType,
    };
  }

  async function previewWriterChatAttachment(attachment: ChatAttachment) {
    const { url } = await doGetDownloadUrl({ data: { fileId: attachment.id, inline: true } });
    return url;
  }

  async function downloadWriterChatAttachment(attachment: ChatAttachment) {
    const { url } = await doGetDownloadUrl({ data: { fileId: attachment.id } });
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = attachment.file_name;
    anchor.target = "_blank";
    anchor.rel = "noopener noreferrer";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  }

  async function markWriterChatRead(messageIds: string[]) {
    await doMarkWriterChatRead({ data: { assignmentId: id, messageIds } });
    await qc.invalidateQueries({ queryKey: ["staff-message-inbox"] });
  }

  async function setMessageWriterVisibility(messageId: string, visibleToWriter: boolean) {
    await doUpdateMessageWriterVisibility({
      data: {
        assignmentId: id,
        messageId,
        visibleToWriter,
      },
    });

    await refetchMessages();

    qc.invalidateQueries({
      queryKey: ["assignment-timeline", id],
    });
  }

  async function deleteAssignment() {
    if (!confirm("Delete this assignment permanently?")) return;
    try {
      await doDeleteAssignment({ data: { id } });
      toast.success("Deleted");
      qc.invalidateQueries({ queryKey: ["client-assignments"] });
      await invalidateAssignmentDashboards(qc);
      navigate({ to: "/clients" });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed");
    }
  }

  async function saveNotes(notes: string) {
    try {
      await doUpdateNotes({ data: { id, internalNotes: notes } });
      toast.success("Notes saved");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed");
    }
    refetchA();
  }

  async function toggleClientChatVisibility(visible: boolean) {
    try {
      await doUpdateChatVisibility({ data: { id, visible } });
      toast.success(
        visible ? "Chat is now visible to the writer" : "Chat is now hidden from the writer",
      );
      refetchA();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed");
    }
  }

  async function deleteFile(f: FileItem) {
    await doDeleteFile({ data: { fileId: f.id } });
    refetchFiles();
  }

  async function verifyWriterSubmission(file: FileItem) {
    const entered = window.prompt(
      `Verify the words in ${file.file_name}.${file.submission_type === "final" ? " This final file will become the official completed count for this assignment." : " Drafts and revisions are recorded but do not count as officially completed words."}`,
      String(file.verified_word_count ?? file.reported_word_count ?? ""),
    );
    if (entered == null) return;
    const verifiedWordCount = Number(entered);
    if (!Number.isInteger(verifiedWordCount) || verifiedWordCount <= 0) {
      toast.error("Enter a valid completed word count");
      return;
    }
    try {
      await doVerifySubmission({ data: { fileId: file.id, verifiedWordCount } });
      toast.success(
        file.submission_type === "final"
          ? "Final word count verified and added to completed words"
          : "Submission word count verified",
      );
      await Promise.all([
        refetchFiles(),
        qc.invalidateQueries({ queryKey: ["word-count-report"] }),
        qc.invalidateQueries({ queryKey: ["assignment-timeline", id] }),
      ]);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to verify word count");
    }
  }

  async function addPayment(amount: number, note: string) {
    await doRecordPayment({ data: { assignmentId: id, amount, note: note.trim() || null } });
    toast.success("Payment recorded");
    refetchPayments();
    qc.invalidateQueries({ queryKey: ["assignment-timeline", id] });
    await invalidateAssignmentDashboards(qc);
  }

  async function removePayment(paymentId: string) {
    if (!confirm("Delete this payment record?")) return;
    await doDeletePayment({ data: { id: paymentId } });
    refetchPayments();
    await invalidateAssignmentDashboards(qc);
  }

  async function editPayment(paymentId: string, amount: number, note: string) {
    await doUpdatePayment({ data: { id: paymentId, amount, note: note.trim() || null } });
    toast.success("Payment updated");
    refetchPayments();
    qc.invalidateQueries({ queryKey: ["assignment-timeline", id] });
    await invalidateAssignmentDashboards(qc);
  }

  async function editTotalPrice(price: number, currency: CurrencyCode) {
    await doUpdatePrice({ data: { id, price, currency } });
    toast.success("Total price updated");
    await refetchA();
    qc.invalidateQueries({ queryKey: ["assignment-timeline", id] });
    await invalidateAssignmentDashboards(qc);
  }

  if (!a)
    return (
      <div className="grid h-40 place-items-center">
        <Loader2 className="size-5 animate-spin text-muted-foreground" />
      </div>
    );

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const client = a.clients as any;

  return (
    <div className="space-y-6">
      <Link
        to="/clients/$id"
        params={{ id: client?.id ?? "" }}
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" /> Back to {client?.name}
      </Link>

      <div className="card-soft p-5 md:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">{a.title}</h1>
            <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
              <StatusBadge status={a.status} />
              <PriorityBadge priority={a.priority} />
              <span className="text-muted-foreground">Due {formatDate(a.deadline)}</span>
              <span className="text-muted-foreground">{formatPrice(a.price, a.currency)}</span>
            </div>
            <div className="mt-2 text-sm text-muted-foreground">
              Client:{" "}
              <Link
                to="/clients/$id"
                params={{ id: client?.id ?? "" }}
                className="text-foreground hover:underline"
              >
                {client?.name}
              </Link>
              {a.assigned_staff && a.assigned_writer_id && (
                <>
                  {" "}
                  · Staff:{" "}
                  <Link
                    to="/writers/$id"
                    params={{ id: a.assigned_writer_id }}
                    className="text-foreground hover:underline"
                  >
                    {a.assigned_staff}
                  </Link>
                </>
              )}
            </div>
          </div>
          <div className="grid w-full grid-cols-[1fr_1fr_auto] items-center gap-2 sm:flex sm:w-auto">
            <Button
              variant="outline"
              className="w-full rounded-full sm:w-auto"
              onClick={() => {
                setTitleDraft(a.title);
                setIsTitleEditOpen(true);
              }}
            >
              <Pencil className="mr-1.5 size-4" />
              Edit assignment
            </Button>
            <Select value={a.status} onValueChange={updateStatus}>
              <SelectTrigger className="h-10 w-full rounded-full sm:w-[160px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ASSIGNMENT_STATUSES.map((s) => (
                  <SelectItem key={s} value={s}>
                    {STATUS_LABEL[s]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button variant="ghost" size="icon" onClick={deleteAssignment}>
              <Trash2 className="size-4 text-destructive" />
            </Button>
          </div>
        </div>
      </div>

      <Tabs
        value={activeTab}
        onValueChange={(value) =>
          void navigate({
            to: "/assignments/$id",
            params: { id },
            search: { tab: value as AssignmentTab },
            replace: true,
          })
        }
      >
        <TabsList className="w-full max-w-full justify-start overflow-x-auto rounded-full bg-muted p-1 [scrollbar-width:none] md:w-auto">
          <TabsTrigger value="overview" className="rounded-full">
            Overview
          </TabsTrigger>
          <TabsTrigger value="chat" className="relative rounded-full">
            Client Chat
            <ChatUnreadBadge count={clientChatUnreadCount} />
          </TabsTrigger>
          <TabsTrigger value="writer-chat" className="relative rounded-full">
            Writer Chat
            <ChatUnreadBadge count={writerChatUnreadCount} />
          </TabsTrigger>
          <TabsTrigger value="files" className="rounded-full">
            Files
          </TabsTrigger>
          <TabsTrigger value="payments" className="rounded-full">
            Payments
          </TabsTrigger>
          <TabsTrigger value="timeline" className="rounded-full">
            Timeline
          </TabsTrigger>
          <TabsTrigger value="notes" className="rounded-full">
            <Lock className="mr-1 size-3" />
            Notes
          </TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="mt-5 space-y-3">
          <DeadlineEditor assignmentId={id} deadline={a.deadline} />
          <div className="card-soft p-5">
            <div className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Description
            </div>
            <div className="whitespace-pre-wrap text-sm">
              {a.description || <span className="text-muted-foreground">No description.</span>}
            </div>
          </div>
          <WriterAccessPanel assignmentId={id} />
        </TabsContent>

        <TabsContent value="chat" className="mt-5">
          <div className="mb-3 flex items-center justify-end gap-2 text-sm">
            <label htmlFor="client-chat-visible-to-writer" className="text-muted-foreground">
              Show chat to writer
            </label>
            <Switch
              id="client-chat-visible-to-writer"
              checked={a?.client_chat_visible_to_writer ?? true}
              onCheckedChange={toggleClientChatVisibility}
            />
          </div>
          <ChatPanel
            me={{ type: "staff", name: staffName }}
            send={sendMessage}
            deleteMessage={deleteClientChatMessage}
            editMessage={editClientChatMessage}
            initialMessages={messages}
            refetch={refetchMessages}
            uploadAttachment={uploadClientChatAttachment}
            onPreviewAttachment={previewClientChatAttachment}
            onDownloadAttachment={downloadClientChatAttachment}
            attachmentSelections={clientAttachments}
            onAttachmentSelectionsChange={setClientAttachments}
            onRequestAttachment={() => setIsClientFilePickerOpen(true)}
            onSetWriterVisibility={setMessageWriterVisibility}
            onMessagesRead={markClientChatRead}
          />
          <ClientFileSharePicker
            open={isClientFilePickerOpen}
            onOpenChange={setIsClientFilePickerOpen}
            files={files.filter(
              (file) =>
                file.uploader_type !== "writer" ||
                file.submission_type != null ||
                !writerChatAttachmentIds.includes(file.id),
            )}
            onSelect={(selection) => setClientAttachments((prev) => [...prev, selection])}
            onPreview={async (file) => {
              const { url } = await doGetDownloadUrl({ data: { fileId: file.id, inline: true } });
              window.open(url, "_blank", "noopener,noreferrer");
            }}
          />
        </TabsContent>

        <TabsContent value="writer-chat" className="mt-5">
          {a.assigned_writer_id ? (
            <div className="space-y-3">
              <WriterChatReassignControl assignmentId={id} />

              <ChatPanel
                me={{
                  type: "staff",
                  name: staffName,
                }}
                send={sendWriterMessage}
                deleteMessage={deleteWriterChatMessage}
                editMessage={editWriterChatMessage}
                initialMessages={writerMessages}
                refetch={refetchWriterMessages}
                uploadAttachment={uploadWriterChatAttachment}
                onPreviewAttachment={previewWriterChatAttachment}
                onDownloadAttachment={downloadWriterChatAttachment}
                onMessagesRead={markWriterChatRead}
                showImageThumbnails
                attachmentImageUrls={writerChatImageUrls}
              />
            </div>
          ) : (
            <div className="card-soft grid min-h-56 place-items-center p-8 text-center">
              <div>
                <h2 className="font-semibold">No writer assigned</h2>

                <p className="mt-1 text-sm text-muted-foreground">
                  Assign a writer from Overview before starting a private conversation.
                </p>
              </div>
            </div>
          )}
        </TabsContent>

        <TabsContent value="files" className="mt-5">
          <FilesPanel
            files={files}
            canUpload
            groupedByUploader
            uploadLabel="Upload an admin file"
            writerChatAttachmentIds={writerChatAttachmentIds}
            onUpload={async (file) => {
              await uploadStaffFile(id, file);
              refetchFiles();
            }}
            onPreview={async (f) =>
              (await doGetDownloadUrl({ data: { fileId: f.id, inline: true } })).url
            }
            onDownload={async (f) => (await doGetDownloadUrl({ data: { fileId: f.id } })).url}
            onDelete={deleteFile}
            onVerifyWriterSubmission={verifyWriterSubmission}
            onShareWithClient={shareFileWithClient}
          />
        </TabsContent>

        <TabsContent value="payments" className="mt-5">
          <PaymentsPanel
            price={a.price}
            currency={a.currency}
            payments={payments}
            onAdd={addPayment}
            onEdit={editPayment}
            onDelete={removePayment}
            onEditPrice={editTotalPrice}
          />
        </TabsContent>

        <TabsContent value="timeline" className="mt-5">
          <TimelinePanel events={timeline} />
        </TabsContent>

        <TabsContent value="notes" className="mt-5">
          <InternalNotes initial={a.internal_notes ?? ""} onSave={saveNotes} />
        </TabsContent>
      </Tabs>

      <Dialog
        open={isTitleEditOpen}
        onOpenChange={(open) => {
          if (titleUpdating) return;
          setIsTitleEditOpen(open);
          if (open) setTitleDraft(a.title);
        }}
      >
        <DialogContent className="rounded-2xl sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Edit assignment</DialogTitle>
          </DialogHeader>
          <form onSubmit={saveAssignmentTitle} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="assignment-title">Assignment name</Label>
              <Input
                id="assignment-title"
                value={titleDraft}
                onChange={(event) => setTitleDraft(event.target.value)}
                maxLength={200}
                required
                disabled={titleUpdating}
                autoFocus
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsTitleEditOpen(false)}
                disabled={titleUpdating}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={titleUpdating || !titleDraft.trim() || titleDraft.trim() === a.title}
              >
                {titleUpdating ? (
                  <Loader2 className="mr-1.5 size-4 animate-spin" />
                ) : (
                  <Save className="mr-1.5 size-4" />
                )}
                Save changes
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function DeadlineEditor({
  assignmentId,
  deadline,
}: {
  assignmentId: string;
  deadline: string | null;
}) {
  const queryClient = useQueryClient();
  const updateDeadline = useServerFn(updateAssignmentDeadline);
  const [value, setValue] = useState("");
  const [minimumDeadline, setMinimumDeadline] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setValue(toDateTimeLocalValue(deadline));
  }, [deadline]);

  useEffect(() => {
    setMinimumDeadline(minimumFutureDateTimeLocal());
  }, []);

  async function saveDeadline() {
    if (!value) {
      toast.error("Select a due date");
      return;
    }

    const selectedDate = new Date(value);
    if (Number.isNaN(selectedDate.getTime()) || selectedDate.getTime() <= Date.now()) {
      toast.error("Due date must be in the future");
      return;
    }

    setSaving(true);
    try {
      const result = await updateDeadline({
        data: {
          id: assignmentId,
          deadline: selectedDate.toISOString(),
        },
      });
      setValue(toDateTimeLocalValue(result.deadline));
      toast.success("Due date updated");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["assignment", assignmentId] }),
        queryClient.invalidateQueries({ queryKey: ["assignment-timeline", assignmentId] }),
      ]);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to update due date");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="card-soft p-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="w-full max-w-md space-y-2">
          <Label htmlFor="assignment-deadline" className="flex items-center gap-2">
            <CalendarClock className="size-4 text-muted-foreground" />
            Due date and time
          </Label>
          <Input
            id="assignment-deadline"
            type="datetime-local"
            min={minimumDeadline || undefined}
            value={value}
            onFocus={() => setMinimumDeadline(minimumFutureDateTimeLocal())}
            onChange={(event) => setValue(event.target.value)}
            className="h-11 rounded-xl"
          />
          <p className="text-xs text-muted-foreground">
            Select a future date. Past dates are not allowed.
          </p>
        </div>
        <Button
          type="button"
          onClick={saveDeadline}
          disabled={saving || !value}
          className="rounded-full"
        >
          {saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
          Save due date
        </Button>
      </div>
    </div>
  );
}

function InternalNotes({
  initial,
  onSave,
}: {
  initial: string;
  onSave: (v: string) => Promise<void>;
}) {
  const [v, setV] = useState(initial);
  const [saving, setSaving] = useState(false);
  return (
    <div className="card-soft space-y-3 p-5">
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Lock className="size-4" /> Only staff can see these notes.
      </div>
      <Textarea
        rows={8}
        value={v}
        onChange={(e) => setV(e.target.value)}
        className="rounded-xl"
        placeholder="Write anything the client shouldn't see..."
      />
      <Button
        onClick={async () => {
          setSaving(true);
          await onSave(v);
          setSaving(false);
        }}
        disabled={saving}
        className="rounded-full"
      >
        {saving && <Loader2 className="mr-2 size-4 animate-spin" />} Save notes
      </Button>
    </div>
  );
}

function PaymentsPanel({
  price,
  currency,
  payments,
  onAdd,
  onEdit,
  onDelete,
  onEditPrice,
}: {
  price: number | null;
  currency: CurrencyCode;
  payments: PaymentRow[];
  onAdd: (amount: number, note: string) => Promise<void>;
  onEdit: (paymentId: string, amount: number, note: string) => Promise<void>;
  onDelete: (paymentId: string) => Promise<void>;
  onEditPrice: (price: number, currency: CurrencyCode) => Promise<void>;
}) {
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [editingPayment, setEditingPayment] = useState<PaymentRow | null>(null);
  const [editingPrice, setEditingPrice] = useState(false);
  const [priceInput, setPriceInput] = useState("");
  const [priceCurrency, setPriceCurrency] = useState<CurrencyCode>(currency);
  const [savingPrice, setSavingPrice] = useState(false);

  const paidTotal = payments.reduce((sum, p) => sum + Number(p.amount), 0);
  const remainingDue = price != null ? Math.max(price - paidTotal, 0) : null;

  async function submit() {
    const parsed = parseFloat(amount);
    if (!parsed || parsed <= 0) {
      toast.error("Enter a valid amount");
      return;
    }
    setSaving(true);
    try {
      await onAdd(parsed, note);
      setAmount("");
      setNote("");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to record payment");
    } finally {
      setSaving(false);
    }
  }

  async function savePrice() {
    const parsed = parseFloat(priceInput);
    if (!parsed || parsed <= 0) {
      toast.error("Enter a valid price");
      return;
    }
    setSavingPrice(true);
    try {
      await onEditPrice(parsed, priceCurrency);
      setEditingPrice(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update price");
    } finally {
      setSavingPrice(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="card-soft grid grid-cols-3 divide-x divide-border p-5 text-center">
        <div>
          <div className="flex items-center justify-center gap-1 text-xs text-muted-foreground">
            Total price
            <button
              type="button"
              onClick={() => {
                setPriceInput(price != null ? String(price) : "");
                setPriceCurrency(currency);
                setEditingPrice(true);
              }}
              className="text-muted-foreground hover:text-foreground"
            >
              <Pencil className="size-3" />
              <span className="sr-only">Edit total price</span>
            </button>
          </div>
          <div className="mt-1 text-lg font-semibold">{formatPrice(price, currency)}</div>
        </div>
        <div>
          <div className="text-xs text-muted-foreground">Paid</div>
          <div className="mt-1 text-lg font-semibold text-success">
            {formatPrice(paidTotal, currency)}
          </div>
        </div>
        <div>
          <div className="text-xs text-muted-foreground">Remaining due</div>
          <div className="mt-1 text-lg font-semibold text-warning-foreground">
            {remainingDue != null ? formatPrice(remainingDue, currency) : "—"}
          </div>
        </div>
      </div>

      <div className="card-soft space-y-3 p-5">
        <div className="text-sm font-medium">Record a payment</div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Input
            type="number"
            min="0"
            step="0.01"
            placeholder={`Amount (${currency})`}
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="rounded-xl sm:w-40"
          />
          <Input
            placeholder="Note (optional)"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className="rounded-xl"
          />
          <Button onClick={submit} disabled={saving} className="rounded-full">
            {saving && <Loader2 className="mr-2 size-4 animate-spin" />} Record payment
          </Button>
        </div>
      </div>

      <div className="card-soft divide-y divide-border">
        {payments.length === 0 && (
          <div className="p-5 text-center text-sm text-muted-foreground">
            No payments recorded yet.
          </div>
        )}
        {payments.map((p) => (
          <div key={p.id} className="flex items-center justify-between gap-3 px-5 py-3.5">
            <div className="min-w-0">
              <div className="text-sm font-medium">{formatPrice(p.amount, currency)}</div>
              <div className="truncate text-xs text-muted-foreground">
                {p.note ? `${p.note} · ` : ""}
                {p.recorded_by} · {formatDateTime(p.created_at)}
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <Button variant="ghost" size="icon" onClick={() => setEditingPayment(p)}>
                <Pencil className="size-4" />
              </Button>
              <Button variant="ghost" size="icon" onClick={() => onDelete(p.id)}>
                <Trash2 className="size-4 text-destructive" />
              </Button>
            </div>
          </div>
        ))}
      </div>

      <PaymentEditDialog
        payment={editingPayment}
        onClose={() => setEditingPayment(null)}
        onSave={onEdit}
      />

      <Dialog open={editingPrice} onOpenChange={(open) => !savingPrice && setEditingPrice(open)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Edit total price</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="flex gap-2">
              <Select
                value={priceCurrency}
                onValueChange={(v) => setPriceCurrency(v as CurrencyCode)}
              >
                <SelectTrigger className="w-24 shrink-0 rounded-xl">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CURRENCIES.map((c) => (
                    <SelectItem key={c.code} value={c.code}>
                      {c.code}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Input
                type="number"
                min="0"
                step="0.01"
                placeholder="Total price"
                value={priceInput}
                onChange={(e) => setPriceInput(e.target.value)}
                className="rounded-xl"
              />
            </div>
            <Button
              className="w-full rounded-full"
              disabled={savingPrice || !priceInput}
              onClick={savePrice}
            >
              {savingPrice && <Loader2 className="mr-2 size-4 animate-spin" />} Save changes
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function PaymentEditDialog({
  payment,
  onClose,
  onSave,
}: {
  payment: PaymentRow | null;
  onClose: () => void;
  onSave: (paymentId: string, amount: number, note: string) => Promise<void>;
}) {
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (payment) {
      setAmount(String(payment.amount));
      setNote(payment.note ?? "");
    }
  }, [payment]);

  const hasChanges =
    payment != null && (amount !== String(payment.amount) || note !== (payment.note ?? ""));

  async function save() {
    if (!payment) return;
    const parsed = parseFloat(amount);
    if (!parsed || parsed <= 0) {
      toast.error("Enter a valid amount");
      return;
    }
    setSaving(true);
    try {
      await onSave(payment.id, parsed, note);
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update payment");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={payment !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Edit payment</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <Input
            type="number"
            min="0"
            step="0.01"
            placeholder="Amount"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="rounded-xl"
          />
          <Input
            placeholder="Note (optional)"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className="rounded-xl"
          />
          <Button className="w-full rounded-full" disabled={saving || !hasChanges} onClick={save}>
            {saving && <Loader2 className="mr-2 size-4 animate-spin" />} Save changes
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
