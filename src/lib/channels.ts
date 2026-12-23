import * as nodemailerNs from "nodemailer";
import { smtpConfig, smsConfig } from "./comm";

type Nodemailer = { createTransport: (opts: Record<string, unknown>) => { sendMail: (msg: Record<string, unknown>) => Promise<{ accepted?: unknown[]; messageId?: string }> } };
const nmNs = nodemailerNs as unknown as Nodemailer & { default?: Nodemailer };
const nodemailer: Nodemailer = nmNs.default ?? nmNs;

export type SendResult = { ok: boolean; queued?: boolean; error?: string; detail?: string };

/** Send an email through the configured SMTP gateway. Never reports success without a real send. */
export async function sendEmail(to: string | null | undefined, subject: string, text: string): Promise<SendResult> {
  const cfg = smtpConfig();
  if (!cfg.configured) return { ok: false, queued: true, error: "Email gateway not configured" };
  if (!to) return { ok: false, error: "Recipient has no email address" };
  try {
    const transport = nodemailer.createTransport({
      host: cfg.host, port: cfg.port, secure: cfg.secure,
      auth: cfg.user ? { user: cfg.user, pass: cfg.pass } : undefined,
      connectionTimeout: 12000, greetingTimeout: 12000, socketTimeout: 15000,
    });
    const info = await transport.sendMail({ from: cfg.from, to, subject, text });
    if (!info.accepted || info.accepted.length === 0) return { ok: false, error: "SMTP server rejected the message" };
    return { ok: true, detail: `SMTP message id ${info.messageId || "sent"}` };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message.slice(0, 300) : "Email send failed" };
  }
}

/** Send an SMS through the configured HTTP SMS gateway. Never reports success without a gateway response. */
export async function sendSms(to: string | null | undefined, message: string): Promise<SendResult> {
  const cfg = smsConfig();
  if (!cfg.configured) return { ok: false, queued: true, error: "SMS gateway not configured" };
  if (!to) return { ok: false, error: "Recipient has no phone number" };
  try {
    const res = await fetch(cfg.url, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(cfg.key ? { Authorization: `Bearer ${cfg.key}` } : {}) },
      body: JSON.stringify({ to, message, sender: cfg.sender }),
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) return { ok: false, error: `SMS gateway returned HTTP ${res.status}` };
    return { ok: true, detail: `SMS gateway HTTP ${res.status}` };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message.slice(0, 300) : "SMS send failed" };
  }
}
