-- Financeiro write functions (docs/plano-financeiro.md, sections 4 and 5). Every write goes through
-- here, called only by the routes with service_role. Each one locks, then looks for the browser's
-- key, then acts, and writes one financeiro_eventos row in the same transaction. A refusal is
-- `raise exception` with a stable code (features/financeiro/erros.ts); DETAIL carries an amount
-- in cents when the sentence needs it. NOT applied in production.
-- financeiro_criar_cobranca also reads financeiro_horarios, created by 20261227120300.
-- Rollback:
--   drop function public.financeiro_criar_cobranca(uuid, uuid, text, uuid, text, text, jsonb, jsonb, bigint, text, text, bigint, numeric, jsonb),
--     public.financeiro_receber(uuid, uuid, text, bigint, uuid, bigint, date, text, text, bigint, integer, bigint),
--     public.financeiro_estornar(uuid, uuid, text, bigint, uuid, uuid, text),
--     public.financeiro_descontar(uuid, uuid, text, bigint, uuid, bigint, text),
--     public.financeiro_renegociar(uuid, uuid, text, bigint, uuid, jsonb),
--     public.financeiro_cancelar_cobranca(uuid, uuid, text, bigint, uuid, text),
--     public.financeiro_definir_exito(uuid, uuid, text, bigint, uuid, bigint, date),
--     public.financeiro_resolver_horario(uuid, uuid, text, bigint, uuid, text, bigint),
--     public.financeiro_anexar_comprovante(uuid, uuid, text, uuid, bigint, text, boolean),
--     public.financeiro_corrigir_cobranca(uuid, uuid, text, bigint, uuid, jsonb, jsonb, bigint, text, text, numeric),
--     public.financeiro_salvar_servico(uuid, uuid, text, uuid, bigint, text, bigint, boolean, integer),
--     public.financeiro_remover_servico(uuid, uuid, text, uuid, bigint),
--     public.financeiro_salvar_formas(uuid, uuid, text, uuid, text[], integer),
--     public.financeiro_salvar_forma(uuid, uuid, text, uuid, bigint, text, boolean),
--     public.financeiro_travar_empresa(uuid), public.financeiro_exigir_outro_servico(uuid, jsonb, bigint),
--     public.agenda_salvar_servicos(uuid, jsonb),
--     public.financeiro_inserir_parcela(uuid, bigint, integer, text, date, bigint, text),
--     public.financeiro_cobranca_para_escrita(uuid, bigint),
--     public.financeiro_exigir_viva(timestamptz, timestamptz),
--     public.financeiro_repetido(uuid, uuid, text, bigint, jsonb),
--     public.financeiro_evento(uuid, text, bigint, text, uuid, jsonb, uuid, text);

-- The first result of a key already used, null for a new key, refusal when the key was used for
-- another action, another record or other values.
create function public.financeiro_repetido(
  p_client_id uuid, p_chave uuid, p_acao text, p_entidade_id bigint, p_pedido jsonb)
returns jsonb language plpgsql set search_path = '' as $$
declare v public.financeiro_eventos%rowtype;
begin
  if p_chave is null then raise exception 'chave_obrigatoria'; end if;
  select * into v from public.financeiro_eventos e where e.client_id = p_client_id and e.chave = p_chave;
  if not found then return null; end if;
  if v.acao <> p_acao
     or (p_entidade_id is not null and v.entidade_id <> p_entidade_id)
     or v.detalhe -> 'pedido' is distinct from p_pedido then
    raise exception 'chave_reusada';
  end if;
  return v.detalhe -> 'resultado';
end $$;

create function public.financeiro_evento(
  p_client_id uuid, p_entidade text, p_entidade_id bigint, p_acao text, p_chave uuid,
  p_detalhe jsonb, p_por uuid, p_por_nome text)
returns void language plpgsql set search_path = '' as $$
begin
  insert into public.financeiro_eventos (client_id, entidade, entidade_id, acao, chave, detalhe, por, por_nome)
  values (p_client_id, p_entidade, p_entidade_id, p_acao, p_chave, p_detalhe, p_por, left(p_por_nome, 80));
exception when unique_violation then
  raise exception 'chave_reusada';
end $$;

-- Locks the charge: every write on it goes one at a time.
create function public.financeiro_cobranca_para_escrita(p_client_id uuid, p_cobranca_id bigint)
returns public.financeiro_cobrancas language plpgsql set search_path = '' as $$
declare v public.financeiro_cobrancas%rowtype;
begin
  select * into v from public.financeiro_cobrancas c
   where c.client_id = p_client_id and c.id = p_cobranca_id for update;
  if not found then raise exception 'nao_encontrado'; end if;
  return v;
end $$;

create function public.financeiro_exigir_viva(p_anonimizada timestamptz, p_cancelada timestamptz)
returns void language plpgsql set search_path = '' as $$
begin
  if p_anonimizada is not null then raise exception 'cobranca_anonimizada'; end if;
  if p_cancelada is not null then raise exception 'cobranca_cancelada'; end if;
end $$;

create function public.financeiro_inserir_parcela(
  p_client_id uuid, p_cobranca_id bigint, p_numero integer, p_tipo text, p_vencimento date,
  p_valor bigint, p_busca text)
returns bigint language plpgsql set search_path = '' as $$
declare v_id bigint;
begin
  if p_valor is null or p_valor <= 0 then raise exception 'parcela_zero'; end if;
  if p_valor > 100000000000 then raise exception 'valor_invalido'; end if;
  if p_vencimento is null then raise exception 'data_invalida'; end if;
  insert into public.financeiro_parcelas (client_id, cobranca_id, numero, tipo, vencimento, valor, busca)
  values (p_client_id, p_cobranca_id, p_numero, p_tipo, p_vencimento, p_valor, p_busca)
  returning id into v_id;
  return v_id;
end $$;

-- p_itens: [{nome, valor}] (1 to 20). p_desconto is on the whole. p_parcelas: [{vencimento, valor}]
-- already split by lib/financeiro, summing exactly items minus discount. An item name with no active
-- service of the same name is saved outside the agenda with its value as the price; a service with no
-- price receives it. p_pagamento {valor, forma, formaId, vezes, pagoEm} is
-- "Pagou agora": the money goes in with the charge, in the SAME transaction, starting at the first
-- installment sent. Its receipt key comes from p_chave, so a retry never records it twice.
create function public.financeiro_criar_cobranca(
  p_client_id uuid, p_por uuid, p_por_nome text, p_chave uuid, p_phone text, p_contato_nome text,
  p_itens jsonb, p_parcelas jsonb default '[]'::jsonb, p_desconto bigint default 0,
  p_desconto_motivo text default null, p_referencia text default null,
  p_agendamento_id bigint default null, p_exito_percentual numeric default null,
  p_pagamento jsonb default null)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_pagamento jsonb := nullif(p_pagamento, 'null'::jsonb);
  v_h text := md5(p_chave::text || ':pagamento');
  v_itens jsonb;
  v_valores jsonb;
  v_nomes text[];
  v_bruto bigint;
  v_desconto bigint := coalesce(p_desconto, 0);
  v_desconto_motivo text := nullif(btrim(p_desconto_motivo), '');
  v_parcelas jsonb;
  v_soma bigint;
  v_pedido jsonb;
  v_resultado jsonb;
  v_ex public.financeiro_cobrancas%rowtype;
  v_ag record;
  v_phone text := nullif(btrim(p_phone), '');
  v_nome text := nullif(btrim(p_contato_nome), '');
  v_descricao text;
  v_referencia text := nullif(btrim(p_referencia), '');
  v_busca text;
  v_id bigint;
  v_numero integer := 0;
  v_ids bigint[] := '{}';
  v_item record;
  v_restricao text;
  v_contato record;
  v_fone_do_horario text;
begin
  if p_chave is null then raise exception 'chave_obrigatoria'; end if;
  -- The contact queue first, before any row (financeiro_travar_contato).
  if v_phone is null and p_agendamento_id is not null then
    select a.phone into v_phone from public.agendamentos a
     where a.client_id = p_client_id and a.id = p_agendamento_id;
  end if;
  perform public.financeiro_travar_contato(p_client_id, v_phone);
  select coalesce(jsonb_agg(jsonb_build_object('nome', btrim(coalesce(e.v ->> 'nome', '')),
           'valor', (e.v ->> 'valor')::bigint) order by e.n), '[]'::jsonb),
         coalesce(array_agg(btrim(coalesce(e.v ->> 'nome', '')) order by e.n), '{}'),
         coalesce(jsonb_agg((e.v ->> 'valor')::bigint order by e.n), '[]'::jsonb),
         coalesce(sum((e.v ->> 'valor')::bigint), 0)
    into v_itens, v_nomes, v_valores, v_bruto
    from jsonb_array_elements(coalesce(p_itens, '[]'::jsonb)) with ordinality as e(v, n);
  select coalesce(jsonb_agg(jsonb_build_object('vencimento', (e.v ->> 'vencimento')::date,
           'valor', (e.v ->> 'valor')::bigint) order by e.n), '[]'::jsonb),
         coalesce(sum((e.v ->> 'valor')::bigint), 0)
    into v_parcelas, v_soma
    from jsonb_array_elements(coalesce(p_parcelas, '[]'::jsonb)) with ordinality as e(v, n);
  v_descricao := btrim(left(array_to_string(v_nomes, ', '), 200));
  -- No name here: the items are compared against their rows on a retry.
  v_pedido := jsonb_build_object('valores', v_valores, 'desconto', v_desconto, 'parcelas', v_parcelas,
    'exito', p_exito_percentual, 'agendamento', p_agendamento_id, 'pagamento', v_pagamento);

  -- The same key: the first result, or a refusal when anything differs.
  select * into v_ex from public.financeiro_cobrancas c where c.client_id = p_client_id and c.chave = p_chave;
  if not found then
    if exists (select 1 from public.financeiro_eventos e where e.client_id = p_client_id and e.chave = p_chave) then
      raise exception 'chave_reusada';
    end if;
    begin
      if jsonb_array_length(v_itens) not between 1 and 20
         or exists (select 1 from unnest(v_nomes) n where char_length(n) not between 1 and 120) then
        raise exception 'item_invalido';
      end if;
      if exists (select 1 from jsonb_array_elements(v_itens) i
                  where (i ->> 'valor') is null or (i ->> 'valor')::bigint < 0)
         or v_bruto > 100000000000 or v_desconto < 0 then
        raise exception 'valor_invalido';
      end if;
      if v_desconto > v_bruto then raise exception 'desconto_acima' using detail = v_bruto::text; end if;
      if char_length(coalesce(v_desconto_motivo, '')) > 200 then raise exception 'motivo_invalido'; end if;
      if char_length(coalesce(v_referencia, '')) > 80 then raise exception 'referencia_invalida'; end if;
      if jsonb_array_length(v_parcelas) > 60 then raise exception 'parcelas_demais'; end if;
      if v_soma <> v_bruto - v_desconto then
        raise exception 'soma_diferente' using detail = (v_bruto - v_desconto - v_soma)::text;
      end if;
      if v_pagamento is not null and jsonb_array_length(v_parcelas) = 0 then raise exception 'sem_saldo'; end if;

      -- FOR SHARE: a rename in flight waits, so the name copied here is never left behind.
      select d.display_name, d.nomewpp into v_contato from public.dados_cliente d
       where d.client_id = p_client_id and d.telefone = v_phone for share;
      if found then
        v_nome := coalesce(public.financeiro_nome_do_contato(v_contato.display_name, v_contato.nomewpp), v_nome);
      end if;

      if p_agendamento_id is not null then
        select a.phone, a.status, a.fim into v_ag from public.agendamentos a
         where a.client_id = p_client_id and a.id = p_agendamento_id for update;
        if not found then raise exception 'nao_encontrado'; end if;
        if v_ag.status <> 'confirmado' or v_ag.fim > now() then raise exception 'horario_nao_cobravel'; end if;
        -- A stale "Atendido" after "Ja incluso" would charge twice. A canceled including charge does not block.
        if exists (select 1 from public.financeiro_horarios h
                    join public.financeiro_cobrancas c on c.client_id = h.client_id and c.id = h.cobranca_id
                   where h.client_id = p_client_id and h.agendamento_id = p_agendamento_id
                     and h.situacao = 'incluso' and c.cancelada_em is null) then
          raise exception 'horario_incluso';
        end if;
        -- p_phone is the contact the route found under another spelling of the appointment's number.
        v_fone_do_horario := v_ag.phone;
        v_phone := coalesce(v_phone, v_fone_do_horario);
      end if;
      -- A deleted contact is never charged again. The appointment's own number needs no contact.
      if v_phone is null then raise exception 'contato_obrigatorio'; end if;
      if (p_agendamento_id is null or v_phone is distinct from v_fone_do_horario)
         and not exists (select 1 from public.dados_cliente d where d.client_id = p_client_id and d.telefone = v_phone) then
        raise exception 'contato_nao_encontrado';
      end if;
      v_busca := public.financeiro_busca(v_nome, v_referencia);

      insert into public.financeiro_cobrancas (client_id, phone, contato_nome, descricao, referencia,
        agendamento_id, valor_bruto, desconto, desconto_motivo, exito_percentual, exito_situacao,
        chave, criado_por)
      values (p_client_id, v_phone, v_nome, v_descricao, v_referencia, p_agendamento_id, v_bruto,
        v_desconto, case when v_desconto > 0 then v_desconto_motivo end, p_exito_percentual,
        case when p_exito_percentual is not null then 'a_definir' end, p_chave, p_por)
      returning id into v_id;

      insert into public.financeiro_itens (client_id, cobranca_id, nome, valor, ordem)
      select p_client_id, v_id, i.v ->> 'nome', (i.v ->> 'valor')::bigint, i.n
        from jsonb_array_elements(v_itens) with ordinality as i(v, n);

      for v_item in select e.v from jsonb_array_elements(v_parcelas) with ordinality as e(v, n) order by e.n loop
        v_numero := v_numero + 1;
        v_ids := v_ids || public.financeiro_inserir_parcela(p_client_id, v_id, v_numero, 'parte',
          (v_item.v ->> 'vencimento')::date, (v_item.v ->> 'valor')::bigint, v_busca);
      end loop;

      -- Unknown names become a service outside the agenda; a saved price is never changed here, a
      -- missing one is filled by the first value typed. Name order, so two charges never deadlock.
      insert into public.agenda_servicos (client_id, nome, preco, na_agenda, duracao_min)
      select p_client_id, x.nome, x.preco, false, null from (
        select (array_agg(i.v ->> 'nome' order by i.n))[1] as nome,
               (array_agg((i.v ->> 'valor')::bigint order by i.n) filter (where (i.v ->> 'valor')::bigint > 0))[1] as preco
          from jsonb_array_elements(v_itens) with ordinality as i(v, n)
         group by public.sem_acento(i.v ->> 'nome')
         order by public.sem_acento(i.v ->> 'nome')) x
      on conflict (client_id, public.sem_acento(nome)) where ativo
      do update set preco = excluded.preco
       where public.agenda_servicos.preco is null and excluded.preco is not null;

      if p_agendamento_id is not null then
        delete from public.financeiro_horarios h
         where h.client_id = p_client_id and h.agendamento_id = p_agendamento_id;
      end if;

      v_resultado := jsonb_build_object('cobrancaId', v_id, 'parcelaIds', to_jsonb(v_ids));
      perform public.financeiro_evento(p_client_id, 'cobranca', v_id, 'criar_cobranca', p_chave,
        jsonb_build_object('pedido', v_pedido, 'resultado', v_resultado), p_por, p_por_nome);
      if v_pagamento is not null then
        perform public.financeiro_receber(p_client_id, p_por, p_por_nome, v_id,
          (substr(v_h, 1, 12) || '4' || substr(v_h, 14, 3) || '8' || substr(v_h, 18))::uuid,
          (v_pagamento ->> 'valor')::bigint, (v_pagamento ->> 'pagoEm')::date, v_pagamento ->> 'forma', null,
          v_ids[1], (v_pagamento ->> 'vezes')::integer, (v_pagamento ->> 'formaId')::bigint);
      end if;
      return v_resultado;
    exception when unique_violation then
      get stacked diagnostics v_restricao = constraint_name;
      -- Two clicks at once: the other one committed first.
      select * into v_ex from public.financeiro_cobrancas c where c.client_id = p_client_id and c.chave = p_chave;
      if not found then
        if v_restricao = 'financeiro_cobrancas_horario_vivo' then raise exception 'horario_ja_lancado'; end if;
        raise;
      end if;
    end;
  end if;

  v_resultado := public.financeiro_repetido(p_client_id, p_chave, 'criar_cobranca', v_ex.id, v_pedido);
  if v_resultado is null
     or (select coalesce(array_agg(i.nome order by i.ordem), '{}') from public.financeiro_itens i
          where i.client_id = p_client_id and i.cobranca_id = v_ex.id) <> v_nomes
     or v_ex.referencia is distinct from v_referencia
     or (p_agendamento_id is null and v_ex.phone is distinct from v_phone) then
    raise exception 'chave_reusada';
  end if;
  return v_resultado;
end $$;

-- p_chave is the recebimento_id. The value goes to the chosen (or first open) installment and the
-- excess to the other open ones of the same charge by due date. p_vezes is how many times the card
-- was split (null or 1 is at once). lib/financeiro.ts `distribuirPagamento` repeats this order.
-- p_forma 'personalizada' goes with p_forma_id. The method settings are checked AFTER the key, so a
-- retry of a recorded payment is never refused because they changed in between.
create function public.financeiro_receber(
  p_client_id uuid, p_por uuid, p_por_nome text, p_cobranca_id bigint, p_chave uuid, p_valor bigint,
  p_pago_em date default null, p_forma text default null, p_observacao text default null,
  p_parcela_id bigint default null, p_vezes integer default null, p_forma_id bigint default null)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_c public.financeiro_cobrancas%rowtype;
  v_cfg public.financeiro_config%rowtype;
  v_custom public.financeiro_formas%rowtype;
  v_pedido jsonb;
  v_resultado jsonb;
  v_hoje date := public.financeiro_hoje();
  v_vezes integer := nullif(p_vezes, 1);
  v_data date := coalesce(p_pago_em, public.financeiro_hoje());
  v_obs text := nullif(btrim(p_observacao), '');
  v_alvo bigint := p_parcela_id;
  v_cabe bigint;
  v_resta bigint;
  v_parte bigint;
  v_p record;
  v_partes jsonb := '[]'::jsonb;
  v_pag bigint;
begin
  v_c := public.financeiro_cobranca_para_escrita(p_client_id, p_cobranca_id);
  -- p_pago_em as sent (null is "today"), so a retry after midnight is still the same request.
  v_pedido := jsonb_build_object('valor', p_valor, 'pagoEm', p_pago_em, 'forma', p_forma, 'parcela', p_parcela_id,
    'vezes', v_vezes) || case when p_forma_id is null then '{}'::jsonb else jsonb_build_object('formaId', p_forma_id) end;
  v_resultado := public.financeiro_repetido(p_client_id, p_chave, 'receber', p_cobranca_id, v_pedido);
  if v_resultado is not null then return v_resultado; end if;
  perform public.financeiro_exigir_viva(v_c.anonimizada_em, v_c.cancelada_em);

  if p_valor is null or p_valor <= 0 then raise exception 'valor_invalido'; end if;
  if p_forma is null or p_forma not in ('pix', 'dinheiro', 'cartao_credito', 'cartao_debito', 'personalizada')
     or (p_forma = 'personalizada') <> (p_forma_id is not null) then
    raise exception 'forma_invalida';
  end if;
  select * into v_cfg from public.financeiro_config k where k.client_id = p_client_id;
  if p_forma = 'personalizada' then
    select * into v_custom from public.financeiro_formas x where x.client_id = p_client_id and x.id = p_forma_id;
    if not found then raise exception 'forma_invalida'; end if;
    if not v_custom.ativa then raise exception 'forma_desligada'; end if;
  elsif v_cfg.client_id is not null and not (p_forma = any (v_cfg.formas)) then
    raise exception 'forma_desligada';
  end if;
  if v_vezes is not null and (p_forma <> 'cartao_credito' or v_vezes not between 2 and coalesce(v_cfg.vezes_maximo, 24)) then
    raise exception 'vezes_invalidas';
  end if;
  if v_data > v_hoje then raise exception 'data_futura'; end if;
  if char_length(coalesce(v_obs, '')) > 200 then raise exception 'observacao_invalida'; end if;

  if v_alvo is null then
    select p.id into v_alvo from public.financeiro_parcelas p
     where p.client_id = p_client_id and p.cobranca_id = p_cobranca_id and p.saldo > 0
     order by p.vencimento, p.numero limit 1;
    if v_alvo is null then raise exception 'sem_saldo'; end if;
  elsif not exists (select 1 from public.financeiro_parcelas p
                     where p.client_id = p_client_id and p.cobranca_id = p_cobranca_id
                       and p.id = v_alvo and p.saldo > 0) then
    raise exception 'parcela_sem_saldo';
  end if;

  select coalesce(sum(p.saldo), 0) into v_cabe from public.financeiro_parcelas p
   where p.client_id = p_client_id and p.cobranca_id = p_cobranca_id and p.saldo > 0;
  if p_valor > v_cabe then raise exception 'valor_acima' using detail = v_cabe::text; end if;

  v_resta := p_valor;
  for v_p in
    select p.id, p.numero, p.saldo from public.financeiro_parcelas p
     where p.client_id = p_client_id and p.cobranca_id = p_cobranca_id and p.saldo > 0
     order by (p.id = v_alvo) desc, p.vencimento, p.numero
  loop
    exit when v_resta = 0;
    v_parte := least(v_resta, v_p.saldo);
    insert into public.financeiro_pagamentos (client_id, cobranca_id, parcela_id, recebimento_id, valor,
      pago_em, forma, forma_id, forma_nome, vezes, observacao, registrado_por)
    values (p_client_id, p_cobranca_id, v_p.id, p_chave, v_parte, v_data, p_forma, p_forma_id, v_custom.nome,
      v_vezes, v_obs, p_por)
    returning id into v_pag;
    update public.financeiro_parcelas set pago = pago + v_parte where id = v_p.id;
    v_partes := v_partes || jsonb_build_object('pagamentoId', v_pag, 'parcelaId', v_p.id,
      'numero', v_p.numero, 'valor', v_parte);
    v_resta := v_resta - v_parte;
  end loop;

  v_resultado := jsonb_build_object('recebimentoId', p_chave, 'partes', v_partes);
  perform public.financeiro_evento(p_client_id, 'cobranca', p_cobranca_id, 'receber', p_chave,
    jsonb_build_object('pedido', v_pedido, 'resultado', v_resultado, 'pagoEm', v_data), p_por, p_por_nome);
  return v_resultado;
end $$;

-- Undo: every row of the receipt is marked, never deleted, and the balance returns.
create function public.financeiro_estornar(
  p_client_id uuid, p_por uuid, p_por_nome text, p_cobranca_id bigint, p_chave uuid,
  p_recebimento_id uuid, p_motivo text)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_c public.financeiro_cobrancas%rowtype;
  v_motivo text := nullif(btrim(p_motivo), '');
  v_pedido jsonb := jsonb_build_object('recebimento', p_recebimento_id);
  v_resultado jsonb;
  v_partes jsonb := '[]'::jsonb;
  v_total bigint := 0;
  v_p record;
begin
  v_c := public.financeiro_cobranca_para_escrita(p_client_id, p_cobranca_id);
  v_resultado := public.financeiro_repetido(p_client_id, p_chave, 'estornar', p_cobranca_id, v_pedido);
  if v_resultado is not null then return v_resultado; end if;
  perform public.financeiro_exigir_viva(v_c.anonimizada_em, v_c.cancelada_em);
  if v_motivo is null or char_length(v_motivo) > 200 then raise exception 'motivo_obrigatorio'; end if;
  if not exists (select 1 from public.financeiro_pagamentos g where g.client_id = p_client_id
                  and g.cobranca_id = p_cobranca_id and g.recebimento_id = p_recebimento_id) then
    raise exception 'nao_encontrado';
  end if;

  for v_p in
    select g.id, g.parcela_id, g.valor from public.financeiro_pagamentos g
     where g.client_id = p_client_id and g.cobranca_id = p_cobranca_id
       and g.recebimento_id = p_recebimento_id and g.estornado_em is null
     order by g.id
  loop
    update public.financeiro_pagamentos
       set estornado_em = now(), estornado_por = p_por, motivo_estorno = v_motivo
     where id = v_p.id;
    update public.financeiro_parcelas set pago = pago - v_p.valor where id = v_p.parcela_id;
    v_total := v_total + v_p.valor;
    v_partes := v_partes || jsonb_build_object('pagamentoId', v_p.id, 'parcelaId', v_p.parcela_id, 'valor', v_p.valor);
  end loop;
  if v_total = 0 then raise exception 'ja_estornado'; end if;

  v_resultado := jsonb_build_object('recebimentoId', p_recebimento_id, 'valor', v_total, 'partes', v_partes);
  perform public.financeiro_evento(p_client_id, 'cobranca', p_cobranca_id, 'estornar', p_chave,
    jsonb_build_object('pedido', v_pedido, 'resultado', v_resultado), p_por, p_por_nome);
  return v_resultado;
end $$;

-- Discount on the whole lancamento, taken from the open balance of the LAST installment backwards.
-- lib/financeiro.ts `distribuirDesconto` repeats this order.
create function public.financeiro_descontar(
  p_client_id uuid, p_por uuid, p_por_nome text, p_cobranca_id bigint, p_chave uuid, p_valor bigint,
  p_motivo text)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_c public.financeiro_cobrancas%rowtype;
  v_motivo text := nullif(btrim(p_motivo), '');
  v_pedido jsonb := jsonb_build_object('valor', p_valor);
  v_resultado jsonb;
  v_aberto bigint;
  v_resta bigint;
  v_parte bigint;
  v_partes jsonb := '[]'::jsonb;
  v_p record;
begin
  v_c := public.financeiro_cobranca_para_escrita(p_client_id, p_cobranca_id);
  v_resultado := public.financeiro_repetido(p_client_id, p_chave, 'descontar', p_cobranca_id, v_pedido);
  if v_resultado is not null then return v_resultado; end if;
  perform public.financeiro_exigir_viva(v_c.anonimizada_em, v_c.cancelada_em);
  if v_motivo is null or char_length(v_motivo) > 200 then raise exception 'motivo_obrigatorio'; end if;
  if p_valor is null or p_valor <= 0 then raise exception 'valor_invalido'; end if;
  select coalesce(sum(p.saldo), 0) into v_aberto from public.financeiro_parcelas p
   where p.client_id = p_client_id and p.cobranca_id = p_cobranca_id;
  if v_aberto = 0 then raise exception 'sem_saldo'; end if;
  if p_valor > v_aberto then raise exception 'desconto_acima' using detail = v_aberto::text; end if;

  v_resta := p_valor;
  for v_p in
    select p.id, p.saldo from public.financeiro_parcelas p
     where p.client_id = p_client_id and p.cobranca_id = p_cobranca_id and p.saldo > 0
     order by p.vencimento desc, p.numero desc
  loop
    exit when v_resta = 0;
    v_parte := least(v_resta, v_p.saldo);
    update public.financeiro_parcelas set desconto = desconto + v_parte where id = v_p.id;
    v_partes := v_partes || jsonb_build_object('parcelaId', v_p.id, 'valor', v_parte);
    v_resta := v_resta - v_parte;
  end loop;
  update public.financeiro_cobrancas set desconto = desconto + p_valor, desconto_motivo = v_motivo
   where id = p_cobranca_id;

  v_resultado := jsonb_build_object('saldo', v_aberto - p_valor, 'partes', v_partes);
  perform public.financeiro_evento(p_client_id, 'cobranca', p_cobranca_id, 'descontar', p_chave,
    jsonb_build_object('pedido', v_pedido, 'resultado', v_resultado,
      'descontoAntes', v_c.desconto, 'descontoDepois', v_c.desconto + p_valor), p_por, p_por_nome);
  return v_resultado;
end $$;

-- p_parcelas: [{vencimento, valor}] summing exactly the open balance of the charge.
create function public.financeiro_renegociar(
  p_client_id uuid, p_por uuid, p_por_nome text, p_cobranca_id bigint, p_chave uuid, p_parcelas jsonb)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_c public.financeiro_cobrancas%rowtype;
  v_novas jsonb;
  v_soma bigint;
  v_aberto bigint;
  v_pedido jsonb;
  v_resultado jsonb;
  v_antigas jsonb;
  v_ids bigint[] := '{}';
  v_numero integer;
  v_item record;
begin
  v_c := public.financeiro_cobranca_para_escrita(p_client_id, p_cobranca_id);
  select coalesce(jsonb_agg(jsonb_build_object('vencimento', (e.v ->> 'vencimento')::date,
           'valor', (e.v ->> 'valor')::bigint) order by e.n), '[]'::jsonb),
         coalesce(sum((e.v ->> 'valor')::bigint), 0)
    into v_novas, v_soma
    from jsonb_array_elements(coalesce(p_parcelas, '[]'::jsonb)) with ordinality as e(v, n);
  v_pedido := jsonb_build_object('parcelas', v_novas);
  v_resultado := public.financeiro_repetido(p_client_id, p_chave, 'renegociar', p_cobranca_id, v_pedido);
  if v_resultado is not null then return v_resultado; end if;
  perform public.financeiro_exigir_viva(v_c.anonimizada_em, v_c.cancelada_em);
  if jsonb_array_length(v_novas) not between 1 and 60 then raise exception 'parcelas_demais'; end if;

  select coalesce(sum(p.saldo), 0), coalesce(jsonb_agg(jsonb_build_object('parcelaId', p.id, 'saldo', p.saldo)
           order by p.numero), '[]'::jsonb)
    into v_aberto, v_antigas
    from public.financeiro_parcelas p
   where p.client_id = p_client_id and p.cobranca_id = p_cobranca_id and p.saldo > 0;
  if v_aberto = 0 then raise exception 'sem_saldo'; end if;
  if v_soma <> v_aberto then raise exception 'soma_diferente' using detail = (v_aberto - v_soma)::text; end if;

  -- saldo is generated: add what is open to renegociado in one statement.
  update public.financeiro_parcelas set renegociado = renegociado + saldo
   where client_id = p_client_id and cobranca_id = p_cobranca_id and saldo > 0;
  select coalesce(max(p.numero), 0) into v_numero from public.financeiro_parcelas p where p.cobranca_id = p_cobranca_id;
  for v_item in select e.v from jsonb_array_elements(v_novas) with ordinality as e(v, n) order by e.n loop
    v_numero := v_numero + 1;
    v_ids := v_ids || public.financeiro_inserir_parcela(p_client_id, p_cobranca_id, v_numero, 'parte',
      (v_item.v ->> 'vencimento')::date, (v_item.v ->> 'valor')::bigint,
      public.financeiro_busca(v_c.contato_nome, v_c.referencia));
  end loop;

  v_resultado := jsonb_build_object('renegociado', v_aberto, 'parcelaIds', to_jsonb(v_ids));
  perform public.financeiro_evento(p_client_id, 'cobranca', p_cobranca_id, 'renegociar', p_chave,
    jsonb_build_object('pedido', v_pedido, 'resultado', v_resultado, 'antes', v_antigas), p_por, p_por_nome);
  return v_resultado;
end $$;

create function public.financeiro_cancelar_cobranca(
  p_client_id uuid, p_por uuid, p_por_nome text, p_cobranca_id bigint, p_chave uuid, p_motivo text)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_c public.financeiro_cobrancas%rowtype;
  v_motivo text := nullif(btrim(p_motivo), '');
  v_resultado jsonb;
  v_aberto bigint;
begin
  v_c := public.financeiro_cobranca_para_escrita(p_client_id, p_cobranca_id);
  v_resultado := public.financeiro_repetido(p_client_id, p_chave, 'cancelar_cobranca', p_cobranca_id, '{}'::jsonb);
  if v_resultado is not null then return v_resultado; end if;
  perform public.financeiro_exigir_viva(v_c.anonimizada_em, v_c.cancelada_em);
  if v_motivo is null or char_length(v_motivo) > 200 then raise exception 'motivo_obrigatorio'; end if;
  if exists (select 1 from public.financeiro_pagamentos g where g.client_id = p_client_id
              and g.cobranca_id = p_cobranca_id and g.estornado_em is null) then
    raise exception 'tem_pagamento';
  end if;
  select coalesce(sum(p.saldo), 0) into v_aberto from public.financeiro_parcelas p
   where p.client_id = p_client_id and p.cobranca_id = p_cobranca_id;
  update public.financeiro_parcelas set cancelada_em = now()
   where client_id = p_client_id and cobranca_id = p_cobranca_id and cancelada_em is null;
  update public.financeiro_cobrancas
     set cancelada_em = now(), cancelada_por = p_por, motivo_cancelamento = v_motivo
   where id = p_cobranca_id;
  v_resultado := jsonb_build_object('cobrancaId', p_cobranca_id);
  perform public.financeiro_evento(p_client_id, 'cobranca', p_cobranca_id, 'cancelar_cobranca', p_chave,
    jsonb_build_object('pedido', '{}'::jsonb, 'resultado', v_resultado, 'saldoAntes', v_aberto), p_por, p_por_nome);
  return v_resultado;
end $$;

-- p_base null is "Encerrar sem exito". Round half up in cents (lib/financeiro.ts `valorDoExito`).
create function public.financeiro_definir_exito(
  p_client_id uuid, p_por uuid, p_por_nome text, p_cobranca_id bigint, p_chave uuid,
  p_base bigint default null, p_vencimento date default null)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_c public.financeiro_cobrancas%rowtype;
  v_pedido jsonb := jsonb_build_object('base', p_base, 'vencimento', p_vencimento);
  v_resultado jsonb;
  v_valor bigint;
  v_id bigint;
  v_numero integer;
begin
  v_c := public.financeiro_cobranca_para_escrita(p_client_id, p_cobranca_id);
  v_resultado := public.financeiro_repetido(p_client_id, p_chave, 'definir_exito', p_cobranca_id, v_pedido);
  if v_resultado is not null then return v_resultado; end if;
  perform public.financeiro_exigir_viva(v_c.anonimizada_em, v_c.cancelada_em);
  if v_c.exito_percentual is null then raise exception 'sem_exito_na_cobranca'; end if;
  -- A previous success installment can only be replaced while nothing was received or renegotiated on it.
  if exists (select 1 from public.financeiro_parcelas p where p.client_id = p_client_id
              and p.cobranca_id = p_cobranca_id and p.tipo = 'exito' and p.cancelada_em is null
              and (p.pago > 0 or p.renegociado > 0)) then
    raise exception 'exito_com_pagamento';
  end if;
  if p_base is not null then
    if p_base <= 0 or p_base > 100000000000 then raise exception 'valor_invalido'; end if;
    if p_vencimento is null then raise exception 'data_invalida'; end if;
    v_valor := floor(p_base::numeric * v_c.exito_percentual / 100 + 0.5)::bigint;
    if v_valor <= 0 then raise exception 'parcela_zero'; end if;
  end if;

  update public.financeiro_cobrancas set desconto = desconto - (
    select coalesce(sum(p.desconto), 0) from public.financeiro_parcelas p
     where p.client_id = p_client_id and p.cobranca_id = p_cobranca_id and p.tipo = 'exito' and p.cancelada_em is null)
   where id = p_cobranca_id;
  update public.financeiro_parcelas set cancelada_em = now()
   where client_id = p_client_id and cobranca_id = p_cobranca_id and tipo = 'exito' and cancelada_em is null;
  if p_base is not null then
    select coalesce(max(p.numero), 0) + 1 into v_numero from public.financeiro_parcelas p
     where p.cobranca_id = p_cobranca_id;
    v_id := public.financeiro_inserir_parcela(p_client_id, p_cobranca_id, v_numero, 'exito', p_vencimento,
      v_valor, public.financeiro_busca(v_c.contato_nome, v_c.referencia));
  end if;
  update public.financeiro_cobrancas
     set exito_base = p_base, exito_situacao = case when p_base is null then 'sem_exito' else 'definido' end
   where id = p_cobranca_id;

  v_resultado := jsonb_build_object('parcelaId', v_id, 'valor', v_valor);
  perform public.financeiro_evento(p_client_id, 'cobranca', p_cobranca_id, 'definir_exito', p_chave,
    jsonb_build_object('pedido', v_pedido, 'resultado', v_resultado, 'baseAntes', v_c.exito_base,
      'situacaoAntes', v_c.exito_situacao), p_por, p_por_nome);
  return v_resultado;
end $$;

-- "Faltou" (a past appointment) or "Ja incluso" (p_cobranca_id, a live charge of the same contact;
-- past or future appointment);
-- p_situacao null is the undo. Someone who came and was not charged is a charge worth zero, so the
-- service is in the history. "Incluso" answers the appointment only while its charge is live.
create function public.financeiro_resolver_horario(
  p_client_id uuid, p_por uuid, p_por_nome text, p_agendamento_id bigint, p_chave uuid,
  p_situacao text default null, p_cobranca_id bigint default null)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_ag record;
  v_c public.financeiro_cobrancas%rowtype;
  v_fone text;
  v_pedido jsonb := jsonb_build_object('situacao', p_situacao)
    || case when p_cobranca_id is null then '{}'::jsonb else jsonb_build_object('cobranca', p_cobranca_id) end;
  v_resultado jsonb;
  v_antes text;
begin
  -- The contact queue first (the charge's contact when one is involved), then the charge, then the
  -- appointment: the order financeiro_corrigir_cobranca takes.
  select c.phone into v_fone from public.financeiro_cobrancas c
   where c.client_id = p_client_id and c.id = coalesce(p_cobranca_id, (select h.cobranca_id
         from public.financeiro_horarios h where h.client_id = p_client_id and h.agendamento_id = p_agendamento_id));
  if v_fone is null then
    select a.phone into v_fone from public.agendamentos a
     where a.client_id = p_client_id and a.id = p_agendamento_id;
  end if;
  perform public.financeiro_travar_contato(p_client_id, v_fone);
  if p_cobranca_id is not null then
    v_c := public.financeiro_cobranca_para_escrita(p_client_id, p_cobranca_id);
  end if;
  select a.status, a.fim, a.phone into v_ag from public.agendamentos a
   where a.client_id = p_client_id and a.id = p_agendamento_id for update;
  if not found then raise exception 'nao_encontrado'; end if;
  v_resultado := public.financeiro_repetido(p_client_id, p_chave, 'resolver_horario', p_agendamento_id, v_pedido);
  if v_resultado is not null then return v_resultado; end if;
  if (p_situacao is not null and p_situacao not in ('faltou', 'incluso'))
     or (p_situacao is not distinct from 'incluso') <> (p_cobranca_id is not null) then
    raise exception 'situacao_invalida';
  end if;
  select h.situacao into v_antes from public.financeiro_horarios h
   where h.client_id = p_client_id and h.agendamento_id = p_agendamento_id;
  if p_situacao is null then
    delete from public.financeiro_horarios h where h.client_id = p_client_id and h.agendamento_id = p_agendamento_id;
  else
    -- "Faltou" is about a time that passed; "Ja incluso" also takes a future one.
    if v_ag.status <> 'confirmado' or (p_situacao = 'faltou' and v_ag.fim > now()) then
      raise exception 'horario_nao_cobravel';
    end if;
    if exists (select 1 from public.financeiro_cobrancas c where c.client_id = p_client_id
                and c.agendamento_id = p_agendamento_id and c.cancelada_em is null) then
      raise exception 'horario_ja_lancado';
    end if;
    if p_situacao = 'incluso' and (v_c.cancelada_em is not null or v_c.phone is null
         or not (v_ag.phone = any (public.financeiro_fones_do_contato(p_client_id, v_c.phone)))) then
      raise exception 'nao_encontrado';
    end if;
    insert into public.financeiro_horarios (client_id, agendamento_id, situacao, cobranca_id, por)
    values (p_client_id, p_agendamento_id, p_situacao, p_cobranca_id, p_por)
    on conflict (agendamento_id) do update
      set situacao = excluded.situacao, cobranca_id = excluded.cobranca_id, por = excluded.por;
  end if;
  v_resultado := jsonb_build_object('agendamentoId', p_agendamento_id, 'situacao', p_situacao)
    || case when p_cobranca_id is null then '{}'::jsonb else jsonb_build_object('cobrancaId', p_cobranca_id) end;
  perform public.financeiro_evento(p_client_id, 'horario', p_agendamento_id, 'resolver_horario', p_chave,
    jsonb_build_object('pedido', v_pedido, 'resultado', v_resultado, 'antes', v_antes), p_por, p_por_nome);
  return v_resultado;
end $$;

-- Records the receipt file of ONE payment row. The route already checked the object exists.
-- `anterior` is the file replaced, which the route removes (null on a repeated call).
create function public.financeiro_anexar_comprovante(
  p_client_id uuid, p_por uuid, p_por_nome text, p_chave uuid, p_pagamento_id bigint, p_path text,
  p_pode_trocar boolean default false)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_g public.financeiro_pagamentos%rowtype;
  v_c public.financeiro_cobrancas%rowtype;
  v_cobranca bigint;
  v_pedido jsonb := jsonb_build_object('pagamento', p_pagamento_id);
  v_resultado jsonb;
begin
  select g.cobranca_id into v_cobranca from public.financeiro_pagamentos g
   where g.client_id = p_client_id and g.id = p_pagamento_id;
  if not found then raise exception 'nao_encontrado'; end if;
  v_c := public.financeiro_cobranca_para_escrita(p_client_id, v_cobranca);
  select * into v_g from public.financeiro_pagamentos g where g.client_id = p_client_id and g.id = p_pagamento_id;
  v_resultado := public.financeiro_repetido(p_client_id, p_chave, 'anexar_comprovante', v_cobranca, v_pedido);
  if v_resultado is not null then
    if v_g.comprovante_path is distinct from p_path then raise exception 'chave_reusada'; end if;
    return v_resultado;
  end if;
  if v_c.anonimizada_em is not null then raise exception 'cobranca_anonimizada'; end if;
  if p_path is null or p_path !~ ('^' || p_client_id::text
       || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp|pdf)$') then
    raise exception 'comprovante_invalido';
  end if;
  if exists (select 1 from public.financeiro_pagamentos g where g.client_id = p_client_id
              and g.comprovante_path = p_path and g.id <> p_pagamento_id) then
    raise exception 'comprovante_invalido';
  end if;
  -- Replacing a file (it is gone afterwards) is the owner's; checked under the charge lock.
  if v_g.comprovante_path is not null and v_g.comprovante_path <> p_path and not coalesce(p_pode_trocar, false) then
    raise exception 'comprovante_so_dono';
  end if;
  update public.financeiro_pagamentos set comprovante_path = p_path where id = p_pagamento_id;
  v_resultado := jsonb_build_object('pagamentoId', p_pagamento_id, 'anterior', null);
  -- On the charge, so the charge history shows it.
  perform public.financeiro_evento(p_client_id, 'cobranca', v_cobranca, 'anexar_comprovante', p_chave,
    jsonb_build_object('pedido', v_pedido, 'resultado', v_resultado, 'trocou', v_g.comprovante_path is not null),
    p_por, p_por_nome);
  return v_resultado || jsonb_build_object('anterior', nullif(v_g.comprovante_path, p_path));
end $$;

-- "Corrigir": the old charge is canceled and the new one created in ONE transaction, keeping the
-- contact and the appointment. The key lives on the new charge, so a retry goes through the same
-- checks as a creation. Refused with a valid payment. The route allows only the owner.
create function public.financeiro_corrigir_cobranca(
  p_client_id uuid, p_por uuid, p_por_nome text, p_cobranca_id bigint, p_chave uuid,
  p_itens jsonb, p_parcelas jsonb default '[]'::jsonb, p_desconto bigint default 0,
  p_desconto_motivo text default null, p_referencia text default null,
  p_exito_percentual numeric default null)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_c public.financeiro_cobrancas%rowtype;
  v_phone text;
  v_nova bigint;
  v_resultado jsonb;
begin
  if p_chave is null then raise exception 'chave_obrigatoria'; end if;
  select c.phone into v_phone from public.financeiro_cobrancas c
   where c.client_id = p_client_id and c.id = p_cobranca_id;
  perform public.financeiro_travar_contato(p_client_id, v_phone);
  -- The contact row before the charge row: a rename holds the first and its trigger takes the second.
  perform 1 from public.dados_cliente x where x.client_id = p_client_id and x.telefone = v_phone for share;
  v_c := public.financeiro_cobranca_para_escrita(p_client_id, p_cobranca_id);

  select c.id into v_nova from public.financeiro_cobrancas c where c.client_id = p_client_id and c.chave = p_chave;
  if found then
    if v_c.substituida_por is distinct from v_nova then raise exception 'chave_reusada'; end if;
  else
    perform public.financeiro_exigir_viva(v_c.anonimizada_em, v_c.cancelada_em);
    if exists (select 1 from public.financeiro_pagamentos g where g.client_id = p_client_id
                and g.cobranca_id = p_cobranca_id and g.estornado_em is null) then
      raise exception 'tem_pagamento';
    end if;
    update public.financeiro_parcelas set cancelada_em = now()
     where client_id = p_client_id and cobranca_id = p_cobranca_id and cancelada_em is null;
    update public.financeiro_cobrancas set cancelada_em = now(), cancelada_por = p_por
     where id = p_cobranca_id;
  end if;

  v_resultado := public.financeiro_criar_cobranca(p_client_id, p_por, p_por_nome, p_chave, v_c.phone,
    v_c.contato_nome, p_itens, p_parcelas, p_desconto, p_desconto_motivo, p_referencia,
    v_c.agendamento_id, p_exito_percentual);

  if v_nova is null then
    v_nova := (v_resultado ->> 'cobrancaId')::bigint;
    update public.financeiro_cobrancas set substituida_por = v_nova where id = p_cobranca_id;
    -- "Ja incluso" follows the charge that replaced it.
    update public.financeiro_horarios set cobranca_id = v_nova
     where client_id = p_client_id and cobranca_id = p_cobranca_id;
    perform public.financeiro_evento(p_client_id, 'cobranca', p_cobranca_id, 'corrigir_cobranca', null,
      jsonb_build_object('substituidaPor', v_nova), p_por, p_por_nome);
    perform public.financeiro_evento(p_client_id, 'cobranca', v_nova, 'correcao_de', null,
      jsonb_build_object('substitui', p_cobranca_id), p_por, p_por_nome);
  end if;
  return v_resultado;
end $$;

-- Writes of the company settings (services and payment methods) go one at a time, so "the last one"
-- can never be turned off twice at once. NO KEY: rows referencing the company are still inserted.
-- Returns agenda_config, where "the agenda is on" is stored (lib/agenda.ts, ativa === true).
create function public.financeiro_travar_empresa(p_client_id uuid)
returns jsonb language plpgsql set search_path = '' as $$
declare v jsonb;
begin
  select c.agenda_config into v from public.clients c where c.id = p_client_id for no key update;
  if not found then raise exception 'nao_encontrado'; end if;
  return v;
end $$;

-- A company with the agenda on keeps at least one service the agenda offers.
create function public.financeiro_exigir_outro_servico(p_client_id uuid, p_agenda_config jsonb, p_id bigint)
returns void language plpgsql set search_path = '' as $$
begin
  if p_agenda_config -> 'ativa' = 'true'::jsonb
     and not exists (select 1 from public.agenda_servicos s
           where s.client_id = p_client_id and s.id <> p_id and s.ativo and s.na_agenda) then
    raise exception 'ultimo_servico_da_agenda';
  end if;
end $$;

-- The agenda settings save the whole list at once (app/api/agenda/config). p_servicos:
-- [{id, nome, duracaoMin, preco?}] in the order of the screen; id null is a new name; without the
-- "preco" key the value stays, null is "no price". At most 20 (lib/agenda.ts SERVICOS_NA_AGENDA_MAX:
-- keep them equal). An id that is no active agenda service of the company is refused, never revived (the
-- screen is stale). Those left out leave the agenda. A new name equal to an active service that is
-- outside the agenda, or leaving it in this save, reuses that one. Rows whose name changes are turned
-- off and on again inside the transaction, so names can be swapped (the unique index is on the active).
create function public.agenda_salvar_servicos(p_client_id uuid, p_servicos jsonb)
returns void language plpgsql set search_path = '' as $$
declare
  v_lista jsonb := coalesce(p_servicos, '[]'::jsonb);
  v_ids bigint[];
  v_na boolean;
  v_id bigint;
  v_item record;
begin
  perform public.financeiro_travar_empresa(p_client_id);
  if jsonb_array_length(v_lista) > 20 then raise exception 'limite_da_agenda'; end if;
  if exists (select 1 from jsonb_array_elements(v_lista) i
              group by public.sem_acento(i ->> 'nome') having count(*) > 1) then
    raise exception 'servico_repetido';
  end if;
  select coalesce(array_agg((i ->> 'id')::bigint) filter (where i ->> 'id' is not null), '{}') into v_ids
    from jsonb_array_elements(v_lista) i;
  perform 1 from public.agenda_servicos s
    where s.client_id = p_client_id and s.ativo and (s.na_agenda or s.id = any (v_ids)) order by s.id for update;
  if (select count(*) from public.agenda_servicos s
       where s.client_id = p_client_id and s.ativo and s.na_agenda and s.id = any (v_ids)) <> cardinality(v_ids) then
    raise exception 'agenda_lista_mudou';
  end if;
  -- A renamed one cannot take the name of a service that is not in the list.
  select s.na_agenda into v_na
    from jsonb_array_elements(v_lista) i
    join public.agenda_servicos s on s.client_id = p_client_id and s.ativo and not (s.id = any (v_ids))
     and public.sem_acento(s.nome) = public.sem_acento(i ->> 'nome')
   where i ->> 'id' is not null
   limit 1;
  if found then
    if v_na then raise exception 'servico_repetido'; end if;
    raise exception 'nome_fora_da_agenda';
  end if;

  update public.agenda_servicos s set na_agenda = false
   where s.client_id = p_client_id and s.ativo and s.na_agenda and not (s.id = any (v_ids));
  update public.agenda_servicos s set ativo = false
    from jsonb_array_elements(v_lista) i
   where s.client_id = p_client_id and s.id = (i ->> 'id')::bigint
     and public.sem_acento(s.nome) <> public.sem_acento(i ->> 'nome');

  for v_item in select e.v, (e.n - 1)::integer as ordem
      from jsonb_array_elements(v_lista) with ordinality as e(v, n) order by e.n loop
    v_id := (v_item.v ->> 'id')::bigint;
    if v_id is null then
      select s.id into v_id from public.agenda_servicos s
       where s.client_id = p_client_id and s.ativo and not (s.id = any (v_ids))
         and public.sem_acento(s.nome) = public.sem_acento(v_item.v ->> 'nome');
    end if;
    begin
      if v_id is null then
        insert into public.agenda_servicos (client_id, nome, duracao_min, ordem, preco)
        values (p_client_id, v_item.v ->> 'nome', (v_item.v ->> 'duracaoMin')::integer, v_item.ordem,
          (v_item.v ->> 'preco')::bigint);
      else
        update public.agenda_servicos s set nome = v_item.v ->> 'nome',
          duracao_min = (v_item.v ->> 'duracaoMin')::integer, ordem = v_item.ordem, na_agenda = true, ativo = true,
          preco = case when v_item.v ? 'preco' then (v_item.v ->> 'preco')::bigint else s.preco end
         where s.client_id = p_client_id and s.id = v_id;
      end if;
    exception when unique_violation then
      raise exception 'servico_repetido';
    end;
  end loop;
end $$;

-- The owner creates (p_id null), renames and prices services, in or out of the agenda. p_na_agenda
-- and p_duracao_min null keep what is stored (a new one is outside the agenda). The duration stays
-- when a service leaves the agenda. p_preco null is "no price".
create function public.financeiro_salvar_servico(
  p_client_id uuid, p_por uuid, p_por_nome text, p_chave uuid, p_id bigint, p_nome text,
  p_preco bigint default null, p_na_agenda boolean default null, p_duracao_min integer default null)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_ex public.agenda_servicos%rowtype;
  v_agenda jsonb;
  v_nome text := btrim(coalesce(p_nome, ''));
  v_na boolean;
  v_duracao integer;
  v_id bigint := p_id;
  v_pedido jsonb := jsonb_build_object('preco', p_preco, 'naAgenda', p_na_agenda, 'duracao', p_duracao_min);
  v_resultado jsonb;
begin
  v_agenda := public.financeiro_travar_empresa(p_client_id);
  if p_id is not null then
    select * into v_ex from public.agenda_servicos s where s.client_id = p_client_id and s.id = p_id for update;
    if not found then raise exception 'nao_encontrado'; end if;
  end if;
  v_resultado := public.financeiro_repetido(p_client_id, p_chave, 'salvar_servico', p_id, v_pedido);
  if v_resultado is not null then
    if not exists (select 1 from public.agenda_servicos s where s.client_id = p_client_id
                    and s.id = (v_resultado ->> 'servicoId')::bigint and s.nome = v_nome) then
      raise exception 'chave_reusada';
    end if;
    return v_resultado;
  end if;
  if p_id is not null and not v_ex.ativo then raise exception 'nao_encontrado'; end if;
  v_na := coalesce(p_na_agenda, v_ex.na_agenda, false);
  v_duracao := coalesce(p_duracao_min, v_ex.duracao_min);
  if char_length(v_nome) not between 1 and 120 then raise exception 'item_invalido'; end if;
  if v_na and char_length(v_nome) > 80 then raise exception 'nome_longo_da_agenda'; end if;
  if p_preco < 0 or p_preco > 100000000000 then raise exception 'valor_invalido'; end if;
  if p_duracao_min not between 5 and 480 or (v_na and v_duracao is null) then
    raise exception 'duracao_invalida';
  end if;
  -- 20 is lib/agenda.ts SERVICOS_NA_AGENDA_MAX (also in agenda_salvar_servicos): keep them equal.
  if v_na and v_ex.na_agenda is not true and (select count(*) from public.agenda_servicos s
        where s.client_id = p_client_id and s.ativo and s.na_agenda) >= 20 then
    raise exception 'limite_da_agenda';
  end if;
  if v_ex.na_agenda and not v_na then
    perform public.financeiro_exigir_outro_servico(p_client_id, v_agenda, p_id);
  end if;
  begin
    if p_id is null then
      insert into public.agenda_servicos (client_id, nome, preco, na_agenda, duracao_min, ordem)
      values (p_client_id, v_nome, p_preco, v_na, v_duracao,
        (select coalesce(max(s.ordem) + 1, 0) from public.agenda_servicos s
          where s.client_id = p_client_id and s.ativo and s.na_agenda))
      returning id into v_id;
    else
      -- One that enters the agenda goes to the end of its list.
      update public.agenda_servicos set nome = v_nome, preco = p_preco, na_agenda = v_na, duracao_min = v_duracao,
        ordem = case when v_na and not v_ex.na_agenda then
            (select coalesce(max(s.ordem) + 1, 0) from public.agenda_servicos s
              where s.client_id = p_client_id and s.ativo and s.na_agenda)
          else ordem end
       where client_id = p_client_id and id = p_id;
    end if;
  exception when unique_violation then
    raise exception 'servico_repetido';
  end;
  v_resultado := jsonb_build_object('servicoId', v_id);
  perform public.financeiro_evento(p_client_id, 'servico', v_id, 'salvar_servico', p_chave,
    jsonb_build_object('pedido', v_pedido, 'resultado', v_resultado, 'precoAntes', v_ex.preco), p_por, p_por_nome);
  return v_resultado;
end $$;

-- Removing only hides it: old items and appointments keep their own name.
create function public.financeiro_remover_servico(
  p_client_id uuid, p_por uuid, p_por_nome text, p_chave uuid, p_id bigint)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_ex public.agenda_servicos%rowtype;
  v_agenda jsonb;
  v_resultado jsonb;
begin
  v_agenda := public.financeiro_travar_empresa(p_client_id);
  select * into v_ex from public.agenda_servicos s where s.client_id = p_client_id and s.id = p_id for update;
  if not found then raise exception 'nao_encontrado'; end if;
  v_resultado := public.financeiro_repetido(p_client_id, p_chave, 'remover_servico', p_id, '{}'::jsonb);
  if v_resultado is not null then return v_resultado; end if;
  if not v_ex.ativo then raise exception 'nao_encontrado'; end if;
  if v_ex.na_agenda then
    perform public.financeiro_exigir_outro_servico(p_client_id, v_agenda, p_id);
  end if;
  update public.agenda_servicos set ativo = false where client_id = p_client_id and id = p_id;
  v_resultado := jsonb_build_object('servicoId', p_id);
  perform public.financeiro_evento(p_client_id, 'servico', p_id, 'remover_servico', p_chave,
    jsonb_build_object('pedido', '{}'::jsonb, 'resultado', v_resultado), p_por, p_por_nome);
  return v_resultado;
end $$;

-- The ready methods that are on (the whole set) and the installment limit of the credit card. At
-- least one method, ready or custom, stays on.
create function public.financeiro_salvar_formas(
  p_client_id uuid, p_por uuid, p_por_nome text, p_chave uuid, p_formas text[], p_vezes_maximo integer)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_prontas constant text[] := array['pix', 'cartao_credito', 'cartao_debito', 'dinheiro'];
  v_formas text[];
  v_pedido jsonb;
  v_resultado jsonb;
begin
  perform public.financeiro_travar_empresa(p_client_id);
  select coalesce(array_agg(f order by array_position(v_prontas, f)), '{}') into v_formas
    from (select distinct unnest(p_formas) as f) x;
  v_pedido := jsonb_build_object('formas', to_jsonb(v_formas), 'vezesMaximo', p_vezes_maximo);
  v_resultado := public.financeiro_repetido(p_client_id, p_chave, 'salvar_formas', 0, v_pedido);
  if v_resultado is not null then return v_resultado; end if;
  if p_formas is null or not (v_formas <@ v_prontas) then raise exception 'forma_invalida'; end if;
  if p_vezes_maximo is null or p_vezes_maximo not between 1 and 24 then raise exception 'vezes_invalidas'; end if;
  if cardinality(v_formas) = 0 and not exists (select 1 from public.financeiro_formas x
       where x.client_id = p_client_id and x.ativa) then
    raise exception 'ultima_forma';
  end if;
  insert into public.financeiro_config (client_id, formas, vezes_maximo)
  values (p_client_id, v_formas, p_vezes_maximo)
  on conflict (client_id) do update set formas = excluded.formas, vezes_maximo = excluded.vezes_maximo;
  v_resultado := jsonb_build_object('formas', to_jsonb(v_formas), 'vezesMaximo', p_vezes_maximo);
  perform public.financeiro_evento(p_client_id, 'config', 0, 'salvar_formas', p_chave,
    jsonb_build_object('pedido', v_pedido, 'resultado', v_resultado), p_por, p_por_nome);
  return v_resultado;
end $$;

-- A custom method: created (p_id null), renamed, turned off or on. Never deleted; a rename does not
-- rewrite what was recorded.
create function public.financeiro_salvar_forma(
  p_client_id uuid, p_por uuid, p_por_nome text, p_chave uuid, p_id bigint, p_nome text,
  p_ativa boolean default true)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_ex public.financeiro_formas%rowtype;
  v_nome text := btrim(coalesce(p_nome, ''));
  v_ativa boolean := coalesce(p_ativa, true);
  v_id bigint := p_id;
  v_pedido jsonb := jsonb_build_object('ativa', coalesce(p_ativa, true));
  v_resultado jsonb;
begin
  perform public.financeiro_travar_empresa(p_client_id);
  if p_id is not null then
    select * into v_ex from public.financeiro_formas x where x.client_id = p_client_id and x.id = p_id for update;
    if not found then raise exception 'nao_encontrado'; end if;
  end if;
  v_resultado := public.financeiro_repetido(p_client_id, p_chave, 'salvar_forma', p_id, v_pedido);
  if v_resultado is not null then
    if not exists (select 1 from public.financeiro_formas x where x.client_id = p_client_id
                    and x.id = (v_resultado ->> 'formaId')::bigint and x.nome = v_nome) then
      raise exception 'chave_reusada';
    end if;
    return v_resultado;
  end if;
  if char_length(v_nome) not between 1 and 40 then raise exception 'nome_de_forma_invalido'; end if;
  -- The names of the ready methods (lib/financeiro.ts ROTULO_DA_FORMA).
  if public.sem_acento(v_nome) in ('pix', 'cartao de credito', 'cartao de debito', 'dinheiro') then
    raise exception 'forma_repetida';
  end if;
  if v_ex.ativa and not v_ativa
     and cardinality(coalesce((select k.formas from public.financeiro_config k where k.client_id = p_client_id),
           array['pix'])) = 0
     and not exists (select 1 from public.financeiro_formas x
           where x.client_id = p_client_id and x.ativa and x.id <> p_id) then
    raise exception 'ultima_forma';
  end if;
  begin
    if p_id is null then
      insert into public.financeiro_formas (client_id, nome, ativa) values (p_client_id, v_nome, v_ativa)
      returning id into v_id;
    else
      update public.financeiro_formas set nome = v_nome, ativa = v_ativa where client_id = p_client_id and id = p_id;
    end if;
  exception when unique_violation then
    raise exception 'forma_repetida';
  end;
  v_resultado := jsonb_build_object('formaId', v_id);
  perform public.financeiro_evento(p_client_id, 'forma', v_id, 'salvar_forma', p_chave,
    jsonb_build_object('pedido', v_pedido, 'resultado', v_resultado), p_por, p_por_nome);
  return v_resultado;
end $$;

do $$
declare f text;
begin
  foreach f in array array[
    'financeiro_repetido(uuid, uuid, text, bigint, jsonb)',
    'financeiro_evento(uuid, text, bigint, text, uuid, jsonb, uuid, text)',
    'financeiro_cobranca_para_escrita(uuid, bigint)',
    'financeiro_exigir_viva(timestamptz, timestamptz)',
    'financeiro_inserir_parcela(uuid, bigint, integer, text, date, bigint, text)',
    'financeiro_criar_cobranca(uuid, uuid, text, uuid, text, text, jsonb, jsonb, bigint, text, text, bigint, numeric, jsonb)',
    'financeiro_receber(uuid, uuid, text, bigint, uuid, bigint, date, text, text, bigint, integer, bigint)',
    'financeiro_estornar(uuid, uuid, text, bigint, uuid, uuid, text)',
    'financeiro_descontar(uuid, uuid, text, bigint, uuid, bigint, text)',
    'financeiro_renegociar(uuid, uuid, text, bigint, uuid, jsonb)',
    'financeiro_cancelar_cobranca(uuid, uuid, text, bigint, uuid, text)',
    'financeiro_definir_exito(uuid, uuid, text, bigint, uuid, bigint, date)',
    'financeiro_resolver_horario(uuid, uuid, text, bigint, uuid, text, bigint)',
    'financeiro_anexar_comprovante(uuid, uuid, text, uuid, bigint, text, boolean)',
    'financeiro_corrigir_cobranca(uuid, uuid, text, bigint, uuid, jsonb, jsonb, bigint, text, text, numeric)',
    'financeiro_salvar_servico(uuid, uuid, text, uuid, bigint, text, bigint, boolean, integer)',
    'financeiro_remover_servico(uuid, uuid, text, uuid, bigint)',
    'financeiro_travar_empresa(uuid)',
    'financeiro_exigir_outro_servico(uuid, jsonb, bigint)',
    'agenda_salvar_servicos(uuid, jsonb)',
    'financeiro_salvar_formas(uuid, uuid, text, uuid, text[], integer)',
    'financeiro_salvar_forma(uuid, uuid, text, uuid, bigint, text, boolean)']
  loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;
