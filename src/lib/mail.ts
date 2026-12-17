import 'server-only';
import nodemailer, { type Transporter } from 'nodemailer';

/**
 * Email through any SMTP account, free: a Gmail account with an App Password works
 * (SMTP_USER = the address, SMTP_PASS = the 16-letter app password). Keys only in .env.local / server env.
 */
export function mailConfigured() {
  return Boolean(process.env.SMTP_USER?.trim() && process.env.SMTP_PASS?.trim());
}

let transport: Transporter | null = null;
function transporter() {
  if (!transport) {
    const port = Number(process.env.SMTP_PORT || 465);
    transport = nodemailer.createTransport({
      host: process.env.SMTP_HOST || 'smtp.gmail.com',
      port,
      secure: port === 465,
      requireTLS: port !== 465, // 587: insist on encryption (STARTTLS)
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
      pool: true,
      maxConnections: 2,
      maxMessages: 50,
    });
  }
  return transport;
}

export async function sendMail(to: string, subject: string, html: string, text: string) {
  const from = process.env.MAIL_FROM?.trim() || `Al Midrar Institute <${process.env.SMTP_USER}>`;
  await transporter().sendMail({ from, to, subject, html, text });
}

/** For putting people's text into email HTML. */
export const esc = (s: unknown) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
