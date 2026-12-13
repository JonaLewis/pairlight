import type Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { env } from "../env.js";
import { Filters, type BriefParser } from "../domain/search.js";
import { FORMATS, SENIORITY, listTopics } from "../domain/taxonomy.js";

/** What Claude returns: every filter (null when the brief doesn't say), plus an optional clarifying question. */
export const BriefOutput = z.object({
  topics: z.array(z.string()).describe("Topic ids from the list, most relevant first. At most 4."),
  pillars: z.array(z.enum(["ai", "leadership", "upskilling"])).describe("Pillars, only when no specific topic fits."),
  field: z.enum(["tech", "sports"]).nullable(),
  seniority: z.array(z.string()).describe("Seniority ids, only when the brief asks for a level, e.g. 'has been a CTO' means cxo."),
  min_years: z.number().int().nullable(),
  format: z.string().nullable().describe("Format id"),
  duration_min: z.number().int().nullable(),
  delivery: z.enum(["virtual", "in_person"]).nullable(),
  location: z.string().nullable().describe("City, only for in-person talks"),
  audience_size: z.number().int().nullable(),
  date_from: z.string().nullable().describe("YYYY-MM-DD"),
  date_to: z.string().nullable().describe("YYYY-MM-DD"),
  max_price_usd: z.number().int().nullable().describe("The budget ceiling in whole USD"),
  keywords: z.array(z.string()).describe("Up to 5 short words or phrases worth matching against speaker bios"),
  clarifying_question: z.string().nullable().describe("One short question, only when the brief is too vague to search"),
});

const SYSTEM = (topics: string) => `You turn a hiring brief into search filters for Pairlight, a marketplace where US companies book tech and sports speakers for internal team talks on AI, leadership and upskilling.

Rules:
- Only set a filter the brief states or clearly implies. Leave everything else null or empty. Never guess a budget, a date or a seniority.
- Never filter on personal or demographic attributes (gender, age, race, religion, nationality, disability and so on), even if asked. Ignore those parts of a brief.
- Dates: resolve relative dates ("early March", "next quarter") against today's date to a window. "Early" is days 1 to 15; "mid" is 10 to 20; "late" is 16 to the end of the month. A month alone is the whole month. Assume the next occurrence.
- Budget: "around $3k" or "under $5,000" means max_price_usd 3000 or 5000.
- A brief that's only a few vague words can still search: set what you can and ask one clarifying_question. Otherwise clarifying_question is null.

Topic ids (pillar: id = name):
${topics}

Format ids: ${FORMATS.map((f) => `${f.id} (${f.label})`).join(", ")}
Seniority ids, lowest to highest (LinkedIn's standard levels): ${SENIORITY.map((s) => s.id).join(", ")}`;

export function claudeBriefParser(client: Anthropic): BriefParser {
  return {
    async parse(brief, today) {
      const topics = await listTopics();
      const topicList = topics.map((t) => `${t.pillar}: ${t.id} = ${t.name}`).join("\n");
      const response = await client.messages.parse({
        model: env.BRIEF_MODEL,
        max_tokens: 2000,
        output_config: { effort: "low", format: zodOutputFormat(BriefOutput) },
        system: [{ type: "text", text: SYSTEM(topicList), cache_control: { type: "ephemeral" } }],
        messages: [{ role: "user", content: `Today is ${today}.\n\n<brief>\n${brief}\n</brief>` }],
      });
      if (response.stop_reason === "refusal" || !response.parsed_output) {
        return { filters: Filters.parse({}), clarifying_question: "Could you describe the talk another way?", model: response.model };
      }
      const out = response.parsed_output;
      return {
        filters: sanitize(out, new Set(topics.map((t) => t.id))),
        clarifying_question: out.clarifying_question,
        model: response.model,
      };
    },
  };
}

/** Keep only values the filter model accepts, so an invented topic or format id never reaches the feed. */
export function sanitize(out: z.infer<typeof BriefOutput>, topicIds: Set<string>): Filters {
  const formatIds = new Set<string>(FORMATS.map((f) => f.id));
  const seniorityIds = new Set<string>(SENIORITY.map((s) => s.id));
  const date = (d: string | null) => (d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null);
  const posInt = (n: number | null) => (n != null && Number.isFinite(n) && n > 0 ? Math.round(n) : null);
  const duration = posInt(out.duration_min);
  return Filters.parse({
    topics: out.topics.filter((t) => topicIds.has(t)).slice(0, 8),
    pillars: out.pillars,
    field: out.field,
    seniority: out.seniority.filter((s) => seniorityIds.has(s)),
    min_years: out.min_years != null && out.min_years >= 0 ? Math.min(60, Math.round(out.min_years)) : null,
    format: out.format && formatIds.has(out.format) ? out.format : null,
    duration_min: duration && duration >= 15 && duration <= 480 ? duration : null,
    delivery: out.delivery,
    location: out.location?.slice(0, 120) ?? null,
    audience_size: posInt(out.audience_size),
    date_from: date(out.date_from),
    date_to: date(out.date_to),
    max_price_usd: posInt(out.max_price_usd),
    keywords: out.keywords.map((k) => k.slice(0, 40)).slice(0, 8),
  });
}
