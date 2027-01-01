-- waitlist.sql — Run in Supabase SQL Editor > New query > Run.
-- Safe to run more than once.
--
-- Stores waitlist signups submitted through /api/waitlist on Vercel.
-- Row Level Security is enabled with NO public SELECT/UPDATE/DELETE policies so emails stay private.

create table if not exists public.waitlist_signups (
  id          bigint generated always as identity primary key,
  created_at  timestamptz not null default now(),
  email       text not null,
  name        text,
  role        text not null default 'patient'
              check (role in ('patient', 'physical_therapist', 'clinic', 'researcher', 'other')),
  note        text,
  source      text not null default 'vercel_web'
);

create unique index if not exists waitlist_signups_email_lower_idx
  on public.waitlist_signups (lower(email));

alter table public.waitlist_signups enable row level security;

-- Ensure service_role always has full access (needed for server-side /api/waitlist).
grant all on table public.waitlist_signups to service_role;
grant usage, select on all sequences in schema public to service_role;

-- Keep emails completely private from public reads/edits while allowing insert-only if needed.
revoke all on table public.waitlist_signups from anon, authenticated;
grant insert on table public.waitlist_signups to anon, authenticated;

drop policy if exists "public insert waitlist" on public.waitlist_signups;
create policy "public insert waitlist"
  on public.waitlist_signups
  for insert
  to anon, authenticated
  with check (true);
