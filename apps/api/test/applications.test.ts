import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import * as apps from "../src/domain/applications.js";
import * as speakers from "../src/domain/speakers.js";
import { completeDraft, makeUser, rejectsWith, resetSpeakers, sql, takeEmails } from "./helpers.js";

beforeEach(async () => {
  await resetSpeakers();
  takeEmails();
});
after(() => sql.end());

const ref = (name: string, email: string, company = "Acme") => ({ name, email, relationship: "peer" as const, company, context: "Worked together 2019-2023" });

async function applicant() {
  const u = await makeUser({ email: "applicant@speaker-test.com" });
  await speakers.startApplication(u.id);
  await speakers.saveMyApplication(u.id, completeDraft());
  return u;
}

test("an application needs two references, then both colleagues answer, then a reviewer approves", async () => {
  const u = await applicant();
  await rejectsWith(apps.submitApplication(u.id), 400); // no references yet

  await apps.addReference(u.id, ref("Sam Lee", "sam@acme.com"));
  await rejectsWith(apps.addReference(u.id, ref("Me", "applicant@speaker-test.com")), 400); // not yourself
  await rejectsWith(apps.addReference(u.id, ref("Sam again", "SAM@acme.com")), 400); // duplicate
  await apps.addReference(u.id, ref("Ana Ruiz", "ana@gmail.com"));
  await rejectsWith(apps.addReference(u.id, ref("Third", "x@acme.com")), 409); // only two

  const submitted = await apps.submitApplication(u.id);
  assert.equal(submitted.status, "reference_pending");
  const invites = takeEmails();
  assert.deepEqual(invites.map((e) => e.to).sort(), ["ana@gmail.com", "sam@acme.com"]);
  assert.match(invites[0].text, /\/reference\/[0-9a-f]{48}/);

  // Editing is locked while it's out for references.
  await rejectsWith(speakers.saveMyApplication(u.id, { headline: "changed" }), 409);

  // The reviewer sees a flag for the personal email address.
  const detail = await apps.reviewDetail(submitted.id);
  assert.ok(((detail as unknown as { credential_flags: string[] }).credential_flags).some((f) => f.includes("personal email")));

  const tokens = await sql<{ token: string; email: string }[]>`select token, email from speaker_references where speaker_id = ${submitted.id}`;
  const sam = tokens.find((t) => t.email === "sam@acme.com")!;
  const ana = tokens.find((t) => t.email === "ana@gmail.com")!;
  const form = await apps.referenceForm(sam.token);
  assert.equal(form.speaker_name, "Dana Rivera");
  assert.equal("email" in form, false);

  await apps.answerReference(sam.token, { confirmed: true, testimonial: "Dana made our team better.", show_publicly: true });
  await rejectsWith(apps.answerReference(sam.token, { confirmed: true, testimonial: "", show_publicly: false }), 409);
  assert.equal((await speakers.speakerDetail(submitted.id)).status, "reference_pending");
  await apps.answerReference(ana.token, { confirmed: true, testimonial: "Private praise.", show_publicly: false });
  assert.equal((await speakers.speakerDetail(submitted.id)).status, "in_review");
  assert.ok((await apps.reviewQueue()).some((r) => r.id === submitted.id));

  // Not public until approved.
  await rejectsWith(speakers.publicProfile(submitted.slug), 404);

  const admin = await makeUser({ role: "admin" });
  await rejectsWith(apps.decide(admin.id, submitted.id, { decision: "reject", message: "" }), 400); // needs a reason
  await apps.decide(admin.id, submitted.id, { decision: "approve", message: "" });
  const [approvedEmail] = takeEmails();
  assert.equal(approvedEmail.to, submitted.contact_email);
  assert.match(approvedEmail.subject, /live/);

  const profile = await speakers.publicProfile(submitted.slug);
  assert.equal(profile.testimonials.length, 1, "only the testimonial shared publicly appears");
  assert.equal(profile.testimonials[0].testimonial, "Dana made our team better.");
  const json = JSON.stringify(profile);
  assert.ok(!json.includes("@"), "no email address anywhere in the public profile");
  assert.ok(profile.formats.every((f) => f.price_cents > 0));
});

test("changes requested sends the application back, and resubmitting keeps answered references", async () => {
  const u = await applicant();
  await apps.addReference(u.id, ref("Sam Lee", "sam@acme.com"));
  await apps.addReference(u.id, ref("Kai Wu", "kai@acme.com"));
  const s = await apps.submitApplication(u.id);
  for (const { token } of await sql<{ token: string }[]>`select token from speaker_references where speaker_id = ${s.id}`) {
    await apps.answerReference(token, { confirmed: true, testimonial: "", show_publicly: false });
  }
  const admin = await makeUser({ role: "admin" });
  await apps.decide(admin.id, s.id, { decision: "request_changes", message: "Please add a longer video." });
  const mine = await speakers.myApplication(u.id);
  assert.equal(mine!.status, "changes_requested");
  assert.equal(mine!.review_message, "Please add a longer video.");
  await speakers.saveMyApplication(u.id, { videos: [{ url: "https://vimeo.com/123456", is_featured: true }] });
  takeEmails();
  const again = await apps.submitApplication(u.id);
  assert.equal(again.status, "in_review");
  assert.equal(takeEmails().length, 0, "colleagues aren't emailed twice");
});

test("unanswered references get reminders at 3 and 7 days, then expire at 14 and can be replaced", async () => {
  const u = await applicant();
  await apps.addReference(u.id, ref("Sam Lee", "sam@acme.com"));
  await apps.addReference(u.id, ref("Kai Wu", "kai@acme.com"));
  const s = await apps.submitApplication(u.id);
  takeEmails();
  const day = 86_400_000;
  const soon = new Date(Date.now() + 2 * day);
  await apps.runReferenceReminders(soon);
  assert.equal(takeEmails().length, 0);
  await apps.runReferenceReminders(new Date(Date.now() + 3.1 * day));
  assert.equal(takeEmails().filter((e) => e.template === "reference_reminder").length, 2);
  await apps.runReferenceReminders(new Date(Date.now() + 3.2 * day));
  assert.equal(takeEmails().length, 0, "no second reminder the same day");
  await apps.runReferenceReminders(new Date(Date.now() + 7.1 * day));
  assert.equal(takeEmails().length, 2);
  await apps.runReferenceReminders(new Date(Date.now() + 14.1 * day));
  const expired = takeEmails();
  assert.ok(expired.every((e) => e.template === "reference_expired" && e.to === s.contact_email));

  const [old] = await sql<{ id: string }[]>`select id from speaker_references where speaker_id = ${s.id} and email = 'sam@acme.com'`;
  const after = await apps.replaceReference(u.id, old.id, ref("Jo Park", "jo@acme.com"));
  assert.ok(after.references.some((r) => r.email === "jo@acme.com" && r.status === "invited"));
  assert.ok(!after.references.some((r) => r.email === "sam@acme.com"));
  assert.equal(takeEmails()[0].to, "jo@acme.com");
});

test("seeded speakers are invited by the team, skip references, and still need review", async () => {
  const admin = await makeUser({ role: "admin" });
  const seeded = await apps.createSeedSpeaker(
    { full_name: "Leo Grant", invite_email: "leo@coach-test.com", send_invite: true },
    { headline: "Two-time championship coach", field: "sports" },
  );
  const [invite] = takeEmails();
  assert.equal(invite.to, "leo@coach-test.com");
  const token = seeded.invite_url.split("/invite/")[1];
  assert.equal((await apps.inviteInfo(token)).claimed, false);

  const leo = await makeUser({ email: "leo.personal@coach-test.com" });
  const claimed = await apps.claimInvite(leo.id, token);
  assert.equal(claimed.headline, "Two-time championship coach");
  const other = await makeUser();
  await rejectsWith(apps.claimInvite(other.id, token), 409);
  await rejectsWith(apps.addReference(leo.id, ref("X", "x@acme.com")), 400);

  await speakers.saveMyApplication(leo.id, completeDraft({ full_name: "Leo Grant", field: "sports", seniority: "director" }));
  const submitted = await apps.submitApplication(leo.id);
  assert.equal(submitted.status, "in_review");
  await rejectsWith(speakers.publicProfile(submitted.slug), 404);
  await apps.decide(admin.id, submitted.id, { decision: "approve", message: "" });
  assert.equal((await speakers.publicProfile(submitted.slug)).full_name, "Leo Grant");
});

test("draft validation: topics, formats and video links", async () => {
  const u = await makeUser();
  await speakers.startApplication(u.id);
  await rejectsWith(speakers.saveMyApplication(u.id, { topics: [{ id: "astrology" }] }), 400);
  await rejectsWith(speakers.saveMyApplication(u.id, { videos: [{ url: "https://example.com/v.mp4", is_featured: false }] }), 400);
  const fmt = completeDraft().formats![0];
  await rejectsWith(speakers.saveMyApplication(u.id, { formats: [fmt, fmt] }), 400);
  const saved = await speakers.saveMyApplication(u.id, { videos: [{ url: "https://youtu.be/abc", is_featured: false }, { url: "https://vimeo.com/1", is_featured: true }] });
  assert.equal(saved.videos[0].source, "vimeo", "the featured video comes first");
  assert.equal(speakers.missingForSubmit(saved).includes("a speaking video"), false);
});

test("reference flags: personal email and mismatched domain", () => {
  assert.equal(apps.referenceFlags({ name: "A", email: "a@acme.com", company: "Acme Inc" }).length, 0);
  assert.equal(apps.referenceFlags({ name: "A", email: "a@gmail.com", company: "Acme" }).length, 1);
  assert.equal(apps.referenceFlags({ name: "A", email: "a@other.io", company: "Acme Robotics" }).length, 1);
});
