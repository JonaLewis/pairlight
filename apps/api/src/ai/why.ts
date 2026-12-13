import type Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { env } from "../env.js";
import type { WhyWriter } from "../domain/search.js";
import { formatLabel } from "../domain/taxonomy.js";

const WhyOutput = z.object({
  lines: z.array(z.object({ id: z.string(), why: z.string() })),
});

const SYSTEM = `You write the one-line "why this speaker" shown on each card in Pairlight's search results.

For each speaker, write one sentence of at most 20 words saying why they fit the hirer's brief, grounded only in the speaker's profile as given. Be specific (their experience, topic angle or format), plain and confident. No hype words, no exclamation marks, and never invent facts. If the fit is partial, say what fits. Return one line per speaker id given.`;

export function claudeWhyWriter(client: Anthropic): WhyWriter {
  return {
    async write(brief, cards) {
      const profiles = cards.map((c) => ({
        id: c.id,
        name: c.full_name,
        headline: c.headline,
        field: c.field,
        seniority: c.seniority,
        years: c.years_experience,
        bio: c.bio_short,
        topics: c.topics.map((t) => (t.angle ? `${t.name}: ${t.angle}` : t.name)),
        formats: c.formats.map((f) => `${formatLabel(f.kind)} $${f.price_cents / 100}`),
      }));
      const response = await client.beta.messages.parse({
        model: env.MATCH_MODEL,
        max_tokens: 4000,
        output_config: { effort: "low", format: zodOutputFormat(WhyOutput) },
        // If a safety classifier declines, the API retries on a fallback model instead of returning nothing.
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        system: SYSTEM,
        messages: [
          { role: "user", content: `<brief>\n${brief}\n</brief>\n\n<speakers>\n${JSON.stringify(profiles)}\n</speakers>` },
        ],
      });
      const out: Record<string, string> = {};
      if (response.stop_reason === "refusal" || !response.parsed_output) return out;
      const ids = new Set(cards.map((c) => c.id));
      for (const l of response.parsed_output.lines) if (ids.has(l.id)) out[l.id] = l.why.slice(0, 200);
      return out;
    },
  };
}
