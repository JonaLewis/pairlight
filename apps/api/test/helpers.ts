import { randomUUID } from "node:crypto";
import { sql } from "../src/db.js";
import { outbox } from "../src/domain/email.js";
import { createSpeaker, saveDraft, type DraftInput } from "../src/domain/speakers.js";

if (!process.env.DATABASE_URL?.includes("localhost:54329")) {
  throw new Error("tests must run against the throwaway test database (pnpm test), never a real one");
}

/** A new signed-up person (the auth trigger creates their profile). */
export async function makeUser(opts: { email?: string; name?: string; role?: "hirer" | "speaker" | "admin" } = {}) {
  const id = randomUUID();
  const email = opts.email ?? `${id.slice(0, 8)}@acme-test.com`;
  await sql`insert into auth.users (id, email) values (${id}, ${email})`;
  await sql`update profiles set full_name = ${opts.name ?? "Test Person"}, role = ${opts.role ?? "hirer"} where id = ${id}`;
  return { id, email };
}

export const completeDraft = (over: Partial<DraftInput> = {}): DraftInput => ({
  full_name: "Dana Rivera",
  headline: "Former VP Engineering who led 400 engineers through AI adoption",
  field: "tech",
  bio_short: "Dana led engineering at two scale-ups and now helps teams adapt to AI-assisted work.",
  seniority: "vp",
  years_experience: 18,
  contact_email: `dana-${randomUUID().slice(0, 6)}@speaker-test.com`,
  topics: [{ id: "ai-adoption", angle: "Leading a team whose jobs AI is rewriting" }, { id: "leading-change" }],
  formats: [
    { kind: "talk_qa", durations: [45, 60], delivery: "virtual", audience_min: 10, audience_max: 300, price_usd: 3000 },
    { kind: "keynote", durations: [30, 45], delivery: "both", audience_min: 50, audience_max: 2000, price_usd: 7500 },
  ],
  videos: [{ url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", is_featured: true }],
  lead_time_days: 7,
  ...over,
});

/** An approved, live speaker with a complete profile, owned by a new user. */
export async function makeApprovedSpeaker(over: Partial<DraftInput> = {}) {
  const user = await makeUser({ role: "speaker", email: `${randomUUID().slice(0, 8)}@speaker-test.com` });
  const id = await createSpeaker({ fullName: over.full_name ?? "Dana Rivera", profileId: user.id, isSeed: true, contactEmail: null });
  await saveDraft(id, completeDraft(over));
  await sql`update speakers set status = 'approved', approved_at = now() where id = ${id}`;
  const [s] = await sql<{ slug: string }[]>`select slug from speakers where id = ${id}`;
  const formats = await sql<{ id: string; kind: string }[]>`select id, kind from formats where speaker_id = ${id}`;
  return { user, speakerId: id, slug: s.slug, formats: Object.fromEntries(formats.map((f) => [f.kind, f.id])) };
}

/** Only one test file's data should be live in the feed at a time. */
export async function resetSpeakers() {
  await sql`delete from booking_requests`;
  await sql`delete from speakers`;
}

export function takeEmails() {
  return outbox.splice(0, outbox.length);
}

/** Assert that a promise rejects with a DomainError of this status. */
export async function rejectsWith(p: Promise<unknown>, status: number) {
  try {
    await p;
  } catch (e) {
    if ((e as { status?: number }).status === status) return;
    throw new Error(`expected ${status}, got ${(e as Error).message}`);
  }
  throw new Error(`expected ${status}, but it succeeded`);
}

export const inDays = (n: number, hourUtc = 17) => {
  const d = new Date(Date.now() + n * 86_400_000);
  d.setUTCHours(hourUtc, 0, 0, 0);
  return d.toISOString();
};
export { sql };
