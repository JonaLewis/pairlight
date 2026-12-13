import { env } from "../env.js";
import { sql } from "../db.js";

export interface Attachment {
  filename: string;
  content: string; // plain text (e.g. an .ics file); base64-encoded on the way out
  contentType?: string;
}

export interface Email {
  to: string;
  template: string; // e.g. "reference_invite"; logged, never shown
  subject: string;
  text: string;
  relatedId?: string;
  attachments?: Attachment[];
}

/** Emails "sent" while EMAIL=off or no RESEND_API_KEY is set. Tests read this; dev logs it. */
export const outbox: Email[] = [];

const live = () => env.EMAIL === "on" && !!env.RESEND_API_KEY;

/**
 * Send a transactional email through Resend (https://resend.com/docs/api-reference/emails/send-email).
 * Never throws: a failed send is logged in email_log so the action that triggered it still completes.
 */
export async function sendEmail(e: Email): Promise<void> {
  let providerId: string | null = null;
  let error: string | null = null;
  if (!live()) {
    outbox.push(e);
    if (env.EMAIL === "on") console.log(`[email:dev] to=${e.to} subject="${e.subject}"\n${e.text}\n`);
    providerId = "dev";
  } else {
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
        body: JSON.stringify({
          from: env.EMAIL_FROM,
          to: [e.to],
          subject: e.subject,
          text: e.text,
          html: toHtml(e.text),
          attachments: e.attachments?.map((a) => ({
            filename: a.filename,
            content: Buffer.from(a.content).toString("base64"),
            content_type: a.contentType,
          })),
        }),
      });
      const body = (await res.json().catch(() => ({}))) as { id?: string; message?: string };
      if (!res.ok) error = body.message ?? `HTTP ${res.status}`;
      providerId = body.id ?? null;
    } catch (err) {
      error = err instanceof Error ? err.message : String(err);
    }
  }
  if (error) console.error(`email ${e.template} to ${e.to} failed: ${error}`);
  await sql`insert into email_log (to_email, template, subject, related_id, provider_id, error)
            values (${e.to}, ${e.template}, ${e.subject}, ${e.relatedId ?? null}, ${providerId}, ${error})`;
}

/** Minimal, dark-mode-safe HTML version of a plain-text email: paragraphs and bare links. */
function toHtml(text: string): string {
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const body = text
    .split(/\n{2,}/)
    .map((p) => `<p>${esc(p).replace(/(https?:\/\/\S+)/g, '<a href="$1">$1</a>').replace(/\n/g, "<br>")}</p>`)
    .join("");
  return `<div style="font-family:Inter,system-ui,sans-serif;font-size:15px;line-height:1.55;max-width:560px">${body}</div>`;
}

export const appLink = (path: string) => `${env.APP_URL.replace(/\/$/, "")}${path}`;

/** "Pairlight <hello@x.com>" → "hello@x.com" */
export const senderAddress = () => env.EMAIL_FROM.match(/<([^>]+)>/)?.[1] ?? env.EMAIL_FROM;
