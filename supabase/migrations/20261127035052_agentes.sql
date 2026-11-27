-- Varios agentes por empresa (27/11/2026, entrega 1 de docs/plano-agentes-por-campanha.md).
-- Uma linha por agente. Toda empresa ganha a linha padrao (`padrao = true`), SEM colunas de
-- prompt: o prompt, as regras salvas e a chave do padrao continuam em `clients`, lidos pelo
-- codigo de hoje (docs/adr/2026-11-27-agent-as-entity-default-stays-in-clients.md). Os agentes
-- extras guardam prompt, regras, chave (`ativo`), primeira ativacao e `pode_agendar` aqui.
-- Nunca se apaga um agente: `arquivado_em`. O padrao nunca arquiva.
-- Leitura: membros da empresa (RLS). Escrita: so service_role. Nada para anon.
-- Tambem: `agente_id` em `agent_publications`, `agent_turns`, `handoffs` e
-- `prospeccao_campanhas` (null = o padrao da empresa, como hoje), `agente_motivo` em
-- `agent_turns` (os motivos do resolvedor, lib/agente-do-turno.ts) e o `provision_tenant`
-- criando a linha padrao da empresa nova.
-- Retencao: uma linha por agente criado pelo dono; nao cresce sem limite.
-- docs/adr/2026-11-27-turn-agent-resolver.md

create table public.agentes (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete cascade,
  nome text not null check (btrim(nome) <> '' and char_length(nome) <= 60),
  padrao boolean not null default false,
  persona text,
  agent_config jsonb,
  prompt_mode text check (prompt_mode in ('guiado', 'avancado')),
  regras_salvas jsonb not null default '[]'::jsonb,
  ativo boolean not null default false,
  publicado_em timestamptz,
  pode_agendar boolean not null default false,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  arquivado_em timestamptz,
  unique (client_id, id),
  -- O prompt do padrao mora em `clients`: nenhuma copia aqui.
  constraint agentes_padrao_sem_prompt check (
    not padrao or (persona is null and agent_config is null and prompt_mode is null)
  ),
  constraint agentes_padrao_nao_arquiva check (not padrao or arquivado_em is null)
);
comment on table public.agentes is
  'Agentes de uma empresa (27/11/2026). A linha padrao nao tem prompt (vive em clients); extras tem prompt, regras e chave proprios. Escrita so por service_role. docs/plano-agentes-por-campanha.md';

create unique index agentes_um_padrao_por_empresa on public.agentes (client_id) where padrao;

alter table public.agentes enable row level security;

create policy "tenant read agentes"
  on public.agentes
  for select to authenticated
  using (
    client_id in (
      select uc.client_id from public.user_clients uc where uc.user_id = (select auth.uid())
    )
  );

revoke all on public.agentes from anon, public;
revoke insert, update, delete on public.agentes from authenticated;
grant select on public.agentes to authenticated;
grant all on public.agentes to service_role;

-- A linha padrao de cada empresa que existe. Nome: o `agentName` do agent_config quando ha,
-- senao "Agente padrao" (nunca inventado).
insert into public.agentes (client_id, nome, padrao)
select c.id,
       coalesce(nullif(left(btrim(c.agent_config ->> 'agentName'), 60), ''), 'Agente padrão'),
       true
  from public.clients c
 where not exists (select 1 from public.agentes a where a.client_id = c.id and a.padrao);

-- Quem atende cada coisa. null = o padrao da empresa (o comportamento de hoje).
alter table public.agent_publications add column agente_id uuid references public.agentes(id) on delete set null;
alter table public.agent_turns add column agente_id uuid references public.agentes(id) on delete set null;
alter table public.agent_turns add column agente_motivo text check (agente_motivo in (
  'padrao', 'campanha', 'campanha_desativado', 'campanha_arquivado', 'campanha_nao_compila', 'reativacao', 'lento', 'erro'
));
alter table public.handoffs add column agente_id uuid references public.agentes(id) on delete set null;

comment on column public.agent_turns.agente_id is 'O agente extra que atendeu o turno; null = o padrao da empresa.';
comment on column public.agent_turns.agente_motivo is 'Por que esse agente (escolherAgente, lib/agente-do-turno.ts); null = turno silenciado antes da escolha.';
comment on column public.handoffs.agente_id is 'O agente extra que atendia quando o pedido abriu; null = o padrao.';
comment on column public.agent_publications.agente_id is 'O agente extra publicado; null = o padrao (clients).';

-- A campanha escolhe quem atende as respostas. Chave composta: o agente e da MESMA empresa.
alter table public.prospeccao_campanhas add column agente_id uuid;
alter table public.prospeccao_campanhas
  add constraint prospeccao_campanhas_agente_fkey
  foreign key (client_id, agente_id) references public.agentes (client_id, id)
  on delete set null (agente_id);
comment on column public.prospeccao_campanhas.agente_id is 'Agente que atende as respostas desta campanha; null = o padrao da empresa.';

-- A empresa nova nasce com a linha padrao.
create or replace function public.provision_tenant(p_user_id uuid, p_company_name text, p_trial_ends_at timestamp with time zone)
 returns uuid
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_client_id uuid;
  v_existing uuid;
begin
  select client_id into v_existing
    from public.user_clients
   where user_id = p_user_id
   limit 1;
  if v_existing is not null then
    return v_existing;
  end if;

  -- name é NOT NULL: nome vazio estoura aqui e a transação inteira volta atrás.
  insert into public.clients (name, subscription_status, trial_ends_at, billing_updated_at)
  values (nullif(btrim(p_company_name), ''), 'trialing', p_trial_ends_at, now())
  returning id into v_client_id;

  insert into public.user_clients (user_id, client_id, role)
  values (p_user_id, v_client_id, 'dono');

  -- Funil inicial, igual ao dos tenants existentes (mt_pipeline_stages). Os três
  -- primeiros são canônicos: é neles que a IA move o card.
  insert into public.pipeline_stages
    (client_id, key, name, position, is_canonical, is_default, color)
  values
    (v_client_id, 'novo', 'Novo', 0, true, true, 'blue'),
    (v_client_id, 'qualificado', 'Qualificado', 1, true, false, 'violet'),
    (v_client_id, 'aguardando_humano', 'Aguardando atendimento', 2, true, false, 'amber'),
    (v_client_id, 'fechado', 'Fechado', 3, false, false, 'green');

  -- O agente padrão (27/11/2026): o prompt dele continua em `clients`.
  insert into public.agentes (client_id, nome, padrao)
  values (v_client_id, 'Agente padrão', true);

  return v_client_id;
end;
$function$;

revoke all on function public.provision_tenant(uuid, text, timestamptz) from anon, public, authenticated;
grant execute on function public.provision_tenant(uuid, text, timestamptz) to service_role;
