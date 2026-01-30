-- 0002_user_data.sql

create extension if not exists pgcrypto;

create table if not exists public.user_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  name text not null default '小乐同学',
  quote text not null default '',
  points int not null default 0,
  stats jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.user_reminders (
  user_id uuid primary key references auth.users(id) on delete cascade,
  regular_enabled boolean not null default true,
  times jsonb not null default '["08:00","12:00","18:00","21:30"]'::jsonb,
  repeat text not null default 'daily',
  interval_enabled boolean not null default false,
  interval_minutes int not null default 60,
  updated_at timestamptz not null default now()
);

create table if not exists public.user_fiber_favorites (
  user_id uuid primary key references auth.users(id) on delete cascade,
  favorites jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.user_tags (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  color text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, name)
);

create index if not exists user_tags_user_id_idx on public.user_tags(user_id);
create index if not exists user_tags_updated_at_idx on public.user_tags(updated_at);

alter table public.user_profiles enable row level security;
alter table public.user_reminders enable row level security;
alter table public.user_fiber_favorites enable row level security;
alter table public.user_tags enable row level security;

create policy "Users can view own profile" on public.user_profiles
  for select using (auth.uid() = user_id);
create policy "Users can insert own profile" on public.user_profiles
  for insert with check (auth.uid() = user_id);
create policy "Users can update own profile" on public.user_profiles
  for update using (auth.uid() = user_id);
create policy "Users can delete own profile" on public.user_profiles
  for delete using (auth.uid() = user_id);

create policy "Users can view own reminders" on public.user_reminders
  for select using (auth.uid() = user_id);
create policy "Users can insert own reminders" on public.user_reminders
  for insert with check (auth.uid() = user_id);
create policy "Users can update own reminders" on public.user_reminders
  for update using (auth.uid() = user_id);
create policy "Users can delete own reminders" on public.user_reminders
  for delete using (auth.uid() = user_id);

create policy "Users can view own fiber favorites" on public.user_fiber_favorites
  for select using (auth.uid() = user_id);
create policy "Users can insert own fiber favorites" on public.user_fiber_favorites
  for insert with check (auth.uid() = user_id);
create policy "Users can update own fiber favorites" on public.user_fiber_favorites
  for update using (auth.uid() = user_id);
create policy "Users can delete own fiber favorites" on public.user_fiber_favorites
  for delete using (auth.uid() = user_id);

create policy "Users can view own tags" on public.user_tags
  for select using (auth.uid() = user_id);
create policy "Users can insert own tags" on public.user_tags
  for insert with check (auth.uid() = user_id);
create policy "Users can update own tags" on public.user_tags
  for update using (auth.uid() = user_id);
create policy "Users can delete own tags" on public.user_tags
  for delete using (auth.uid() = user_id);

grant select, insert, update, delete on public.user_profiles to authenticated;
grant select, insert, update, delete on public.user_reminders to authenticated;
grant select, insert, update, delete on public.user_fiber_favorites to authenticated;
grant select, insert, update, delete on public.user_tags to authenticated;

create or replace function public.delete_user_data()
returns void
language plpgsql
security definer
as $$
begin
  delete from public.bowel_entries where user_id = auth.uid();
  delete from public.user_fiber_favorites where user_id = auth.uid();
  delete from public.user_reminders where user_id = auth.uid();
  delete from public.user_tags where user_id = auth.uid();
  delete from public.user_profiles where user_id = auth.uid();
end;
$$;

revoke all on function public.delete_user_data() from public;
grant execute on function public.delete_user_data() to authenticated;

