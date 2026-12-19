-- Nome de vendedor comercial independente de qualquer login do Supabase.
begin;
alter table public.crm_clients add column if not exists responsible_name text check(length(trim(responsible_name)) between 1 and 100);
grant insert (responsible_name), update (responsible_name) on public.crm_clients to authenticated;
commit;
