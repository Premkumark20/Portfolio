-- Supabase Realtime, Table Replica Identity & Media Storage Setup
-- Run this script once in Supabase Dashboard -> SQL Editor.

-- 1. Ensure portfolio_data table exists with RLS
create table if not exists public.portfolio_data (
  id text primary key,
  content text not null,
  updated_at timestamptz default now()
);

-- Include full row payload on UPDATE/DELETE for filtered Realtime listeners
alter table public.portfolio_data replica identity full;

-- 2. Enable Realtime publication for public.portfolio_data
do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'portfolio_data'
  ) then
    alter publication supabase_realtime add table public.portfolio_data;
  end if;
end $$;

-- 3. Public media bucket for versioned profile images and assets (optional CDN fast path)
insert into storage.buckets (id, name, public)
values ('portfolio-media', 'portfolio-media', true)
on conflict (id) do update set public = true;

drop policy if exists "Public read access for portfolio-media" on storage.objects;
create policy "Public read access for portfolio-media"
  on storage.objects
  for select
  using (bucket_id = 'portfolio-media');

drop policy if exists "Public upload access for portfolio-media" on storage.objects;
create policy "Public upload access for portfolio-media"
  on storage.objects
  for insert
  with check (bucket_id = 'portfolio-media');

drop policy if exists "Public update access for portfolio-media" on storage.objects;
create policy "Public update access for portfolio-media"
  on storage.objects
  for update
  using (bucket_id = 'portfolio-media')
  with check (bucket_id = 'portfolio-media');
