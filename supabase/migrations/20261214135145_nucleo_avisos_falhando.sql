-- R1 (O6, T2-57, case C16): notices that stop arriving.
--
-- A nullable mark on the company: `clients.avisos_falhando_desde`. It is set when a notice to the
-- notices number gives up (or WhatsApp says the number has no WhatsApp), and cleared when the next
-- notice is accepted. Out of it come the alert in the owner's central (lib/admin-alertas.ts) and the
-- banner of the company (components/BannerAvisos.tsx, text in features/nucleo/regras/textos.ts).
-- Readable by the company's users through the existing `clients` RLS; written only by the
-- service_role functions below (no browser column grant).
--
-- NOT applied in production: apply only with the owner's explicit order, outside attendance hours,
-- after 20261214135124_nucleo_fase_2. Until then the hand-added column in lib/database.types.ts is
-- the only place it exists for the app.

alter table public.clients add column avisos_falhando_desde timestamptz;
comment on column public.clients.avisos_falhando_desde is
  'When a notice to the notices number gave up (or the number has no WhatsApp); cleared by the next accepted notice.';

-- One mark-setter and one mark-clearer, so the outbox, the notice port of the core and the legacy
-- notice path all repeat the same rule. Set only when NULL: the oldest failure wins.
create function public.nucleo_marcar_avisos_falhando(p_client_id uuid)
returns void language sql set search_path to '' as $$
  update public.clients set avisos_falhando_desde = now()
   where id = p_client_id and avisos_falhando_desde is null;
$$;
revoke execute on function public.nucleo_marcar_avisos_falhando(uuid) from anon, authenticated, public;
grant execute on function public.nucleo_marcar_avisos_falhando(uuid) to service_role;

create function public.nucleo_limpar_avisos_falhando(p_client_id uuid)
returns void language sql set search_path to '' as $$
  update public.clients set avisos_falhando_desde = null
   where id = p_client_id and avisos_falhando_desde is not null;
$$;
revoke execute on function public.nucleo_limpar_avisos_falhando(uuid) from anon, authenticated, public;
grant execute on function public.nucleo_limpar_avisos_falhando(uuid) to service_role;

-- Same body as 20261212130452, plus the mark: a notice part that is accepted clears it; one that
-- gives up after its retries (a 4xx refusal, such as the number not existing, is a `recusada` and
-- ends here) or is not found in WhatsApp (`nao_achada`) sets it.
create or replace function public.nucleo_marcar_parte(
  p_parte_id bigint, p_resultado text, p_whatsapp_id text default null, p_erro text default null)
returns table (estado text, desistiu boolean) language plpgsql set search_path to '' as $$
declare
  s public.nucleo_saida%rowtype;
  v_chat bigint;
  v_espera int;
begin
  select * into s from public.nucleo_saida where id = p_parte_id for update;
  if not found or s.estado not in ('enviando', 'desconhecida') then
    return query select s.estado, false;
    return;
  end if;

  if p_resultado = 'aceita' then
    if s.destino = 'cliente' then
      insert into public.chat_messages (client_id, phone, bot_message, message_type, whatsapp_id, media_url, media_type)
      values (s.client_id, s.phone,
              case when s.tipo = 'texto' then s.conteudo end,
              case when s.tipo = 'texto' then 'text' else 'midia_ia' end,
              p_whatsapp_id, s.midia->>'path', s.midia->>'tipo')
      returning id into v_chat;
    end if;
    update public.nucleo_saida set estado = 'aceita', whatsapp_id = p_whatsapp_id, chat_message_id = v_chat,
           entregue_em = now(), falhou_em = null, erro = null
     where id = s.id;
    if s.destino = 'aviso' then
      perform public.nucleo_limpar_avisos_falhando(s.client_id);
    end if;
    return query select 'aceita'::text, false;
  elsif p_resultado = 'recusada' then
    v_espera := case s.tentativas when 0 then 10 when 1 then 60 when 2 then 300 end;
    update public.nucleo_saida set
           estado = case when v_espera is null then 'recusada' else 'pendente' end,
           tentativas = tentativas + 1,
           proxima_em = now() + make_interval(secs => coalesce(v_espera, 0)),
           enviando_em = null, falhou_em = now(), erro = left(p_erro, 300)
     where id = s.id;
    if v_espera is null then
      update public.nucleo_saida x set estado = 'descartada'
       where x.execucao_id = s.execucao_id and x.destino = s.destino and x.parte > s.parte and x.estado = 'pendente'
         and s.destino = 'cliente';
      if s.destino = 'aviso' then
        perform public.nucleo_marcar_avisos_falhando(s.client_id);
      end if;
    end if;
    return query select case when v_espera is null then 'recusada' else 'pendente' end, v_espera is null;
  elsif p_resultado = 'desconhecida' then
    update public.nucleo_saida set estado = 'desconhecida', falhou_em = now(), erro = left(p_erro, 300) where id = s.id;
    return query select 'desconhecida'::text, false;
  elsif p_resultado = 'nao_achada' then
    update public.nucleo_saida set estado = 'desconhecida', conferida_em = now() where id = s.id;
    update public.nucleo_saida x set estado = 'descartada'
     where x.execucao_id = s.execucao_id and x.destino = 'cliente' and x.parte > s.parte and x.estado = 'pendente';
    if s.destino = 'aviso' then
      perform public.nucleo_marcar_avisos_falhando(s.client_id);
    end if;
    return query select 'desconhecida'::text, false;
  else
    raise exception 'resultado desconhecido: %', p_resultado;
  end if;
end $$;

-- The immediate notice of the core (`avisar`, worker.ts) also clears the mark when it is delivered.
-- `nucleo_pedido_avisado` is called only after a delivered notice, so it is the right door.
create or replace function public.nucleo_pedido_avisado(p_client_id uuid, p_handoff_id bigint)
returns void language sql set search_path to '' as $$
  update public.handoffs set avisado_em = now() where client_id = p_client_id and id = p_handoff_id;
  update public.clients set avisos_falhando_desde = null where id = p_client_id and avisos_falhando_desde is not null;
$$;
revoke execute on function public.nucleo_pedido_avisado(uuid, bigint) from anon, authenticated, public;
grant execute on function public.nucleo_pedido_avisado(uuid, bigint) to service_role;

-- The central's list source carries the mark (the alert rule itself lives in lib/admin-alertas.ts).
-- Same body, grants and precedence as 20261016182108, plus the new column.
drop function if exists public.admin_empresas_pagina(date, text, text, uuid, integer, text, uuid);
create function public.admin_empresas_pagina(
  p_mes date,
  p_busca text default null,
  p_cursor_nome text default null,
  p_cursor_id uuid default null,
  p_limite integer default 10,
  p_situacao text default null,
  p_id uuid default null
) returns table (
  id uuid,
  name text,
  billing_plan text,
  agent_enabled boolean,
  agent_published_at timestamptz,
  ia_limite_tokens bigint,
  tokens_entrada bigint,
  tokens_cache bigint,
  tokens_saida bigint,
  ultima_atividade timestamptz,
  subscription_status text,
  trial_ends_at timestamptz,
  grace_until timestamptz,
  created_at timestamptz,
  tem_instancia boolean,
  vitalicio_desde timestamptz,
  bloqueado_em timestamptz,
  desativada_em timestamptz,
  avisos_falhando_desde timestamptz
)
language plpgsql
stable
security invoker
set search_path = ''
set plan_cache_mode = force_custom_plan
as $$
#variable_conflict use_column
declare
  v_q text := nullif(public.sem_acento(btrim(coalesce(p_busca, ''))), '');
  v_lim int := greatest(1, least(coalesce(p_limite, 10), 50));
  v_sit text := nullif(btrim(coalesce(p_situacao, '')), '');
begin
  -- Os filtros espelham a precedencia de `situacaoDaConta` (lib/admin-alertas.ts):
  -- desativado, depois bloqueado, depois vitalicio, depois o status gravado.
  return query
  with pg as (
    select c.id as e_id, c.name as e_nome, c.billing_plan as e_plano,
      c.agent_enabled as e_ligado, c.agent_published_at as e_pub, c.ia_limite_tokens as e_limite,
      c.subscription_status as e_status, c.trial_ends_at as e_teste, c.grace_until as e_carencia,
      c.created_at as e_criado, (c.evolution_instance is not null) as e_instancia,
      c.vitalicio_desde as e_vitalicio, c.bloqueado_em as e_bloqueado, c.desativada_em as e_desativada,
      c.avisos_falhando_desde as e_avisos
    from public.clients c
    where (p_id is null or c.id = p_id)
      and (v_q is null or public.sem_acento(c.name) like '%' || v_q || '%')
      and (
        v_sit is null
        or (v_sit = 'desativado' and c.desativada_em is not null)
        or (v_sit = 'bloqueado' and c.desativada_em is null and c.bloqueado_em is not null)
        or (v_sit = 'vitalicio' and c.desativada_em is null and c.bloqueado_em is null
            and c.vitalicio_desde is not null)
        or (c.desativada_em is null and c.bloqueado_em is null and c.vitalicio_desde is null
            and c.subscription_status = v_sit)
      )
      and (p_cursor_id is null or (c.name, c.id) > (p_cursor_nome, p_cursor_id))
    order by c.name, c.id
    limit v_lim
  )
  select pg.e_id, pg.e_nome, pg.e_plano, pg.e_ligado, pg.e_pub, pg.e_limite,
    coalesce(m.tokens_entrada, 0)::bigint,
    coalesce(m.tokens_cache, 0)::bigint,
    coalesce(m.tokens_saida, 0)::bigint,
    (select t.created_at from public.agent_turns t
      where t.client_id = pg.e_id
      order by t.created_at desc
      limit 1),
    pg.e_status, pg.e_teste, pg.e_carencia, pg.e_criado, pg.e_instancia,
    pg.e_vitalicio, pg.e_bloqueado, pg.e_desativada, pg.e_avisos
  from pg
  left join public.consumo_ia_mensal m on m.client_id = pg.e_id and m.mes = p_mes
  order by pg.e_nome, pg.e_id;
end;
$$;
revoke execute on function public.admin_empresas_pagina(date, text, text, uuid, integer, text, uuid) from public, anon, authenticated;
grant execute on function public.admin_empresas_pagina(date, text, text, uuid, integer, text, uuid) to service_role;
