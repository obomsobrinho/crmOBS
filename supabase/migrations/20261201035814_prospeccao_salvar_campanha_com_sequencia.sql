-- Entrega 3, parte de tela (01/12/2026): o rascunho da campanha leva quem atende as respostas
-- (p_agente) e a sequência (p_partes). Versão NOVA ao lado da antiga (a main no ar chama a de
-- 8 argumentos): apagar a antiga depois do deploy. Uma função por escrita, com a linha em admin_acoes.
-- p_partes: [{variante, ordem, tipo, texto, origem, link, arquivo_path, mime, nome_arquivo}];
-- p_variantes deixa de vir do navegador: é o primeiro texto de cada variante (ORIGEM e campanha antiga).
create or replace function public.prospeccao_salvar_campanha(
  p_quem uuid, p_id uuid, p_nome text, p_client uuid, p_agendada_para timestamptz,
  p_filtro jsonb, p_passo integer, p_agente uuid, p_partes jsonb
)
returns table(salva_em timestamptz)
language plpgsql
set search_path to ''
as $function$
#variable_conflict use_column
declare
  v_status text;
  v_agora timestamptz := now();
  v_partes jsonb := coalesce(p_partes, '[]'::jsonb);
begin
  if jsonb_typeof(v_partes) <> 'array' then
    raise exception 'partes precisa ser uma lista' using errcode = '22023';
  end if;
  if (select count(distinct (x->>'variante')) from jsonb_array_elements(v_partes) x) > 3 then
    raise exception 'no maximo 3 variantes' using errcode = '22023';
  end if;
  -- MAXIMO_DE_PARTES (features/campanhas/sequencia.ts): limite técnico do tick do cron.
  if exists (select 1 from jsonb_array_elements(v_partes) x group by x->>'variante' having count(*) > 6) then
    raise exception 'no maximo 6 partes por variante' using errcode = '22023';
  end if;
  -- Quem atende: um agente da MESMA empresa e não arquivado (null = o padrão da empresa).
  if p_agente is not null and not exists (
    select 1 from public.agentes a where a.id = p_agente and a.client_id = p_client and a.arquivado_em is null
  ) then
    raise exception 'agente invalido para esta empresa' using errcode = '22023';
  end if;
  select c.status into v_status from public.prospeccao_campanhas c where c.id = p_id for update;
  if found and v_status <> 'rascunho' then
    return;
  end if;
  insert into public.prospeccao_campanhas (id, client_id, nome, agendada_para, filtro, passo, criada_por, salva_em, agente_id)
  values (p_id, p_client, coalesce(p_nome, ''), p_agendada_para, coalesce(p_filtro, '{}'::jsonb), p_passo, p_quem, v_agora, p_agente)
  on conflict (id) do update
    set client_id = excluded.client_id,
        nome = excluded.nome,
        agendada_para = excluded.agendada_para,
        filtro = excluded.filtro,
        passo = excluded.passo,
        salva_em = excluded.salva_em,
        agente_id = excluded.agente_id;
  delete from public.prospeccao_partes where campanha_id = p_id;
  insert into public.prospeccao_partes (campanha_id, variante, ordem, tipo, texto, origem, link, arquivo_path, mime, nome_arquivo)
  select p_id, (x->>'variante')::smallint, (x->>'ordem')::smallint, x->>'tipo', x->>'texto', x->>'origem',
    x->>'link', x->>'arquivo_path', x->>'mime', x->>'nome_arquivo'
  from jsonb_array_elements(v_partes) x;
  -- As variantes de texto: o primeiro texto de cada variante, na ordem das variantes.
  delete from public.prospeccao_variantes where campanha_id = p_id;
  insert into public.prospeccao_variantes (campanha_id, ordem, texto)
  select p_id, v.variante, coalesce((
      select pt.texto from public.prospeccao_partes pt
      where pt.campanha_id = p_id and pt.variante = v.variante and pt.tipo = 'texto'
      order by pt.ordem limit 1), '')
  from (select distinct variante from public.prospeccao_partes where campanha_id = p_id) v;
  insert into public.admin_acoes (quem, acao, alvo, antes, depois)
  values (p_quem, 'prospeccao_salvar_rascunho', p_id::text, null,
    jsonb_build_object('nome', p_nome, 'client_id', p_client, 'agendada_para', p_agendada_para,
      'filtro', p_filtro, 'passo', p_passo, 'agente_id', p_agente,
      'partes', jsonb_array_length(v_partes),
      'variantes', (select count(distinct (x->>'variante')) from jsonb_array_elements(v_partes) x)));
  return query select v_agora;
end;
$function$;

revoke execute on function public.prospeccao_salvar_campanha(uuid, uuid, text, uuid, timestamptz, jsonb, integer, uuid, jsonb) from anon, authenticated, public;
grant execute on function public.prospeccao_salvar_campanha(uuid, uuid, text, uuid, timestamptz, jsonb, integer, uuid, jsonb) to service_role;
