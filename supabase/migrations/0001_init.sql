-- 0001_init.sql

create table if not exists public.bowel_entries (
  id text primary key,
  user_id uuid references auth.users(id) on delete cascade,
  device_id text not null,
  occurred_at timestamptz not null,
  color text not null,
  bristol int not null,
  shape text,
  pain_level int,
  urgency_level int,
  blood boolean default false,
  note_text text,
  flags_text text,
  note_cipher text,
  note_nonce text,
  flags_cipher text,
  flags_nonce text,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz
);

create index if not exists bowel_entries_user_id_idx on public.bowel_entries(user_id);
create index if not exists bowel_entries_updated_at_idx on public.bowel_entries(updated_at);

alter table public.bowel_entries enable row level security;

create policy "Users can view own records" on public.bowel_entries
  for select using (auth.uid() = user_id);

create policy "Users can insert own records" on public.bowel_entries
  for insert with check (auth.uid() = user_id);

create policy "Users can update own records" on public.bowel_entries
  for update using (auth.uid() = user_id);

create policy "Users can delete own records" on public.bowel_entries
  for delete using (auth.uid() = user_id);

create or replace function public.delete_user_data()
returns void
language plpgsql
security definer
as $$
begin
  delete from public.bowel_entries where user_id = auth.uid();
end;
$$;

revoke all on function public.delete_user_data() from public;
grant execute on function public.delete_user_data() to authenticated;
