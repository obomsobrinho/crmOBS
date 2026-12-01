-- Sequencia da campanha que falha no meio (27/11/2026, docs/plano-agentes-por-campanha.md, secao 6):
-- o lead vira 'falhou' e o que ja saiu fica gravado em `texto`, com `enviado_em` e a variante,
-- para a origem do contato (o agente ve o que o lead recebeu) e o historico. Sem texto (nada
-- saiu), o 'falhou' fica como antes. So muda o ramo 'falhou' de `prospeccao_registrar_envio`;
-- as permissoes da funcao seguem as de antes (create or replace nao mexe nelas).

create or replace function public.prospeccao_registrar_envio(p_campanha uuid, p_lead uuid, p_resultado text, p_variante integer, p_erro text, p_proximo timestamp with time zone, p_texto text default null::text)
 returns void
 language plpgsql
 set search_path to ''
as $function$
begin
  if p_resultado = 'enviado' then
    update public.prospeccao_campanha_leads
       set variante = p_variante, enviado_em = now(),
           texto = coalesce(p_texto, public.prospeccao_texto_antigo(p_campanha, p_lead, p_variante))
     where campanha_id = p_campanha and lead_id = p_lead;
  elsif p_resultado = 'falhou' then
    -- Sequencia que falhou no meio (27/11/2026): o que ja saiu fica gravado, com a hora,
    -- para a origem do contato e o historico. Sem texto, como antes: nada saiu.
    update public.prospeccao_campanha_leads
       set status = 'falhou',
           enviado_em = case when p_texto is null then null else now() end,
           variante = case when p_texto is null then null else p_variante end,
           erro = p_erro,
           texto = p_texto
     where campanha_id = p_campanha and lead_id = p_lead;
  elsif p_resultado = 'devolver' then
    update public.prospeccao_campanha_leads
       set status = 'na_fila', enviado_em = null, tentado_em = null, variante = null, texto = null
     where campanha_id = p_campanha and lead_id = p_lead;
  elsif p_resultado <> 'adiar' then
    raise exception 'resultado desconhecido: %', p_resultado using errcode = '22023';
  end if;
  update public.prospeccao_campanhas set proximo_envio_em = p_proximo
   where id = p_campanha and status = 'rodando';
end;
$function$;
