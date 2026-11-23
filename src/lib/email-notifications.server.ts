// Server-only. Glue between domain events and the mail transport in email.server.ts.
//
// Every function here returns a boolean and NEVER throws, so callers can wire a
// notification into a handler without putting the underlying record at risk.
// This is also where portal URLs get built, since clientPortalUrl()/writerPortalUrl()
// throw when APP_BASE_URL is unset.
import { clientPortalUrl, writerPortalUrl } from "@/lib/app-url.server";
import {
  assignmentStatusChangedEmail,
  clientWelcomeEmail,
  discountUnlockedEmail,
  newStaffMessageEmail,
  paymentRecordedEmail,
  paymentUpdatedEmail,
  writerLinkRegeneratedEmail,
  writerPasswordResetEmail,
  writerWelcomeEmail,
} from "@/lib/email-templates";
import { sendEmail, type EmailType } from "@/lib/email.server";
import type { CurrencyCode } from "@/lib/format";

async function attempt(type: EmailType, run: () => Promise<boolean>): Promise<boolean> {
  try {
    return await run();
  } catch (caught) {
    console.error(`Failed to prepare ${type} email`, caught);
    return false;
  }
}

export function notifyClientWelcome(params: {
  clientId: string;
  name: string;
  email: string | null;
  clientToken: string;
}): Promise<boolean> {
  return attempt("client_welcome", async () => {
    if (!params.email) return false;
    const content = clientWelcomeEmail({
      name: params.name,
      portalUrl: clientPortalUrl(params.clientToken),
    });
    const result = await sendEmail({
      to: params.email,
      ...content,
      type: "client_welcome",
      relatedId: params.clientId,
    });
    return result.ok;
  });
}

export function notifyWriterWelcome(params: {
  writerId: string;
  name: string;
  email: string;
  portalToken: string;
  accessPassword: string;
}): Promise<boolean> {
  return attempt("writer_welcome", async () => {
    const content = writerWelcomeEmail({
      name: params.name,
      portalUrl: writerPortalUrl(params.portalToken),
      accessPassword: params.accessPassword,
    });
    const result = await sendEmail({
      to: params.email,
      ...content,
      type: "writer_welcome",
      relatedId: params.writerId,
    });
    return result.ok;
  });
}

export function notifyWriterPasswordReset(params: {
  writerId: string;
  name: string;
  email: string;
  portalToken: string | null;
  accessPassword: string;
}): Promise<boolean> {
  return attempt("writer_password_reset", async () => {
    if (!params.portalToken) return false;
    const content = writerPasswordResetEmail({
      name: params.name,
      portalUrl: writerPortalUrl(params.portalToken),
      accessPassword: params.accessPassword,
    });
    const result = await sendEmail({
      to: params.email,
      ...content,
      type: "writer_password_reset",
      relatedId: params.writerId,
    });
    return result.ok;
  });
}

export function notifyWriterLinkRegenerated(params: {
  writerId: string;
  name: string;
  email: string;
  portalToken: string;
}): Promise<boolean> {
  return attempt("writer_link_regenerated", async () => {
    const content = writerLinkRegeneratedEmail({
      name: params.name,
      portalUrl: writerPortalUrl(params.portalToken),
    });
    const result = await sendEmail({
      to: params.email,
      ...content,
      type: "writer_link_regenerated",
      relatedId: params.writerId,
    });
    return result.ok;
  });
}

export function notifyAssignmentStatusChanged(params: {
  assignmentId: string;
  clientName: string;
  clientEmail: string | null;
  clientToken: string;
  assignmentTitle: string;
  statusLabel: string;
}): Promise<boolean> {
  return attempt("assignment_status_changed", async () => {
    if (!params.clientEmail) return false;
    const content = assignmentStatusChangedEmail({
      clientName: params.clientName,
      assignmentTitle: params.assignmentTitle,
      statusLabel: params.statusLabel,
      portalUrl: clientPortalUrl(params.clientToken),
    });
    const result = await sendEmail({
      to: params.clientEmail,
      ...content,
      type: "assignment_status_changed",
      relatedId: params.assignmentId,
    });
    return result.ok;
  });
}

export function notifyNewStaffMessage(params: {
  assignmentId: string;
  clientName: string;
  clientEmail: string | null;
  clientToken: string;
  assignmentTitle: string;
}): Promise<boolean> {
  return attempt("new_staff_message", async () => {
    if (!params.clientEmail) return false;
    const content = newStaffMessageEmail({
      clientName: params.clientName,
      assignmentTitle: params.assignmentTitle,
      portalUrl: clientPortalUrl(params.clientToken),
    });
    const result = await sendEmail({
      to: params.clientEmail,
      ...content,
      type: "new_staff_message",
      relatedId: params.assignmentId,
    });
    return result.ok;
  });
}

export function notifyPaymentChange(params: {
  kind: "recorded" | "updated";
  assignmentId: string;
  clientName: string;
  clientEmail: string | null;
  assignmentTitle: string;
  amount: number;
  currency: CurrencyCode;
  note: string | null;
}): Promise<boolean> {
  const type: EmailType = params.kind === "recorded" ? "payment_recorded" : "payment_updated";
  return attempt(type, async () => {
    if (!params.clientEmail) return false;
    const build = params.kind === "recorded" ? paymentRecordedEmail : paymentUpdatedEmail;
    const content = build({
      clientName: params.clientName,
      amount: params.amount,
      currency: params.currency,
      assignmentTitle: params.assignmentTitle,
      note: params.note,
    });
    const result = await sendEmail({
      to: params.clientEmail,
      ...content,
      type,
      relatedId: params.assignmentId,
    });
    return result.ok;
  });
}

export function notifyDiscountUnlocked(params: {
  clientId: string;
  name: string;
  email: string | null;
  clientToken: string;
  percent: number;
}): Promise<boolean> {
  return attempt("discount_unlocked", async () => {
    if (!params.email) return false;
    const content = discountUnlockedEmail({
      name: params.name,
      percent: params.percent,
      portalUrl: clientPortalUrl(params.clientToken),
    });
    const result = await sendEmail({
      to: params.email,
      ...content,
      type: "discount_unlocked",
      relatedId: params.clientId,
    });
    return result.ok;
  });
}
