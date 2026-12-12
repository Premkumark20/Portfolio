-- Supabase Keep-Alive Table Setup
-- Prevents free-tier Supabase project from pausing due to 7 days of inactivity.

create table if not exists public.keep_alive (
  id int primary key,
  last_ping timestamptz default now()
);

insert into public.keep_alive (id)
values (1)
on conflict (id) do nothing;

alter table public.keep_alive enable row level security;

drop policy if exists "Allow public select on keep_alive" on public.keep_alive;
create policy "Allow public select on keep_alive"
  on public.keep_alive
  for select
  using (true);
