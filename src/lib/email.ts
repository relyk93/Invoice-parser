import nodemailer, { type Transporter } from "nodemailer";
import type { ParsedInvoice } from "@/types";
import { exportFileName, formatMoney, toCsv } from "./invoice";

/** SMTP settings per provider. Both need an app-specific password, not the account password. */
const PROVIDERS = {
  gmail: { host: "smtp.gmail.com", port: 465, secure: true },
  icloud: { host: "smtp.mail.me.com", port: 587, secure: false }, // STARTTLS
} as const;

function provider() {
  return PROVIDERS[process.env.EMAIL_PROVIDER === "icloud" ? "icloud" : "gmail"];
}

/** True when EMAIL_USER + EMAIL_APP_PASSWORD are set (EMAIL_PROVIDER = gmail | icloud, default gmail). */
export function isEmailConfigured(): boolean {
  return !!(process.env.EMAIL_USER && process.env.EMAIL_APP_PASSWORD);
}

/** Apple "Hide My Email" relay addresses only accept mail from senders registered with Apple. */
export function isPrivateRelay(email: string | null | undefined): boolean {
  return !!email && /@privaterelay\.appleid\.com$/i.test(email.trim());
}

const EMAIL_RE = /^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]{2,}$/;
export function isValidEmail(email: string): boolean {
  return email.length <= 254 && EMAIL_RE.test(email);
}

/** Where result emails go: a verified custom address, else the account email (unless it's an Apple relay). */
export function recipientFor(
  accountEmail: string | null | undefined,
  s: { email_to?: string | null; email_to_verified?: boolean | null } | null | undefined
): string | null {
  if (s?.email_to && s.email_to_verified) return s.email_to;
  if (accountEmail && !isPrivateRelay(accountEmail)) return accountEmail;
  return null;
}

export function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/** Model/document text is untrusted: every value is HTML-escaped. */
export function buildEmailHtml(fileName: string, d: ParsedInvoice): string {
  const row = (k: string, v: string | null) =>
    v ? `<tr><td style="padding:6px 12px;color:#64748b">${escapeHtml(k)}</td><td style="padding:6px 12px;font-weight:600">${escapeHtml(v)}</td></tr>` : "";
  const items = d.lineItems
    .map((li) => `<tr><td style="padding:6px 12px">${escapeHtml(li.description)}</td><td style="padding:6px 12px;text-align:right">${li.quantity ?? ""}</td><td style="padding:6px 12px;text-align:right">${li.unitPrice != null ? escapeHtml(formatMoney(li.unitPrice, d.currency)) : ""}</td><td style="padding:6px 12px;text-align:right">${li.total != null ? escapeHtml(formatMoney(li.total, d.currency)) : ""}</td></tr>`)
    .join("");
  return `<div style="font-family:system-ui,sans-serif;color:#0f172a;max-width:640px">
<h2 style="margin:0 0 4px">Your invoice was parsed</h2>
<p style="color:#64748b;margin:0 0 16px">${escapeHtml(fileName)}</p>
<table style="border-collapse:collapse;font-size:14px">
${row("Vendor", d.vendorName)}${row("Invoice #", d.invoiceNumber)}${row("Date", d.invoiceDate)}${row("Due", d.dueDate)}
${row("Subtotal", d.subtotal != null ? formatMoney(d.subtotal, d.currency) : null)}${row("Tax", d.tax != null ? formatMoney(d.tax, d.currency) : null)}${row("Total", d.total != null ? formatMoney(d.total, d.currency) : null)}
</table>
${items ? `<table style="border-collapse:collapse;font-size:13px;margin-top:16px;width:100%"><tr style="background:#f1f5f9"><th style="padding:6px 12px;text-align:left">Description</th><th style="padding:6px 12px;text-align:right">Qty</th><th style="padding:6px 12px;text-align:right">Unit</th><th style="padding:6px 12px;text-align:right">Total</th></tr>${items}</table>` : ""}
<p style="color:#64748b;font-size:12px;margin-top:20px">A CSV is attached. You can turn these emails off in your dashboard under Automations.</p>
</div>`;
}

let transporter: Transporter | null = null;
function getTransporter() {
  transporter ??= nodemailer.createTransport({
    ...provider(),
    connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 15_000,
    auth: { user: process.env.EMAIL_USER, pass: process.env.EMAIL_APP_PASSWORD },
  });
  return transporter;
}

/** Ask the owner of an address to confirm they want InvoiceAI results sent there. */
export async function sendVerificationEmail(to: string, link: string): Promise<boolean> {
  if (!isEmailConfigured()) return false;
  try {
    await getTransporter().sendMail({
      from: `InvoiceAI <${process.env.EMAIL_USER}>`,
      to,
      subject: "Confirm your email for InvoiceAI results",
      html: `<div style="font-family:system-ui,sans-serif"><p>Someone asked InvoiceAI to email parsed invoices to this address.</p><p><a href="${escapeHtml(link)}">Confirm this address</a></p><p style="color:#64748b;font-size:12px">The link expires in 1 hour. If this wasn't you, ignore this email and nothing will be sent.</p></div>`,
    });
    return true;
  } catch (err) {
    console.error("Verification email failed:", err instanceof Error ? err.message : err);
    return false;
  }
}

/** Send the parsed result to the user's own address. Never throws; returns success. */
export async function sendParsedEmail(to: string, fileName: string, data: ParsedInvoice): Promise<boolean> {
  if (!isEmailConfigured()) return false;
  try {
    const subjectName = (data.vendorName || fileName).replace(/[\r\n]+/g, " ").slice(0, 80);
    await getTransporter().sendMail({
      from: `InvoiceAI <${process.env.EMAIL_USER}>`,
      to,
      subject: `Parsed: ${subjectName}${data.total != null ? ` — ${formatMoney(data.total, data.currency)}` : ""}`,
      html: buildEmailHtml(fileName, data),
      attachments: [{ filename: exportFileName(data), content: toCsv(data), contentType: "text/csv; charset=utf-8" }],
    });
    return true;
  } catch (err) {
    console.error("Email send failed:", err instanceof Error ? err.message : err);
    return false;
  }
}
