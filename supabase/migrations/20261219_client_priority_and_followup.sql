-- Changes are additive except for widening the existing status/interest checks.
-- Preserve all existing rows and keep the legacy status keys readable.
begin;
alter table public.crm_clients add column if not exists important boolean not null default false;
alter table public.crm_clients add column if not exists attention_note text check(length(attention_note) <= 250);
alter table public.crm_clients drop constraint crm_clients_status_check;
alter table public.crm_clients add constraint crm_clients_status_check check(status in ('new','negotiating','pending','completed','followup'));
alter table public.crm_clients drop constraint crm_clients_check1;
alter table public.crm_clients add constraint crm_clients_check1 check(status not in ('new','negotiating','followup') or nullif(trim(interest),'') is not null);
create index if not exists crm_clients_important_idx on public.crm_clients(organization_id) where important;
grant insert (important,attention_note), update (important,attention_note) on public.crm_clients to authenticated;
commit;
