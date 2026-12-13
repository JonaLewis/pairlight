import { randomBytes } from "node:crypto";
import { z } from "zod";
import { sql } from "../db.js";
import { badRequest, conflict, notFound } from "./errors.js";
import { getProfile, validTimeZone } from "./people.js";
import { FORMAT_IDS, SENIORITY_IDS, listTopics, type FormatKind, type Seniority } from "./taxonomy.js";

// ---------------------------------------------------------------------------------------------------------
// Input: the speaker application / profile editor (also used by admins drafting a seeded speaker)

const Time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const Day = z.enum(["mon", "tue", "wed", "thu", "fri", "sat", "sun"]);

export const VideoInput = z.object({
  url: z.string().trim().url().max(500),
  title: z.string().trim().max(120).nullish(),
  is_featured: z.boolean().default(false),
});

export const FormatInput = z
  .object({
    kind: z.enum(FORMAT_IDS),
    durations: z.array(z.number().int().min(15).max(480)).min(1).max(6),
    delivery: z.enum(["virtual", "in_person", "both"]),
    audience_min: z.number().int().min(1).max(10000).default(10),
    audience_max: z.number().int().min(1).max(10000).default(300),
    price_usd: z.number().int().min(100).max(250000),
  })
  .refine((f) => f.audience_max >= f.audience_min, "audience_max must be at least audience_min");

export const DraftInput = z.object({
  full_name: z.string().trim().max(120).optional(),
  headline: z.string().trim().max(140).optional(),
  field: z.enum(["tech", "sports"]).nullable().optional(),
  photo_url: z.string().trim().url().max(500).nullable().optional(),
  location: z.string().trim().max(120).nullable().optional(),
  time_zone: z.string().max(64).optional(),
  bio_short: z.string().trim().max(600).optional(),
  bio_long: z.string().trim().max(5000).optional(),
  links: z.array(z.object({ label: z.string().trim().max(60), url: z.string().trim().url().max(500) })).max(8).optional(),
  seniority: z.enum(SENIORITY_IDS).nullable().optional(),
  years_experience: z.number().int().min(0).max(70).nullable().optional(),
  past_clients: z.array(z.string().trim().min(1).max(80)).max(20).optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(12).optional(),
  travels: z.boolean().optional(),
  travel_cities: z.array(z.string().trim().min(1).max(80)).max(20).optional(),
  weekly_hours: z.record(Day, z.array(z.tuple([Time, Time])).max(4)).optional(),
  blackout_dates: z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).max(200).optional(),
  lead_time_days: z.number().int().min(0).max(365).optional(),
  max_per_month: z.number().int().min(1).max(60).nullable().optional(),
  contact_email: z.string().trim().email().max(200).nullable().optional(),
  contact_phone: z.string().trim().max(40).nullable().optional(),
  topics: z.array(z.object({ id: z.string(), angle: z.string().trim().max(140).nullish() })).max(8).optional(),
  formats: z.array(FormatInput).max(6).optional(),
  videos: z.array(VideoInput).max(5).optional(),
});
export type DraftInput = z.infer<typeof DraftInput>;

export function videoSource(url: string): "youtube" | "vimeo" | null {
  const host = new URL(url).hostname.replace(/^www\.|^m\./, "");
  if (["youtube.com", "youtu.be"].includes(host)) return "youtube";
  if (["vimeo.com", "player.vimeo.com"].includes(host)) return "vimeo";
  return null;
}

// ---------------------------------------------------------------------------------------------------------
// Reading

export interface SpeakerRow {
  id: string;
  profile_id: string | null;
  slug: string;
  full_name: string;
  headline: string;
  field: "tech" | "sports" | null;
  photo_url: string | null;
  location: string | null;
  time_zone: string;
  bio_short: string;
  bio_long: string;
  links: { label: string; url: string }[];
  seniority: Seniority | null;
  years_experience: number | null;
  past_clients: string[];
  tags: string[];
  travels: boolean;
  travel_cities: string[];
  status: string;
  visibility: "live" | "paused";
  is_seed: boolean;
  weekly_hours: Record<string, [string, string][]>;
  blackout_dates: string[];
  lead_time_days: number;
  max_per_month: number | null;
  submitted_at: Date | null;
  approved_at: Date | null;
}

export interface FormatRow {
  id: string;
  kind: FormatKind;
  durations: number[];
  delivery: "virtual" | "in_person" | "both";
  audience_min: number;
  audience_max: number;
  price_cents: number;
}

export interface VideoRow {
  id: string;
  source: "youtube" | "vimeo" | "upload";
  url: string;
  title: string | null;
  is_featured: boolean;
}

const SPEAKER_COLS = sql`s.id, s.profile_id, s.slug, s.full_name, s.headline, s.field, s.photo_url, s.location,
  s.time_zone, s.bio_short, s.bio_long, s.links, s.seniority, s.years_experience, s.past_clients, s.tags,
  s.travels, s.travel_cities, s.status, s.visibility, s.is_seed, s.weekly_hours,
  to_json(s.blackout_dates) as blackout_dates, s.lead_time_days, s.max_per_month, s.submitted_at, s.approved_at`;

async function children(ids: string[]) {
  if (!ids.length) return { topics: [], formats: [], videos: [] };
  const [topics, formats, videos] = await Promise.all([
    sql<{ speaker_id: string; id: string; name: string; pillar: string; angle: string | null }[]>`
      select st.speaker_id, t.id, t.name, t.pillar, st.angle from speaker_topics st join topics t on t.id = st.topic_id
      where st.speaker_id in ${sql(ids)} order by t.pillar, t.sort`,
    sql<(FormatRow & { speaker_id: string })[]>`
      select speaker_id, id, kind, durations, delivery, audience_min, audience_max, price_cents from formats
      where speaker_id in ${sql(ids)} order by price_cents`,
    sql<(VideoRow & { speaker_id: string })[]>`
      select speaker_id, id, source, url, title, is_featured from videos
      where speaker_id in ${sql(ids)} order by is_featured desc, created_at`,
  ]);
  return { topics, formats, videos };
}

export type SpeakerCard = ReturnType<typeof toCard>;

function toCard(
  s: SpeakerRow,
  c: Awaited<ReturnType<typeof children>>,
) {
  const topics = c.topics.filter((t) => t.speaker_id === s.id).map(({ id, name, pillar, angle }) => ({ id, name, pillar, angle }));
  const formats = c.formats.filter((f) => f.speaker_id === s.id).map(({ speaker_id: _, ...f }) => f);
  const videos = c.videos.filter((v) => v.speaker_id === s.id).map(({ speaker_id: _, ...v }) => v);
  return {
    id: s.id,
    slug: s.slug,
    full_name: s.full_name,
    headline: s.headline,
    field: s.field,
    photo_url: s.photo_url,
    location: s.location,
    seniority: s.seniority,
    years_experience: s.years_experience,
    tags: s.tags,
    bio_short: s.bio_short,
    travels: s.travels,
    topics,
    formats,
    price_from_cents: formats.length ? Math.min(...formats.map((f) => f.price_cents)) : null,
    featured_video: (videos[0] as VideoRow | undefined) ?? null,
    next_available: nextAvailable(s),
    lead_time_days: s.lead_time_days,
  };
}

/** First date outside the lead time and blackout dates (V1: manual availability, no calendar sync yet). */
export function nextAvailable(s: Pick<SpeakerRow, "lead_time_days" | "blackout_dates">, now = new Date()): string {
  const blackout = new Set(s.blackout_dates);
  const d = new Date(now.getTime() + s.lead_time_days * 86_400_000);
  for (let i = 0; i < 366; i++) {
    const iso = d.toISOString().slice(0, 10);
    if (!blackout.has(iso)) return iso;
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return d.toISOString().slice(0, 10);
}

/** Every approved, live speaker as a feed card. V1 supply is small (tens), so filtering happens in memory. */
export async function publicCards(): Promise<SpeakerCard[]> {
  const rows = await sql<SpeakerRow[]>`
    select ${SPEAKER_COLS} from speakers s where s.status = 'approved' and s.visibility = 'live'
    order by s.approved_at desc nulls last`;
  const c = await children(rows.map((r) => r.id));
  return rows.map((r) => toCard(r, c));
}

/** The public profile page. Contact details are never included. */
export async function publicProfile(slug: string) {
  const [s] = await sql<SpeakerRow[]>`
    select ${SPEAKER_COLS} from speakers s where s.slug = ${slug} and s.status = 'approved' and s.visibility = 'live'`;
  if (!s) throw notFound();
  const c = await children([s.id]);
  const testimonials = await sql<{ name: string; relationship: string; company: string; testimonial: string }[]>`
    select name, relationship, company, testimonial from speaker_references
    where speaker_id = ${s.id} and status = 'responded' and confirmed and show_publicly and coalesce(testimonial, '') <> ''
    order by responded_at`;
  return {
    ...toCard(s, c),
    bio_long: s.bio_long,
    links: s.links,
    past_clients: s.past_clients,
    travel_cities: s.travel_cities,
    time_zone: s.time_zone,
    videos: c.videos.map(({ speaker_id: _, ...v }) => v),
    testimonials,
  };
}

// ---------------------------------------------------------------------------------------------------------
// The speaker's own application

export const EDITABLE = ["draft", "changes_requested", "approved"];

async function speakerFor(userId: string) {
  const [s] = await sql<SpeakerRow[]>`select ${SPEAKER_COLS} from speakers s where s.profile_id = ${userId}`;
  return s ?? null;
}

/** Full editable view of one speaker: for the speaker themself, or for an admin. */
export async function speakerDetail(speakerId: string) {
  const [s] = await sql<SpeakerRow[]>`select ${SPEAKER_COLS} from speakers s where s.id = ${speakerId}`;
  if (!s) throw notFound();
  const c = await children([s.id]);
  const [priv] = await sql<{ contact_email: string | null; contact_phone: string | null; review_message: string | null }[]>`
    select contact_email, contact_phone, review_message from speaker_private where speaker_id = ${s.id}`;
  const references = await sql`
    select id, name, email, relationship, company, context, status, confirmed, invited_at, responded_at, reminders_sent
    from speaker_references where speaker_id = ${s.id} and status <> 'replaced' order by created_at`;
  return {
    ...s,
    topics: c.topics.map(({ speaker_id: _, ...t }) => t),
    formats: c.formats.map(({ speaker_id: _, ...f }) => f),
    videos: c.videos.map(({ speaker_id: _, ...v }) => v),
    contact_email: priv?.contact_email ?? null,
    contact_phone: priv?.contact_phone ?? null,
    review_message: priv?.review_message ?? null,
    references,
  };
}

export async function myApplication(userId: string) {
  const s = await speakerFor(userId);
  return s ? speakerDetail(s.id) : null;
}

/** Start an application (idempotent). The person becomes a speaker; hirer features still work for them. */
export async function startApplication(userId: string) {
  const existing = await speakerFor(userId);
  if (existing) return speakerDetail(existing.id);
  const p = await getProfile(userId);
  const id = await createSpeaker({ fullName: p.full_name, profileId: userId, isSeed: false, contactEmail: p.email });
  if (p.role === "hirer") await sql`update profiles set role = 'speaker' where id = ${userId}`;
  return speakerDetail(id);
}

export async function createSpeaker(o: { fullName: string; profileId: string | null; isSeed: boolean; contactEmail: string | null }) {
  const slug = await uniqueSlug(o.fullName || "speaker");
  const [s] = await sql<{ id: string }[]>`
    insert into speakers (profile_id, slug, full_name, is_seed) values (${o.profileId}, ${slug}, ${o.fullName}, ${o.isSeed})
    returning id`;
  await sql`insert into speaker_private (speaker_id, contact_email) values (${s.id}, ${o.contactEmail})`;
  return s.id;
}

async function uniqueSlug(name: string): Promise<string> {
  const base = name.toLowerCase().normalize("NFKD").replace(/[^\w\s-]/g, "").trim().replace(/[\s_]+/g, "-").replace(/-+/g, "-").slice(0, 48) || "speaker";
  for (let i = 0; i < 5; i++) {
    const slug = i === 0 ? base : `${base}-${randomBytes(2).toString("hex")}`;
    const [taken] = await sql`select 1 from speakers where slug = ${slug}`;
    if (!taken) return slug;
  }
  return `${base}-${randomBytes(4).toString("hex")}`;
}

export async function saveMyApplication(userId: string, input: DraftInput) {
  const s = await speakerFor(userId);
  if (!s) throw notFound();
  if (!EDITABLE.includes(s.status)) throw conflict("your application is being reviewed; you can edit it again once it's back with you");
  await saveDraft(s.id, input);
  return speakerDetail(s.id);
}

/** Write any subset of the profile. Lists (topics, formats, videos) are replaced as a whole when given. */
export async function saveDraft(speakerId: string, input: DraftInput) {
  if (input.time_zone && !validTimeZone(input.time_zone)) throw badRequest("unknown time zone");
  if (input.topics) {
    const known = new Set((await listTopics()).map((t) => t.id));
    const bad = input.topics.find((t) => !known.has(t.id));
    if (bad) throw badRequest(`unknown topic ${bad.id}`);
    if (new Set(input.topics.map((t) => t.id)).size !== input.topics.length) throw badRequest("duplicate topic");
  }
  if (input.formats && new Set(input.formats.map((f) => f.kind)).size !== input.formats.length) {
    throw badRequest("one price per format");
  }
  const videos = input.videos?.map((v) => {
    const source = videoSource(v.url);
    if (!source) throw badRequest("videos must be YouTube or Vimeo links");
    return { ...v, source };
  });

  const cols: Record<string, unknown> = {};
  for (const k of [
    "full_name", "headline", "field", "photo_url", "location", "time_zone", "bio_short", "bio_long", "seniority",
    "years_experience", "past_clients", "tags", "travels", "travel_cities", "lead_time_days", "max_per_month",
  ] as const) {
    if (input[k] !== undefined) cols[k] = input[k];
  }
  if (input.links !== undefined) cols.links = sql.json(input.links);
  if (input.weekly_hours !== undefined) cols.weekly_hours = sql.json(input.weekly_hours);
  if (input.blackout_dates !== undefined) cols.blackout_dates = input.blackout_dates;

  await sql.begin(async (tx) => {
    if (Object.keys(cols).length) {
      await tx`update speakers set ${tx(cols)}, updated_at = now() where id = ${speakerId}`;
    }
    if (input.contact_email !== undefined || input.contact_phone !== undefined) {
      await tx`update speaker_private set
          contact_email = ${input.contact_email === undefined ? tx`contact_email` : input.contact_email},
          contact_phone = ${input.contact_phone === undefined ? tx`contact_phone` : input.contact_phone}
        where speaker_id = ${speakerId}`;
    }
    if (input.topics) {
      await tx`delete from speaker_topics where speaker_id = ${speakerId}`;
      for (const t of input.topics) {
        await tx`insert into speaker_topics (speaker_id, topic_id, angle) values (${speakerId}, ${t.id}, ${t.angle ?? null})`;
      }
    }
    if (input.formats) {
      await tx`delete from formats where speaker_id = ${speakerId}`;
      for (const f of input.formats) {
        await tx`insert into formats (speaker_id, kind, durations, delivery, audience_min, audience_max, price_cents)
                 values (${speakerId}, ${f.kind}, ${f.durations}, ${f.delivery}, ${f.audience_min}, ${f.audience_max},
                         ${f.price_usd * 100})`;
      }
    }
    if (videos) {
      await tx`delete from videos where speaker_id = ${speakerId}`;
      const featured = Math.max(0, videos.findIndex((v) => v.is_featured));
      for (const [i, v] of videos.entries()) {
        await tx`insert into videos (speaker_id, source, url, title, is_featured)
                 values (${speakerId}, ${v.source}, ${v.url}, ${v.title ?? null}, ${i === featured})`;
      }
    }
  });
}

/** What's still missing before an application can be submitted. Empty means ready. */
export function missingForSubmit(d: Awaited<ReturnType<typeof speakerDetail>>): string[] {
  const missing: string[] = [];
  if (!d.full_name) missing.push("your name");
  if (!d.headline) missing.push("a headline");
  if (!d.field) missing.push("tech or sports");
  if (!d.bio_short) missing.push("a short bio");
  if (!d.seniority) missing.push("seniority");
  if (d.years_experience == null) missing.push("years of experience");
  if (!d.topics.length) missing.push("at least one topic");
  if (!d.formats.length) missing.push("at least one format with a price");
  if (!d.videos.length) missing.push("a speaking video");
  if (!d.contact_email) missing.push("a contact email");
  if (!d.is_seed && d.references.filter((r) => r.status !== "expired").length < 2) missing.push("two colleague references");
  return missing;
}

export async function setVisibility(userId: string, visibility: "live" | "paused") {
  const s = await speakerFor(userId);
  if (!s) throw notFound();
  await sql`update speakers set visibility = ${visibility}, updated_at = now() where id = ${s.id}`;
  return speakerDetail(s.id);
}

export async function mySpeakerId(userId: string): Promise<string | null> {
  return (await speakerFor(userId))?.id ?? null;
}
