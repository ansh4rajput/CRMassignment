// Server-only. The single place that talks to Resend.
//
// sendEmail() NEVER throws: a mail outage must not be able to roll back a client,
// writer, or payment record. Callers get { ok } back and surface a warning toast.
// Every attempt is written to email_log, so a missing row means no send was attempted.
import { Resend } from "resend";
import { supabase } from "@/lib/supabase.server";

function createResendClient() {
  const key = process.env.RESEND_API_KEY?.trim();
  if (!key) throw new Error("Missing RESEND_API_KEY");
  return new Resend(key);
}

declare global {
  var __resendClient: ReturnType<typeof createResendClient> | undefined;
}

const resend: ReturnType<typeof createResendClient> = new Proxy(
  {} as ReturnType<typeof createResendClient>,
  {
    get(_, prop, receiver) {
      if (!globalThis.__resendClient) globalThis.__resendClient = createResendClient();
      return Reflect.get(globalThis.__resendClient, prop, receiver);
    },
  },
);

export type EmailType =
  | "client_welcome"
  | "writer_welcome"
  | "writer_password_reset"
  | "writer_link_regenerated"
  | "payment_recorded"
  | "payment_updated"
  | "assignment_status_changed"
  | "new_staff_message"
  | "deadline_reminder"
  | "discount_unlocked"
  | "payment_reminder";

export interface SendEmailParams {
  to: string | null;
  subject: string;
  html: string;
  text: string;
  type: EmailType;
  relatedId?: string | null;
  idempotencyKey?: string;
}

export interface SendEmailResult {
  ok: boolean;
  error?: string;
}

async function log(entry: {
  recipient: string;
  email_type: EmailType;
  subject: string;
  status: "sent" | "failed" | "skipped";
  error_message?: string | null;
  related_id?: string | null;
  provider_message_id?: string | null;
}) {
  try {
    const { error } = await supabase.from("email_log").insert(entry);
    if (error) console.error("email_log insert failed", error.message);
  } catch (caught) {
    console.error("email_log insert threw", caught);
  }
}

export async function sendEmail(params: SendEmailParams): Promise<SendEmailResult> {
  const { to, subject, html, text, type, relatedId = null } = params;

  // No address means no send was ever attempted, so nothing is logged — the
  // email_log table only records attempts. Clients may legitimately have no email.
  const recipient = to?.trim();
  if (!recipient) return { ok: false, error: "No recipient address on record" };

  const from = process.env.EMAIL_FROM?.trim();
  if (!process.env.RESEND_API_KEY?.trim() || !from) {
    const reason = "Email is not configured (RESEND_API_KEY or EMAIL_FROM missing)";
    console.warn(`Skipping ${type} email to ${recipient}: ${reason}`);
    await log({
      recipient,
      email_type: type,
      subject,
      status: "skipped",
      error_message: reason,
      related_id: relatedId,
    });
    return { ok: false, error: reason };
  }

  try {
    const { data, error } = await resend.emails.send(
      { from, to: recipient, subject, html, text },
      params.idempotencyKey ? { idempotencyKey: params.idempotencyKey } : undefined,
    );
    if (error) throw new Error(error.message);
    await log({
      recipient,
      email_type: type,
      subject,
      status: "sent",
      related_id: relatedId,
      provider_message_id: data?.id ?? null,
    });
    return { ok: true };
  } catch (caught) {
    const message = caught instanceof Error ? caught.message : "Unknown email error";
    console.error(`Failed to send ${type} email to ${recipient}: ${message}`);
    await log({
      recipient,
      email_type: type,
      subject,
      status: "failed",
      error_message: message,
      related_id: relatedId,
    });
    return { ok: false, error: message };
  }
}
