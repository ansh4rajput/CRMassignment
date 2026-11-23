import { formatPrice, type CurrencyCode } from "@/lib/format";

export interface EmailContent {
  subject: string;
  html: string;
  text: string;
}

// Names, notes and titles are operator-supplied and land inside the HTML body,
// so everything interpolated into a template must go through this.
function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function layout(heading: string, bodyHtml: string): string {
  return `<!doctype html>
<html>
  <body style="margin:0;padding:24px;background:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#18181b;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:12px;border:1px solid #e4e4e7;">
      <tr>
        <td style="padding:32px;">
          <h1 style="margin:0 0 20px;font-size:20px;font-weight:600;">${escapeHtml(heading)}</h1>
          ${bodyHtml}
          <hr style="margin:28px 0 16px;border:none;border-top:1px solid #e4e4e7;" />
          <p style="margin:0;font-size:12px;color:#71717a;">
            This is an automated message from Assignment CRM. Please do not reply to this email.
          </p>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

function paragraph(text: string): string {
  return `<p style="margin:0 0 16px;font-size:15px;line-height:1.6;">${escapeHtml(text)}</p>`;
}

function button(url: string, label: string): string {
  return `<p style="margin:0 0 16px;">
    <a href="${escapeHtml(url)}" style="display:inline-block;padding:12px 20px;background:#18181b;color:#ffffff;text-decoration:none;border-radius:8px;font-size:15px;font-weight:500;">${escapeHtml(label)}</a>
  </p>
  <p style="margin:0 0 16px;font-size:13px;color:#71717a;word-break:break-all;">
    Or paste this link into your browser:<br />${escapeHtml(url)}
  </p>`;
}

function credential(label: string, value: string): string {
  return `<p style="margin:0 0 16px;font-size:15px;">
    ${escapeHtml(label)}<br />
    <code style="display:inline-block;margin-top:6px;padding:10px 14px;background:#f4f4f5;border:1px solid #e4e4e7;border-radius:6px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:15px;">${escapeHtml(value)}</code>
  </p>`;
}

export function clientWelcomeEmail(params: { name: string; portalUrl: string }): EmailContent {
  const { name, portalUrl } = params;
  return {
    subject: "Your Assignment CRM portal access",
    html: layout(
      `Welcome, ${name}`,
      [
        paragraph(
          "Your client portal is ready. Use the private link below to track your assignments, chat with our team, and share files.",
        ),
        button(portalUrl, "Open your portal"),
        paragraph(
          "This link is unique to you and does not require a password — please keep it private.",
        ),
      ].join("\n"),
    ),
    text: [
      `Welcome, ${name}`,
      "",
      "Your client portal is ready. Use the private link below to track your assignments, chat with our team, and share files.",
      "",
      portalUrl,
      "",
      "This link is unique to you and does not require a password - please keep it private.",
    ].join("\n"),
  };
}

export function writerWelcomeEmail(params: {
  name: string;
  portalUrl: string;
  accessPassword: string;
}): EmailContent {
  const { name, portalUrl, accessPassword } = params;
  return {
    subject: "Your Assignment CRM writer portal access",
    html: layout(
      `Welcome, ${name}`,
      [
        paragraph(
          "Your writer portal is ready. Open the link below and enter your access password to sign in.",
        ),
        button(portalUrl, "Open your portal"),
        credential("Your access password:", accessPassword),
        paragraph(
          "Keep this email private — the link and password together grant access to your portal. Contact your administrator if you need the password changed.",
        ),
      ].join("\n"),
    ),
    text: [
      `Welcome, ${name}`,
      "",
      "Your writer portal is ready. Open the link below and enter your access password to sign in.",
      "",
      portalUrl,
      "",
      `Access password: ${accessPassword}`,
      "",
      "Keep this email private - the link and password together grant access to your portal.",
      "Contact your administrator if you need the password changed.",
    ].join("\n"),
  };
}

export function writerPasswordResetEmail(params: {
  name: string;
  portalUrl: string;
  accessPassword: string;
}): EmailContent {
  const { name, portalUrl, accessPassword } = params;
  return {
    subject: "Your writer portal password has been reset",
    html: layout(
      "Your access password has changed",
      [
        paragraph(`Hi ${name}, an administrator has reset your writer portal access password.`),
        credential("Your new access password:", accessPassword),
        button(portalUrl, "Open your portal"),
        paragraph(
          "You have been signed out on all devices and will need to sign in again with the new password.",
        ),
      ].join("\n"),
    ),
    text: [
      "Your access password has changed",
      "",
      `Hi ${name}, an administrator has reset your writer portal access password.`,
      "",
      `New access password: ${accessPassword}`,
      "",
      portalUrl,
      "",
      "You have been signed out on all devices and will need to sign in again with the new password.",
    ].join("\n"),
  };
}

export function writerLinkRegeneratedEmail(params: {
  name: string;
  portalUrl: string;
}): EmailContent {
  const { name, portalUrl } = params;
  return {
    subject: "Your writer portal link has changed",
    html: layout(
      "Your portal link has changed",
      [
        paragraph(
          `Hi ${name}, your writer portal link has been regenerated. Your previous link no longer works, and you have been signed out on all devices.`,
        ),
        button(portalUrl, "Open your portal"),
        paragraph(
          "Sign in with your existing access password. Contact your administrator if you do not have it.",
        ),
      ].join("\n"),
    ),
    text: [
      "Your portal link has changed",
      "",
      `Hi ${name}, your writer portal link has been regenerated. Your previous link no longer works, and you have been signed out on all devices.`,
      "",
      portalUrl,
      "",
      "Sign in with your existing access password. Contact your administrator if you do not have it.",
    ].join("\n"),
  };
}

function paymentBody(params: {
  clientName: string;
  amount: number;
  currency: CurrencyCode;
  assignmentTitle: string;
  note: string | null;
  intro: string;
}): { html: string; text: string } {
  const { clientName, amount, currency, assignmentTitle, note, intro } = params;
  const formatted = formatPrice(amount, currency);
  const html = [
    paragraph(`Hi ${clientName}, ${intro}`),
    credential("Amount:", formatted),
    paragraph(`Assignment: ${assignmentTitle}`),
    note ? paragraph(`Note: ${note}`) : "",
    paragraph("Please contact us if anything looks incorrect."),
  ]
    .filter(Boolean)
    .join("\n");
  const text = [
    `Hi ${clientName}, ${intro}`,
    "",
    `Amount: ${formatted}`,
    `Assignment: ${assignmentTitle}`,
    note ? `Note: ${note}` : "",
    "",
    "Please contact us if anything looks incorrect.",
  ]
    .filter((line) => line !== "")
    .join("\n");
  return { html, text };
}

export function paymentRecordedEmail(params: {
  clientName: string;
  amount: number;
  currency: CurrencyCode;
  assignmentTitle: string;
  note: string | null;
}): EmailContent {
  const { html, text } = paymentBody({
    ...params,
    intro: "we have recorded the following payment on your account.",
  });
  return {
    subject: "Payment received",
    html: layout("Payment received", html),
    text: `Payment received\n\n${text}`,
  };
}

export function paymentUpdatedEmail(params: {
  clientName: string;
  amount: number;
  currency: CurrencyCode;
  assignmentTitle: string;
  note: string | null;
}): EmailContent {
  const { html, text } = paymentBody({
    ...params,
    intro: "a payment on your account has been updated to the amount below.",
  });
  return {
    subject: "Payment updated",
    html: layout("Payment updated", html),
    text: `Payment updated\n\n${text}`,
  };
}

export function assignmentStatusChangedEmail(params: {
  clientName: string;
  assignmentTitle: string;
  statusLabel: string;
  portalUrl: string;
}): EmailContent {
  const { clientName, assignmentTitle, statusLabel, portalUrl } = params;
  return {
    subject: `Assignment update: ${assignmentTitle}`,
    html: layout(
      "Assignment update",
      [
        paragraph(`Hi ${clientName}, the status of your assignment has been updated.`),
        paragraph(`Assignment: ${assignmentTitle}`),
        paragraph(`New status: ${statusLabel}`),
        button(portalUrl, "View your assignment"),
      ].join("\n"),
    ),
    text: [
      "Assignment update",
      "",
      `Hi ${clientName}, the status of your assignment has been updated.`,
      "",
      `Assignment: ${assignmentTitle}`,
      `New status: ${statusLabel}`,
      "",
      portalUrl,
    ].join("\n"),
  };
}

export function newStaffMessageEmail(params: {
  clientName: string;
  assignmentTitle: string;
  portalUrl: string;
}): EmailContent {
  const { clientName, assignmentTitle, portalUrl } = params;
  return {
    subject: `New message on: ${assignmentTitle}`,
    html: layout(
      "You have a new message",
      [
        paragraph(`Hi ${clientName}, our team has sent you a message regarding your assignment.`),
        paragraph(`Assignment: ${assignmentTitle}`),
        button(portalUrl, "Read the message"),
      ].join("\n"),
    ),
    text: [
      "You have a new message",
      "",
      `Hi ${clientName}, our team has sent you a message regarding your assignment.`,
      "",
      `Assignment: ${assignmentTitle}`,
      "",
      portalUrl,
    ].join("\n"),
  };
}

export interface DeadlineReminderAssignment {
  title: string;
  clientName: string;
  writerName: string;
  priority: string;
  deadline: string;
  remaining: string;
}

export function deadlineReminderOverviewEmail(params: {
  assignments: DeadlineReminderAssignment[];
  dashboardUrl: string;
  timeZone: string;
}): EmailContent {
  const { assignments, dashboardUrl, timeZone } = params;
  const count = assignments.length;
  const rows = assignments
    .map(
      (assignment) => `<tr>
        <td style="padding:12px 8px;border-bottom:1px solid #e4e4e7;vertical-align:top;">
          <strong style="display:block;color:#18181b;">${escapeHtml(assignment.title)}</strong>
          <span style="display:block;margin-top:3px;color:#71717a;font-size:12px;">${escapeHtml(assignment.clientName)} · ${escapeHtml(assignment.writerName)}</span>
        </td>
        <td style="padding:12px 8px;border-bottom:1px solid #e4e4e7;vertical-align:top;white-space:nowrap;">
          <strong style="display:block;color:#b91c1c;">${escapeHtml(assignment.remaining)}</strong>
          <span style="display:block;margin-top:3px;color:#71717a;font-size:12px;">${escapeHtml(assignment.deadline)}</span>
          <span style="display:block;margin-top:3px;color:#71717a;font-size:12px;text-transform:capitalize;">${escapeHtml(assignment.priority)}</span>
        </td>
      </tr>`,
    )
    .join("\n");

  const html = [
    paragraph(
      `${count} active assignment${count === 1 ? " is" : "s are"} due within the next four days.`,
    ),
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 20px;border-collapse:collapse;">
      <thead>
        <tr>
          <th style="padding:8px;text-align:left;border-bottom:2px solid #d4d4d8;font-size:12px;color:#52525b;">Assignment</th>
          <th style="padding:8px;text-align:left;border-bottom:2px solid #d4d4d8;font-size:12px;color:#52525b;">Deadline</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>`,
    button(dashboardUrl, "Open admin dashboard"),
    paragraph(`Reminder schedule timezone: ${timeZone}.`),
  ].join("\n");

  const textRows = assignments.flatMap((assignment, index) => [
    `${index + 1}. ${assignment.title}`,
    `   Client: ${assignment.clientName}`,
    `   Writer: ${assignment.writerName}`,
    `   Priority: ${assignment.priority}`,
    `   Deadline: ${assignment.deadline}`,
    `   Remaining: ${assignment.remaining}`,
    "",
  ]);

  return {
    subject: `Deadline reminder: ${count} assignment${count === 1 ? "" : "s"} due soon`,
    html: layout("Upcoming deadline reminder", html),
    text: [
      "Upcoming deadline reminder",
      "",
      `${count} active assignment${count === 1 ? " is" : "s are"} due within the next four days.`,
      "",
      ...textRows,
      `Open admin dashboard: ${dashboardUrl}`,
      `Reminder schedule timezone: ${timeZone}.`,
    ].join("\n"),
  };
}

export function discountUnlockedEmail(params: { name: string; percent: number; portalUrl: string }): EmailContent {
  const subject = `Your ${params.percent}% discount is unlocked`;
  const html =
    paragraph(`Hi ${params.name},`) +
    paragraph(
      `Thank you for referring your contacts — they have been verified, and a ${params.percent}% discount now applies to your next payment. It is applied automatically when you pay online from your portal.`,
    ) +
    button(params.portalUrl, "Open my portal");
  return {
    subject,
    html: layout(subject, html),
    text: `${subject}\n\nHi ${params.name},\n\nYour referred contacts were verified and a ${params.percent}% discount now applies to your next payment. It is applied automatically when you pay online.\n\n${params.portalUrl}`,
  };
}

export interface PaymentReminderItem {
  title: string;
  currency: CurrencyCode;
  remaining: number;
  note: string;
}

export function paymentReminderEmail(params: {
  name: string;
  items: PaymentReminderItem[];
  portalUrl: string;
  discountPercent: number | null;
}): EmailContent {
  const subject =
    params.items.length === 1 ? "Payment reminder" : `Payment reminder — ${params.items.length} assignments`;
  const rows = params.items
    .map(
      (item) =>
        `<tr><td style="padding:8px 0;border-bottom:1px solid #e4e4e7;font-size:14px;">${escapeHtml(item.title)}<br /><span style="font-size:12px;color:#71717a;">${escapeHtml(item.note)}</span></td><td style="padding:8px 0;border-bottom:1px solid #e4e4e7;font-size:14px;text-align:right;white-space:nowrap;">${escapeHtml(formatPrice(item.remaining, item.currency))}</td></tr>`,
    )
    .join("");
  const discount =
    params.discountPercent != null
      ? paragraph(`Good news: your ${params.discountPercent}% referral discount is applied automatically when you pay online.`)
      : "";
  const html =
    paragraph(`Hi ${params.name},`) +
    paragraph("This is a friendly reminder about the payment due on your account:") +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 16px;">${rows}</table>` +
    discount +
    button(params.portalUrl, "Pay securely online");
  const text = [
    subject,
    "",
    `Hi ${params.name},`,
    "",
    "Payment due on your account:",
    ...params.items.map((i) => `- ${i.title}: ${formatPrice(i.remaining, i.currency)} (${i.note})`),
    "",
    params.discountPercent != null ? `Your ${params.discountPercent}% referral discount is applied automatically when you pay online.\n` : "",
    `Pay online: ${params.portalUrl}`,
  ].join("\n");
  return { subject, html: layout(subject, html), text };
}
