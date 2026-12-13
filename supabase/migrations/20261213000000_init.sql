-- Pairlight V1 schema: speakers apply (with two colleague references, unless seeded), the Pairlight team
-- reviews, hirers search and send booking requests for a talk plus an optional prep call.
--
-- Access model: the web app talks to the Railway API, which connects as the database owner and enforces
-- the product rules in apps/api/src/domain. Row-level security is still on for EVERY table, so the
-- Supabase Data API (anon / authenticated keys) can only ever read what a policy below allows:
-- the public parts of approved, live speaker profiles, the topic list, and a person's own rows.
-- Contact details, reviewer notes and reference emails live in tables with no client policies at all.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------------------------------------
-- People

create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  domain text,
  created_at timestamptz not null default now()
);

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  role text not null default 'hirer' check (role in ('hirer', 'speaker', 'admin')),
  full_name text not null default '',
  email text,
  org_id uuid references public.organizations (id) on delete set null,
  job_title text,
  time_zone text not null default 'America/New_York',
  created_at timestamptz not null default now()
);

-- Every new Supabase Auth user gets a profile row.
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email) values (new.id, new.email) on conflict (id) do nothing;
  return new;
end $$;
revoke all on function public.handle_new_user() from public;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------------------------------------
-- Taxonomy

-- Curated topics under three pillars. ids are readable slugs so Claude can return them in search filters.
create table public.topics (
  id text primary key,
  pillar text not null check (pillar in ('ai', 'leadership', 'upskilling')),
  name text not null,
  parent_id text references public.topics (id),
  sort integer not null default 0
);

-- ---------------------------------------------------------------------------------------------------------
-- Speakers

create table public.speakers (
  id uuid primary key default gen_random_uuid(),
  -- Null for a seeded speaker the team drafted who hasn't claimed their invite yet.
  profile_id uuid unique references public.profiles (id) on delete set null,
  slug text not null unique,
  full_name text not null default '',
  headline text not null default '',
  field text check (field in ('tech', 'sports')),
  photo_url text,
  location text,
  time_zone text not null default 'America/New_York',
  bio_short text not null default '' check (char_length(bio_short) <= 600),
  bio_long text not null default '',
  links jsonb not null default '[]',
  -- LinkedIn's standard job seniority levels; all ten are allowed.
  seniority text check (seniority in
    ('unpaid', 'training', 'entry', 'senior', 'manager', 'director', 'vp', 'cxo', 'partner', 'owner')),
  years_experience integer check (years_experience between 0 and 70),
  past_clients text[] not null default '{}',
  tags text[] not null default '{}',
  travels boolean not null default false,
  travel_cities text[] not null default '{}',
  status text not null default 'draft' check (status in
    ('draft', 'submitted', 'reference_pending', 'in_review', 'changes_requested', 'approved', 'rejected')),
  visibility text not null default 'live' check (visibility in ('live', 'paused')),
  is_seed boolean not null default false,
  -- Manual availability (Google Calendar arrives in V2). weekly_hours: {"tue": [["10:00","16:00"]], ...}
  weekly_hours jsonb not null default '{}',
  blackout_dates date[] not null default '{}',
  lead_time_days integer not null default 14 check (lead_time_days between 0 and 365),
  max_per_month integer check (max_per_month > 0),
  submitted_at timestamptz,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index speakers_public_idx on public.speakers (status, visibility);

-- Private speaker data: contact details (hidden until a booking is paid, V3), the review trail and the
-- seed invite. No client policies: only the API reads this.
create table public.speaker_private (
  speaker_id uuid primary key references public.speakers (id) on delete cascade,
  contact_email text,
  contact_phone text,
  reviewer_notes text,
  review_message text, -- shown to the speaker with "changes requested" or "rejected"
  credential_flags jsonb not null default '[]',
  invite_token text unique,
  invite_email text,
  invited_at timestamptz,
  reviewed_by uuid references public.profiles (id),
  reviewed_at timestamptz
);

create table public.speaker_topics (
  speaker_id uuid not null references public.speakers (id) on delete cascade,
  topic_id text not null references public.topics (id),
  angle text check (char_length(angle) <= 140),
  primary key (speaker_id, topic_id)
);

create table public.formats (
  id uuid primary key default gen_random_uuid(),
  speaker_id uuid not null references public.speakers (id) on delete cascade,
  kind text not null check (kind in ('keynote', 'talk_qa', 'fireside', 'workshop', 'panel', 'lunch_learn')),
  durations integer[] not null default '{45}',
  delivery text not null default 'virtual' check (delivery in ('virtual', 'in_person', 'both')),
  audience_min integer not null default 10 check (audience_min > 0),
  audience_max integer not null default 300,
  price_cents integer not null check (price_cents > 0),
  unique (speaker_id, kind),
  check (audience_max >= audience_min)
);

create table public.videos (
  id uuid primary key default gen_random_uuid(),
  speaker_id uuid not null references public.speakers (id) on delete cascade,
  source text not null check (source in ('youtube', 'vimeo', 'upload')),
  url text not null,
  title text,
  is_featured boolean not null default false,
  created_at timestamptz not null default now()
);

-- Two colleagues per applicant (seeded speakers skip this). Emails never reach a client.
create table public.speaker_references (
  id uuid primary key default gen_random_uuid(),
  speaker_id uuid not null references public.speakers (id) on delete cascade,
  name text not null,
  email text not null,
  relationship text not null check (relationship in ('manager', 'peer', 'report', 'client', 'teammate', 'coach')),
  company text not null default '',
  context text not null default '',
  token text not null unique default encode(gen_random_bytes(24), 'hex'),
  status text not null default 'pending' check (status in ('pending', 'invited', 'responded', 'expired', 'replaced')),
  confirmed boolean,
  testimonial text,
  show_publicly boolean not null default false,
  reminders_sent integer not null default 0,
  invited_at timestamptz,
  last_reminded_at timestamptz,
  responded_at timestamptz,
  created_at timestamptz not null default now()
);
create index speaker_references_speaker_idx on public.speaker_references (speaker_id);

-- ---------------------------------------------------------------------------------------------------------
-- Search and booking

create table public.searches (
  id uuid primary key default gen_random_uuid(),
  hirer_id uuid not null references public.profiles (id) on delete cascade,
  brief text not null,
  filters jsonb not null,
  relaxed text[] not null default '{}',
  results jsonb not null default '[]', -- [{speaker_id, score, why}]
  model text,
  created_at timestamptz not null default now()
);
create index searches_hirer_idx on public.searches (hirer_id, created_at desc);

create table public.booking_requests (
  id uuid primary key default gen_random_uuid(),
  hirer_id uuid not null references public.profiles (id) on delete cascade,
  org_id uuid references public.organizations (id) on delete set null,
  speaker_id uuid not null references public.speakers (id) on delete cascade,
  format_id uuid references public.formats (id) on delete set null,
  format_kind text not null,
  duration_min integer not null check (duration_min between 15 and 480),
  delivery text not null check (delivery in ('virtual', 'in_person')),
  location text,
  meeting_url text,
  audience_size integer not null check (audience_size > 0),
  audience_desc text not null default '',
  goals text not null default '',
  company_name text not null,
  -- Proposed start times (ISO UTC strings), 1 to 3 each. Counter-proposals replace them.
  talk_slots jsonb not null,
  prep_slots jsonb not null default '[]',
  prep_requested boolean not null default false,
  prep_duration_min integer not null default 30,
  talk_start timestamptz,
  prep_start timestamptz,
  price_cents integer not null check (price_cents > 0),
  status text not null default 'sent' check (status in
    ('sent', 'countered', 'booked', 'declined', 'expired', 'cancelled', 'delivered')),
  -- Who acts next while the request is open.
  awaiting text check (awaiting in ('speaker', 'hirer')),
  decline_reason text,
  cancelled_by text check (cancelled_by in ('hirer', 'speaker', 'admin')),
  expires_at timestamptz,
  search_id uuid references public.searches (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index booking_requests_hirer_idx on public.booking_requests (hirer_id, created_at desc);
create index booking_requests_speaker_idx on public.booking_requests (speaker_id, created_at desc);
create index booking_requests_open_idx on public.booking_requests (status, expires_at);

-- Every lifecycle step, for the timeline on a request and for the admin console.
create table public.booking_events (
  id bigint generated always as identity primary key,
  request_id uuid not null references public.booking_requests (id) on delete cascade,
  actor text not null check (actor in ('hirer', 'speaker', 'admin', 'system')),
  kind text not null,
  detail jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index booking_events_request_idx on public.booking_events (request_id, id);

-- Every email Pairlight sends (bodies are not stored).
create table public.email_log (
  id bigint generated always as identity primary key,
  to_email text not null,
  template text not null,
  subject text not null,
  related_id uuid,
  provider_id text,
  error text,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------------------------------------
-- Row-level security: on for every table. Default deny; the policies below are the only client access.

alter table public.organizations enable row level security;
alter table public.profiles enable row level security;
alter table public.topics enable row level security;
alter table public.speakers enable row level security;
alter table public.speaker_private enable row level security;
alter table public.speaker_topics enable row level security;
alter table public.formats enable row level security;
alter table public.videos enable row level security;
alter table public.speaker_references enable row level security;
alter table public.searches enable row level security;
alter table public.booking_requests enable row level security;
alter table public.booking_events enable row level security;
alter table public.email_log enable row level security;

-- A speaker is public when approved and not paused.
create function public.is_public_speaker(sid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from speakers where id = sid and status = 'approved' and visibility = 'live')
$$;
revoke all on function public.is_public_speaker(uuid) from public;
grant execute on function public.is_public_speaker(uuid) to anon, authenticated;

create policy "topics are public" on public.topics for select to anon, authenticated using (true);

create policy "own profile" on public.profiles for select to authenticated using (id = auth.uid());

create policy "own organization" on public.organizations for select to authenticated
  using (id in (select org_id from public.profiles where id = auth.uid()));

create policy "public speakers" on public.speakers for select to anon, authenticated
  using (status = 'approved' and visibility = 'live');
create policy "own speaker profile" on public.speakers for select to authenticated
  using (profile_id = auth.uid());

create policy "public speaker topics" on public.speaker_topics for select to anon, authenticated
  using (public.is_public_speaker(speaker_id));
create policy "public formats" on public.formats for select to anon, authenticated
  using (public.is_public_speaker(speaker_id));
create policy "public videos" on public.videos for select to anon, authenticated
  using (public.is_public_speaker(speaker_id));

create policy "own searches" on public.searches for select to authenticated using (hirer_id = auth.uid());

create policy "parties see their requests" on public.booking_requests for select to authenticated
  using (hirer_id = auth.uid() or speaker_id in (select id from public.speakers where profile_id = auth.uid()));
create policy "parties see their request events" on public.booking_events for select to authenticated
  using (request_id in (select id from public.booking_requests));

-- speaker_private, speaker_references and email_log have no policies: clients can't read them at all.
