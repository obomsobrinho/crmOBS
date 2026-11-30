-- Os campos da planilha por lead (27/11/2026, D1a de docs/plano-agentes-por-campanha.md): toda
-- coluna da planilha importada vira campo da mensagem ({destaque}, {pdf}...). Depois que a
-- importacao grava a lista (`prospeccao_concluir_busca`), esta funcao grava as colunas de cada
-- lead em `prospeccao_busca_leads.campos`, achando o lead pelo celular (indice unico). Uma
-- chamada por planilha. Devolve quantas ligacoes mudaram. So service_role.

create or replace function public.prospeccao_gravar_campos(p_busca uuid, p_itens jsonb)
 returns integer
 language plpgsql
 set search_path to ''
as $function$
declare
  v_n integer;
begin
  update public.prospeccao_busca_leads bl
     set campos = i.campos
    from jsonb_to_recordset(p_itens) as i(telefone text, campos jsonb)
    join public.prospeccao_leads l on l.telefone = i.telefone
   where bl.busca_id = p_busca
     and bl.lead_id = l.id
     and jsonb_typeof(i.campos) = 'object';
  get diagnostics v_n = row_count;
  return v_n;
end;
$function$;

revoke all on function public.prospeccao_gravar_campos(uuid, jsonb) from anon, public, authenticated;
grant execute on function public.prospeccao_gravar_campos(uuid, jsonb) to service_role;

comment on function public.prospeccao_gravar_campos(uuid, jsonb) is
  'Grava as colunas extras da planilha (campos) de cada lead naquela lista, pelo celular. 27/11/2026, docs/plano-agentes-por-campanha.md.';
