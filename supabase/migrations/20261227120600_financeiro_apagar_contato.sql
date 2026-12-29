-- Deleting a contact with money history (docs/plano-financeiro.md, section 6, P10): what was
-- received stays without name, phone, description, item names, reference, notes, reasons or
-- receipt; what was still owed is written off; then apagar_contato runs, all in ONE
-- transaction. financeiro_cobrancas has client_id and phone, so it MUST be in the kept list of
-- lib/apagar-contato.ts in the SAME deploy, or contact deletion breaks. NOT applied in production.
-- Rollback:
--   drop function public.apagar_contato_e_financeiro(uuid, text, text[], text[]);

create function public.apagar_contato_e_financeiro(
  p_client_id uuid, p_phone text, p_lista text[], p_mantidas text[] default '{}')
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_c record;
  v_canceladas integer;
  v_baixadas integer;
  v_baixado bigint;
  v_caminhos text[] := '{}';
  v_resultado jsonb;
begin
  -- Same order as the creation of a charge: the contact queue, the contact row (a rename waits, and
  -- the name trigger never meets us halfway), then the charges.
  perform public.financeiro_travar_contato(p_client_id, p_phone);
  perform 1 from public.dados_cliente x where x.client_id = p_client_id and x.telefone = p_phone for update;
  for v_c in
    select c.id from public.financeiro_cobrancas c
     where c.client_id = p_client_id and c.phone = p_phone order by c.id for update
  loop
    v_caminhos := v_caminhos || coalesce((select array_agg(g.comprovante_path)
      from public.financeiro_pagamentos g where g.client_id = p_client_id and g.cobranca_id = v_c.id
        and g.comprovante_path is not null), '{}');
    select coalesce(sum(p.saldo), 0) into v_baixado from public.financeiro_parcelas p
     where p.client_id = p_client_id and p.cobranca_id = v_c.id;
    update public.financeiro_parcelas set cancelada_em = now()
     where client_id = p_client_id and cobranca_id = v_c.id and saldo > 0 and pago = 0;
    get diagnostics v_canceladas = row_count;
    update public.financeiro_parcelas set desconto = desconto + saldo
     where client_id = p_client_id and cobranca_id = v_c.id and saldo > 0;
    get diagnostics v_baixadas = row_count;
    update public.financeiro_parcelas set busca = null where client_id = p_client_id and cobranca_id = v_c.id;
    update public.financeiro_itens set nome = 'Contato apagado' where client_id = p_client_id and cobranca_id = v_c.id;
    update public.financeiro_pagamentos
       set observacao = null, motivo_estorno = null, comprovante_path = null
     where client_id = p_client_id and cobranca_id = v_c.id;
    update public.financeiro_cobrancas
       set phone = null, contato_nome = null, descricao = 'Contato apagado', referencia = null,
           motivo_cancelamento = null, desconto_motivo = null, anonimizada_em = now()
     where id = v_c.id;
    perform public.financeiro_evento(p_client_id, 'cobranca', v_c.id, 'contato_apagado', null,
      jsonb_build_object('canceladas', v_canceladas, 'baixadas', v_baixadas, 'saldoBaixado', v_baixado),
      null, null);
  end loop;

  v_resultado := public.apagar_contato(p_client_id, p_phone, p_lista, p_mantidas);
  return v_resultado || jsonb_build_object('comprovantes', to_jsonb(v_caminhos));
end $$;

revoke all on function public.apagar_contato_e_financeiro(uuid, text, text[], text[]) from public, anon, authenticated;
grant execute on function public.apagar_contato_e_financeiro(uuid, text, text[], text[]) to service_role;
