import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Headphones,
  Loader2,
  Paperclip,
  Send,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  getPartnerSupport,
  markPartnerMessagesRead,
  PARTNER_SUPPORT_CATEGORIES,
  sendPartnerSupportMessage,
  type PartnerSupportCategory,
} from "@/features/partner-support/partner-support.functions";
import { MAX_CHAT_MESSAGE_CHARACTERS } from "@/lib/chat-limits";
import { formatBytes, formatDateTime } from "@/lib/format";
import {
  uploadPartnerSupportFile,
  type PendingSupportAttachment,
} from "@/lib/partner-support-upload";
import { cn } from "@/lib/utils";

const CATEGORY_LABEL: Record<PartnerSupportCategory, string> = {
  incorrect_payment: "Incorrect payment",
  incorrect_commission: "Incorrect commission",
  client_information: "Client information",
  assignment_update: "Assignment update",
  payout_issue: "Payout issue",
  other: "Other",
};

interface PartnerSupportChatProps {
  token: string;
}

export function PartnerSupportChat({ token }: PartnerSupportChatProps) {
  const queryClient = useQueryClient();
  const loadSupport = useServerFn(getPartnerSupport);
  const sendMessage = useServerFn(sendPartnerSupportMessage);
  const markRead = useServerFn(markPartnerMessagesRead);

  const [body, setBody] = useState("");
  const [category, setCategory] = useState<PartnerSupportCategory>("other");
  const [clientId, setClientId] = useState("");
  const [assignmentId, setAssignmentId] = useState("");
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [attachments, setAttachments] = useState<PendingSupportAttachment[]>([]);

  const endRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const support = useQuery({
    queryKey: ["partner-support", token],
    queryFn: () => loadSupport({ data: { token } }),
    retry: 1,
    retryDelay: 500,
    staleTime: 30_000,
    refetchInterval: 30_000,
    refetchOnWindowFocus: false,
  });

  const selectedClient = support.data?.clients.find((client) => client.id === clientId);
  const assignments = selectedClient?.assignments ?? [];

  useEffect(() => {
    if (!support.data?.unreadCount) return;

    let cancelled = false;

    void markRead({ data: { token } })
      .then(async () => {
        if (cancelled) return;
        await queryClient.invalidateQueries({ queryKey: ["partner-support", token] });
      })
      .catch((error) => {
        // Read receipts are secondary. They must never take down the portal.
        console.error("Could not mark partner support messages as read", error);
      });

    return () => {
      cancelled = true;
    };
  }, [markRead, queryClient, support.data?.unreadCount, token]);

  useEffect(
    () => endRef.current?.scrollIntoView({ block: "end" }),
    [support.data?.messages.length],
  );

  const contextSummary = useMemo(() => {
    const client = support.data?.clients.find((item) => item.id === clientId);
    const assignment = client?.assignments.find((item) => item.id === assignmentId);
    return [client?.name, assignment?.id].filter(Boolean).join(" · ");
  }, [assignmentId, clientId, support.data?.clients]);

  async function refreshConversation() {
    try {
      const result = await support.refetch();
      if (result.error) {
        console.error("Support message was sent, but conversation refresh failed", result.error);
      }
    } catch (error) {
      console.error("Support message was sent, but conversation refresh failed", error);
    }
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();

    const clean = body.trim();
    if (!clean || sending) return;

    setSending(true);
    try {
      await sendMessage({
        data: {
          token,
          body: clean,
          category,
          clientId: clientId || null,
          assignmentId: assignmentId || null,
          attachmentIds: attachments.map((attachment) => attachment.id),
        },
      });

      // The write succeeded. Clear the composer immediately and treat the
      // following refresh as a secondary operation so a refresh problem does
      // not make a successfully saved message look like a failed send.
      setBody("");
      setAttachments([]);
      toast.success("Your message was sent to Admin");
      void refreshConversation();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Message could not be sent");
    } finally {
      setSending(false);
    }
  }

  async function addFiles(files: FileList | null) {
    if (!files?.length) return;

    const available = Math.max(0, 10 - attachments.length);
    const selected = Array.from(files).slice(0, available);

    if (selected.length < files.length) {
      toast.error("A message can contain up to 10 attachments");
    }

    setUploading(true);
    try {
      for (const file of selected) {
        try {
          const uploaded = await uploadPartnerSupportFile({ file, token });
          setAttachments((current) => [...current, uploaded]);
        } catch (error) {
          toast.error(error instanceof Error ? error.message : `Could not upload ${file.name}`);
        }
      }
    } finally {
      setUploading(false);
    }
  }

  if (support.isLoading && !support.data) {
    return (
      <div className="grid min-h-[420px] place-items-center rounded-3xl border bg-card text-card-foreground">
        <div className="text-center">
          <Loader2 className="mx-auto size-7 animate-spin text-violet-600" />
          <p className="mt-3 text-sm text-muted-foreground">Loading your support conversation…</p>
        </div>
      </div>
    );
  }

  if (!support.data) {
    return (
      <div className="grid min-h-[420px] place-items-center rounded-3xl border bg-card px-4 text-card-foreground">
        <div className="max-w-md text-center">
          <AlertCircle className="mx-auto size-10 text-amber-300" />
          <h1 className="mt-4 text-xl font-semibold">Support conversation unavailable</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            The conversation could not be loaded. You can retry it or continue using another section
            from the sidebar.
          </p>
          <Button
            type="button"
            variant="secondary"
            className="mt-4 rounded-full"
            onClick={() => void support.refetch()}
          >
            Try again
          </Button>
        </div>
      </div>
    );
  }

  const { messages } = support.data;

  return (
    <>
      <div className="mb-6 flex items-start gap-3">
        <div className="grid size-11 place-items-center rounded-2xl bg-violet-100 text-violet-700 dark:bg-violet-950/60 dark:text-violet-300">
          <Headphones className="size-5" />
        </div>
        <div>
          <h1 className="text-2xl font-bold tracking-tight md:text-3xl">Contact Admin</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Ask a question or report incorrect client, payment, assignment, or commission
            information.
          </p>
        </div>
      </div>

      {/* Keep the existing two-column Contact Admin UI. */}
      <div className="grid min-h-[650px] overflow-hidden rounded-3xl border bg-card text-card-foreground shadow-sm lg:grid-cols-[1fr_340px]">
        <section className="flex min-h-[620px] flex-col border-b lg:border-b-0 lg:border-r">
          <div className="border-b bg-gradient-to-r from-violet-50 to-amber-50 px-5 py-4 dark:from-violet-950/40 dark:to-amber-950/30">
            <div className="font-semibold">Partner Support</div>
            <div className="text-xs text-muted-foreground">
              Admin usually responds inside this conversation.
            </div>
          </div>

          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto bg-[#fbfafc] p-4 sm:p-6">
            {messages.length === 0 ? (
              <div className="grid h-full place-items-center text-center">
                <div className="max-w-sm">
                  <CheckCircle2 className="mx-auto size-10 text-violet-500" />
                  <h2 className="mt-3 font-semibold">No support messages yet</h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Describe the issue using the form and Admin will be notified.
                  </p>
                </div>
              </div>
            ) : (
              messages.map((message) => {
                const mine = message.senderType === "partner";

                return (
                  <div
                    key={message.id}
                    className={cn("flex", mine ? "justify-end" : "justify-start")}
                  >
                    <div
                      className={cn(
                        "max-w-[85%] rounded-2xl px-4 py-3 text-sm shadow-sm",
                        mine ? "bg-violet-600 text-white" : "border bg-background text-foreground",
                      )}
                    >
                      <div
                        className={cn(
                          "mb-1 text-[11px] font-semibold",
                          mine ? "text-white/75" : "text-violet-700 dark:text-violet-300",
                        )}
                      >
                        {message.senderName}
                      </div>

                      {message.category && (
                        <div
                          className={cn(
                            "mb-2 text-[10px] font-bold uppercase tracking-wide",
                            mine ? "text-amber-200" : "text-amber-700 dark:text-amber-300",
                          )}
                        >
                          {CATEGORY_LABEL[message.category]}
                        </div>
                      )}

                      {(message.clientName || message.assignmentId) && (
                        <div
                          className={cn(
                            "mb-2 rounded-lg px-2 py-1 text-xs",
                            mine ? "bg-white/10" : "bg-muted",
                          )}
                        >
                          {[message.clientName, message.assignmentId].filter(Boolean).join(" · ")}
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
                                mine
                                  ? "bg-white/10 hover:bg-white/15"
                                  : "bg-muted hover:bg-muted/80",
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
                          mine ? "text-white/60" : "text-muted-foreground",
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
        </section>

        <form onSubmit={submit} className="flex flex-col gap-4 p-5">
          <div>
            <h2 className="font-semibold">Report an issue</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Adding context helps Admin resolve it faster.
            </p>
          </div>

          <label className="space-y-1.5 text-sm font-medium">
            Issue category
            <select
              value={category}
              onChange={(event) => setCategory(event.target.value as PartnerSupportCategory)}
              className="h-10 w-full rounded-xl border bg-background px-3 text-sm"
            >
              {PARTNER_SUPPORT_CATEGORIES.map((item) => (
                <option key={item} value={item}>
                  {CATEGORY_LABEL[item]}
                </option>
              ))}
            </select>
          </label>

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
            <div className="space-y-1.5">
              {attachments.map((attachment) => (
                <div
                  key={attachment.id}
                  className="flex items-center gap-2 rounded-xl bg-muted px-3 py-2 text-xs"
                >
                  <Paperclip className="size-3.5" />
                  <span className="min-w-0 flex-1 truncate">{attachment.file_name}</span>
                  <button
                    type="button"
                    onClick={() =>
                      setAttachments((current) =>
                        current.filter((item) => item.id !== attachment.id),
                      )
                    }
                    aria-label={`Remove ${attachment.file_name}`}
                  >
                    <X className="size-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <Button
            type="button"
            variant="outline"
            className="gap-2 rounded-xl"
            disabled={uploading || attachments.length >= 10}
            onClick={() => fileInputRef.current?.click()}
          >
            {uploading ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Paperclip className="size-4" />
            )}{" "}
            Attach screenshots or files
          </Button>

          <label className="space-y-1.5 text-sm font-medium">
            Related client <span className="font-normal text-muted-foreground">(optional)</span>
            <select
              value={clientId}
              onChange={(event) => {
                setClientId(event.target.value);
                setAssignmentId("");
              }}
              className="h-10 w-full rounded-xl border bg-background px-3 text-sm"
            >
              <option value="">No specific client</option>
              {support.data.clients.map((client) => (
                <option key={client.id} value={client.id}>
                  {client.name}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1.5 text-sm font-medium">
            Related assignment <span className="font-normal text-muted-foreground">(optional)</span>
            <select
              value={assignmentId}
              onChange={(event) => setAssignmentId(event.target.value)}
              disabled={!clientId}
              className="h-10 w-full rounded-xl border bg-background px-3 text-sm disabled:opacity-50"
            >
              <option value="">No specific assignment</option>
              {assignments.map((assignment) => (
                <option key={assignment.id} value={assignment.id}>
                  {assignment.id}
                </option>
              ))}
            </select>
          </label>

          {contextSummary && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
              Context: {contextSummary}
            </div>
          )}

          <label className="space-y-1.5 text-sm font-medium">
            Message
            <Textarea
              value={body}
              onChange={(event) =>
                setBody(event.target.value.slice(0, MAX_CHAT_MESSAGE_CHARACTERS))
              }
              placeholder="Explain what appears incorrect..."
              className="min-h-36 resize-y rounded-xl"
            />
          </label>

          <div className="text-right text-[11px] text-muted-foreground">
            {body.length.toLocaleString()} / {MAX_CHAT_MESSAGE_CHARACTERS.toLocaleString()}
          </div>

          <Button
            type="submit"
            disabled={sending || uploading || !body.trim()}
            className="mt-auto gap-2 rounded-xl bg-violet-600 text-white hover:bg-violet-700"
          >
            {sending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}{" "}
            Send to Admin
          </Button>

          <p className="text-center text-[11px] leading-5 text-muted-foreground">
            This conversation is recorded in the CRM. Partners cannot modify operational or
            financial records.
          </p>
        </form>
      </div>
    </>
  );
}
