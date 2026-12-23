-- Agent core (case C25): a help request the AI opened by itself becomes the customer's when the customer asks
-- for a person and the same request is updated. Before, the update kept origem = 'ia'. Only 'ia' changes:
-- 'falha' stays (the failure path looks for it) and a request of the customer never goes back to 'ia'.
-- Same signature, grants kept.
-- Rollback: recreate the function as in 20261214135124 nucleo fase 2.

create or replace function public.nucleo_chamar_pessoa(
  p_client_id uuid, p_phone text, p_rodada_id uuid, p_chave text, p_resumo text, p_origem text,
  p_motivo text default null, p_atualizar_id bigint default null, p_servico_id bigint default null,
  p_inicio timestamptz default null, p_agente_id uuid default null, p_aviso text default null)
returns jsonb language plpgsql set search_path to '' as $$
declare v_feita jsonb; v_id bigint; v_horario jsonb; v_novo boolean := false; v jsonb;
begin
  perform pg_advisory_xact_lock(hashtext(p_client_id::text || p_phone));
  v_feita := public.nucleo_acao_feita(p_client_id, p_chave);
  if v_feita is not null then return v_feita || jsonb_build_object('estado', 'feita', 'repetida', true); end if;
  if p_atualizar_id is not null then
    update public.handoffs h set summary = p_resumo, atualizado_em = now(), motivo = coalesce(p_motivo, h.motivo),
           origem = case when p_origem = 'cliente' and h.origem = 'ia' then 'cliente' else h.origem end
     where h.id = p_atualizar_id and h.client_id = p_client_id and h.phone = p_phone and h.closed_at is null
     returning h.id into v_id;
  end if;
  if v_id is null then
    insert into public.handoffs (client_id, phone, summary, motivo, origem, agente_id)
    values (p_client_id, p_phone, p_resumo, p_motivo, p_origem, p_agente_id) returning id into v_id;
    v_novo := true;
    update public.conversations c set handoff_at = coalesce(c.handoff_at, now())
     where c.client_id = p_client_id and c.phone = p_phone;
  end if;
  if p_servico_id is not null and p_inicio is not null
     and not exists (select 1 from public.handoffs h where h.id = v_id and h.horario_segurado_id is not null) then
    v_horario := public.nucleo_inserir_horario(p_client_id, p_phone, p_servico_id, p_inicio, 'segurado', p_resumo, null);
    if v_horario->>'id' is not null then
      update public.handoffs h set horario_segurado_id = (v_horario->>'id')::bigint where h.id = v_id;
    end if;
  end if;
  v := jsonb_build_object('handoffId', v_id, 'novo', v_novo, 'segurado', v_horario->>'id' is not null,
    'aviso', replace(p_aviso, '{id}', v_id::text));
  return public.nucleo_anotar_acao(p_client_id, p_phone, p_rodada_id, p_chave, 'abrir_pedido', 'feita', v, v_id::text);
end $$;
