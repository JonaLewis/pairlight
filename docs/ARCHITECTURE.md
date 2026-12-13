# Architecture

```
apps/web  (Expo Router, web first)  ──Supabase Auth (sign-in only)──▶  Supabase
    │                                                                    ▲
    └── fetch with the user's JWT ──▶  apps/api (Hono on Railway) ──SQL──┘
                                          ├─ Anthropic API (brief → filters, "why this speaker")
                                          └─ Resend (emails with .ics invites)
```

- **One data path.** The app uses Supabase only to sign in. Every read and write goes through the API,
  which verifies the Supabase JWT (JWKS) and talks to Postgres directly. That keeps the rule "a speaker's
  contact details stay hidden until a booking is paid" in one place.
- **RLS anyway.** Every table has row-level security, default deny. Public speaker rows are readable by
  anyone; private data (`speaker_private`, `speaker_references`, `email_log`) has no policies at all.
  `supabase/tests/rls.sql` checks this in CI.
- **Domain layer.** Business rules live in `apps/api/src/domain/*` (applications, speakers, search,
  bookings). Routes in `src/app.ts` only parse input with zod and call the domain.
- **Search.** V1 supply is tens of speakers, so the API loads approved speakers and filters and ranks in
  memory. Claude (`BRIEF_MODEL`) turns a free-text brief into structured filters; if nothing matches,
  filters are relaxed one at a time (budget, dates, years, seniority, …) and the UI says which. A second
  call (`MATCH_MODEL`, with server-side refusal fallback enabled) writes a one-line "why this speaker".
  Embeddings are deferred until supply grows.
- **Bookings (V1).** A hirer proposes up to three times for the talk and, optionally, a prep call at least
  two days before. The speaker accepts a time, counters, or declines; requests expire after 72 hours.
  Both sides get `.ics` invites with Pairlight as organizer and no attendee addresses. Payment is arranged
  off-platform by the Pairlight team until Stripe Connect lands in V3.
- **Speaker supply.** Applicants add two colleague references, who get a tokenised form by email
  (reminders at 3 and 7 days, expiry at 14). Seed speakers are created by an admin, skip references, and
  claim their profile from an invite link. Every profile is human-reviewed.
- **Jobs.** The API process runs request expiry (every 10 min) and reference reminders (hourly) when
  `JOBS=on`.
