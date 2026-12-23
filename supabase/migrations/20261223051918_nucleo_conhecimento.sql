-- Base de conhecimento do nucleo (docs/plano-core-agente-v6.md, 13; docs/plano-nucleo-restante.md, R4).
-- 1. Chave por empresa da leitura nova, desligada: aplicar isto nao muda nenhuma resposta.
-- 2. Indice de palavra em cada trecho (portugues, sem acento), ao lado do vetor que ja existe.
-- 3. Trocar os trechos de um documento numa transacao so: se algo falhar, os antigos ficam.
-- 4. Leitura: a base inteira quando e pequena, ou busca por sentido e por palavra juntas.
-- `match_knowledge_chunks` e `match_knowledge_chunks_do_agente` nao mudam (motor atual).
-- Volta: apagar as quatro funcoes e as duas colunas criadas aqui.

alter table public.clients add column nucleo_conhecimento_novo boolean not null default false;
comment on column public.clients.nucleo_conhecimento_novo is
  'Leitura nova da base de conhecimento no nucleo. So o dono do produto muda, direto no banco.';

alter table public.knowledge_chunks
  add column busca tsvector generated always as (to_tsvector('portuguese'::regconfig, public.sem_acento(content))) stored;

-- p_trechos: [{"texto": "...", "vetor": "[n,n,...]"}], na ordem do documento.
create function public.trocar_trechos_do_documento(p_client_id uuid, p_documento_id uuid, p_trechos jsonb)
returns integer language plpgsql set search_path to '' as $$
declare
  v_total int := jsonb_array_length(p_trechos);
begin
  perform 1 from public.knowledge_documents d
    where d.id = p_documento_id and d.client_id = p_client_id for update;
  if not found then raise exception 'documento nao encontrado'; end if;
  if v_total = 0 then raise exception 'documento sem trechos'; end if;
  delete from public.knowledge_chunks where document_id = p_documento_id;
  insert into public.knowledge_chunks (client_id, document_id, chunk_index, content, embedding)
    select p_client_id, p_documento_id, (t.ordem - 1)::int, t.item->>'texto', (t.item->>'vetor')::extensions.vector(1536)
      from jsonb_array_elements(p_trechos) with ordinality as t(item, ordem);
  update public.knowledge_documents set status = 'ready', chunk_count = v_total, error = null
    where id = p_documento_id;
  return v_total;
end $$;

-- Os documentos que o agente do turno pode usar. Regra igual a `liberadoParaOAgente`
-- (lib/acesso-do-agente.ts) e a `match_knowledge_chunks_do_agente`: mudam juntas.
-- `p_agente_id` null = o agente padrao da empresa.
create function public.nucleo_documentos_do_agente(p_client_id uuid, p_agente_id uuid)
returns uuid[] language sql stable set search_path to '' as $$
  select coalesce(array_agg(d.id), '{}'::uuid[])
    from public.knowledge_documents d
   where d.client_id = p_client_id
     and (d.todos_os_agentes or exists (
       select 1 from public.knowledge_documento_agentes l
        where l.client_id = p_client_id and l.documento_id = d.id
          and l.agente_id = coalesce(p_agente_id,
            (select a.id from public.agentes a where a.client_id = p_client_id and a.padrao))));
$$;

-- {"caracteres": n, "documentos": [{"titulo", "trechos": [...]}]}. Acima do limite, `documentos` vem
-- null: a base e grande e o turno busca.
create function public.nucleo_conhecimento_inteiro(p_client_id uuid, p_agente_id uuid, p_limite int)
returns jsonb language plpgsql stable set search_path to '' as $$
declare
  v_docs uuid[] := public.nucleo_documentos_do_agente(p_client_id, p_agente_id);
  v_total bigint;
begin
  select coalesce(sum(length(k.content)), 0) into v_total
    from public.knowledge_chunks k where k.client_id = p_client_id and k.document_id = any (v_docs);
  return jsonb_build_object('caracteres', v_total, 'documentos', case when v_total > p_limite then null else (
    select coalesce(jsonb_agg(jsonb_build_object('titulo', x.title, 'trechos', x.trechos) order by x.created_at, x.id), '[]'::jsonb)
      from (select d.id, d.title, d.created_at, jsonb_agg(k.content order by k.chunk_index) as trechos
              from public.knowledge_documents d
              join public.knowledge_chunks k on k.document_id = d.id and k.client_id = d.client_id
             where d.client_id = p_client_id and d.id = any (v_docs)
             group by d.id, d.title, d.created_at) x) end);
end $$;

-- Sentido e palavra, 20 candidatos de cada, juntos por fusao de posicoes (k = 60). A palavra rara na
-- base pesa mais que a comum. Sem vetor (embedding fora do ar), so palavra.
-- Os trechos da empresa sao separados ANTES de ordenar: o indice HNSW e da tabela inteira e, com muitas
-- empresas, devolveria menos trechos do que se pediu.
create function public.nucleo_conhecimento_buscar(
  p_client_id uuid, p_pergunta text, p_embedding extensions.vector default null,
  p_agente_id uuid default null, p_quantos int default 5)
returns table (documento_id uuid, titulo text, trecho text, similaridade double precision, pos_sentido int, pos_palavra int)
language plpgsql stable set search_path to '' as $$
declare
  v_docs uuid[] := public.nucleo_documentos_do_agente(p_client_id, p_agente_id);
  v_palavras text[];
  v_sentido bigint[];
  v_notas double precision[];
  v_palavra bigint[];
begin
  if p_embedding is not null then
    with meus as materialized (
      select k.id, k.embedding from public.knowledge_chunks k
       where k.client_id = p_client_id and k.document_id = any (v_docs) and k.embedding is not null),
    perto as (
      select m.id, m.embedding operator(extensions.<=>) p_embedding as distancia from meus m
       order by 2, 1 limit 20)
    select array_agg(p.id order by p.distancia, p.id), array_agg(1 - p.distancia order by p.distancia, p.id)
      into v_sentido, v_notas from perto p;
  end if;

  -- Palavras que, sem acento, escapam da lista de palavras vazias do portugues.
  select array_agg(distinct u.lexeme) into v_palavras
    from unnest(to_tsvector('portuguese', (
      select string_agg(w, ' ') from regexp_split_to_table(public.sem_acento(left(p_pergunta, 4000)), '[^[:alnum:]]+') w
       where w <> all (array['nao', 'voce', 'voces', 'vc', 'vcs', 'ja', 'so', 'sao', 'tambem', 'tb', 'esta', 'ate', 'ha', 'sera', 'pra', 'pro', 'ai', 'la']))
    )) u;

  with meus as materialized (
    select k.id, tsvector_to_array(k.busca) as palavras from public.knowledge_chunks k
     where k.client_id = p_client_id and k.document_id = any (v_docs)),
  achados as (select p.palavra, m.id from unnest(v_palavras) p(palavra) join meus m on p.palavra = any (m.palavras)),
  pesos as (
    select a.palavra, ln(1 + (select count(*) from meus)::double precision / count(*)) as peso
      from achados a group by a.palavra),
  notas as (
    select a.id, sum(p.peso) as nota from achados a join pesos p using (palavra)
     group by a.id order by 2 desc, 1 limit 20)
  select array_agg(n.id order by n.nota desc, n.id) into v_palavra from notas n;

  return query
    with s as (select x.id, x.pos::int as pos, v_notas[x.pos] as nota from unnest(v_sentido) with ordinality x(id, pos)),
    w as (select x.id, x.pos::int as pos from unnest(v_palavra) with ordinality x(id, pos)),
    juntos as (
      select coalesce(s.id, w.id) as id, s.pos as ps, w.pos as pw, s.nota,
             coalesce(1.0 / (60 + s.pos), 0) + coalesce(1.0 / (60 + w.pos), 0) as fusao
        from s full join w on w.id = s.id)
    select k.document_id, d.title, k.content, j.nota, j.ps, j.pw
      from juntos j
      join public.knowledge_chunks k on k.id = j.id
      join public.knowledge_documents d on d.id = k.document_id
     order by j.fusao desc, j.ps nulls last, k.id
     limit least(greatest(p_quantos, 1), 20);
end $$;

revoke all on function public.trocar_trechos_do_documento(uuid, uuid, jsonb) from public, anon, authenticated;
revoke all on function public.nucleo_documentos_do_agente(uuid, uuid) from public, anon, authenticated;
revoke all on function public.nucleo_conhecimento_inteiro(uuid, uuid, int) from public, anon, authenticated;
revoke all on function public.nucleo_conhecimento_buscar(uuid, text, extensions.vector, uuid, int) from public, anon, authenticated;
grant execute on function public.trocar_trechos_do_documento(uuid, uuid, jsonb) to service_role;
grant execute on function public.nucleo_documentos_do_agente(uuid, uuid) to service_role;
grant execute on function public.nucleo_conhecimento_inteiro(uuid, uuid, int) to service_role;
grant execute on function public.nucleo_conhecimento_buscar(uuid, text, extensions.vector, uuid, int) to service_role;
