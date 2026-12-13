import { z } from "zod";
import { sql } from "../db.js";
import { appLink, sendEmail } from "./email.js";
import { badRequest, conflict, DomainError, notFound } from "./errors.js";
import { getProfile } from "./people.js";
import { EDITABLE, createSpeaker, missingForSubmit, mySpeakerId, saveDraft, speakerDetail, type DraftInput } from "./speakers.js";

/**
 * The speaker application: two colleague references, submission, the reference form, reminders,
 * the Pairlight team's review, and seeded speakers (invited by the team; no references, still reviewed).
 *
 * States: draft → submitted → reference_pending → in_review → approved | rejected | changes_requested.
 * Seeded speakers go straight from draft to in_review.
 */

export const ReferenceInput = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().toLowerCase().email().max(200),
  relationship: z.enum(["manager", "peer", "report", "client", "teammate", "coach"]),
  company: z.string().trim().min(1).max(120),
  context: z.string().trim().max(300).default(""),
});
export type ReferenceInput = z.infer<typeof ReferenceInput>;

const REMINDER_DAYS = [3, 7];
const EXPIRE_DAYS = 14;

async function requireMine(userId: string) {
  const id = await mySpeakerId(userId);
  if (!id) throw notFound();
  return id;
}

async function activeReferences(speakerId: string) {
  return sql<{ id: string; email: string; status: string }[]>`
    select id, email, status from speaker_references where speaker_id = ${speakerId} and status not in ('replaced', 'expired')`;
}

// ---------------------------------------------------------------------------------------------------------
// References, before and after submitting

export async function addReference(userId: string, input: ReferenceInput) {
  const speakerId = await requireMine(userId);
  const d = await speakerDetail(speakerId);
  if (d.is_seed) throw badRequest("invited speakers don't need references");
  if (!["draft", "changes_requested"].includes(d.status)) throw conflict("references can only be added before you submit");
  const active = await activeReferences(speakerId);
  if (active.length >= 2) throw conflict("you already have two references; remove one first");
  await assertUsableReference(userId, speakerId, input.email);
  await sql`insert into speaker_references (speaker_id, name, email, relationship, company, context)
            values (${speakerId}, ${input.name}, ${input.email.toLowerCase()}, ${input.relationship}, ${input.company}, ${input.context})`;
  return speakerDetail(speakerId);
}

export async function removeReference(userId: string, referenceId: string) {
  const speakerId = await requireMine(userId);
  const [r] = await sql<{ status: string }[]>`
    select status from speaker_references where id = ${referenceId} and speaker_id = ${speakerId}`;
  if (!r) throw notFound();
  if (r.status !== "pending") throw conflict("this colleague has already been emailed; replace them instead");
  await sql`delete from speaker_references where id = ${referenceId}`;
  return speakerDetail(speakerId);
}

/** Swap a colleague who hasn't answered (or whose request expired) for someone else, and email the new one. */
export async function replaceReference(userId: string, referenceId: string, input: ReferenceInput) {
  const speakerId = await requireMine(userId);
  const [r] = await sql<{ status: string }[]>`
    select status from speaker_references where id = ${referenceId} and speaker_id = ${speakerId}`;
  if (!r) throw notFound();
  if (!["invited", "expired"].includes(r.status)) throw conflict("only a colleague who hasn't replied can be replaced");
  await assertUsableReference(userId, speakerId, input.email, referenceId);
  const [n] = await sql<{ id: string }[]>`
    insert into speaker_references (speaker_id, name, email, relationship, company, context)
    values (${speakerId}, ${input.name}, ${input.email.toLowerCase()}, ${input.relationship}, ${input.company}, ${input.context})
    returning id`;
  await sql`update speaker_references set status = 'replaced' where id = ${referenceId}`;
  await inviteReference(n.id);
  await refreshCredentialFlags(speakerId);
  return speakerDetail(speakerId);
}

async function assertUsableReference(userId: string, speakerId: string, rawEmail: string, replacing?: string) {
  const email = rawEmail.toLowerCase();
  const p = await getProfile(userId);
  const [priv] = await sql<{ contact_email: string | null }[]>`select contact_email from speaker_private where speaker_id = ${speakerId}`;
  const own = [p.email, priv?.contact_email].filter(Boolean).map((e) => e!.toLowerCase());
  if (own.includes(email)) throw badRequest("a reference has to be a colleague, not you");
  const [dup] = await sql`
    select 1 from speaker_references where speaker_id = ${speakerId} and lower(email) = ${email}
      and status not in ('replaced', 'expired') and id is distinct from ${replacing ?? null}`;
  if (dup) throw badRequest("you've already added this colleague");
}

// ---------------------------------------------------------------------------------------------------------
// Submitting

export async function submitApplication(userId: string) {
  const speakerId = await requireMine(userId);
  const d = await speakerDetail(speakerId);
  if (!["draft", "changes_requested"].includes(d.status)) throw conflict("this application has already been submitted");
  const missing = missingForSubmit(d);
  if (missing.length) throw new DomainError(400, `Still needed: ${missing.join(", ")}`);

  // A resubmission after "changes requested" keeps references that already answered.
  const answered = d.references.filter((r) => r.status === "responded").length;
  const next = d.is_seed || answered >= 2 ? "in_review" : "reference_pending";
  await sql`update speakers set status = ${next}, submitted_at = now(), updated_at = now() where id = ${speakerId}`;
  await sql`update speaker_private set review_message = null where speaker_id = ${speakerId}`;
  for (const r of d.references) if (r.status === "pending") await inviteReference(r.id);
  await refreshCredentialFlags(speakerId);
  return speakerDetail(speakerId);
}

async function inviteReference(referenceId: string) {
  const [r] = await sql<{ id: string; name: string; email: string; token: string; speaker_name: string; relationship: string }[]>`
    update speaker_references r set status = 'invited', invited_at = now()
    from speakers s where r.id = ${referenceId} and s.id = r.speaker_id
    returning r.id, r.name, r.email, r.token, s.full_name as speaker_name, r.relationship`;
  await sendEmail({
    to: r.email,
    template: "reference_invite",
    subject: `${r.speaker_name} listed you as a reference on Pairlight`,
    relatedId: r.id,
    text: [
      `Hi ${firstName(r.name)},`,
      `${r.speaker_name} has applied to speak on Pairlight, a curated marketplace where companies book speakers for team talks on AI, leadership and upskilling. They listed you as a colleague who can vouch for their work.`,
      `Could you take two minutes to confirm you worked together and, if you like, write a short testimonial (2 to 4 sentences)?`,
      appLink(`/reference/${r.token}`),
      `You choose whether your testimonial can appear on their profile. We never share your email address.`,
      `Thank you,\nThe Pairlight team`,
    ].join("\n\n"),
  });
}

// ---------------------------------------------------------------------------------------------------------
// The colleague's form (public, by token)

export async function referenceForm(token: string) {
  const [r] = await sql<{ name: string; relationship: string; company: string; context: string; status: string; speaker_name: string; headline: string }[]>`
    select r.name, r.relationship, r.company, r.context, r.status, s.full_name as speaker_name, s.headline
    from speaker_references r join speakers s on s.id = r.speaker_id where r.token = ${token}`;
  if (!r || r.status === "replaced") throw notFound();
  return r;
}

export const ReferenceAnswer = z.object({
  confirmed: z.boolean(),
  testimonial: z.string().trim().max(1200).default(""),
  show_publicly: z.boolean().default(false),
});

export async function answerReference(token: string, input: z.infer<typeof ReferenceAnswer>) {
  const [r] = await sql<{ id: string; speaker_id: string; status: string }[]>`
    select id, speaker_id, status from speaker_references where token = ${token}`;
  if (!r || r.status === "replaced") throw notFound();
  if (r.status === "responded") throw conflict("thanks, we already have your answer");
  await sql`update speaker_references set status = 'responded', confirmed = ${input.confirmed},
              testimonial = ${input.testimonial || null}, show_publicly = ${input.confirmed && input.show_publicly},
              responded_at = now()
            where id = ${r.id}`;
  await advanceIfReferencesDone(r.speaker_id);
  return { ok: true };
}

/** Once both active references have answered, the application moves to the review queue. */
async function advanceIfReferencesDone(speakerId: string) {
  const refs = await activeReferences(speakerId);
  if (refs.length >= 2 && refs.every((r) => r.status === "responded")) {
    await sql`update speakers set status = 'in_review', updated_at = now()
              where id = ${speakerId} and status = 'reference_pending'`;
  }
}

// ---------------------------------------------------------------------------------------------------------
// Reminders (job): at 3 and 7 days; after 14 days the request expires and the speaker is asked for someone else.

export async function runReferenceReminders(now = new Date()) {
  const due = await sql<{ id: string; name: string; email: string; token: string; invited_at: Date; reminders_sent: number; speaker_id: string; speaker_name: string }[]>`
    select r.id, r.name, r.email, r.token, r.invited_at, r.reminders_sent, r.speaker_id, s.full_name as speaker_name
    from speaker_references r join speakers s on s.id = r.speaker_id
    where r.status = 'invited' and s.status = 'reference_pending'`;
  for (const r of due) {
    const days = (now.getTime() - r.invited_at.getTime()) / 86_400_000;
    if (days >= EXPIRE_DAYS) {
      await sql`update speaker_references set status = 'expired' where id = ${r.id}`;
      await notifySpeakerReferenceExpired(r.speaker_id, r.name);
    } else if (r.reminders_sent < REMINDER_DAYS.length && days >= REMINDER_DAYS[r.reminders_sent]) {
      await sql`update speaker_references set reminders_sent = reminders_sent + 1, last_reminded_at = now() where id = ${r.id}`;
      await sendEmail({
        to: r.email,
        template: "reference_reminder",
        subject: `Reminder: a quick reference for ${r.speaker_name}`,
        relatedId: r.id,
        text: [
          `Hi ${firstName(r.name)},`,
          `${r.speaker_name} is waiting on your reference to finish their Pairlight application. It takes about two minutes:`,
          appLink(`/reference/${r.token}`),
          `Thank you,\nThe Pairlight team`,
        ].join("\n\n"),
      });
    }
  }
}

async function notifySpeakerReferenceExpired(speakerId: string, refName: string) {
  const to = await speakerEmail(speakerId);
  if (!to) return;
  await sendEmail({
    to,
    template: "reference_expired",
    subject: "One of your references hasn't replied",
    relatedId: speakerId,
    text: [
      `${refName} hasn't answered our reference request after two weeks.`,
      `You can add a different colleague from your application and we'll email them right away:`,
      appLink("/apply"),
      `The Pairlight team`,
    ].join("\n\n"),
  });
}

// ---------------------------------------------------------------------------------------------------------
// Credential checks for the reviewer. These only flag; a person always decides.

const FREE_MAIL = new Set([
  "gmail.com", "googlemail.com", "yahoo.com", "hotmail.com", "outlook.com", "live.com", "icloud.com", "me.com",
  "aol.com", "proton.me", "protonmail.com", "gmx.com", "mail.com",
]);

export function referenceFlags(r: { name: string; email: string; company: string }): string[] {
  const flags: string[] = [];
  const domain = r.email.split("@")[1]?.toLowerCase() ?? "";
  if (FREE_MAIL.has(domain)) {
    flags.push(`${r.name} used a personal email (${domain}), not a work address`);
  } else {
    const words = r.company.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && !["inc", "llc", "the", "corp", "company", "club", "team"].includes(w));
    const root = domain.split(".").slice(-2, -1)[0] ?? domain;
    if (words.length && !words.some((w) => domain.includes(w) || root.includes(w) || w.includes(root))) {
      flags.push(`${r.name}'s email domain (${domain}) doesn't obviously match "${r.company}"`);
    }
  }
  return flags;
}

export async function refreshCredentialFlags(speakerId: string) {
  const refs = await sql<{ name: string; email: string; company: string }[]>`
    select name, email, company from speaker_references where speaker_id = ${speakerId} and status not in ('replaced')`;
  const flags = refs.flatMap(referenceFlags);
  const domains = refs.map((r) => r.email.split("@")[1]);
  if (refs.length >= 2 && new Set(refs.map((r) => r.email)).size < refs.length) flags.push("the two references share an email address");
  if (refs.length >= 2 && domains.every((d) => FREE_MAIL.has(d))) flags.push("neither reference used a work email");
  await sql`update speaker_private set credential_flags = ${sql.json(flags)} where speaker_id = ${speakerId}`;
}

// ---------------------------------------------------------------------------------------------------------
// Review (admins)

export async function reviewQueue(status?: string) {
  return sql`
    select s.id, s.slug, s.full_name, s.headline, s.field, s.status, s.is_seed, s.submitted_at, s.updated_at,
           p.credential_flags,
           (select count(*) from speaker_references r where r.speaker_id = s.id and r.status = 'responded')::int as references_answered,
           (select count(*) from speaker_references r where r.speaker_id = s.id and r.status not in ('replaced'))::int as references_total
    from speakers s join speaker_private p on p.speaker_id = s.id
    where ${status ? sql`s.status = ${status}` : sql`s.status in ('submitted', 'reference_pending', 'in_review')`}
    order by s.submitted_at nulls last, s.created_at`;
}

/** Everything a reviewer needs, including reference answers and private fields. */
export async function reviewDetail(speakerId: string) {
  const d = await speakerDetail(speakerId);
  const [priv] = await sql`
    select contact_email, contact_phone, reviewer_notes, review_message, credential_flags, invite_email, invited_at, reviewed_at
    from speaker_private where speaker_id = ${speakerId}`;
  const references = await sql`
    select id, name, email, relationship, company, context, status, confirmed, testimonial, show_publicly,
           invited_at, responded_at, reminders_sent
    from speaker_references where speaker_id = ${speakerId} order by created_at`;
  return { ...d, ...priv, references };
}

export const Decision = z.object({
  decision: z.enum(["approve", "reject", "request_changes"]),
  message: z.string().trim().max(2000).default(""),
  notes: z.string().trim().max(4000).optional(),
});

export async function decide(adminId: string, speakerId: string, input: z.infer<typeof Decision>) {
  const d = await speakerDetail(speakerId);
  if (!["submitted", "reference_pending", "in_review"].includes(d.status)) throw conflict(`can't review a ${d.status} application`);
  if (input.decision !== "approve" && !input.message) throw badRequest("tell the speaker why");
  const status = { approve: "approved", reject: "rejected", request_changes: "changes_requested" }[input.decision];
  await sql`update speakers set status = ${status}, updated_at = now(),
              approved_at = ${input.decision === "approve" ? sql`now()` : sql`approved_at`}
            where id = ${speakerId}`;
  await sql`update speaker_private set review_message = ${input.message || null}, reviewed_by = ${adminId}, reviewed_at = now(),
              reviewer_notes = coalesce(${input.notes ?? null}, reviewer_notes)
            where speaker_id = ${speakerId}`;
  const to = await speakerEmail(speakerId);
  if (to) {
    const copy = {
      approve: {
        subject: "You're live on Pairlight",
        body: [`Your Pairlight profile is approved and live. Companies can now find you and send booking requests.`, appLink(`/s/${d.slug}`)],
      },
      request_changes: {
        subject: "A few changes before your Pairlight profile goes live",
        body: [`Thanks for applying. Our team asked for a few changes:`, input.message, `Update your application here and resubmit:`, appLink("/apply")],
      },
      reject: {
        subject: "Your Pairlight application",
        body: [`Thank you for applying to speak on Pairlight. We're not able to approve your profile right now.`, input.message],
      },
    }[input.decision];
    await sendEmail({ to, template: `review_${input.decision}`, subject: copy.subject, relatedId: speakerId, text: [...copy.body, "The Pairlight team"].join("\n\n") });
  }
  return reviewDetail(speakerId);
}

// ---------------------------------------------------------------------------------------------------------
// Seeded speakers: the team drafts a profile and sends a personal invite link. No references needed.

export const SeedInput = z.object({
  full_name: z.string().trim().min(1).max(120),
  invite_email: z.string().trim().toLowerCase().email(),
  send_invite: z.boolean().default(true),
});

export async function createSeedSpeaker(input: z.infer<typeof SeedInput>, draft?: DraftInput) {
  const id = await createSpeaker({ fullName: input.full_name, profileId: null, isSeed: true, contactEmail: input.invite_email });
  const token = (await import("node:crypto")).randomBytes(24).toString("hex");
  await sql`update speaker_private set invite_token = ${token}, invite_email = ${input.invite_email}, invited_at = now()
            where speaker_id = ${id}`;
  if (draft) await saveDraft(id, draft);
  if (input.send_invite) await sendSeedInvite(id);
  return { ...(await reviewDetail(id)), invite_url: appLink(`/invite/${token}`) };
}

export async function sendSeedInvite(speakerId: string) {
  const [s] = await sql<{ full_name: string; invite_token: string | null; invite_email: string | null; profile_id: string | null }[]>`
    select s.full_name, p.invite_token, p.invite_email, s.profile_id from speakers s join speaker_private p on p.speaker_id = s.id
    where s.id = ${speakerId} and s.is_seed`;
  if (!s?.invite_token || !s.invite_email) throw notFound();
  if (s.profile_id) throw conflict("this invite has already been claimed");
  await sendEmail({
    to: s.invite_email,
    template: "seed_invite",
    subject: "Your invitation to speak on Pairlight",
    relatedId: speakerId,
    text: [
      `Hi ${firstName(s.full_name)},`,
      `You're invited to be one of the first speakers on Pairlight, where US companies book tech and sports speakers for team talks on AI, leadership and upskilling.`,
      `We've started your profile. Sign in with this link to review it, add your formats and prices, and submit. As an invited speaker you don't need references.`,
      appLink(`/invite/${s.invite_token}`),
      `The Pairlight team`,
    ].join("\n\n"),
  });
}

export async function inviteInfo(token: string) {
  const [s] = await sql<{ full_name: string; claimed: boolean }[]>`
    select s.full_name, s.profile_id is not null as claimed from speaker_private p join speakers s on s.id = p.speaker_id
    where p.invite_token = ${token}`;
  if (!s) throw notFound();
  return s;
}

/** Attach a seeded speaker profile to the signed-in person who opened the invite. */
export async function claimInvite(userId: string, token: string) {
  const [s] = await sql<{ id: string; profile_id: string | null }[]>`
    select s.id, s.profile_id from speaker_private p join speakers s on s.id = p.speaker_id where p.invite_token = ${token}`;
  if (!s) throw notFound();
  if (s.profile_id === userId) return speakerDetail(s.id);
  if (s.profile_id) throw conflict("this invite has already been used");
  if (await mySpeakerId(userId)) throw conflict("you already have a speaker profile");
  await sql`update speakers set profile_id = ${userId}, updated_at = now() where id = ${s.id}`;
  await sql`update profiles set role = 'speaker' where id = ${userId} and role = 'hirer'`;
  return speakerDetail(s.id);
}

/** Admins can edit any profile, e.g. to draft a seeded speaker before they claim it. */
export async function adminSaveDraft(speakerId: string, input: DraftInput) {
  const d = await speakerDetail(speakerId);
  if (!EDITABLE.includes(d.status) && d.status !== "in_review") throw conflict(`can't edit a ${d.status} profile`);
  await saveDraft(speakerId, input);
  return reviewDetail(speakerId);
}

// ---------------------------------------------------------------------------------------------------------

export async function speakerEmail(speakerId: string): Promise<string | null> {
  const [r] = await sql<{ email: string | null }[]>`
    select coalesce(p.contact_email, pr.email) as email from speaker_private p
    join speakers s on s.id = p.speaker_id left join profiles pr on pr.id = s.profile_id
    where p.speaker_id = ${speakerId}`;
  return r?.email ?? null;
}

const firstName = (n: string) => n.trim().split(/\s+/)[0] || "there";
