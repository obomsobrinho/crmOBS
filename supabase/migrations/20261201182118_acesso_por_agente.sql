-- Documentos e midias por agente (01/12/2026, docs/plano-agentes-por-campanha.md, secao 4.2; dono, D2).
-- Cada documento da base de conhecimento e cada midia do agente diz quem pode usar: todos os agentes
-- (`todos_os_agentes = true`, o padrao, e tudo o que ja existe continua assim: nada muda no turno de
-- hoje) ou so os agentes listados nas tabelas de ligacao. O agente padrao tem linha em `agentes`
-- (`padrao = true`) e entra na lista como qualquer outro.
-- Chaves compostas para `agentes (client_id, id)` e para o documento ou midia da MESMA empresa.
-- Leitura: membros da empresa (RLS). Escrita: so service_role. Nada para anon.
-- `match_knowledge_chunks` NAO muda: a funcao nova `match_knowledge_chunks_do_agente` so e chamada
-- pelo turno quando a empresa tem algum documento restrito (lib/acesso-do-agente.ts guarda a mesma
-- regra em TypeScript; as duas mudam juntas). `definir_acesso_por_agente` grava a escolha da tela numa
-- transacao so (coluna e ligacao juntas).
-- Retencao: uma linha por par documento ou midia e agente liberado; nao cresce sem limite.

alter table public.knowledge_documents add column todos_os_agentes boolean not null default true;
alter table public.agent_midias add column todos_os_agentes boolean not null default true;
comment on column public.knowledge_documents.todos_os_agentes is
  'true = todo agente da empresa usa este documento; false = so os de knowledge_documento_agentes (01/12/2026).';
comment on column public.agent_midias.todos_os_agentes is
  'true = todo agente da empresa pode mandar esta midia; false = so os de agent_midia_agentes (01/12/2026).';

-- Alvo das chaves compostas (documento ou midia da mesma empresa do agente).
alter table public.knowledge_documents add constraint knowledge_documents_client_id_id_key unique (client_id, id);
alter table public.agent_midias add constraint agent_midias_client_id_id_key unique (client_id, id);

create table public.knowledge_documento_agentes (
  client_id uuid not null,
  documento_id uuid not null,
  agente_id uuid not null,
  primary key (documento_id, agente_id),
  foreign key (client_id, documento_id) references public.knowledge_documents (client_id, id) on delete cascade,
  foreign key (client_id, agente_id) references public.agentes (client_id, id) on delete cascade
);
comment on table public.knowledge_documento_agentes is
  'Agentes que podem usar um documento restrito (knowledge_documents.todos_os_agentes = false). Escrita so por service_role.';
create index knowledge_documento_agentes_agente_idx on public.knowledge_documento_agentes (client_id, agente_id);

create table public.agent_midia_agentes (
  client_id uuid not null,
  midia_id bigint not null,
  agente_id uuid not null,
  primary key (midia_id, agente_id),
  foreign key (client_id, midia_id) references public.agent_midias (client_id, id) on delete cascade,
  foreign key (client_id, agente_id) references public.agentes (client_id, id) on delete cascade
);
comment on table public.agent_midia_agentes is
  'Agentes que podem mandar uma midia restrita (agent_midias.todos_os_agentes = false). Escrita so por service_role.';
create index agent_midia_agentes_agente_idx on public.agent_midia_agentes (client_id, agente_id);

alter table public.knowledge_documento_agentes enable row level security;
alter table public.agent_midia_agentes enable row level security;

create policy "tenant read knowledge_documento_agentes"
  on public.knowledge_documento_agentes
  for select to authenticated
  using (
    client_id in (
      select uc.client_id from public.user_clients uc where uc.user_id = (select auth.uid())
    )
  );

create policy "tenant read agent_midia_agentes"
  on public.agent_midia_agentes
  for select to authenticated
  using (
    client_id in (
      select uc.client_id from public.user_clients uc where uc.user_id = (select auth.uid())
    )
  );

revoke all on public.knowledge_documento_agentes from anon, public;
revoke all on public.agent_midia_agentes from anon, public;
revoke insert, update, delete on public.knowledge_documento_agentes from authenticated;
revoke insert, update, delete on public.agent_midia_agentes from authenticated;
grant select on public.knowledge_documento_agentes to authenticated;
grant select on public.agent_midia_agentes to authenticated;
grant all on public.knowledge_documento_agentes to service_role;
grant all on public.agent_midia_agentes to service_role;

-- O RAG de um agente: o mesmo corpo de `match_knowledge_chunks`, so com os documentos liberados
-- para ele. `p_agente_id` null (ou omitido) = o agente padrao da empresa (a linha `padrao`), como no turno.
-- Regra igual a `liberadoParaOAgente` (lib/acesso-do-agente.ts).
create function public.match_knowledge_chunks_do_agente(
  p_client_id uuid,
  p_query_embedding extensions.vector,
  p_match_count integer default 5,
  p_agente_id uuid default null
)
returns table (id bigint, document_id uuid, content text, similarity double precision)
language sql
stable
set search_path to ''
as $function$
  select
    kc.id,
    kc.document_id,
    kc.content,
    1 - (kc.embedding operator(extensions.<=>) p_query_embedding) as similarity
  from public.knowledge_chunks kc
  join public.knowledge_documents d on d.id = kc.document_id and d.client_id = kc.client_id
  where kc.client_id = p_client_id
    and (
      d.todos_os_agentes
      or exists (
        select 1
          from public.knowledge_documento_agentes l
         where l.client_id = p_client_id
           and l.documento_id = d.id
           and l.agente_id = coalesce(
             p_agente_id,
             (select a.id from public.agentes a where a.client_id = p_client_id and a.padrao)
           )
      )
    )
  order by kc.embedding operator(extensions.<=>) p_query_embedding
  limit least(greatest(p_match_count, 1), 20)
$function$;

revoke all on function public.match_knowledge_chunks_do_agente(uuid, extensions.vector, integer, uuid) from anon, public, authenticated;
grant execute on function public.match_knowledge_chunks_do_agente(uuid, extensions.vector, integer, uuid) to service_role;

-- Quem pode usar um documento ou uma midia, numa transacao so (tela do /agente, rota
-- `PUT /api/clients/[id]/acesso`). `p_todos` true: todos os agentes (a ligacao some). false: so
-- `p_agentes`, todos agentes nao arquivados da MESMA empresa, pelo menos um (nunca vira "todos").
-- Respostas: ok, nao_encontrado (item de outra empresa ou inexistente), nenhum, agente_invalido.
create function public.definir_acesso_por_agente(
  p_client uuid,
  p_tipo text,
  p_item text,
  p_todos boolean,
  p_agentes uuid[]
)
returns text
language plpgsql
set search_path to ''
as $function$
declare
  v_doc uuid;
  v_midia bigint;
  v_ids uuid[] := array(select distinct x from unnest(coalesce(p_agentes, '{}'::uuid[])) x);
begin
  if p_tipo = 'documento' then
    select d.id into v_doc from public.knowledge_documents d
     where d.client_id = p_client and d.id::text = p_item for update;
    if v_doc is null then return 'nao_encontrado'; end if;
  elsif p_tipo = 'midia' then
    select m.id into v_midia from public.agent_midias m
     where m.client_id = p_client and m.id::text = p_item for update;
    if v_midia is null then return 'nao_encontrado'; end if;
  else
    return 'nao_encontrado';
  end if;

  if not p_todos then
    if cardinality(v_ids) = 0 then return 'nenhum'; end if;
    if (select count(*) from public.agentes a
         where a.client_id = p_client and a.arquivado_em is null and a.id = any (v_ids)) <> cardinality(v_ids) then
      return 'agente_invalido';
    end if;
  end if;

  if v_doc is not null then
    update public.knowledge_documents set todos_os_agentes = p_todos where id = v_doc;
    delete from public.knowledge_documento_agentes where documento_id = v_doc;
    if not p_todos then
      insert into public.knowledge_documento_agentes (client_id, documento_id, agente_id)
      select p_client, v_doc, x from unnest(v_ids) x;
    end if;
  else
    update public.agent_midias set todos_os_agentes = p_todos where id = v_midia;
    delete from public.agent_midia_agentes where midia_id = v_midia;
    if not p_todos then
      insert into public.agent_midia_agentes (client_id, midia_id, agente_id)
      select p_client, v_midia, x from unnest(v_ids) x;
    end if;
  end if;
  return 'ok';
end;
$function$;

revoke all on function public.definir_acesso_por_agente(uuid, text, text, boolean, uuid[]) from anon, public, authenticated;
grant execute on function public.definir_acesso_por_agente(uuid, text, text, boolean, uuid[]) to service_role;
