import * as Sentry from "@sentry/node";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { z, ZodError } from "zod";
import { optionalUser, requireUser, type AuthVars, type MaybeAuthVars } from "./auth.js";
import { aiEnabled, anthropic } from "./ai/client.js";
import { claudeBriefParser } from "./ai/brief.js";
import { claudeWhyWriter } from "./ai/why.js";
import { env } from "./env.js";
import * as apps from "./domain/applications.js";
import * as bookings from "./domain/bookings.js";
import { DomainError } from "./domain/errors.js";
import { me, requireAdmin, UpdateMe, updateMe } from "./domain/people.js";
import { browse, Filters, recentSearches, searchBrief } from "./domain/search.js";
import * as speakers from "./domain/speakers.js";
import { taxonomy } from "./domain/taxonomy.js";

export const app = new Hono();

const origins = (env.CORS_ORIGINS ?? env.APP_URL).split(",").map((o) => o.trim().replace(/\/$/, ""));
app.use("*", cors({ origin: origins, allowHeaders: ["authorization", "content-type"], maxAge: 600 }));

app.get("/health", (c) => c.json({ ok: true }));

// ---------------------------------------------------------------------------------------------------------
// Public: anyone can browse approved speakers, open a profile, answer a reference request, or view an invite.

const pub = new Hono<MaybeAuthVars>();
pub.use("*", optionalUser);
pub.get("/taxonomy", async (c) => c.json(await taxonomy()));
pub.post("/speakers/browse", async (c) => c.json(await browse(Filters.parse(await c.req.json().catch(() => ({}))))));
pub.get("/speakers/:slug", async (c) => c.json(await speakers.publicProfile(c.req.param("slug"))));
pub.get("/references/:token", async (c) => c.json(await apps.referenceForm(c.req.param("token"))));
pub.post("/references/:token", async (c) =>
  c.json(await apps.answerReference(c.req.param("token"), apps.ReferenceAnswer.parse(await c.req.json()))),
);
pub.get("/invites/:token", async (c) => c.json(await apps.inviteInfo(c.req.param("token"))));
app.route("/v1/public", pub);

// ---------------------------------------------------------------------------------------------------------
// Signed in

const v1 = new Hono<AuthVars>();
v1.use("*", requireUser);

v1.get("/me", async (c) => c.json(await me(c.get("userId"))));
v1.patch("/me", async (c) => c.json(await updateMe(c.get("userId"), UpdateMe.parse(await c.req.json()))));

// Search
const parser = () => (aiEnabled() ? claudeBriefParser(anthropic()) : null);
const why = () => (aiEnabled() ? claudeWhyWriter(anthropic()) : null);
const SearchInput = z.object({ brief: z.string().trim().min(3).max(2000), filters: Filters.optional() });
v1.post("/search", async (c) =>
  c.json(await searchBrief(c.get("userId"), SearchInput.parse(await c.req.json()), { parser: parser(), why: why() })),
);
v1.get("/searches", async (c) => c.json(await recentSearches(c.get("userId"))));

// The speaker's own application and profile
v1.get("/me/speaker", async (c) => c.json(await speakers.myApplication(c.get("userId"))));
v1.post("/me/speaker", async (c) => c.json(await speakers.startApplication(c.get("userId"))));
v1.put("/me/speaker", async (c) =>
  c.json(await speakers.saveMyApplication(c.get("userId"), speakers.DraftInput.parse(await c.req.json()))),
);
v1.post("/me/speaker/visibility", async (c) => {
  const { visibility } = z.object({ visibility: z.enum(["live", "paused"]) }).parse(await c.req.json());
  return c.json(await speakers.setVisibility(c.get("userId"), visibility));
});
v1.post("/me/speaker/references", async (c) =>
  c.json(await apps.addReference(c.get("userId"), apps.ReferenceInput.parse(await c.req.json()))),
);
v1.delete("/me/speaker/references/:id", async (c) => c.json(await apps.removeReference(c.get("userId"), c.req.param("id"))));
v1.post("/me/speaker/references/:id/replace", async (c) =>
  c.json(await apps.replaceReference(c.get("userId"), c.req.param("id"), apps.ReferenceInput.parse(await c.req.json()))),
);
v1.post("/me/speaker/submit", async (c) => c.json(await apps.submitApplication(c.get("userId"))));
v1.post("/invites/:token/claim", async (c) => c.json(await apps.claimInvite(c.get("userId"), c.req.param("token"))));

// Booking requests
const Reason = z.object({ reason: z.string().trim().min(1).max(1000) });
v1.get("/bookings", async (c) => c.json(await bookings.listMine(c.get("userId"))));
v1.post("/bookings", async (c) =>
  c.json(await bookings.createRequest(c.get("userId"), bookings.CreateRequest.parse(await c.req.json()))),
);
v1.get("/bookings/:id", async (c) => c.json(await bookings.view(c.get("userId"), c.req.param("id"))));
v1.post("/bookings/:id/respond", async (c) =>
  c.json(await bookings.respond(c.get("userId"), c.req.param("id"), bookings.Respond.parse(await c.req.json()))),
);
v1.post("/bookings/:id/cancel", async (c) =>
  c.json(await bookings.cancel(c.get("userId"), c.req.param("id"), Reason.parse(await c.req.json()).reason)),
);
v1.post("/bookings/:id/link", async (c) =>
  c.json(await bookings.setMeetingUrl(c.get("userId"), c.req.param("id"), bookings.Logistics.parse(await c.req.json()))),
);
v1.post("/bookings/:id/delivered", async (c) => c.json(await bookings.markDelivered(c.get("userId"), c.req.param("id"))));

// ---------------------------------------------------------------------------------------------------------
// Admin console

const admin = new Hono<AuthVars>();
admin.use("*", async (c, next) => {
  await requireAdmin(c.get("userId"));
  await next();
});
admin.get("/applications", async (c) => c.json(await apps.reviewQueue(c.req.query("status") || undefined)));
admin.get("/applications/:id", async (c) => c.json(await apps.reviewDetail(c.req.param("id"))));
admin.post("/applications/:id/decision", async (c) =>
  c.json(await apps.decide(c.get("userId"), c.req.param("id"), apps.Decision.parse(await c.req.json()))),
);
admin.put("/speakers/:id", async (c) =>
  c.json(await apps.adminSaveDraft(c.req.param("id"), speakers.DraftInput.parse(await c.req.json()))),
);
admin.post("/seed-speakers", async (c) => {
  const body = await c.req.json();
  return c.json(await apps.createSeedSpeaker(apps.SeedInput.parse(body), body.draft ? speakers.DraftInput.parse(body.draft) : undefined));
});
admin.post("/seed-speakers/:id/invite", async (c) => {
  await apps.sendSeedInvite(c.req.param("id"));
  return c.json({ ok: true });
});
admin.get("/bookings", async (c) => c.json(await bookings.adminList(c.req.query("status") || undefined)));
v1.route("/admin", admin);

app.route("/v1", v1);

app.onError((err, c) => {
  if (err instanceof ZodError) {
    const first = err.issues[0];
    return c.json({ error: first ? `${first.path.join(".") || "input"}: ${first.message}` : "bad request", issues: err.issues }, 400);
  }
  if (err instanceof DomainError) return c.json({ error: err.message }, err.status);
  if (err instanceof SyntaxError) return c.json({ error: "invalid JSON" }, 400);
  Sentry.captureException(err);
  console.error(err);
  return c.json({ error: "internal error" }, 500);
});
