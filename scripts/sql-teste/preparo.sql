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

-- Stubs added for the phase 3 delete-one-contact tests (T3-18): the real shapes
-- the apagar_contato guard and delete list touch.
create table public.conversation_qualifications (
  id bigint generated always as identity primary key,
  client_id uuid not null references public.clients(id) on delete cascade,
  phone text not null,
  action text not null default 'none',
  summary text,
  preferencia_horario text,
  created_at timestamptz not null default now()
);
create table public.agent_turns (
  id bigint generated always as identity primary key,
  client_id uuid not null references public.clients(id) on delete cascade,
  phone text not null,
  created_at timestamptz not null default now()
);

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

-- Agenda (20261028193508), as the phase 2 migrations find it.
create schema if not exists extensions;
create extension if not exists btree_gist with schema extensions;
-- Phase 3 (TD18 of docs/nucleo-plano-fase-3.md): pgvector and unaccent when the server
-- has them (CI runs pgvector/pgvector:pg17). A local Postgres without pgvector still
-- prepares: the vector tests skip (TEM_VETOR in features/nucleo/testes/banco.ts) and
-- preparar.mjs maps the vector column type to text for the throwaway database only.
do $$
begin
  begin
    create extension if not exists vector with schema extensions;
  exception when others then
    raise notice 'pgvector unavailable on this server: %', sqlerrm;
  end;
  begin
    create extension if not exists unaccent with schema extensions;
  exception when others then
    raise notice 'unaccent unavailable on this server: %', sqlerrm;
  end;
end $$;
alter table public.clients add column agenda_config jsonb, add column agent_config jsonb;
create table public.agenda_servicos (
  id bigint generated always as identity primary key,
  client_id uuid not null references public.clients(id) on delete cascade,
  nome text not null check (char_length(btrim(nome)) between 1 and 80),
  duracao_min integer not null check (duracao_min between 5 and 480),
  ativo boolean not null default true,
  ordem integer not null default 0,
  created_at timestamptz not null default now()
);
create index agenda_servicos_do_tenant on public.agenda_servicos (client_id, ordem, id);
create table public.agenda_bloqueios (
  id bigint generated always as identity primary key,
  client_id uuid not null references public.clients(id) on delete cascade,
  inicio timestamptz not null,
  fim timestamptz not null,
  motivo text
);
create table public.agendamentos (
  id bigint generated always as identity primary key,
  client_id uuid not null references public.clients(id) on delete cascade,
  phone text not null,
  nome text,
  servico_id bigint references public.agenda_servicos(id) on delete set null,
  servico_nome text not null,
  inicio timestamptz not null,
  fim timestamptz not null,
  status text not null default 'confirmado' check (status in ('confirmado', 'cancelado')),
  origem text not null check (origem in ('ia', 'time')),
  created_at timestamptz not null default now(),
  cancelado_em timestamptz,
  cancelado_por text check (cancelado_por in ('cliente', 'time')),
  criado_por uuid references auth.users(id) on delete set null,
  remarcado_de bigint references public.agendamentos(id) on delete set null,
  resumo text,
  lembrete_enviado_em timestamptz,
  lembrete_falhou_em timestamptz,
  confirmado_em timestamptz,
  constraint agendamentos_periodo check (fim > inicio),
  constraint agendamentos_cancelamento_coerente check ((status = 'cancelado') = (cancelado_em is not null)),
  constraint agendamentos_sem_sobreposicao exclude using gist (client_id with =, tstzrange(inicio, fim) with &&)
    where (status = 'confirmado')
);
create index agendamentos_do_tenant on public.agendamentos (client_id, inicio, id);
create index agendamentos_do_contato on public.agendamentos (client_id, phone, inicio) where status = 'confirmado';
create index agendamentos_lembrete_pendente on public.agendamentos (client_id, inicio)
  where status = 'confirmado' and lembrete_enviado_em is null;

-- Mirror of 20261028193508 (the failed-reminder alert). The test DB must match production
-- for the reminder review of T2-35 to prove the partial index.
create index agendamentos_lembrete_com_falha on public.agendamentos (client_id, inicio)
  where lembrete_falhou_em is not null and lembrete_enviado_em is null;

create function public.admin_lembretes_com_falha(p_clients uuid[])
returns table (client_id uuid, falhas integer, mais_antiga timestamptz)
language sql stable security invoker set search_path = '' as $$
  select a.client_id, count(*)::integer, min(a.lembrete_falhou_em)
  from public.agendamentos a
  where a.client_id = any (p_clients[1:50])
    and a.lembrete_falhou_em is not null
    and a.lembrete_enviado_em is null
    and a.status = 'confirmado'
    and a.inicio > now()
  group by a.client_id;
$$;
revoke execute on function public.admin_lembretes_com_falha(uuid[]) from public, anon, authenticated;
grant execute on function public.admin_lembretes_com_falha(uuid[]) to service_role;

-- RLS and grants of the agenda, as in 20261028193508.
alter table public.agenda_servicos enable row level security;
alter table public.agendamentos enable row level security;
create policy agenda_servicos_leitura_do_tenant on public.agenda_servicos for select to authenticated
  using (client_id in (select uc.client_id from public.user_clients uc where uc.user_id = (select auth.uid())));
create policy agendamentos_leitura_do_tenant on public.agendamentos for select to authenticated
  using (client_id in (select uc.client_id from public.user_clients uc where uc.user_id = (select auth.uid())));
revoke all on public.agenda_servicos, public.agendamentos from anon, authenticated;
grant select on public.agenda_servicos, public.agendamentos to authenticated;

-- Knowledge tables the core reads (columns as in production). Without pgvector here, the embedding is
-- text, the same swap preparar.mjs makes in the migrations.
create schema if not exists extensions;
grant usage on schema extensions to anon, authenticated, service_role;
create extension if not exists unaccent with schema extensions;
create function public.sem_acento(t text) returns text language sql immutable parallel safe set search_path = '' as
  $$ select lower(extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(t, ''))) $$;

create table public.agentes (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete cascade,
  padrao boolean not null default false,
  unique (client_id, id)
);
create table public.knowledge_documents (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id),
  title text not null,
  status text not null default 'processing' check (status in ('processing', 'ready', 'error')),
  error text,
  chunk_count integer not null default 0,
  todos_os_agentes boolean not null default true,
  created_at timestamptz not null default now(),
  unique (client_id, id)
);
create table public.knowledge_documento_agentes (
  client_id uuid not null,
  documento_id uuid not null,
  agente_id uuid not null,
  primary key (documento_id, agente_id),
  foreign key (client_id, documento_id) references public.knowledge_documents (client_id, id) on delete cascade,
  foreign key (client_id, agente_id) references public.agentes (client_id, id) on delete cascade
);
create table public.knowledge_chunks (
  id bigint generated always as identity primary key,
  client_id uuid not null references public.clients(id),
  document_id uuid not null references public.knowledge_documents(id) on delete cascade,
  chunk_index integer not null,
  content text not null,
  unique (document_id, chunk_index)
);
do $$
begin
  create extension if not exists vector with schema extensions;
  alter table public.knowledge_chunks add column embedding extensions.vector(1536);
exception when others then
  alter table public.knowledge_chunks add column embedding text;
end $$;
