import { sql } from "../db.js";

/** LinkedIn's standard job seniority levels (the LinkedIn Ads facet), lowest to highest. All are allowed. */
export const SENIORITY = [
  { id: "unpaid", label: "Unpaid" },
  { id: "training", label: "Training" },
  { id: "entry", label: "Entry" },
  { id: "senior", label: "Senior" },
  { id: "manager", label: "Manager" },
  { id: "director", label: "Director" },
  { id: "vp", label: "VP" },
  { id: "cxo", label: "CXO" },
  { id: "partner", label: "Partner" },
  { id: "owner", label: "Owner" },
] as const;
export type Seniority = (typeof SENIORITY)[number]["id"];
export const SENIORITY_IDS = SENIORITY.map((s) => s.id) as [Seniority, ...Seniority[]];

export const FORMATS = [
  { id: "keynote", label: "Keynote" },
  { id: "talk_qa", label: "Talk + Q&A" },
  { id: "fireside", label: "Fireside chat" },
  { id: "workshop", label: "Workshop" },
  { id: "panel", label: "Panel" },
  { id: "lunch_learn", label: "Lunch-and-learn" },
] as const;
export type FormatKind = (typeof FORMATS)[number]["id"];
export const FORMAT_IDS = FORMATS.map((f) => f.id) as [FormatKind, ...FormatKind[]];
export const formatLabel = (k: string) => FORMATS.find((f) => f.id === k)?.label ?? k;

export const PILLARS = [
  { id: "ai", label: "AI" },
  { id: "leadership", label: "Leadership" },
  { id: "upskilling", label: "Upskilling" },
] as const;
export type Pillar = (typeof PILLARS)[number]["id"];

export const FIELDS = [
  { id: "tech", label: "Tech" },
  { id: "sports", label: "Sports" },
] as const;

export interface Topic {
  id: string;
  pillar: Pillar;
  name: string;
}

let cache: { at: number; topics: Topic[] } | undefined;
export async function listTopics(): Promise<Topic[]> {
  if (cache && Date.now() - cache.at < 5 * 60_000) return cache.topics;
  const topics = await sql<Topic[]>`select id, pillar, name from topics order by pillar, sort, name`;
  cache = { at: Date.now(), topics };
  return topics;
}

export async function taxonomy() {
  return { topics: await listTopics(), pillars: PILLARS, seniority: SENIORITY, formats: FORMATS, fields: FIELDS };
}
