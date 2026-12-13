import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import * as bookings from "../src/domain/bookings.js";
import { buildIcs } from "../src/domain/ics.js";
import { inDays, makeApprovedSpeaker, makeUser, rejectsWith, resetSpeakers, sql, takeEmails } from "./helpers.js";

beforeEach(async () => {
  await resetSpeakers();
  takeEmails();
});
after(() => sql.end());

async function setup() {
  const sp = await makeApprovedSpeaker();
  const hirer = await makeUser({ email: "priya@bigco-test.com", name: "Priya" });
  const [{ contact_email }] = await sql<{ contact_email: string }[]>`select contact_email from speaker_private where speaker_id = ${sp.speakerId}`;
  const base = {
    speaker_id: sp.speakerId,
    format_id: sp.formats.talk_qa,
    duration_min: 45,
    delivery: "virtual" as const,
    audience_size: 60,
    audience_desc: "Engineering",
    goals: "Help the team adopt AI tools without burning out.",
    company_name: "BigCo",
    talk_slots: [inDays(20), inDays(21)],
    prep_requested: true,
    prep_slots: [inDays(15), inDays(16)],
  };
  return { sp, hirer, speakerEmail: contact_email, base };
}

test("request → speaker accepts → booked, with .ics invites to both and no contact details exchanged", async () => {
  const { sp, hirer, speakerEmail, base } = await setup();
  const created = await bookings.createRequest(hirer.id, bookings.CreateRequest.parse(base));
  assert.equal(created.status, "sent");
  assert.equal(created.price_cents, 300000, "the speaker's fixed price");
  assert.equal(created.awaiting, "speaker");
  const [toSpeaker] = takeEmails();
  assert.equal(toSpeaker.to, speakerEmail);
  assert.ok(!toSpeaker.text.includes(hirer.email), "the speaker never sees the hirer's email");

  // Only the speaker can answer now, and only with proposed times.
  await rejectsWith(bookings.respond(hirer.id, created.id, { action: "accept", talk_start: base.talk_slots[0] }), 409);
  await rejectsWith(bookings.respond(sp.user.id, created.id, { action: "accept", talk_start: inDays(25), prep_start: base.prep_slots[0] }), 400);
  await rejectsWith(bookings.respond(sp.user.id, created.id, { action: "accept", talk_start: base.talk_slots[0] }), 400); // prep time missing

  const booked = await bookings.respond(sp.user.id, created.id, { action: "accept", talk_start: base.talk_slots[1], prep_start: base.prep_slots[0] });
  assert.equal(booked.status, "booked");
  assert.equal(new Date(booked.talk_start!).toISOString(), base.talk_slots[1]);

  const confirmations = takeEmails();
  assert.deepEqual(confirmations.map((e) => e.to).sort(), [hirer.email, speakerEmail].sort());
  for (const e of confirmations) {
    assert.deepEqual(e.attachments!.map((a) => a.filename), ["pairlight-talk.ics", "pairlight-prep-call.ics"]);
    const ics = e.attachments![0].content;
    assert.match(ics, /BEGIN:VEVENT/);
    assert.match(ics, new RegExp(`UID:${created.id}-talk@pairlight`));
    assert.ok(!ics.includes(hirer.email) && !ics.includes(speakerEmail), "invites list no attendee emails");
    assert.ok(!e.text.includes(hirer.email) || e.to === hirer.email);
    assert.ok(!e.text.includes(speakerEmail) || e.to === speakerEmail);
  }

  // A stranger can't see it.
  const stranger = await makeUser();
  await rejectsWith(bookings.view(stranger.id, created.id), 404);
  const listed = await bookings.listMine(sp.user.id);
  assert.equal(listed[0].my_side, "speaker");
});

test("counter-proposals go back and forth until one side accepts", async () => {
  const { sp, hirer, base } = await setup();
  const r = await bookings.createRequest(hirer.id, bookings.CreateRequest.parse({ ...base, prep_requested: false, prep_slots: [] }));
  takeEmails();
  const countered = await bookings.respond(sp.user.id, r.id, { action: "counter", talk_slots: [inDays(30)], prep_slots: [], note: "I'm travelling that week." });
  assert.equal(countered.status, "countered");
  assert.equal(countered.awaiting, "hirer");
  const [email] = takeEmails();
  assert.equal(email.to, hirer.email);
  assert.match(email.text, /travelling/);
  const booked = await bookings.respond(hirer.id, r.id, { action: "accept", talk_start: inDays(30) });
  assert.equal(booked.status, "booked");
  assert.equal(takeEmails().length, 2);
});

test("validation: lead time, prep call before the talk, format and delivery", async () => {
  const { hirer, sp, base } = await setup();
  const create = (over: object) => bookings.createRequest(hirer.id, bookings.CreateRequest.parse({ ...base, ...over }));
  await rejectsWith(create({ talk_slots: [inDays(3)], prep_slots: [inDays(1)] }), 400); // 7-day lead time
  await rejectsWith(create({ prep_slots: [inDays(20)] }), 400); // prep must be 2+ days before
  await rejectsWith(create({ duration_min: 90 }), 400); // not offered
  await rejectsWith(create({ delivery: "in_person", location: "Austin" }), 400); // talk_qa is virtual only
  assert.throws(() => bookings.CreateRequest.parse({ ...base, prep_slots: [] }));
  await rejectsWith(bookings.createRequest(sp.user.id, bookings.CreateRequest.parse(base)), 400); // can't book yourself
  await sql`update speakers set visibility = 'paused' where id = ${sp.speakerId}`;
  await rejectsWith(create({}), 404);
});

test("decline, cancel and expiry", async () => {
  const { sp, hirer, base } = await setup();
  const a = await bookings.createRequest(hirer.id, bookings.CreateRequest.parse(base));
  const declined = await bookings.respond(sp.user.id, a.id, { action: "decline", reason: "Not my topic" });
  assert.equal(declined.status, "declined");

  const b = await bookings.createRequest(hirer.id, bookings.CreateRequest.parse(base));
  takeEmails();
  assert.equal(await bookings.expireRequests(new Date(Date.now() + 71 * 3_600_000)), 0);
  assert.equal(await bookings.expireRequests(new Date(Date.now() + 73 * 3_600_000)), 1);
  assert.equal((await bookings.view(hirer.id, b.id)).status, "expired");
  assert.equal(takeEmails()[0].template, "request_expired");

  const c = await bookings.createRequest(hirer.id, bookings.CreateRequest.parse(base));
  await bookings.respond(sp.user.id, c.id, { action: "accept", talk_start: base.talk_slots[0], prep_start: base.prep_slots[0] });
  takeEmails();
  await rejectsWith(bookings.cancel(hirer.id, c.id, " "), 400);
  const cancelled = await bookings.cancel(hirer.id, c.id, "Offsite moved");
  assert.equal(cancelled.status, "cancelled");
  assert.equal(cancelled.cancelled_by, "hirer");
  const mails = takeEmails();
  assert.equal(mails.length, 2);
  assert.match(mails[0].attachments![0].content, /METHOD:CANCEL/);
  await rejectsWith(bookings.markDelivered(hirer.id, c.id), 409);
});

test("the hirer adds a video link after booking; the speaker is emailed it", async () => {
  const { sp, hirer, base, speakerEmail } = await setup();
  const r = await bookings.createRequest(hirer.id, bookings.CreateRequest.parse(base));
  await bookings.respond(sp.user.id, r.id, { action: "accept", talk_start: base.talk_slots[0], prep_start: base.prep_slots[0] });
  takeEmails();
  await rejectsWith(bookings.setMeetingUrl(sp.user.id, r.id, { meeting_url: "https://zoom.us/j/1" }), 403);
  await bookings.setMeetingUrl(hirer.id, r.id, { meeting_url: "https://zoom.us/j/1" });
  const [e] = takeEmails();
  assert.equal(e.to, speakerEmail);
  assert.match(e.text, /zoom\.us/);
});

test("ics: escaping, folding and CRLF line endings", () => {
  const ics = buildIcs({
    uid: "x@pairlight",
    start: new Date("2027-03-02T17:00:00Z"),
    end: new Date("2027-03-02T17:45:00Z"),
    title: "Talk; with, commas",
    description: "a".repeat(200),
  }, new Date("2027-01-01T00:00:00Z"));
  assert.match(ics, /DTSTART:20270302T170000Z\r\n/);
  assert.match(ics, /SUMMARY:Talk\\; with\\, commas/);
  assert.ok(ics.split("\r\n").every((l) => Buffer.byteLength(l) <= 75));
});
