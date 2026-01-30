-- 0004_permissions.sql

-- Ensure PostgREST can access tables under RLS (privileges + policies)
grant select, insert, update, delete on public.bowel_entries to authenticated;

