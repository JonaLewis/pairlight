import { z } from "zod";
import { sql } from "../db.js";
import { DomainError } from "./errors.js";
import { publicCards, type SpeakerCard } from "./speakers.js";
import { FORMAT_IDS, SENIORITY, SENIORITY_IDS } from "./taxonomy.js";
import { env } from "../env.js";

/**
 * Search filters: what Claude extracts from a brief, what the chips above the feed edit, and what the plain
 * filter bar sends. Every field is nullable so a filter can be absent. Search never filters on personal or
 * demographic attributes.
 */
export const Filters = z.object({
  topics: z.array(z.string()).max(8).default([]), // topic ids
  pillars: z.array(z.enum(["ai", "leadership", "upskilling"])).max(3).default([]),
  field: z.enum(["tech", "sports"]).nullable().default(null),
  seniority: z.array(z.enum(SENIORITY_IDS)).max(10).default([]),
  min_years: z.number().int().min(0).max(60).nullable().default(null),
  format: z.enum(FORMAT_IDS).nullable().default(null),
  duration_min: z.number().int().min(15).max(480).nullable().default(null),
  delivery: z.enum(["virtual", "in_person"]).nullable().default(null),
  location: z.string().max(120).nullable().default(null),
  audience_size: z.number().int().min(1).max(10000).nullable().default(null),
  date_from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().default(null),
  date_to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().default(null),
  max_price_usd: z.number().int().min(0).max(1_000_000).nullable().default(null),
  keywords: z.array(z.string().max(40)).max(8).default([]),
});
export type Filters = z.infer<typeof Filters>;
export const emptyFilters = (): Filters => Filters.parse({});

export interface Match {
  card: SpeakerCard;
  score: number;
  why?: string;
}

const rank = (s: string | null) => (s ? SENIORITY.findIndex((x) => x.id === s) : -1);

/** Hard filters. Each returns true when the speaker passes (or the filter is unset). */
const checks: Record<string, (c: SpeakerCard, f: Filters) => boolean> = {
  topics: (c, f) =>
    (!f.topics.length && !f.pillars.length) ||
    c.topics.some((t) => f.topics.includes(t.id) || f.pillars.includes(t.pillar as Filters["pillars"][number])),
  field: (c, f) => !f.field || c.field === f.field,
  seniority: (c, f) => !f.seniority.length || (!!c.seniority && f.seniority.includes(c.seniority)),
  min_years: (c, f) => f.min_years == null || (c.years_experience ?? 0) >= f.min_years,
  format: (c, f) => !f.format || c.formats.some((x) => x.kind === f.format),
  delivery: (c, f) => !f.delivery || c.formats.some((x) => x.delivery === "both" || x.delivery === f.delivery),
  audience_size: (c, f) =>
    f.audience_size == null || c.formats.some((x) => f.audience_size! >= x.audience_min && f.audience_size! <= x.audience_max),
  dates: (c, f) => !f.date_to || c.next_available <= f.date_to,
  max_price_usd: (c, f) => {
    if (f.max_price_usd == null) return true;
    const eligible = c.formats.filter((x) => !f.format || x.kind === f.format);
    return eligible.some((x) => x.price_cents <= f.max_price_usd! * 100);
  },
};

/** When nothing matches, drop filters in this order (loosest first) and say which. */
const RELAX_ORDER: { check: keyof typeof checks; label: string }[] = [
  { check: "max_price_usd", label: "budget" },
  { check: "dates", label: "dates" },
  { check: "min_years", label: "years of experience" },
  { check: "seniority", label: "seniority" },
  { check: "audience_size", label: "audience size" },
  { check: "format", label: "format" },
  { check: "delivery", label: "delivery" },
  { check: "field", label: "tech or sports" },
  { check: "topics", label: "topics" },
];

function score(c: SpeakerCard, f: Filters): number {
  let s = 0;
  s += 3 * c.topics.filter((t) => f.topics.includes(t.id)).length;
  s += c.topics.filter((t) => f.pillars.includes(t.pillar as Filters["pillars"][number])).length;
  const hay = [c.headline, c.bio_short, ...c.tags, ...c.topics.map((t) => `${t.name} ${t.angle ?? ""}`)].join(" ").toLowerCase();
  s += 2 * f.keywords.filter((k) => hay.includes(k.toLowerCase())).length;
  if (f.seniority.length && c.seniority) s += 1 + rank(c.seniority) / 10;
  if (c.featured_video) s += 0.5;
  if (f.duration_min && c.formats.some((x) => x.durations.includes(f.duration_min!))) s += 0.5;
  return s;
}

/** Filter and rank the live speakers; relax filters one at a time if nothing matches. */
export function match(cards: SpeakerCard[], f: Filters): { matches: Match[]; relaxed: string[] } {
  const active = new Set(Object.keys(checks));
  const relaxed: string[] = [];
  const run = () => cards.filter((c) => [...active].every((k) => checks[k](c, f)));
  let hits = run();
  for (const step of RELAX_ORDER) {
    if (hits.length) break;
    if (checks[step.check](dummyFails, f)) continue; // this filter wasn't set; nothing to relax
    active.delete(step.check);
    relaxed.push(step.label);
    hits = run();
  }
  const matches = hits
    .map((card) => ({ card, score: score(card, f) }))
    .sort((a, b) => b.score - a.score || (a.card.price_from_cents ?? 0) - (b.card.price_from_cents ?? 0));
  return { matches, relaxed };
}

// A speaker that fails every set filter, used to tell whether a filter is set at all.
const dummyFails: SpeakerCard = {
  id: "", slug: "", full_name: "", headline: "", field: null, photo_url: null, location: null, seniority: null,
  years_experience: null, tags: [], bio_short: "", travels: false, topics: [], formats: [], price_from_cents: null,
  featured_video: null, next_available: "9999-12-31", lead_time_days: 0,
};

/** The plain feed (no AI): filters from the filter bar. */
export async function browse(f: Filters) {
  const { matches, relaxed } = match(await publicCards(), f);
  return { results: matches.map((m) => m.card), relaxed };
}

// ---------------------------------------------------------------------------------------------------------
// Natural-language search: a brief → Claude → filters → feed, plus a "why this speaker" line per result.

export interface BriefParser {
  parse(brief: string, today: string): Promise<{ filters: Filters; clarifying_question: string | null; model: string }>;
}
export interface WhyWriter {
  write(brief: string, cards: SpeakerCard[]): Promise<Record<string, string>>;
}

export async function searchBrief(
  userId: string,
  input: { brief: string; filters?: Filters },
  ai: { parser: BriefParser | null; why: WhyWriter | null },
) {
  const [{ n }] = await sql<{ n: number }[]>`
    select count(*)::int as n from searches where hirer_id = ${userId} and created_at > now() - interval '1 hour'`;
  if (n >= env.SEARCHES_PER_HOUR) throw new DomainError(429, "That's a lot of searches. Try again in a few minutes.");

  const today = new Date().toISOString().slice(0, 10);
  let filters = input.filters ?? null;
  let clarifying: string | null = null;
  let model: string | null = null;
  if (!filters) {
    if (ai.parser) {
      const parsed = await ai.parser.parse(input.brief, today);
      filters = parsed.filters;
      clarifying = parsed.clarifying_question;
      model = parsed.model;
    } else {
      filters = { ...emptyFilters(), keywords: keywordsFrom(input.brief) }; // no API key: keyword fallback
    }
  }
  const { matches, relaxed } = match(await publicCards(), filters);
  const top = matches.slice(0, 24);
  if (ai.why && top.length) {
    try {
      const lines = await ai.why.write(input.brief, top.slice(0, 12).map((m) => m.card));
      for (const m of top) m.why = lines[m.card.id];
    } catch (e) {
      console.error("why lines failed", e); // the feed still works without them
    }
  }
  const [s] = await sql<{ id: string }[]>`
    insert into searches (hirer_id, brief, filters, relaxed, results, model)
    values (${userId}, ${input.brief}, ${sql.json(filters)}, ${relaxed},
            ${sql.json(top.map((m) => ({ speaker_id: m.card.id, score: m.score, why: m.why ?? null })))}, ${model})
    returning id`;
  return {
    search_id: s.id,
    filters,
    clarifying_question: clarifying,
    relaxed,
    results: top.map((m) => ({ ...m.card, why: m.why ?? null })),
  };
}

export async function recentSearches(userId: string) {
  return sql`select id, brief, filters, created_at from searches where hirer_id = ${userId} order by created_at desc limit 10`;
}

const STOP = new Set("a an the and or for of to in on with our we us my is are be at by from about who that this team talk speaker session".split(" "));
export function keywordsFrom(brief: string): string[] {
  return [...new Set(brief.toLowerCase().split(/[^a-z0-9+#]+/).filter((w) => w.length > 2 && !STOP.has(w)))].slice(0, 8);
}
