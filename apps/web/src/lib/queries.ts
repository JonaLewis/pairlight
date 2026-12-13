import { useQuery } from "@tanstack/react-query";
import { api } from "./api";
import { FORMAT_LABEL, money, SENIORITY_LABEL, shortDate } from "./format";
import type { Filters, Taxonomy } from "./types";

export function useTaxonomy() {
  return useQuery({ queryKey: ["taxonomy"], queryFn: () => api<Taxonomy>("/v1/public/taxonomy"), staleTime: 60 * 60_000 });
}

export interface FilterChip {
  key: string;
  label: string;
  remove: (f: Filters) => Filters;
}

/** Filters → the editable chips shown above the feed. Removing a chip re-runs the search without it. */
export function filterChips(f: Filters, tax?: Taxonomy): FilterChip[] {
  const topicName = (id: string) => tax?.topics.find((t) => t.id === id)?.name ?? id;
  const chips: FilterChip[] = [];
  for (const t of f.topics) chips.push({ key: `t:${t}`, label: topicName(t), remove: (x) => ({ ...x, topics: x.topics.filter((y) => y !== t) }) });
  for (const p of f.pillars) chips.push({ key: `p:${p}`, label: { ai: "AI", leadership: "Leadership", upskilling: "Upskilling" }[p], remove: (x) => ({ ...x, pillars: x.pillars.filter((y) => y !== p) }) });
  if (f.field) chips.push({ key: "field", label: f.field === "tech" ? "Tech" : "Sports", remove: (x) => ({ ...x, field: null }) });
  if (f.seniority.length) chips.push({ key: "sen", label: f.seniority.map((s) => SENIORITY_LABEL[s] ?? s).join(" / "), remove: (x) => ({ ...x, seniority: [] }) });
  if (f.min_years != null) chips.push({ key: "years", label: `${f.min_years}+ years`, remove: (x) => ({ ...x, min_years: null }) });
  if (f.format) chips.push({ key: "format", label: FORMAT_LABEL[f.format], remove: (x) => ({ ...x, format: null }) });
  if (f.duration_min) chips.push({ key: "dur", label: `${f.duration_min} min`, remove: (x) => ({ ...x, duration_min: null }) });
  if (f.delivery) chips.push({ key: "del", label: f.delivery === "virtual" ? "Virtual" : `In person${f.location ? `, ${f.location}` : ""}`, remove: (x) => ({ ...x, delivery: null, location: null }) });
  if (f.audience_size) chips.push({ key: "aud", label: `${f.audience_size} people`, remove: (x) => ({ ...x, audience_size: null }) });
  if (f.date_from || f.date_to) {
    const label = f.date_from && f.date_to ? `${shortDate(f.date_from)} to ${shortDate(f.date_to)}` : f.date_to ? `By ${shortDate(f.date_to)}` : `From ${shortDate(f.date_from!)}`;
    chips.push({ key: "dates", label, remove: (x) => ({ ...x, date_from: null, date_to: null }) });
  }
  if (f.max_price_usd != null) chips.push({ key: "price", label: `Up to ${money(f.max_price_usd * 100)}`, remove: (x) => ({ ...x, max_price_usd: null }) });
  for (const k of f.keywords) chips.push({ key: `k:${k}`, label: `"${k}"`, remove: (x) => ({ ...x, keywords: x.keywords.filter((y) => y !== k) }) });
  return chips;
}
