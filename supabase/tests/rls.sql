-- Access-rule tests: run against a database with every migration applied (CI runs them after
-- `supabase db start`; apps/api/scripts/test-db.sh runs them on the throwaway test database).
-- Each check raises on failure; everything is rolled back at the end.
--   psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -v ON_ERROR_STOP=1 -f supabase/tests/rls.sql
begin;

-- Acts as this user for the rest of the transaction (what PostgREST does with a JWT).
create procedure pg_temp.act_as(uid uuid) language sql as $$
  select set_config('request.jwt.claim.sub', coalesce(uid::text, ''), true),
         set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
$$;

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'speaker@example.com'),
  ('22222222-2222-2222-2222-222222222222', 'hirer@example.com'),
  ('33333333-3333-3333-3333-333333333333', 'other@example.com');

-- 1. The auth trigger creates a profile for every new user.
do $$ begin
  if (select count(*) from public.profiles where id in
      ('11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-222222222222')) <> 2 then
    raise exception 'profiles were not created by the auth trigger';
  end if;
end $$;

insert into public.speakers (id, profile_id, slug, full_name, status) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'approved-one', 'Approved', 'approved'),
  ('aaaaaaaa-0000-0000-0000-000000000002', null, 'draft-one', 'Draft', 'in_review');
insert into public.speaker_private (speaker_id, contact_email, reviewer_notes) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'secret@example.com', 'note');
insert into public.formats (speaker_id, kind, price_cents) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'keynote', 500000),
  ('aaaaaaaa-0000-0000-0000-000000000002', 'keynote', 400000);
insert into public.speaker_references (speaker_id, name, email, relationship) values
  ('aaaaaaaa-0000-0000-0000-000000000002', 'Ref', 'ref@example.com', 'peer');
insert into public.booking_requests (id, hirer_id, speaker_id, format_kind, duration_min, delivery, audience_size,
                                     company_name, talk_slots, price_cents) values
  ('bbbbbbbb-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222222',
   'aaaaaaaa-0000-0000-0000-000000000001', 'keynote', 45, 'virtual', 50, 'Acme', '[]', 500000);

-- 2. Every table in public has row-level security on.
do $$
declare t record;
begin
  for t in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity loop
    raise exception 'table % has row-level security off', t.relname;
  end loop;
end $$;

-- 3. Anonymous visitors see approved speakers only, and nothing private.
set local role anon;
call pg_temp.act_as(null);
do $$ begin
  if (select count(*) from public.speakers) <> 1 then raise exception 'anon sees unapproved speakers'; end if;
  if (select count(*) from public.formats) <> 1 then raise exception 'anon sees formats of unapproved speakers'; end if;
  if (select count(*) from public.topics) = 0 then raise exception 'anon cannot read topics'; end if;
  if exists (select 1 from public.speaker_private) then raise exception 'anon reads speaker_private'; end if;
  if exists (select 1 from public.speaker_references) then raise exception 'anon reads references'; end if;
  if exists (select 1 from public.booking_requests) then raise exception 'anon reads booking requests'; end if;
  if exists (select 1 from public.profiles) then raise exception 'anon reads profiles'; end if;
end $$;
reset role;

-- 4. A signed-in stranger sees no one else's requests, contact details or profile.
set local role authenticated;
call pg_temp.act_as('33333333-3333-3333-3333-333333333333');
do $$ begin
  if exists (select 1 from public.booking_requests) then raise exception 'stranger reads a booking request'; end if;
  if exists (select 1 from public.speaker_private) then raise exception 'stranger reads contact details'; end if;
  if (select count(*) from public.profiles) <> 1 then raise exception 'stranger reads other profiles'; end if;
end $$;
reset role;

-- 5. The hirer and the speaker both see their request, but not the speaker's private row.
set local role authenticated;
call pg_temp.act_as('22222222-2222-2222-2222-222222222222');
do $$ begin
  if (select count(*) from public.booking_requests) <> 1 then raise exception 'hirer cannot see own request'; end if;
end $$;
call pg_temp.act_as('11111111-1111-1111-1111-111111111111');
do $$ begin
  if (select count(*) from public.booking_requests) <> 1 then raise exception 'speaker cannot see request'; end if;
  if exists (select 1 from public.speaker_private) then raise exception 'speaker reads speaker_private via API'; end if;
end $$;

-- 6. Clients can't write anything directly: every write goes through the API.
do $$ begin
  begin
    update public.speakers set status = 'approved' where id = 'aaaaaaaa-0000-0000-0000-000000000002';
    if found then raise exception 'a client approved a speaker'; end if;
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.booking_requests (hirer_id, speaker_id, format_kind, duration_min, delivery, audience_size,
                                         company_name, talk_slots, price_cents)
    values ('11111111-1111-1111-1111-111111111111', 'aaaaaaaa-0000-0000-0000-000000000001', 'keynote', 45,
            'virtual', 10, 'X', '[]', 1);
    raise exception 'a client inserted a booking request';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

-- 7. No security definer function in public is callable by clients, except the ones listed on purpose.
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig, r.rolname
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace and n.nspname = 'public'
    cross join (values ('anon'), ('authenticated')) as r(rolname)
    where p.prosecdef and p.prorettype <> 'trigger'::regtype
      and p.proname not in ('is_public_speaker')
      and has_function_privilege(r.rolname, p.oid, 'execute')
  loop
    raise exception 'security definer function % is executable by %', f.sig, f.rolname;
  end loop;
end $$;

rollback;
