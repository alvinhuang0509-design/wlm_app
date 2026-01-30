-- 0003_record_tags.sql

alter table public.bowel_entries
  add column if not exists tags jsonb not null default '[]'::jsonb;

create index if not exists bowel_entries_tags_gin_idx on public.bowel_entries using gin (tags);

