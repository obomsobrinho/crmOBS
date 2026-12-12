-- TEST ONLY. What a Supabase project already has before the core migrations run:
-- the API roles, a minimal auth schema, the default privileges of `public` and stubs
-- of the existing tables the core touches (columns as in lib/database.types.ts).
drop schema if exists public cascade;
drop schema if exists auth cascade;
create schema public;

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
end $$;

create schema auth;
create table auth.users (id uuid primary key default gen_random_uuid());
create function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth, public to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;

alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;

create table public.clients (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  evolution_instance text,
  notify_group_jid text,
  agent_enabled boolean not null default true,
  agent_published_at timestamptz,
  subscription_status text not null default 'active',
  created_at timestamptz not null default now()
);
create table public.user_clients (
  user_id uuid not null references auth.users(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  role text not null default 'dono',
  primary key (user_id, client_id)
);
create table public.chat_messages (
  id bigint generated always as identity primary key,
  client_id uuid not null references public.clients(id) on delete cascade,
  phone text not null,
  nomewpp text,
  user_message text,
  bot_message text,
  message_type text,
  media_url text,
  media_type text,
  active boolean,
  sender_user_id uuid,
  created_at timestamptz default now()
);
create table public.dados_cliente (
  id bigint generated always as identity primary key,
  client_id uuid not null references public.clients(id) on delete cascade,
  telefone text not null,
  nomewpp text,
  display_name text,
  atendimento_ia text,
  custom_fields jsonb not null default '{}'::jsonb,
  email text,
  birth_date date,
  created_at timestamptz default now(),
  unique (client_id, telefone)
);
revoke insert, update, delete, truncate on public.dados_cliente from anon, authenticated;
grant update (atendimento_ia, display_name, custom_fields, email, birth_date) on public.dados_cliente to authenticated;

create table public.handoffs (
  id bigint generated always as identity primary key,
  client_id uuid not null references public.clients(id) on delete cascade,
  phone text not null,
  opened_at timestamptz not null default now(),
  summary text,
  motivo text,
  instruction text,
  solucao text,
  agente_id uuid,
  avisado_em timestamptz,
  atualizado_em timestamptz,
  regra_salva_em timestamptz,
  closed_at timestamptz,
  closed_by uuid
);
revoke all on public.handoffs from anon, authenticated;
grant select on public.handoffs to authenticated;

create table public.conversations (
  id bigint generated always as identity primary key,
  client_id uuid not null references public.clients(id) on delete cascade,
  phone text not null,
  status text not null default 'aberta',
  unread_count int not null default 0,
  assigned_user_id uuid,
  handoff_at timestamptz,
  pending_instruction text,
  pending_instruction_at timestamptz,
  pending_instruction_by uuid,
  stage text,
  stage_source text,
  stage_changed_at timestamptz,
  last_message_at timestamptz,
  created_at timestamptz not null default now(),
  unique (client_id, phone)
);
