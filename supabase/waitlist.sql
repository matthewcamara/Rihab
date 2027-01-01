-- waitlist.sql — Run in Supabase SQL Editor > New query > Run.
-- Safe to run more than once.
--
-- Stores waitlist signups submitted through /api/waitlist on Vercel.
-- Row Level Security is enabled with NO public read/write policies so emails stay private;
-- /api/waitlist writes using the server-side SUPABASE_SERVICE_ROLE_KEY only.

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

revoke all on table public.waitlist_signups from anon, authenticated;
