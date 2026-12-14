-- Run this once in Supabase: SQL Editor -> New query -> paste -> Run

create table if not exists public.presentations (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  topic text not null,
  content jsonb not null,
  sources jsonb not null default '[]'::jsonb,
  model text,
  featured boolean not null default false, -- only featured decks appear on the homepage
  created_at timestamptz not null default now()
);

create index if not exists presentations_created_idx
  on public.presentations (created_at desc);

alter table public.presentations enable row level security;

-- Anyone (the website) can READ. Nobody can write from the browser.
-- Only the edge function (service role key) writes.
drop policy if exists "public read presentations" on public.presentations;
create policy "public read presentations"
  on public.presentations for select
  using (true);
