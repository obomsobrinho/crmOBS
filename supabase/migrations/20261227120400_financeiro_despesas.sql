-- Financeiro payables and the month summary (docs/plano-financeiro.md, O6 and P4): owner only, by
-- RLS on the table and by a refusal inside the summary. NOT applied in production.
-- Rollback:
--   drop function public.financeiro_salvar_despesa(uuid, uuid, text, uuid, text, bigint, date, bigint),
--     public.financeiro_pagar_despesa(uuid, uuid, text, uuid, bigint, date, boolean),
--     public.financeiro_cancelar_despesa(uuid, uuid, text, uuid, bigint),
--     public.financeiro_despesas_pagina(uuid, text, date, bigint, integer),
--     public.financeiro_resumo(uuid, date);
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

-- p_situacao: a_pagar (by vencimento, ascending) | pagas (by pago_em, newest first). RLS keeps it
-- to the owner. The cursor date is the vencimento or the pago_em of the last row.
create function public.financeiro_despesas_pagina(
  p_client_id uuid, p_situacao text default 'a_pagar', p_cursor_data date default null,
  p_cursor_id bigint default null, p_limite integer default 10)
returns table (id bigint, descricao text, valor bigint, vencimento date, pago_em date)
language plpgsql stable set search_path = '' set plan_cache_mode = 'force_custom_plan' as $$
#variable_conflict use_column
declare v_lim integer := greatest(1, least(coalesce(p_limite, 10), 50));
begin
  if p_situacao = 'pagas' then
    return query
      select d.id, d.descricao, d.valor, d.vencimento, d.pago_em from public.financeiro_despesas d
       where d.client_id = p_client_id and d.pago_em is not null and d.cancelada_em is null
         and (p_cursor_id is null or (d.pago_em, d.id) < (p_cursor_data, p_cursor_id))
       order by d.pago_em desc, d.id desc limit v_lim;
  else
    return query
      select d.id, d.descricao, d.valor, d.vencimento, d.pago_em from public.financeiro_despesas d
       where d.client_id = p_client_id and d.pago_em is null and d.cancelada_em is null
         and (p_cursor_id is null or (d.vencimento, d.id) > (p_cursor_data, p_cursor_id))
       order by d.vencimento, d.id limit v_lim;
  end if;
end $$;

-- One aggregate row of the month of p_mes. Only the owner of THAT company.
create function public.financeiro_resumo(p_client_id uuid, p_mes date)
returns table (entrou bigint, a_receber bigint, atrasado bigint, contas_pagas bigint,
  contas_a_pagar bigint, sobra bigint, em_aberto bigint)
language plpgsql stable set search_path = '' as $$
#variable_conflict use_column
declare
  v_hoje date := public.financeiro_hoje();
  v_ini date := date_trunc('month', p_mes::timestamp)::date;
  v_fim date := (date_trunc('month', p_mes::timestamp) + interval '1 month')::date;
  v_de date;
  v_entrou bigint;
  v_receber bigint;
  v_atrasado bigint;
  v_pagas bigint;
  v_pagar bigint;
  v_aberto bigint;
begin
  if not exists (select 1 from public.user_clients uc
                  where uc.client_id = p_client_id and uc.user_id = (select auth.uid()) and uc.role = 'dono') then
    raise exception 'sem_permissao';
  end if;
  -- In the current month only what is still to come; in another month, everything due in it.
  v_de := case when v_hoje >= v_ini and v_hoje < v_fim then v_hoje else v_ini end;
  select coalesce(sum(g.valor), 0) into v_entrou from public.financeiro_pagamentos g
   where g.client_id = p_client_id and g.estornado_em is null and g.pago_em >= v_ini and g.pago_em < v_fim;
  select coalesce(sum(p.saldo), 0) into v_receber from public.financeiro_parcelas p
   where p.client_id = p_client_id and p.saldo > 0 and p.cancelada_em is null
     and p.vencimento >= v_de and p.vencimento < v_fim;
  -- "Em aberto": every open balance, whatever the due date or the month.
  select coalesce(sum(p.saldo), 0) into v_aberto from public.financeiro_parcelas p
   where p.client_id = p_client_id and p.saldo > 0 and p.cancelada_em is null;
  select coalesce(sum(p.saldo), 0) into v_atrasado from public.financeiro_parcelas p
   where p.client_id = p_client_id and p.saldo > 0 and p.cancelada_em is null and p.vencimento < v_hoje;
  select coalesce(sum(d.valor), 0) into v_pagas from public.financeiro_despesas d
   where d.client_id = p_client_id and d.cancelada_em is null and d.pago_em >= v_ini and d.pago_em < v_fim;
  select coalesce(sum(d.valor), 0) into v_pagar from public.financeiro_despesas d
   where d.client_id = p_client_id and d.cancelada_em is null and d.pago_em is null
     -- The current month also owes what is late from earlier ones.
     and d.vencimento < v_fim and (v_de = v_hoje or d.vencimento >= v_ini);
  return query select v_entrou, v_receber, v_atrasado, v_pagas, v_pagar, v_entrou - v_pagas, v_aberto;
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
    'financeiro_despesas_pagina(uuid, text, date, bigint, integer)',
    'financeiro_resumo(uuid, date)']
  loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated, service_role', f);
  end loop;
end $$;
