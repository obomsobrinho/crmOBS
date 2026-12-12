-- Agent core, phase 2 (docs/nucleo-plano-fase-2.md). NOT applied in production: only with the owner's
-- explicit order, outside attendance hours, after 20261212162909.
-- Rollback: drop what this file creates and recreate nucleo_admin_execucoes, nucleo_tem_trabalho and the
-- nucleo_eventos type check as in 20261212130452.

-- T2-00: the executions list also returns what the current engine answered.
drop function public.nucleo_admin_execucoes(uuid, uuid, timestamptz, uuid);
create function public.nucleo_admin_execucoes(
  p_client_id uuid, p_conversa_de uuid default null,
  p_antes_inicio timestamptz default null, p_antes_id uuid default null)
returns table (
  id uuid, phone text, inicio timestamptz, fim timestamptz, modo text, motor_versao text,
  resultado text, motivo text, tokens_entrada int, tokens_saida int, tokens_cache int,
  custo_usd numeric, copia_lida jsonb, passos jsonb, envios jsonb, atual jsonb)
language plpgsql stable set search_path to '' set plan_cache_mode = force_custom_plan as $$
declare v_phone text;
begin
  if p_conversa_de is not null then
    select x.phone into v_phone from public.nucleo_execucoes x
     where x.client_id = p_client_id and x.id = p_conversa_de;
    if v_phone is null then return; end if;
  end if;
  return query
    with pagina as (
      select e.* from public.nucleo_execucoes e
       where e.client_id = p_client_id
         and (v_phone is null or e.phone = v_phone)
         and (p_antes_id is null or (e.inicio, e.id) < (p_antes_inicio, p_antes_id))
       order by e.inicio desc, e.id desc
       limit 10
    )
    select p.id, p.phone, p.inicio, p.fim, p.modo, p.motor_versao, p.resultado, p.motivo,
           p.tokens_entrada, p.tokens_saida, p.tokens_cache, p.custo_usd, p.copia_lida,
           coalesce((select jsonb_agg(jsonb_build_object(
                       'ordem', s.ordem, 'tipo', s.tipo, 'resumo', s.resumo, 'ms', s.ms, 'erro', s.erro)
                     order by s.ordem, s.id)
                       from public.nucleo_passos s
                      where s.execucao_id = p.id and s.client_id = p_client_id), '[]'::jsonb),
           coalesce((select jsonb_agg(jsonb_build_object(
                       'id', o.id, 'parte', o.parte, 'tipo', o.tipo, 'destino', o.destino, 'conteudo', o.conteudo,
                       'estado', o.estado, 'tentativas', o.tentativas, 'criado_em', o.criado_em,
                       'enviando_em', o.enviando_em, 'entregue_em', o.entregue_em, 'falhou_em', o.falhou_em,
                       'erro', o.erro)
                     order by o.parte, o.id)
                       from public.nucleo_saida o
                      where o.execucao_id = p.id and o.client_id = p_client_id), '[]'::jsonb),
           -- observa: what today's engine answered to the same customer message.
           coalesce((select jsonb_agg(r.bot_message order by r.id)
                       from (select c.id, c.bot_message
                               from public.chat_messages c
                              where p.modo = 'observa' and c.client_id = p_client_id and c.phone = p.phone
                                and c.id >= (select (s.resumo->>'historicoAte')::bigint from public.nucleo_passos s
                                              where s.execucao_id = p.id and s.tipo = 'contexto' limit 1)
                                and c.bot_message is not null
                                and c.message_type is distinct from 'manual'
                                and c.message_type is distinct from 'imported'
                                and c.created_at <= p.inicio + interval '3 minutes'
                              order by c.id limit 5) r), '[]'::jsonb)
      from pagina p
     order by p.inicio desc, p.id desc;
end $$;

-- Every nucleo_* function is for service_role only (keep this block last).
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname like 'nucleo\_%' loop
    execute format('revoke execute on function %s from anon, authenticated, public', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
