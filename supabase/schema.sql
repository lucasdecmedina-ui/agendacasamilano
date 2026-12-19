-- Casa Milano CRM: executar uma única vez em um projeto Supabase dedicado.
-- Não inclui usuários, credenciais ou dados de clientes.
begin;
create schema if not exists crm_private;
revoke all on schema crm_private from public;
grant usage on schema crm_private to authenticated;

create table public.crm_organizations (
 id uuid primary key default gen_random_uuid(),
 name text not null check(length(trim(name)) between 1 and 120),
 created_at timestamptz not null default now()
);
create table public.crm_members (
 organization_id uuid not null references public.crm_organizations(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 display_name text not null check(length(trim(display_name)) between 1 and 100),
 role text not null check(role in ('admin','seller')),
 active boolean not null default true,
 primary key(organization_id,user_id)
);
create table public.crm_clients (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references public.crm_organizations(id),
 name text not null check(length(trim(name)) between 1 and 100),
 phone text not null check(phone ~ '^55[1-9][0-9]{9,10}$'),
 interest text check(length(interest) <= 150),
 order_number text check(length(order_number) <= 60),
 status text not null default 'new' check(status in ('new','negotiating','pending','completed','followup')),
 important boolean not null default false,
 attention_note text check(length(attention_note) <= 250),
 seller_id uuid,
 responsible_name text check(length(trim(responsible_name)) between 1 and 100),
 followup_date date,
 followup_time time,
 reason text check(length(reason) <= 180),
 notes text check(length(notes) <= 2000),
 created_by uuid not null default auth.uid() references auth.users(id),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 last_contact_at timestamptz,
 unique(organization_id,phone),
 foreign key(organization_id,seller_id) references public.crm_members(organization_id,user_id),
 check(status not in ('pending','completed') or nullif(trim(order_number),'') is not null),
 check(status not in ('new','negotiating','followup') or nullif(trim(interest),'') is not null),
 check(followup_time is null or followup_date is not null)
);
create index crm_members_user_idx on public.crm_members(user_id);
create index crm_clients_followup_idx on public.crm_clients(organization_id,followup_date);
create index crm_clients_status_idx on public.crm_clients(organization_id,status);
create index crm_clients_important_idx on public.crm_clients(organization_id) where important;
create index crm_clients_seller_idx on public.crm_clients(organization_id,seller_id);

-- Helpers em schema não exposto; permissões obtidas da tabela de membros, nunca do formulário/JWT editável.
create function crm_private.is_member(org uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.crm_members m where m.organization_id=org and m.user_id=(select auth.uid()) and m.active)
$$;
create function crm_private.is_admin(org uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.crm_members m where m.organization_id=org and m.user_id=(select auth.uid()) and m.active and m.role='admin')
$$;
revoke all on function crm_private.is_member(uuid),crm_private.is_admin(uuid) from public,anon,authenticated;
grant execute on function crm_private.is_member(uuid),crm_private.is_admin(uuid) to authenticated;

alter table public.crm_organizations enable row level security;
alter table public.crm_members enable row level security;
alter table public.crm_clients enable row level security;
revoke all on public.crm_organizations,public.crm_members,public.crm_clients from public,anon,authenticated;
grant select on public.crm_organizations,public.crm_members,public.crm_clients to authenticated;
grant insert (id,organization_id,name,phone,interest,order_number,status,important,attention_note,seller_id,responsible_name,followup_date,followup_time,reason,notes,last_contact_at) on public.crm_clients to authenticated;
grant update (name,phone,interest,order_number,status,important,attention_note,seller_id,responsible_name,followup_date,followup_time,reason,notes,last_contact_at) on public.crm_clients to authenticated;
grant delete on public.crm_clients to authenticated;
create policy crm_org_read on public.crm_organizations for select to authenticated using(crm_private.is_member(id));
create policy crm_members_read on public.crm_members for select to authenticated using(crm_private.is_member(organization_id));
create policy crm_clients_read on public.crm_clients for select to authenticated using(crm_private.is_member(organization_id));
create policy crm_clients_insert on public.crm_clients for insert to authenticated with check(
 crm_private.is_member(organization_id) and created_by=(select auth.uid()) and
 (crm_private.is_admin(organization_id) or seller_id=(select auth.uid()))
);
create policy crm_clients_update on public.crm_clients for update to authenticated using(
 crm_private.is_member(organization_id) and (crm_private.is_admin(organization_id) or seller_id=(select auth.uid()) or seller_id is null)
) with check(
 crm_private.is_member(organization_id) and (crm_private.is_admin(organization_id) or seller_id=(select auth.uid()))
);
create policy crm_clients_delete on public.crm_clients for delete to authenticated using(crm_private.is_admin(organization_id));

create function crm_private.touch_client() returns trigger language plpgsql set search_path='' as $$
begin new.updated_at=now(); return new; end;
$$;
revoke all on function crm_private.touch_client() from public,anon,authenticated;
create trigger crm_clients_touch before update on public.crm_clients for each row execute function crm_private.touch_client();
insert into public.crm_organizations(name) values ('Casa Milano');
commit;

-- Depois de criar os usuários por Authentication > Users (sem inscrição pública),
-- vincule cada UUID na tabela crm_members usando o ID retornado por:
-- select id, name from public.crm_organizations;
-- insert into public.crm_members (organization_id,user_id,display_name,role)
-- values ('UUID-DA-LOJA','UUID-DO-USUARIO','Lucas','admin');
