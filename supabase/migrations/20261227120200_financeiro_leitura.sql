-- Financeiro reads (docs/plano-financeiro.md, section 5): security invoker (RLS of the caller),
-- p_client_id first and filtered on top of RLS (a user can belong to two companies), one keyset
-- read per filter along a partial index, 10 per page. NOT applied in production.
-- Rollback:
--   drop function public.financeiro_parcelas_pagina(uuid, text, text, text[], date, timestamptz, bigint, integer),
--     public.financeiro_cobrancas_do_contato(uuid, text, bigint, integer),
--     public.financeiro_contato_resumo(uuid, text);

-- p_filtro: atrasadas | a_vencer (cursor: p_cursor_data, p_cursor_id) | pagas (p_cursor_em, p_cursor_id).
-- p_fora: digit spellings of the notices number (lib/inbox-lista.ts foraDaLista).
create function public.financeiro_parcelas_pagina(
  p_client_id uuid, p_filtro text default 'atrasadas', p_busca text default null,
  p_fora text[] default '{}', p_cursor_data date default null, p_cursor_em timestamptz default null,
  p_cursor_id bigint default null, p_limite integer default 10)
returns table (
  id bigint, cobranca_id bigint, numero integer, tipo text, ordem integer, ordem_total integer,
  vencimento date, valor bigint, desconto bigint, renegociado bigint, pago bigint, saldo bigint,
  quitada_em timestamptz, phone text, contato_nome text, descricao text, referencia text,
  agendamento_id bigint)
language plpgsql stable set search_path = '' set plan_cache_mode = 'force_custom_plan' as $$
#variable_conflict use_column
declare
  v_hoje date := public.financeiro_hoje();
  v_q text := nullif(public.sem_acento(btrim(coalesce(p_busca, ''))), '');
  v_lim integer := greatest(1, least(coalesce(p_limite, 10), 50));
  v_fora text[] := coalesce(p_fora, '{}');
  v_ids bigint[];
begin
  if p_filtro = 'pagas' then
    select array_agg(x.id) into v_ids from (
      select p.id from public.financeiro_parcelas p
       where p.client_id = p_client_id and p.quitada_em is not null
         and (p_cursor_id is null or (p.quitada_em, p.id) < (p_cursor_em, p_cursor_id))
         and (v_q is null or public.sem_acento(p.busca) like '%' || v_q || '%')
         and (cardinality(v_fora) = 0 or not exists (select 1 from public.financeiro_cobrancas c
               where c.id = p.cobranca_id and split_part(c.phone, '@', 1) = any (v_fora)))
       order by p.quitada_em desc, p.id desc limit v_lim) x;
  elsif p_filtro = 'a_vencer' then
    select array_agg(x.id) into v_ids from (
      select p.id from public.financeiro_parcelas p
       where p.client_id = p_client_id and p.saldo > 0 and p.cancelada_em is null and p.vencimento >= v_hoje
         and (p_cursor_id is null or (p.vencimento, p.id) > (p_cursor_data, p_cursor_id))
         and (v_q is null or public.sem_acento(p.busca) like '%' || v_q || '%')
         and (cardinality(v_fora) = 0 or not exists (select 1 from public.financeiro_cobrancas c
               where c.id = p.cobranca_id and split_part(c.phone, '@', 1) = any (v_fora)))
       order by p.vencimento, p.id limit v_lim) x;
  else
    select array_agg(x.id) into v_ids from (
      select p.id from public.financeiro_parcelas p
       where p.client_id = p_client_id and p.saldo > 0 and p.cancelada_em is null and p.vencimento < v_hoje
         and (p_cursor_id is null or (p.vencimento, p.id) > (p_cursor_data, p_cursor_id))
         and (v_q is null or public.sem_acento(p.busca) like '%' || v_q || '%')
         and (cardinality(v_fora) = 0 or not exists (select 1 from public.financeiro_cobrancas c
               where c.id = p.cobranca_id and split_part(c.phone, '@', 1) = any (v_fora)))
       order by p.vencimento, p.id limit v_lim) x;
  end if;

  -- Only the page joins the charge. ordem/ordem_total: "2 de 3" among the same kind of the charge.
  return query
    select p.id, p.cobranca_id, p.numero, p.tipo,
           (select count(*) from public.financeiro_parcelas o where o.client_id = p.client_id
              and o.cobranca_id = p.cobranca_id and o.tipo = p.tipo and o.cancelada_em is null
              and o.numero <= p.numero)::integer,
           (select count(*) from public.financeiro_parcelas o where o.client_id = p.client_id
              and o.cobranca_id = p.cobranca_id and o.tipo = p.tipo and o.cancelada_em is null)::integer,
           p.vencimento, p.valor, p.desconto, p.renegociado, p.pago, p.saldo, p.quitada_em,
           c.phone, c.contato_nome, c.descricao, c.referencia, c.agendamento_id
      from unnest(v_ids) with ordinality as u(id, n)
      join public.financeiro_parcelas p on p.client_id = p_client_id and p.id = u.id
      join public.financeiro_cobrancas c on c.client_id = p_client_id and c.id = p.cobranca_id
     order by u.n;
end $$;

-- The charges of one contact, newest first, with their totals (contact card).
create function public.financeiro_cobrancas_do_contato(
  p_client_id uuid, p_phone text, p_cursor_id bigint default null, p_limite integer default 10)
returns table (
  id bigint, descricao text, referencia text, created_at timestamptz, cancelada_em timestamptz,
  exito_percentual numeric, exito_situacao text, mensal_valor bigint, mensal_sem_fim boolean,
  mensal_ate date, total bigint, pago bigint, saldo bigint, atrasado bigint)
language sql stable set search_path = '' as $$
  select c.id, c.descricao, c.referencia, c.created_at, c.cancelada_em, c.exito_percentual,
         c.exito_situacao, c.mensal_valor, c.mensal_sem_fim, c.mensal_ate,
         t.total, t.pago, t.saldo, t.atrasado
    from (select * from public.financeiro_cobrancas x
           where x.client_id = p_client_id and x.phone = p_phone
             and (p_cursor_id is null or x.id < p_cursor_id)
           order by x.id desc limit greatest(1, least(coalesce(p_limite, 10), 50))) c
    cross join lateral (
      select coalesce(sum(p.valor - p.desconto - p.renegociado) filter (where p.cancelada_em is null), 0)::bigint as total,
             coalesce(sum(p.pago), 0)::bigint as pago,
             coalesce(sum(p.saldo), 0)::bigint as saldo,
             coalesce(sum(p.saldo) filter (where p.vencimento < public.financeiro_hoje()), 0)::bigint as atrasado
        from public.financeiro_parcelas p where p.client_id = p_client_id and p.cobranca_id = c.id) t
   order by c.id desc
$$;

-- Open and late balance of one contact, any member.
create function public.financeiro_contato_resumo(p_client_id uuid, p_phone text)
returns table (aberto bigint, atrasado bigint)
language sql stable set search_path = '' as $$
  select coalesce(sum(p.saldo), 0)::bigint,
         coalesce(sum(p.saldo) filter (where p.vencimento < public.financeiro_hoje()), 0)::bigint
    from public.financeiro_cobrancas c
    join public.financeiro_parcelas p on p.client_id = c.client_id and p.cobranca_id = c.id
   where c.client_id = p_client_id and c.phone = p_phone
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'financeiro_parcelas_pagina(uuid, text, text, text[], date, timestamptz, bigint, integer)',
    'financeiro_cobrancas_do_contato(uuid, text, bigint, integer)',
    'financeiro_contato_resumo(uuid, text)']
  loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated, service_role', f);
  end loop;
end $$;
