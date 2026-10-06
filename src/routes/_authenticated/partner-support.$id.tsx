import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, BadgeDollarSign, Download, Loader2, Paperclip, Send, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  getStaffPartnerSupport,
  markStaffPartnerMessagesRead,
  sendStaffPartnerSupportMessage,
} from "@/features/partner-support/partner-support.functions";
import { MAX_CHAT_MESSAGE_CHARACTERS } from "@/lib/chat-limits";
import { formatBytes, formatDateTime } from "@/lib/format";
import {
  uploadPartnerSupportFile,
  type PendingSupportAttachment,
} from "@/lib/partner-support-upload";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/partner-support/$id")({
  head: () => ({ meta: [{ title: "Partner Support — Assignment CRM" }] }),
  component: StaffPartnerSupportPage,
});

function StaffPartnerSupportPage() {
  const { id } = Route.useParams();
  const queryClient = useQueryClient();
  const loadSupport = useServerFn(getStaffPartnerSupport);
  const sendMessage = useServerFn(sendStaffPartnerSupportMessage);
  const markRead = useServerFn(markStaffPartnerMessagesRead);
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [attachments, setAttachments] = useState<PendingSupportAttachment[]>([]);
  const endRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const support = useQuery({
    queryKey: ["staff-partner-support", id],
    queryFn: () => loadSupport({ data: { partnerId: id } }),
    retry: false,
    refetchInterval: 15_000,
  });

  const unreadCount =
    support.data?.messages.filter((message) => message.senderType === "partner" && !message.readAt)
      .length ?? 0;

  useEffect(() => {
    if (!unreadCount) return;
    void markRead({ data: { partnerId: id } }).then(async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["staff-partner-support", id] }),
        queryClient.invalidateQueries({ queryKey: ["staff-message-inbox"] }),
      ]);
    });
  }, [id, markRead, queryClient, unreadCount]);

  useEffect(
    () => endRef.current?.scrollIntoView({ block: "end" }),
    [support.data?.messages.length],
  );

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const clean = body.trim();
    if (!clean) return;
    setSending(true);
    try {
      await sendMessage({
        data: {
          partnerId: id,
          body: clean,
          attachmentIds: attachments.map((attachment) => attachment.id),
        },
      });
      setBody("");
      setAttachments([]);
      await support.refetch();
      toast.success("Reply sent to the Commission Partner");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Reply could not be sent");
    } finally {
      setSending(false);
    }
  }

  async function addFiles(files: FileList | null) {
    if (!files?.length) return;
    const selected = Array.from(files).slice(0, Math.max(0, 10 - attachments.length));
    if (selected.length < files.length) toast.error("A message can contain up to 10 attachments");
    setUploading(true);
    try {
      for (const file of selected) {
        try {
          const uploaded = await uploadPartnerSupportFile({ file, partnerId: id });
          setAttachments((current) => [...current, uploaded]);
        } catch (error) {
          toast.error(error instanceof Error ? error.message : `Could not upload ${file.name}`);
        }
      }
    } finally {
      setUploading(false);
    }
  }

  if (support.isLoading)
    return (
      <div className="grid min-h-96 place-items-center">
        <Loader2 className="size-6 animate-spin" />
      </div>
    );
  if (support.isError || !support.data)
    return (
      <div className="card-soft p-8 text-center">
        <h1 className="font-semibold">Partner conversation unavailable</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          The partner may have been removed, or the support data could not be loaded.
        </p>
      </div>
    );

  const { partner, messages } = support.data;
  return (
    <div className="space-y-5">
      <div>
        <Button asChild variant="ghost" size="sm" className="mb-3 gap-2 rounded-full">
          <Link to="/messages">
            <ArrowLeft className="size-4" /> Back to messages
          </Link>
        </Button>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="grid size-11 place-items-center rounded-2xl bg-amber-100 text-amber-700">
              <BadgeDollarSign className="size-5" />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight">{partner.name}</h1>
              <p className="text-sm text-muted-foreground">
                Commission Partner · {partner.partner_code}
                {partner.email ? ` · ${partner.email}` : ""}
              </p>
            </div>
          </div>
          <span
            className={cn(
              "w-fit rounded-full px-3 py-1 text-xs font-medium",
              partner.is_active
                ? "bg-emerald-100 text-emerald-700"
                : "bg-muted text-muted-foreground",
            )}
          >
            {partner.is_active ? "Active partner" : "Disabled partner"}
          </span>
        </div>
      </div>

      <section className="card-soft flex h-[calc(100dvh-9rem)] min-h-[420px] flex-col overflow-hidden sm:h-[min(72dvh,760px)] sm:min-h-[520px]">
        <div className="border-b bg-gradient-to-r from-violet-50 to-amber-50 px-5 py-4 dark:from-violet-950/30 dark:to-amber-950/20">
          <div className="font-semibold">Partner support conversation</div>
          <div className="text-xs text-muted-foreground">
            Replies notify the partner in their portal and browser.
          </div>
        </div>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 sm:p-6">
          {messages.length === 0 ? (
            <div className="grid h-full place-items-center text-sm text-muted-foreground">
              No messages with this partner yet.
            </div>
          ) : (
            messages.map((message) => {
              const mine = message.senderType === "staff";
              return (
                <div
                  key={message.id}
                  className={cn("flex", mine ? "justify-end" : "justify-start")}
                >
                  <div
                    className={cn(
                      "max-w-[92%] rounded-2xl px-3 py-3 text-sm sm:max-w-[82%] sm:px-4",
                      mine ? "bg-primary text-primary-foreground" : "border bg-muted/30",
                    )}
                  >
                    <div
                      className={cn(
                        "mb-1 text-[11px] font-semibold",
                        mine ? "text-primary-foreground/70" : "text-amber-700",
                      )}
                    >
                      {message.senderName}
                    </div>
                    {(message.clientName || message.assignmentTitle) && (
                      <div
                        className={cn(
                          "mb-2 rounded-lg px-2 py-1 text-xs",
                          mine ? "bg-primary-foreground/10" : "bg-background",
                        )}
                      >
                        {[message.clientName, message.assignmentTitle].filter(Boolean).join(" · ")}
                      </div>
                    )}
                    <p className="whitespace-pre-wrap break-words">{message.body}</p>
                    {message.attachments.length > 0 && (
                      <div className="mt-2 space-y-1.5">
                        {message.attachments.map((attachment) => (
                          <a
                            key={attachment.id}
                            href={attachment.downloadUrl}
                            download={attachment.fileName}
                            className={cn(
                              "flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs",
                              mine ? "bg-primary-foreground/10" : "bg-background",
                            )}
                          >
                            <Download className="size-3.5" />
                            <span className="min-w-0 flex-1 truncate">{attachment.fileName}</span>
                            <span className="shrink-0 opacity-70">
                              {formatBytes(attachment.fileSize)}
                            </span>
                          </a>
                        ))}
                      </div>
                    )}
                    <div
                      className={cn(
                        "mt-2 text-[10px]",
                        mine ? "text-primary-foreground/60" : "text-muted-foreground",
                      )}
                    >
                      {formatDateTime(message.createdAt)}
                    </div>
                  </div>
                </div>
              );
            })
          )}
          <div ref={endRef} />
        </div>
        <form onSubmit={submit} className="shrink-0 border-t bg-background p-3 sm:p-4">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            className="hidden"
            onChange={(event) => {
              void addFiles(event.target.files);
              event.target.value = "";
            }}
          />
          {attachments.length > 0 && (
            <div className="mb-2 flex flex-wrap gap-1.5">
              {attachments.map((attachment) => (
                <span
                  key={attachment.id}
                  className="flex max-w-52 items-center gap-1 rounded-full bg-muted px-2 py-1 text-[11px]"
                >
                  <span className="truncate">{attachment.file_name}</span>
                  <button
                    type="button"
                    onClick={() =>
                      setAttachments((current) =>
                        current.filter((item) => item.id !== attachment.id),
                      )
                    }
                  >
                    <X className="size-3" />
                  </button>
                </span>
              ))}
            </div>
          )}
          <div className="flex items-end gap-2">
            <Button
              type="button"
              size="icon"
              variant="outline"
              className="size-11 shrink-0 rounded-full"
              disabled={uploading || attachments.length >= 10}
              onClick={() => fileInputRef.current?.click()}
              aria-label="Attach files"
            >
              {uploading ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Paperclip className="size-4" />
              )}
            </Button>
            <Textarea
              value={body}
              onChange={(event) =>
                setBody(event.target.value.slice(0, MAX_CHAT_MESSAGE_CHARACTERS))
              }
              placeholder="Reply to the partner..."
              className="max-h-40 min-h-12 flex-1 resize-none rounded-2xl"
            />
            <Button
              type="submit"
              size="icon"
              disabled={sending || uploading || !body.trim() || !partner.is_active}
              className="size-11 shrink-0 rounded-full"
              aria-label="Send reply"
            >
              {sending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
            </Button>
          </div>
          <div className="mt-1 text-right text-[10px] text-muted-foreground">
            {body.length.toLocaleString()} / {MAX_CHAT_MESSAGE_CHARACTERS.toLocaleString()}
          </div>
        </form>
      </section>
    </div>
  );
}
