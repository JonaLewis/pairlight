import { z } from "zod";
import { sql } from "../db.js";
import { speakerEmail } from "./applications.js";
import { appLink, sendEmail, type Attachment } from "./email.js";
import { badRequest, conflict, DomainError, notFound } from "./errors.js";
import { buildIcs } from "./ics.js";
import { getProfile, setCompany } from "./people.js";
import { mySpeakerId } from "./speakers.js";
import { formatLabel } from "./taxonomy.js";

/**
 * Booking requests (V1): the hirer picks a format at its fixed price, proposes up to three talk times and,
 * optionally, a prep call. The speaker accepts, proposes other times, or declines. A counter goes back to the
 * hirer. Once both agree, the booking is confirmed and both sides get .ics invites by email.
 * Payment happens off-platform until V3, and contact details stay hidden: neither side's email is ever
 * returned by the API or put in an invite.
 *
 * sent (awaiting speaker) ⇄ countered (awaiting the other side) → booked → delivered
 *                         ↘ declined | expired (72 h without an answer) | cancelled
 */

export const RESPONSE_HOURS = 72;
export const PREP_MIN_DAYS_BEFORE = 2;
const DAY = 86_400_000;

const Slot = z.string().datetime({ offset: true });

export const CreateRequest = z
  .object({
    speaker_id: z.string().uuid(),
    format_id: z.string().uuid(),
    duration_min: z.number().int().min(15).max(480),
    delivery: z.enum(["virtual", "in_person"]),
    location: z.string().trim().max(200).nullish(),
    meeting_url: z.string().trim().url().max(500).nullish(),
    audience_size: z.number().int().min(1).max(10000),
    audience_desc: z.string().trim().max(500).default(""),
    goals: z.string().trim().max(2000).default(""),
    company_name: z.string().trim().min(1).max(160),
    talk_slots: z.array(Slot).min(1).max(3),
    prep_requested: z.boolean().default(false),
    prep_slots: z.array(Slot).max(3).default([]),
    search_id: z.string().uuid().nullish(),
  })
  .refine((r) => !r.prep_requested || r.prep_slots.length > 0, { message: "add at least one time for the prep call", path: ["prep_slots"] })
  .refine((r) => r.delivery === "virtual" || !!r.location, { message: "add a location for an in-person talk", path: ["location"] });

export const Respond = z.discriminatedUnion("action", [
  z.object({ action: z.literal("accept"), talk_start: Slot, prep_start: Slot.nullish() }),
  z.object({ action: z.literal("counter"), talk_slots: z.array(Slot).min(1).max(3), prep_slots: z.array(Slot).max(3).default([]), note: z.string().trim().max(500).default("") }),
  z.object({ action: z.literal("decline"), reason: z.string().trim().min(1).max(1000) }),
]);

interface RequestRow {
  id: string;
  hirer_id: string;
  speaker_id: string;
  format_kind: string;
  duration_min: number;
  delivery: "virtual" | "in_person";
  location: string | null;
  meeting_url: string | null;
  audience_size: number;
  audience_desc: string;
  goals: string;
  company_name: string;
  talk_slots: string[];
  prep_slots: string[];
  prep_requested: boolean;
  prep_duration_min: number;
  talk_start: Date | null;
  prep_start: Date | null;
  price_cents: number;
  status: string;
  awaiting: "speaker" | "hirer" | null;
  decline_reason: string | null;
  cancelled_by: string | null;
  expires_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

type Side = "hirer" | "speaker";

// ---------------------------------------------------------------------------------------------------------
// Validation of times

function checkSlots(talk: string[], prep: string[], leadDays: number, now: Date) {
  const earliest = new Date(now.getTime() + leadDays * DAY);
  for (const t of talk) {
    const d = new Date(t);
    if (d < now) throw badRequest("talk times must be in the future");
    if (d < earliest) throw badRequest(`this speaker needs at least ${leadDays} days' notice`);
  }
  const latestTalk = Math.max(...talk.map((t) => new Date(t).getTime()));
  for (const p of prep) {
    const d = new Date(p);
    if (d < now) throw badRequest("prep call times must be in the future");
    if (d.getTime() > latestTalk - PREP_MIN_DAYS_BEFORE * DAY) {
      throw badRequest(`the prep call should be at least ${PREP_MIN_DAYS_BEFORE} days before the talk`);
    }
  }
}

const sameInstant = (a: string, b: string) => new Date(a).getTime() === new Date(b).getTime();

// ---------------------------------------------------------------------------------------------------------
// Creating

export async function createRequest(hirerId: string, input: z.infer<typeof CreateRequest>, now = new Date()) {
  const [sp] = await sql<{ id: string; profile_id: string | null; full_name: string; lead_time_days: number }[]>`
    select id, profile_id, full_name, lead_time_days from speakers
    where id = ${input.speaker_id} and status = 'approved' and visibility = 'live'`;
  if (!sp) throw notFound();
  if (sp.profile_id === hirerId) throw badRequest("you can't book yourself");
  const [f] = await sql<{ id: string; kind: string; durations: number[]; delivery: string; audience_min: number; audience_max: number; price_cents: number }[]>`
    select id, kind, durations, delivery, audience_min, audience_max, price_cents from formats
    where id = ${input.format_id} and speaker_id = ${sp.id}`;
  if (!f) throw badRequest("that format isn't offered by this speaker");
  if (f.delivery !== "both" && f.delivery !== input.delivery) {
    throw badRequest(`this format is ${f.delivery === "virtual" ? "virtual only" : "in person only"}`);
  }
  if (!f.durations.includes(input.duration_min)) throw badRequest(`pick one of: ${f.durations.join(", ")} minutes`);
  checkSlots(input.talk_slots, input.prep_requested ? input.prep_slots : [], sp.lead_time_days, now);

  const hirer = await getProfile(hirerId);
  const orgId = await setCompany(hirer, input.company_name);
  const [r] = await sql<{ id: string }[]>`
    insert into booking_requests (
      hirer_id, org_id, speaker_id, format_id, format_kind, duration_min, delivery, location, meeting_url,
      audience_size, audience_desc, goals, company_name, talk_slots, prep_slots, prep_requested, price_cents,
      status, awaiting, expires_at, search_id)
    values (
      ${hirerId}, ${orgId}, ${sp.id}, ${f.id}, ${f.kind}, ${input.duration_min}, ${input.delivery}, ${input.location ?? null},
      ${input.meeting_url ?? null}, ${input.audience_size}, ${input.audience_desc}, ${input.goals}, ${input.company_name},
      ${sql.json(input.talk_slots)}, ${sql.json(input.prep_requested ? input.prep_slots : [])}, ${input.prep_requested},
      ${f.price_cents}, 'sent', 'speaker', ${new Date(now.getTime() + RESPONSE_HOURS * 3_600_000)}, ${input.search_id ?? null})
    returning id`;
  await logEvent(r.id, "hirer", "sent", {});
  const req = await load(r.id);
  await notify(req, "speaker", "request_new", `New booking request from ${req.company_name}`, [
    `${req.company_name} would like to book you for a ${describe(req)}.`,
    slotsText(req),
    req.goals ? `What they're hoping for:\n${req.goals}` : "",
    `Please accept a time, suggest others, or decline within ${RESPONSE_HOURS} hours:`,
    appLink(`/bookings/${req.id}`),
  ]);
  return view(hirerId, r.id);
}

// ---------------------------------------------------------------------------------------------------------
// Responding (either side, depending on whose turn it is)

export async function respond(userId: string, requestId: string, input: z.infer<typeof Respond>, now = new Date()) {
  const req = await load(requestId);
  const side = await sideOf(userId, req);
  if (!["sent", "countered"].includes(req.status)) throw conflict(`this request is ${req.status}`);
  if (req.awaiting !== side) throw conflict("waiting on the other side");
  const other: Side = side === "speaker" ? "hirer" : "speaker";

  if (input.action === "accept") {
    if (!req.talk_slots.some((s) => sameInstant(s, input.talk_start))) throw badRequest("pick one of the proposed talk times");
    let prep: string | null = null;
    if (req.prep_requested) {
      if (!input.prep_start) throw badRequest("pick a time for the prep call");
      if (!req.prep_slots.some((s) => sameInstant(s, input.prep_start!))) throw badRequest("pick one of the proposed prep call times");
      if (new Date(input.prep_start).getTime() > new Date(input.talk_start).getTime() - PREP_MIN_DAYS_BEFORE * DAY) {
        throw badRequest(`the prep call should be at least ${PREP_MIN_DAYS_BEFORE} days before the talk`);
      }
      prep = input.prep_start;
    }
    if (new Date(input.talk_start) < now) throw badRequest("that time has passed; suggest new times instead");
    const talkStart = new Date(input.talk_start);
    await sql`update booking_requests set status = 'booked', awaiting = null, expires_at = null,
                talk_start = ${talkStart}, prep_start = ${prep ? new Date(prep) : null}, updated_at = now()
              where id = ${req.id}`;
    await logEvent(req.id, side, "booked", { talk_start: input.talk_start, prep_start: prep });
    await sendInvites(await load(req.id));
  } else if (input.action === "counter") {
    const [sp] = await sql<{ lead_time_days: number }[]>`select lead_time_days from speakers where id = ${req.speaker_id}`;
    const prepSlots = req.prep_requested ? input.prep_slots : [];
    if (req.prep_requested && !prepSlots.length) throw badRequest("suggest at least one time for the prep call");
    // The speaker's own lead time doesn't bind their own suggestions.
    checkSlots(input.talk_slots, prepSlots, side === "hirer" ? sp.lead_time_days : 0, now);
    await sql`update booking_requests set status = 'countered', awaiting = ${other},
                talk_slots = ${sql.json(input.talk_slots)}, prep_slots = ${sql.json(prepSlots)},
                expires_at = ${new Date(now.getTime() + RESPONSE_HOURS * 3_600_000)}, updated_at = now()
              where id = ${req.id}`;
    await logEvent(req.id, side, "countered", { note: input.note });
    const updated = await load(req.id);
    await notify(updated, other, "request_countered", `New times suggested for your ${formatLabel(req.format_kind)}`, [
      `${side === "speaker" ? "The speaker" : updated.company_name} suggested different times for the ${describe(updated)}.`,
      slotsText(updated),
      input.note ? `Their note:\n${input.note}` : "",
      `Pick a time or suggest others within ${RESPONSE_HOURS} hours:`,
      appLink(`/bookings/${req.id}`),
    ]);
  } else {
    const status = side === "speaker" ? "declined" : "cancelled";
    await sql`update booking_requests set status = ${status}, awaiting = null, expires_at = null, decline_reason = ${input.reason},
                cancelled_by = ${side === "hirer" ? "hirer" : null}, updated_at = now()
              where id = ${req.id}`;
    await logEvent(req.id, side, status, { reason: input.reason });
    await notify(req, other, `request_${status}`, `Booking request ${status}: ${formatLabel(req.format_kind)}`, [
      side === "speaker"
        ? `The speaker can't take the ${describe(req)}.`
        : `${req.company_name} withdrew their request for the ${describe(req)}.`,
      `Reason: ${input.reason}`,
      side === "speaker" ? `Find similar speakers: ${appLink("/search")}` : "",
    ]);
  }
  return view(userId, req.id);
}

/** Either side can cancel an open or booked request. V3 adds the refund rule (full refund 3+ days out). */
export async function cancel(userId: string, requestId: string, reason: string) {
  const req = await load(requestId);
  const side = await sideOf(userId, req);
  if (!["sent", "countered", "booked"].includes(req.status)) throw conflict(`this request is ${req.status}`);
  if (!reason.trim()) throw badRequest("tell the other side why");
  await sql`update booking_requests set status = 'cancelled', cancelled_by = ${side}, decline_reason = ${reason},
              awaiting = null, expires_at = null, updated_at = now() where id = ${req.id}`;
  await logEvent(req.id, side, "cancelled", { reason });
  const other: Side = side === "speaker" ? "hirer" : "speaker";
  const wasBooked = req.status === "booked";
  const attachments = wasBooked ? invites(req, true) : [];
  await notify(req, other, "request_cancelled", `Cancelled: ${formatLabel(req.format_kind)} with ${side === "speaker" ? "your speaker" : req.company_name}`, [
    `The ${describe(req)} has been cancelled by the ${side}.`,
    `Reason: ${reason}`,
    wasBooked ? "The attached update removes it from your calendar." : "",
  ], attachments);
  if (wasBooked) {
    await notify(req, side, "request_cancelled_self", `You cancelled: ${formatLabel(req.format_kind)}`, [
      `We've let the other side know. The attached update removes it from your calendar.`,
    ], attachments);
  }
  return view(userId, req.id);
}

export const Logistics = z.object({ meeting_url: z.string().trim().url().max(500).nullable() });

/** The hirer adds or changes the video link; the speaker is emailed the new one. */
export async function setMeetingUrl(userId: string, requestId: string, input: z.infer<typeof Logistics>) {
  const req = await load(requestId);
  if ((await sideOf(userId, req)) !== "hirer") throw new DomainError(403, "only the company can change the link");
  if (!["sent", "countered", "booked"].includes(req.status)) throw conflict(`this request is ${req.status}`);
  await sql`update booking_requests set meeting_url = ${input.meeting_url}, updated_at = now() where id = ${req.id}`;
  await logEvent(req.id, "hirer", "link_updated", {});
  if (req.status === "booked" && input.meeting_url) {
    await notify(await load(req.id), "speaker", "meeting_link", `Video link for your ${formatLabel(req.format_kind)}`, [
      `${req.company_name} added the video link for your ${describe(req)}:`,
      input.meeting_url,
    ]);
  }
  return view(userId, req.id);
}

/** After the talk, either side marks it delivered (V3 releases the speaker's payout on this). */
export async function markDelivered(userId: string, requestId: string, now = new Date()) {
  const req = await load(requestId);
  const side = await sideOf(userId, req);
  if (req.status !== "booked") throw conflict(`this request is ${req.status}`);
  if (!req.talk_start || req.talk_start > now) throw conflict("the talk hasn't happened yet");
  await sql`update booking_requests set status = 'delivered', updated_at = now() where id = ${req.id}`;
  await logEvent(req.id, side, "delivered", {});
  return view(userId, req.id);
}

// ---------------------------------------------------------------------------------------------------------
// Jobs

/** Open requests with no answer in 72 hours expire; the hirer is told and pointed at similar speakers. */
export async function expireRequests(now = new Date()) {
  const due = await sql<{ id: string }[]>`
    update booking_requests set status = 'expired', awaiting = null, updated_at = now()
    where status in ('sent', 'countered') and expires_at < ${now}
    returning id`;
  for (const { id } of due) {
    await logEvent(id, "system", "expired", {});
    const req = await load(id);
    await notify(req, "hirer", "request_expired", `Your request expired: ${formatLabel(req.format_kind)}`, [
      `Your request for a ${describe(req)} expired without an answer.`,
      `Find similar speakers: ${appLink("/search")}`,
    ]);
  }
  return due.length;
}

// ---------------------------------------------------------------------------------------------------------
// Reading

export async function listMine(userId: string) {
  const speakerId = await mySpeakerId(userId);
  const rows = await sql<(RequestRow & { speaker_name: string; speaker_slug: string; speaker_photo: string | null })[]>`
    select r.*, to_json(r.talk_slots) as talk_slots, s.full_name as speaker_name, s.slug as speaker_slug, s.photo_url as speaker_photo
    from booking_requests r join speakers s on s.id = r.speaker_id
    where r.hirer_id = ${userId} or r.speaker_id = ${speakerId}
    order by r.updated_at desc limit 200`;
  return rows.map((r) => summary(r, r.hirer_id === userId ? "hirer" : "speaker"));
}

export async function view(userId: string, requestId: string) {
  const req = await load(requestId);
  const side = await sideOf(userId, req);
  const [s] = await sql<{ full_name: string; slug: string; photo_url: string | null; headline: string }[]>`
    select full_name, slug, photo_url, headline from speakers where id = ${req.speaker_id}`;
  const events = await sql`select actor, kind, detail, created_at from booking_events where request_id = ${req.id} order by id`;
  return {
    ...summary({ ...req, speaker_name: s.full_name, speaker_slug: s.slug, speaker_photo: s.photo_url }, side),
    speaker_headline: s.headline,
    location: req.location,
    meeting_url: req.meeting_url,
    audience_desc: req.audience_desc,
    goals: req.goals,
    talk_slots: req.talk_slots,
    prep_slots: req.prep_slots,
    prep_duration_min: req.prep_duration_min,
    decline_reason: req.decline_reason,
    cancelled_by: req.cancelled_by,
    events,
  };
}

function summary(r: RequestRow & { speaker_name: string; speaker_slug: string; speaker_photo: string | null }, side: Side) {
  return {
    id: r.id,
    my_side: side,
    your_turn: r.awaiting === side,
    status: r.status,
    awaiting: r.awaiting,
    speaker: { id: r.speaker_id, name: r.speaker_name, slug: r.speaker_slug, photo_url: r.speaker_photo },
    company_name: r.company_name,
    format_kind: r.format_kind,
    duration_min: r.duration_min,
    delivery: r.delivery,
    audience_size: r.audience_size,
    price_cents: r.price_cents,
    prep_requested: r.prep_requested,
    talk_start: r.talk_start,
    prep_start: r.prep_start,
    next_slot: r.talk_slots?.[0] ?? null,
    expires_at: r.expires_at,
    created_at: r.created_at,
    updated_at: r.updated_at,
  };
}

async function load(id: string): Promise<RequestRow> {
  const [r] = await sql<RequestRow[]>`
    select *, to_json(talk_slots) as talk_slots, to_json(prep_slots) as prep_slots from booking_requests where id = ${id}`;
  if (!r) throw notFound();
  return r;
}

async function sideOf(userId: string, r: RequestRow): Promise<Side> {
  if (r.hirer_id === userId) return "hirer";
  if ((await mySpeakerId(userId)) === r.speaker_id) return "speaker";
  // Admins can read any request (the console), but never act on one.
  const p = await getProfile(userId);
  if (p.role === "admin") throw new DomainError(403, "admins can view requests in the console");
  throw notFound();
}

export async function adminList(status?: string) {
  return sql`
    select r.id, r.status, r.awaiting, r.company_name, r.format_kind, r.duration_min, r.price_cents, r.talk_start,
           r.prep_requested, r.prep_start, r.expires_at, r.created_at, r.updated_at, s.full_name as speaker_name, s.slug as speaker_slug,
           p.email as hirer_email, p.full_name as hirer_name
    from booking_requests r join speakers s on s.id = r.speaker_id join profiles p on p.id = r.hirer_id
    where ${status ? sql`r.status = ${status}` : sql`true`}
    order by r.updated_at desc limit 300`;
}

// ---------------------------------------------------------------------------------------------------------
// Email and invites

async function logEvent(requestId: string, actor: Side | "system" | "admin", kind: string, detail: object) {
  await sql`insert into booking_events (request_id, actor, kind, detail) values (${requestId}, ${actor}, ${kind}, ${sql.json(detail as Record<string, string>)})`;
}

async function emailFor(r: RequestRow, side: Side): Promise<string | null> {
  if (side === "speaker") return speakerEmail(r.speaker_id);
  return (await getProfile(r.hirer_id)).email;
}

async function notify(r: RequestRow, to: Side, template: string, subject: string, paragraphs: string[], attachments: Attachment[] = []) {
  const address = await emailFor(r, to);
  if (!address) return;
  await sendEmail({
    to: address,
    template,
    subject,
    relatedId: r.id,
    text: [...paragraphs.filter(Boolean), "The Pairlight team"].join("\n\n"),
    attachments,
  });
}

function describe(r: RequestRow) {
  const where = r.delivery === "virtual" ? "virtual" : `in-person (${r.location})`;
  return `${r.duration_min}-minute ${formatLabel(r.format_kind).toLowerCase()} (${where}) for ${r.audience_size} people at $${(r.price_cents / 100).toLocaleString("en-US")}`;
}

function slotsText(r: RequestRow) {
  const fmt = (s: string) => new Date(s).toUTCString().replace(":00 GMT", " UTC");
  const talk = `Talk times:\n${r.talk_slots.map((s) => `• ${fmt(s)}`).join("\n")}`;
  const prep = r.prep_requested ? `\n\nPrep call (${r.prep_duration_min} minutes):\n${r.prep_slots.map((s) => `• ${fmt(s)}`).join("\n")}` : "";
  return talk + prep + "\n\nTimes are shown in UTC here; open the request to see them in your time zone.";
}

function invites(r: RequestRow, cancelled = false): Attachment[] {
  if (!r.talk_start) return [];
  const seq = cancelled ? 1 : 0;
  const details = [
    `${formatLabel(r.format_kind)} for ${r.company_name}, ${r.audience_size} people.`,
    r.goals ? `Goals: ${r.goals}` : "",
    `Request: ${appLink(`/bookings/${r.id}`)}`,
  ].filter(Boolean).join("\n\n");
  const out: Attachment[] = [
    {
      filename: "pairlight-talk.ics",
      contentType: "text/calendar",
      content: buildIcs({
        uid: `${r.id}-talk@pairlight`,
        start: r.talk_start,
        end: new Date(r.talk_start.getTime() + r.duration_min * 60_000),
        title: `Pairlight: ${formatLabel(r.format_kind)} for ${r.company_name}`,
        description: details,
        location: r.delivery === "in_person" ? r.location : r.meeting_url,
        url: r.meeting_url,
        sequence: seq,
        cancelled,
      }),
    },
  ];
  if (r.prep_requested && r.prep_start) {
    out.push({
      filename: "pairlight-prep-call.ics",
      contentType: "text/calendar",
      content: buildIcs({
        uid: `${r.id}-prep@pairlight`,
        start: r.prep_start,
        end: new Date(r.prep_start.getTime() + r.prep_duration_min * 60_000),
        title: `Pairlight prep call: ${r.company_name}`,
        description: `Prep call before the ${formatLabel(r.format_kind).toLowerCase()}: audience, goals and logistics.\n\nRequest: ${appLink(`/bookings/${r.id}`)}`,
        location: r.meeting_url,
        url: r.meeting_url,
        sequence: seq,
        cancelled,
      }),
    });
  }
  return out;
}

async function sendInvites(r: RequestRow) {
  const attachments = invites(r);
  const when = r.talk_start!.toUTCString().replace(":00 GMT", " UTC");
  const prep = r.prep_start ? `\n\nPrep call: ${r.prep_start.toUTCString().replace(":00 GMT", " UTC")}` : "";
  const link = r.meeting_url
    ? `Video link: ${r.meeting_url}`
    : r.delivery === "virtual"
      ? "The company will add a video link to the request before the talk."
      : `Location: ${r.location}`;
  for (const side of ["hirer", "speaker"] as const) {
    await notify(r, side, "booking_confirmed", `Confirmed: ${formatLabel(r.format_kind)} on ${r.talk_start!.toDateString()}`, [
      `Your ${describe(r)} is confirmed.`,
      `Talk: ${when}${prep}`,
      link,
      `The calendar invites are attached. The Pairlight team will follow up about payment.`,
      appLink(`/bookings/${r.id}`),
    ], attachments);
  }
}
