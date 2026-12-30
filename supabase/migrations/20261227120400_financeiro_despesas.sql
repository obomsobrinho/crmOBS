-- Financeiro payables and the month summary (docs/plano-financeiro.md, O6 and P4): owner only, by
-- RLS on the table and by a refusal inside the summary. NOT applied in production.
-- Rollback:
--   drop function public.financeiro_salvar_despesa(uuid, uuid, text, uuid, text, bigint, date, bigint),
--     public.financeiro_pagar_despesa(uuid, uuid, text, uuid, bigint, date, boolean),
--     public.financeiro_cancelar_despesa(uuid, uuid, text, uuid, bigint),
--     public.financeiro_despesas_pagina(uuid, text, integer, integer, date, date),
--     public.financeiro_total(uuid, text, text, text[], date, date),
--     public.financeiro_resumo(uuid, date, date, date, date, date, date);
--   drop table public.financeiro_despesas;

create table public.financeiro_despesas (
  id bigint generated always as identity primary key,
  client_id uuid not null references public.clients(id) on delete cascade,
  descricao text not null check (char_length(descricao) between 1 and 200),
  valor bigint not null check (valor > 0 and valor <= 100000000000),
  vencimento date not null,
  pago_em date,
  chave uuid not null,
  criado_por uuid,
  created_at timestamptz not null default now(),
  cancelada_em timestamptz,
  constraint financeiro_despesas_dono unique (client_id, id),
  constraint financeiro_despesas_chave unique (client_id, chave)
);
create index financeiro_despesas_abertas on public.financeiro_despesas (client_id, vencimento, id)
  where pago_em is null and cancelada_em is null;
create index financeiro_despesas_pagas on public.financeiro_despesas (client_id, pago_em desc, id desc)
  where pago_em is not null and cancelada_em is null;

alter table public.financeiro_despesas enable row level security;
create policy financeiro_despesas_do_dono on public.financeiro_despesas for select to authenticated
  using (client_id in (select uc.client_id from public.user_clients uc
                        where uc.user_id = (select auth.uid()) and uc.role = 'dono'));
revoke all on public.financeiro_despesas from anon, authenticated;
grant select on public.financeiro_despesas to authenticated;
grant all on public.financeiro_despesas to service_role;

-- p_id null creates (the key lives on the row); otherwise edits an unpaid bill.
create function public.financeiro_salvar_despesa(
  p_client_id uuid, p_por uuid, p_por_nome text, p_chave uuid, p_descricao text, p_valor bigint,
  p_vencimento date, p_id bigint default null)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_descricao text := btrim(coalesce(p_descricao, ''));
  v_pedido jsonb := jsonb_build_object('valor', p_valor, 'vencimento', p_vencimento);
  v_ex public.financeiro_despesas%rowtype;
  v_resultado jsonb;
  v_id bigint;
begin
  if p_chave is null then raise exception 'chave_obrigatoria'; end if;
  if p_id is null then
    select * into v_ex from public.financeiro_despesas d where d.client_id = p_client_id and d.chave = p_chave;
    if not found then
      if exists (select 1 from public.financeiro_eventos e where e.client_id = p_client_id and e.chave = p_chave) then
        raise exception 'chave_reusada';
      end if;
      if char_length(v_descricao) not between 1 and 200 then raise exception 'descricao_invalida'; end if;
      if p_valor is null or p_valor <= 0 or p_valor > 100000000000 then raise exception 'valor_invalido'; end if;
      if p_vencimento is null then raise exception 'data_invalida'; end if;
      begin
        insert into public.financeiro_despesas (client_id, descricao, valor, vencimento, chave, criado_por)
        values (p_client_id, v_descricao, p_valor, p_vencimento, p_chave, p_por)
        returning id into v_id;
        v_resultado := jsonb_build_object('despesaId', v_id);
        perform public.financeiro_evento(p_client_id, 'despesa', v_id, 'criar_despesa', p_chave,
          jsonb_build_object('pedido', v_pedido, 'resultado', v_resultado), p_por, p_por_nome);
        return v_resultado;
      exception when unique_violation then
        select * into v_ex from public.financeiro_despesas d where d.client_id = p_client_id and d.chave = p_chave;
        if not found then raise; end if;
      end;
    end if;
    v_resultado := public.financeiro_repetido(p_client_id, p_chave, 'criar_despesa', v_ex.id, v_pedido);
    if v_resultado is null or v_ex.descricao <> v_descricao then raise exception 'chave_reusada'; end if;
    return v_resultado;
  end if;

  select * into v_ex from public.financeiro_despesas d where d.client_id = p_client_id and d.id = p_id for update;
  if not found then raise exception 'nao_encontrado'; end if;
  v_resultado := public.financeiro_repetido(p_client_id, p_chave, 'editar_despesa', p_id, v_pedido);
  if v_resultado is not null then
    if v_ex.descricao <> v_descricao then raise exception 'chave_reusada'; end if;
    return v_resultado;
  end if;
  if v_ex.cancelada_em is not null then raise exception 'despesa_cancelada'; end if;
  if v_ex.pago_em is not null then raise exception 'despesa_paga'; end if;
  if char_length(v_descricao) not between 1 and 200 then raise exception 'descricao_invalida'; end if;
  if p_valor is null or p_valor <= 0 or p_valor > 100000000000 then raise exception 'valor_invalido'; end if;
  if p_vencimento is null then raise exception 'data_invalida'; end if;
  update public.financeiro_despesas set descricao = v_descricao, valor = p_valor, vencimento = p_vencimento
   where id = p_id;
  v_resultado := jsonb_build_object('despesaId', p_id);
  perform public.financeiro_evento(p_client_id, 'despesa', p_id, 'editar_despesa', p_chave,
    jsonb_build_object('pedido', v_pedido, 'resultado', v_resultado, 'valorAntes', v_ex.valor,
      'vencimentoAntes', v_ex.vencimento), p_por, p_por_nome);
  return v_resultado;
end $$;

create function public.financeiro_pagar_despesa(
  p_client_id uuid, p_por uuid, p_por_nome text, p_chave uuid, p_id bigint,
  p_pago_em date default null, p_desfazer boolean default false)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_ex public.financeiro_despesas%rowtype;
  v_pedido jsonb := jsonb_build_object('pagoEm', p_pago_em, 'desfazer', coalesce(p_desfazer, false));
  v_resultado jsonb;
  v_data date := coalesce(p_pago_em, public.financeiro_hoje());
begin
  select * into v_ex from public.financeiro_despesas d where d.client_id = p_client_id and d.id = p_id for update;
  if not found then raise exception 'nao_encontrado'; end if;
  v_resultado := public.financeiro_repetido(p_client_id, p_chave, 'pagar_despesa', p_id, v_pedido);
  if v_resultado is not null then return v_resultado; end if;
  if v_ex.cancelada_em is not null then raise exception 'despesa_cancelada'; end if;
  if coalesce(p_desfazer, false) then
    if v_ex.pago_em is null then raise exception 'despesa_aberta'; end if;
    v_data := null;
  else
    if v_ex.pago_em is not null then raise exception 'despesa_paga'; end if;
    if v_data > public.financeiro_hoje() then raise exception 'data_futura'; end if;
  end if;
  update public.financeiro_despesas set pago_em = v_data where id = p_id;
  v_resultado := jsonb_build_object('despesaId', p_id, 'pagoEm', v_data);
  perform public.financeiro_evento(p_client_id, 'despesa', p_id, 'pagar_despesa', p_chave,
    jsonb_build_object('pedido', v_pedido, 'resultado', v_resultado, 'pagoEmAntes', v_ex.pago_em), p_por, p_por_nome);
  return v_resultado;
end $$;

create function public.financeiro_cancelar_despesa(
  p_client_id uuid, p_por uuid, p_por_nome text, p_chave uuid, p_id bigint)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_ex public.financeiro_despesas%rowtype;
  v_resultado jsonb;
begin
  select * into v_ex from public.financeiro_despesas d where d.client_id = p_client_id and d.id = p_id for update;
  if not found then raise exception 'nao_encontrado'; end if;
  v_resultado := public.financeiro_repetido(p_client_id, p_chave, 'cancelar_despesa', p_id, '{}'::jsonb);
  if v_resultado is not null then return v_resultado; end if;
  if v_ex.cancelada_em is not null then raise exception 'despesa_cancelada'; end if;
  update public.financeiro_despesas set cancelada_em = now() where id = p_id;
  v_resultado := jsonb_build_object('despesaId', p_id);
  perform public.financeiro_evento(p_client_id, 'despesa', p_id, 'cancelar_despesa', p_chave,
    jsonb_build_object('pedido', '{}'::jsonb, 'resultado', v_resultado, 'valorAntes', v_ex.valor,
      'pagoEmAntes', v_ex.pago_em), p_por, p_por_nome);
  return v_resultado;
end $$;

-- p_situacao: a_pagar (every open one, by vencimento) | no_periodo | pagas (paid from p_de to p_ate,
-- newest first). RLS keeps it to the owner. The WHERE is repeated by financeiro_total: change both.
create function public.financeiro_despesas_pagina(
  p_client_id uuid, p_situacao text default 'a_pagar', p_pular integer default 0,
  p_limite integer default 10, p_de date default null, p_ate date default null)
returns table (id bigint, descricao text, valor bigint, vencimento date, pago_em date)
language plpgsql stable set search_path = '' set plan_cache_mode = 'force_custom_plan' as $$
#variable_conflict use_column
declare
  v_lim integer := greatest(1, least(coalesce(p_limite, 10), 50));
  v_pular integer := greatest(0, least(coalesce(p_pular, 0), 10000));
  -- 'no_periodo': the bills "Contas a pagar" adds up (the same rule as financeiro_resumo below): due in the
  -- period, plus the late ones when it is running today. 'a_pagar' is every open bill.
  v_de date := case when p_situacao = 'no_periodo' and not (public.financeiro_hoje() between p_de and p_ate) then p_de end;
  v_ate date := case when p_situacao = 'no_periodo' then p_ate end;
begin
  if p_situacao = 'pagas' then
    return query
      select d.id, d.descricao, d.valor, d.vencimento, d.pago_em from public.financeiro_despesas d
       where d.client_id = p_client_id and d.pago_em is not null and d.cancelada_em is null
         and (p_de is null or d.pago_em >= p_de) and (p_ate is null or d.pago_em <= p_ate)
       order by d.pago_em desc, d.id desc limit v_lim offset v_pular;
  else
    return query
      select d.id, d.descricao, d.valor, d.vencimento, d.pago_em from public.financeiro_despesas d
       where d.client_id = p_client_id and d.pago_em is null and d.cancelada_em is null
         and (v_de is null or d.vencimento >= v_de) and (v_ate is null or d.vencimento <= v_ate)
       order by d.vencimento, d.id limit v_lim offset v_pular;
  end if;
end $$;

-- The total of one table of the screens, for its numbered pages. p_lista: atrasadas | aberto |
-- no_periodo (financeiro_parcelas_pagina), recebidos (financeiro_recebidos_pagina), a_pagar |
-- contas_no_periodo | pagas (financeiro_despesas_pagina), servicos (financeiro_servicos_pagina). Each
-- WHERE is the one of its page: change both (testes/paginas.sql.test.ts compares them). "A confirmar"
-- and "Previstos" count in their own functions.
create function public.financeiro_total(
  p_client_id uuid, p_lista text, p_busca text default null, p_fora text[] default '{}',
  p_de date default null, p_ate date default null)
returns integer language plpgsql stable set search_path = '' set plan_cache_mode = 'force_custom_plan' as $$
#variable_conflict use_column
declare
  v_hoje date := public.financeiro_hoje();
  v_q text := nullif(public.sem_acento(btrim(coalesce(p_busca, ''))), '');
  v_fora text[] := coalesce(p_fora, '{}');
  v_corrente boolean := coalesce(public.financeiro_hoje() between p_de and p_ate, false);
  v_de date;
  v_ate date;
begin
  if p_lista in ('atrasadas', 'aberto', 'no_periodo') then
    v_de := case when p_lista = 'no_periodo' and not v_corrente then p_de end;
    v_ate := case p_lista when 'aberto' then 'infinity'::date when 'no_periodo' then p_ate else v_hoje - 1 end;
    return (select count(*)::integer from public.financeiro_parcelas p
             where p.client_id = p_client_id and p.saldo > 0 and p.cancelada_em is null
               and (v_de is null or p.vencimento >= v_de) and p.vencimento <= v_ate
               and (v_q is null or public.sem_acento(p.busca) like '%' || v_q || '%')
               and (cardinality(v_fora) = 0 or not exists (select 1 from public.financeiro_cobrancas c
                     where c.id = p.cobranca_id and split_part(c.phone, '@', 1) = any (v_fora))));
  elsif p_lista = 'recebidos' then
    return (select count(*)::integer from public.financeiro_pagamentos g
              join public.financeiro_cobrancas c on c.client_id = g.client_id and c.id = g.cobranca_id
             where g.client_id = p_client_id and g.estornado_em is null and g.pago_em >= p_de and g.pago_em <= p_ate
               and not exists (select 1 from public.financeiro_pagamentos a where a.client_id = g.client_id
                     and a.recebimento_id = g.recebimento_id and a.cobranca_id = g.cobranca_id and a.id < g.id)
               and (c.phone is null or not (split_part(c.phone, '@', 1) = any (v_fora)))
               and (v_q is null
                    or public.sem_acento(concat_ws(' ', c.contato_nome, c.referencia, c.descricao)) like '%' || v_q || '%'));
  elsif p_lista = 'pagas' then
    return (select count(*)::integer from public.financeiro_despesas d
             where d.client_id = p_client_id and d.pago_em is not null and d.cancelada_em is null
               and (p_de is null or d.pago_em >= p_de) and (p_ate is null or d.pago_em <= p_ate));
  elsif p_lista in ('a_pagar', 'contas_no_periodo') then
    v_de := case when p_lista = 'contas_no_periodo' and not v_corrente then p_de end;
    v_ate := case when p_lista = 'contas_no_periodo' then p_ate end;
    return (select count(*)::integer from public.financeiro_despesas d
             where d.client_id = p_client_id and d.pago_em is null and d.cancelada_em is null
               and (v_de is null or d.vencimento >= v_de) and (v_ate is null or d.vencimento <= v_ate));
  elsif p_lista = 'servicos' then
    return (select count(*)::integer from public.agenda_servicos s
             where s.client_id = p_client_id and s.ativo
               and public.sem_acento(s.nome) like '%' || coalesce(v_q, '') || '%');
  end if;
  raise exception 'situacao_invalida';
end $$;

-- Every number of the owner's cards, in one read so they always agree. Only the owner of THAT company.
-- The period is p_de to p_ate (at most 366 days: lib/financeiro-periodo.ts); p_antes_* is what "entrou" is compared
-- with; p_grafico_* is the window of the chart (one day is drawn inside its week). atrasado and contas_atrasadas
-- are of today, whatever the period; a_receber and contas_a_pagar follow the same rule of what is owed in it. grafico: [{dia, entrou, saiu}] with only the days (or months, in a
-- window above 62 days) that had money. formas: [{forma, formaId, formaNome, valor}] of the period,
-- adding up to entrou; a custom method is one line by its id, with its CURRENT name.
create function public.financeiro_resumo(
  p_client_id uuid, p_de date, p_ate date, p_antes_de date, p_antes_ate date,
  p_grafico_de date, p_grafico_ate date)
returns table (entrou bigint, entrou_antes bigint, a_receber bigint, atrasado bigint, contas_pagas bigint,
  contas_a_pagar bigint, contas_atrasadas bigint, grafico jsonb, formas jsonb)
language plpgsql stable set search_path = '' as $$
#variable_conflict use_column
declare
  v_hoje date := public.financeiro_hoje();
  v_entrou bigint;
  v_antes bigint;
  v_receber bigint;
  v_atrasado bigint;
  v_pagas bigint;
  v_pagar bigint;
  v_contas_atrasadas bigint;
  v_grafico jsonb;
  v_formas jsonb;
begin
  if not exists (select 1 from public.user_clients uc
                  where uc.client_id = p_client_id and uc.user_id = (select auth.uid()) and uc.role = 'dono') then
    raise exception 'sem_permissao';
  end if;
  if p_ate < p_de or p_ate - p_de > 365 or p_grafico_ate < p_grafico_de or p_grafico_ate - p_grafico_de > 365
     or p_antes_ate - p_antes_de > 365 then
    raise exception 'data_invalida';
  end if;
  select coalesce(sum(x.valor), 0)::bigint, coalesce(jsonb_agg(jsonb_build_object('forma', x.forma,
           'formaId', x.forma_id, 'formaNome', f.nome, 'valor', x.valor)
           order by x.valor desc, x.forma, x.forma_id), '[]'::jsonb)
    into v_entrou, v_formas
    from (select g.forma, g.forma_id, sum(g.valor)::bigint as valor from public.financeiro_pagamentos g
           where g.client_id = p_client_id and g.estornado_em is null and g.pago_em >= p_de and g.pago_em <= p_ate
           group by g.forma, g.forma_id) x
    left join public.financeiro_formas f on f.client_id = p_client_id and f.id = x.forma_id;
  select coalesce(sum(g.valor), 0) into v_antes from public.financeiro_pagamentos g
   where g.client_id = p_client_id and g.estornado_em is null and g.pago_em >= p_antes_de and g.pago_em <= p_antes_ate;
  select coalesce(sum(p.saldo), 0) into v_receber from public.financeiro_parcelas p
   where p.client_id = p_client_id and p.saldo > 0 and p.cancelada_em is null
     -- The period running today also owes what is late from earlier ones (lib/financeiro-periodo.ts devidaNoPeriodo).
     and p.vencimento <= p_ate and (p.vencimento >= p_de or v_hoje between p_de and p_ate);
  select coalesce(sum(p.saldo), 0) into v_atrasado from public.financeiro_parcelas p
   where p.client_id = p_client_id and p.saldo > 0 and p.cancelada_em is null and p.vencimento < v_hoje;
  select coalesce(sum(d.valor), 0) into v_pagas from public.financeiro_despesas d
   where d.client_id = p_client_id and d.cancelada_em is null and d.pago_em >= p_de and d.pago_em <= p_ate;
  select coalesce(sum(d.valor), 0) into v_pagar from public.financeiro_despesas d
   where d.client_id = p_client_id and d.cancelada_em is null and d.pago_em is null
     and d.vencimento <= p_ate and (d.vencimento >= p_de or v_hoje between p_de and p_ate);
  select coalesce(sum(d.valor), 0) into v_contas_atrasadas from public.financeiro_despesas d
   where d.client_id = p_client_id and d.cancelada_em is null and d.pago_em is null and d.vencimento < v_hoje;
  select coalesce(jsonb_agg(jsonb_build_object('dia', x.dia, 'entrou', x.entrou, 'saiu', x.saiu) order by x.dia), '[]'::jsonb)
    into v_grafico
    from (select case when p_grafico_ate - p_grafico_de >= 62 then date_trunc('month', m.dia::timestamp)::date else m.dia end as dia,
                 sum(m.entrou)::bigint as entrou, sum(m.saiu)::bigint as saiu
            from (select g.pago_em as dia, g.valor as entrou, 0::bigint as saiu from public.financeiro_pagamentos g
                   where g.client_id = p_client_id and g.estornado_em is null
                     and g.pago_em >= p_grafico_de and g.pago_em <= p_grafico_ate
                  union all
                  select d.pago_em, 0::bigint, d.valor from public.financeiro_despesas d
                   where d.client_id = p_client_id and d.cancelada_em is null
                     and d.pago_em >= p_grafico_de and d.pago_em <= p_grafico_ate) m
           group by 1) x;
  return query select v_entrou, v_antes, v_receber, v_atrasado, v_pagas, v_pagar, v_contas_atrasadas, v_grafico, v_formas;
end $$;

do $$
declare f text;
begin
  foreach f in array array[
    'financeiro_salvar_despesa(uuid, uuid, text, uuid, text, bigint, date, bigint)',
    'financeiro_pagar_despesa(uuid, uuid, text, uuid, bigint, date, boolean)',
    'financeiro_cancelar_despesa(uuid, uuid, text, uuid, bigint)']
  loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
  foreach f in array array[
    'financeiro_despesas_pagina(uuid, text, integer, integer, date, date)',
    'financeiro_total(uuid, text, text, text[], date, date)',
    'financeiro_resumo(uuid, date, date, date, date, date, date)']
  loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated, service_role', f);
  end loop;
end $$;
