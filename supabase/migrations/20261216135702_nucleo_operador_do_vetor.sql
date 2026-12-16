-- Agent core phase 3 fix: with search_path '' the pgvector distance operator is not found, so the
-- ranking branch of nucleo_contexto_da_memoria (more than 8 memories and an embedding) failed with
-- 42883. The operator is now schema qualified. Same signature, grants kept.
-- Rollback: recreate the function as in 20261216134916 nucleo fase 3.

create or replace function public.nucleo_contexto_da_memoria(
  p_client_id uuid, p_phone text,
  p_embedding extensions.vector(1536) default null)
returns jsonb language plpgsql stable set search_path to '' set plan_cache_mode = force_custom_plan as $$
declare
  v_resumo jsonb;
  v_total int;
  v_mems jsonb;
  v_janela_inicio bigint;
begin
  select to_jsonb(r) into v_resumo
    from (select x.id, x.texto, x.ate_mensagem_id, x.criado_em
            from public.nucleo_resumos x
           where x.client_id = p_client_id and x.phone = p_phone
           order by x.id desc limit 1) r;
  v_total := public.nucleo_memorias_contar(p_client_id, p_phone);
  select case
    when v_resumo is not null then (v_resumo->>'ate_mensagem_id')::bigint + 1
    else coalesce((select m.id from public.chat_messages m
                    where m.client_id = p_client_id and m.phone = p_phone
                    order by m.id desc offset 23 limit 1),
                  (select min(m.id) from public.chat_messages m
                    where m.client_id = p_client_id and m.phone = p_phone))
  end into v_janela_inicio;
  if v_total > 8 and p_embedding is not null then
    select coalesce(jsonb_agg(to_jsonb(m) order by m.distancia, m.id desc), '[]'::jsonb) into v_mems
      from (select s.id, s.texto, s.categoria, s.quem_disse, s.mensagem_id, s.dita_em, s.vale_ate, s.criado_em, s.distancia
              from (select x.id, x.texto, x.categoria, x.quem_disse, x.mensagem_id, x.dita_em, x.vale_ate, x.criado_em,
                           x.embedding operator(extensions.<=>) p_embedding as distancia
                      from public.nucleo_memorias x
                     where x.client_id = p_client_id and x.phone = p_phone
                       and x.apagada_em is null and x.substituida_por is null
                       and (x.vale_ate is null or x.vale_ate > now())
                     order by (x.embedding is null), x.embedding operator(extensions.<=>) p_embedding, x.id desc
                     limit 8) s) m;
  elsif v_total > 8 then
    select coalesce(jsonb_agg(to_jsonb(m) order by m.id desc), '[]'::jsonb) into v_mems
      from (select x.id, x.texto, x.categoria, x.quem_disse, x.mensagem_id, x.dita_em, x.vale_ate, x.criado_em
              from public.nucleo_memorias x
             where x.client_id = p_client_id and x.phone = p_phone
               and x.apagada_em is null and x.substituida_por is null
               and (x.vale_ate is null or x.vale_ate > now())
             order by x.id desc
             limit 8) m;
  else
    select coalesce(jsonb_agg(to_jsonb(m) order by m.id), '[]'::jsonb) into v_mems
      from (select x.id, x.texto, x.categoria, x.quem_disse, x.mensagem_id, x.dita_em, x.vale_ate, x.criado_em
              from public.nucleo_memorias x
             where x.client_id = p_client_id and x.phone = p_phone
               and x.apagada_em is null and x.substituida_por is null
               and (x.vale_ate is null or x.vale_ate > now())
             order by x.id) m;
  end if;
  return jsonb_build_object(
    'resumo', v_resumo,
    'janela_inicio_id', v_janela_inicio,
    'tem_antigas', exists (select 1 from public.chat_messages m
                            where m.client_id = p_client_id and m.phone = p_phone
                              and m.id < coalesce(v_janela_inicio, 0)),
    'guarda_saude', coalesce((select c.guarda_dado_de_saude from public.clients c where c.id = p_client_id), false),
    'pendencias', coalesce((
      select jsonb_agg(to_jsonb(p) order by p.id)
        from (select x.id, x.quer, x.ja_fez, x.falta, x.vale_ate, x.resolvida_em, x.handoff_id
                from public.nucleo_pendencias x
               where x.client_id = p_client_id and x.phone = p_phone
                 and x.resolvida_em is null
                 and (x.vale_ate is null or x.vale_ate > now())
               order by x.id desc limit 20) p), '[]'::jsonb),
    'memorias', v_mems
  );
end $$;
