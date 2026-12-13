import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import { BriefOutput, sanitize } from "../src/ai/brief.js";
import { browse, emptyFilters, keywordsFrom, searchBrief, type BriefParser, type Filters } from "../src/domain/search.js";
import { makeApprovedSpeaker, makeUser, rejectsWith, resetSpeakers, sql } from "./helpers.js";
import type { z } from "zod";

beforeEach(resetSpeakers);
after(() => sql.end());

const f = (over: Partial<Filters>): Filters => ({ ...emptyFilters(), ...over });

async function seedThree() {
  const dana = await makeApprovedSpeaker(); // tech VP, ai-adoption + leading-change, $3k talk_qa virtual, $7.5k keynote both
  const leo = await makeApprovedSpeaker({
    full_name: "Leo Grant",
    headline: "Championship basketball coach on resilience",
    field: "sports",
    seniority: "director",
    years_experience: 25,
    topics: [{ id: "resilience" }, { id: "high-performance" }],
    formats: [{ kind: "keynote", durations: [45], delivery: "in_person", audience_min: 20, audience_max: 500, price_usd: 12000 }],
    lead_time_days: 30,
  });
  const ivy = await makeApprovedSpeaker({
    full_name: "Ivy Chen",
    headline: "Engineering manager teaching teams to learn fast with AI tools",
    seniority: "manager",
    years_experience: 9,
    tags: ["copilots", "focus"],
    topics: [{ id: "ai-productivity" }, { id: "learning-to-learn" }],
    formats: [{ kind: "workshop", durations: [60, 90], delivery: "virtual", audience_min: 5, audience_max: 80, price_usd: 2000 }],
  });
  return { dana, leo, ivy };
}

test("plain filters: topic, field, seniority, format, delivery and budget", async () => {
  const { dana, leo, ivy } = await seedThree();
  const names = async (filters: Filters) => (await browse(filters)).results.map((r) => r.id);

  assert.equal((await names(f({}))).length, 3);
  assert.deepEqual(await names(f({ field: "sports" })), [leo.speakerId]);
  assert.deepEqual(await names(f({ topics: ["ai-productivity"] })), [ivy.speakerId]);
  assert.deepEqual((await names(f({ pillars: ["ai"] }))).sort(), [dana.speakerId, ivy.speakerId].sort());
  assert.deepEqual(await names(f({ seniority: ["vp", "cxo"] })), [dana.speakerId]);
  assert.deepEqual(await names(f({ format: "workshop" })), [ivy.speakerId]);
  assert.deepEqual((await names(f({ delivery: "in_person" }))).sort(), [dana.speakerId, leo.speakerId].sort());
  assert.deepEqual(await names(f({ format: "keynote", max_price_usd: 8000 })), [dana.speakerId], "budget applies to the chosen format");
  assert.deepEqual(await names(f({ min_years: 20 })), [leo.speakerId]);
});

test("nothing matches: the loosest filter is relaxed and named", async () => {
  const { dana, ivy } = await seedThree();
  const r = await browse(f({ pillars: ["ai"], max_price_usd: 500 }));
  assert.deepEqual(r.relaxed, ["budget"]);
  assert.deepEqual(r.results.map((x) => x.id).sort(), [dana.speakerId, ivy.speakerId].sort());
  // Ranking: more topic overlap first.
  const ranked = await browse(f({ topics: ["ai-adoption", "leading-change", "ai-productivity"] }));
  assert.equal(ranked.results[0].id, dana.speakerId);
});

test("paused and unapproved speakers never appear", async () => {
  const { leo } = await seedThree();
  await sql`update speakers set visibility = 'paused' where id = ${leo.speakerId}`;
  const r = await browse(f({ field: "sports" }));
  assert.ok(!r.results.some((x) => x.id === leo.speakerId));
  assert.deepEqual(r.relaxed, ["tech or sports"]);
  await sql`update speakers set visibility = 'live', status = 'in_review' where id = ${leo.speakerId}`;
  assert.ok(!(await browse(f({}))).results.some((x) => x.id === leo.speakerId));
});

test("brief search: Claude's filters drive the feed, why-lines are attached, and the search is saved", async () => {
  const { ivy } = await seedThree();
  const hirer = await makeUser();
  const parser: BriefParser = {
    async parse(brief, today) {
      assert.match(today, /^\d{4}-\d{2}-\d{2}$/);
      assert.ok(brief.includes("focus"));
      return { filters: f({ topics: ["ai-productivity"], delivery: "virtual", max_price_usd: 3000 }), clarifying_question: null, model: "fake" };
    },
  };
  const why = { write: async (_: string, cards: { id: string }[]) => Object.fromEntries(cards.map((c) => [c.id, "Teaches focus with AI tools."])) };
  const r = await searchBrief(hirer.id, { brief: "A virtual session on staying focused with AI tools, budget $3k" }, { parser, why });
  assert.deepEqual(r.results.map((x) => x.id), [ivy.speakerId]);
  assert.equal(r.results[0].why, "Teaches focus with AI tools.");
  const [saved] = await sql<{ filters: Filters; model: string }[]>`select filters, model from searches where id = ${r.search_id}`;
  assert.deepEqual(saved.filters.topics, ["ai-productivity"]);
  assert.equal(saved.model, "fake");

  // Editing a chip re-runs with the given filters and skips Claude.
  const edited = await searchBrief(hirer.id, { brief: "same", filters: f({ field: "sports" }) }, {
    parser: { parse: async () => assert.fail("parser should not run") },
    why: null,
  });
  assert.equal(edited.results[0].field, "sports");
});

test("brief search without an API key falls back to keywords; a failing why-writer doesn't break the feed", async () => {
  const { ivy } = await seedThree();
  const hirer = await makeUser();
  const r = await searchBrief(hirer.id, { brief: "copilots and focus for engineers" }, {
    parser: null,
    why: { write: async () => { throw new Error("boom"); } },
  });
  assert.equal(r.results[0].id, ivy.speakerId);
  assert.equal(r.results[0].why, null);
  assert.deepEqual(keywordsFrom("A talk for the team on AI copilots"), ["copilots"]);
});

test("searches are rate-limited per person", async () => {
  const hirer = await makeUser();
  for (let i = 0; i < 30; i++) {
    await sql`insert into searches (hirer_id, brief, filters) values (${hirer.id}, 'x', '{}')`;
  }
  await rejectsWith(searchBrief(hirer.id, { brief: "anything" }, { parser: null, why: null }), 429);
});

test("sanitize drops ids Claude invented and out-of-range values", () => {
  const out: z.infer<typeof BriefOutput> = {
    topics: ["ai-adoption", "made-up"],
    pillars: ["leadership"],
    field: "tech",
    seniority: ["vp", "wizard"],
    min_years: 10,
    format: "concert",
    duration_min: 5,
    delivery: "virtual",
    location: null,
    audience_size: 60,
    date_from: "2027-03-01",
    date_to: "March 15",
    max_price_usd: 3000,
    keywords: ["focus"],
    clarifying_question: null,
  };
  const s = sanitize(out, new Set(["ai-adoption"]));
  assert.deepEqual(s.topics, ["ai-adoption"]);
  assert.deepEqual(s.seniority, ["vp"]);
  assert.equal(s.format, null);
  assert.equal(s.duration_min, null);
  assert.equal(s.date_from, "2027-03-01");
  assert.equal(s.date_to, null);
  assert.equal(s.max_price_usd, 3000);
});
