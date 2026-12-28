-- Financeiro reads (docs/plano-financeiro.md, section 5): security invoker (RLS of the caller),
-- p_client_id first and filtered on top of RLS (a user can belong to two companies), one keyset
-- read per filter along a partial index, 10 per page. NOT applied in production.
-- Rollback:
--   drop function public.financeiro_parcelas_pagina(uuid, text, text, text[], date, timestamptz, bigint, integer),
--     public.financeiro_cobrancas_do_contato(uuid, text, bigint, integer, bigint),
--     public.financeiro_pagamentos_do_contato(uuid, text, date, bigint, integer, bigint),
--     public.financeiro_contato_resumo(uuid, text),
--     public.financeiro_servicos_busca(uuid, text, integer),
--     public.financeiro_servicos_pagina(uuid, text, text, bigint, integer);

-- p_filtro: atrasadas | a_vencer (cursor: p_cursor_data, p_cursor_id) | pagas (p_cursor_em, p_cursor_id).
-- p_fora: digit spellings of the notices number (lib/inbox-lista.ts foraDaLista).
create function public.financeiro_parcelas_pagina(
  p_client_id uuid, p_filtro text default 'atrasadas', p_busca text default null,
  p_fora text[] default '{}', p_cursor_data date default null, p_cursor_em timestamptz default null,
  p_cursor_id bigint default null, p_limite integer default 10)
returns table (
  id bigint, cobranca_id bigint, numero integer, tipo text, ordem integer, ordem_total integer,
  vencimento date, valor bigint, pago bigint, saldo bigint, quitada_em timestamptz, total bigint,
  phone text, contato_nome text, descricao text, referencia text)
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

  -- Only the page joins the charge. ordem/ordem_total: "2 de 4" among the installments that were not
  -- entirely replaced by a new split (lib/financeiro.ts `ordemNaCobranca`). total is the lancamento's.
  return query
    select p.id, p.cobranca_id, p.numero, p.tipo, n.ordem, n.ordem_total, p.vencimento, p.valor, p.pago,
           p.saldo, p.quitada_em, n.total, c.phone, c.contato_nome, c.descricao, c.referencia
      from unnest(v_ids) with ordinality as u(id, n)
      join public.financeiro_parcelas p on p.client_id = p_client_id and p.id = u.id
      join public.financeiro_cobrancas c on c.client_id = p_client_id and c.id = p.cobranca_id
      cross join lateral (
        select (count(*) filter (where x.conta and x.numero <= p.numero))::integer as ordem,
               (count(*) filter (where x.conta))::integer as ordem_total,
               coalesce(sum(x.liquido), 0)::bigint as total
          from (select o.numero, o.tipo = 'parte' and (o.renegociado = 0 or o.pago > 0) as conta,
                       o.valor - o.desconto - o.renegociado as liquido
                  from public.financeiro_parcelas o
                 where o.client_id = p.client_id and o.cobranca_id = p.cobranca_id
                   and o.cancelada_em is null) x) n
     order by u.n;
end $$;

-- The lancamentos of one contact, newest first, with their services and installments (customer sheet
-- and contact card). With p_id, that one only, whatever the contact (a deleted one has no phone).
create function public.financeiro_cobrancas_do_contato(
  p_client_id uuid, p_phone text default null, p_cursor_id bigint default null,
  p_limite integer default 10, p_id bigint default null)
returns table (
  id bigint, phone text, contato_nome text, descricao text, referencia text, created_at timestamptz,
  valor_bruto bigint, desconto bigint, desconto_motivo text, exito_percentual numeric,
  exito_situacao text, cancelada_em timestamptz, motivo_cancelamento text, anonimizada_em timestamptz,
  total bigint, pago bigint, saldo bigint, atrasado bigint, itens jsonb, parcelas jsonb)
language plpgsql stable set search_path = '' set plan_cache_mode = 'force_custom_plan' as $$
#variable_conflict use_column
declare
  v_hoje date := public.financeiro_hoje();
  v_lim integer := greatest(1, least(coalesce(p_limite, 10), 50));
  v_ids bigint[];
begin
  if p_id is not null then
    v_ids := array[p_id];
  else
    select array_agg(x.id) into v_ids from (
      select c.id from public.financeiro_cobrancas c
       where c.client_id = p_client_id and c.phone = p_phone
         and (p_cursor_id is null or c.id < p_cursor_id)
       order by c.id desc limit v_lim) x;
  end if;
  return query
    select c.id, c.phone, c.contato_nome, c.descricao, c.referencia, c.created_at, c.valor_bruto,
           c.desconto, c.desconto_motivo, c.exito_percentual, c.exito_situacao, c.cancelada_em,
           c.motivo_cancelamento, c.anonimizada_em, t.total, t.pago, t.saldo, t.atrasado,
           (select coalesce(jsonb_agg(jsonb_build_object('nome', i.nome, 'valor', i.valor) order by i.ordem), '[]'::jsonb)
              from public.financeiro_itens i where i.client_id = p_client_id and i.cobranca_id = c.id),
           t.parcelas
      from public.financeiro_cobrancas c
      cross join lateral (
        select coalesce(sum(p.valor - p.desconto - p.renegociado) filter (where p.cancelada_em is null), 0)::bigint as total,
               coalesce(sum(p.pago), 0)::bigint as pago,
               coalesce(sum(p.saldo), 0)::bigint as saldo,
               coalesce(sum(p.saldo) filter (where p.vencimento < v_hoje), 0)::bigint as atrasado,
               coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'numero', p.numero, 'tipo', p.tipo,
                 'vencimento', p.vencimento, 'valor', p.valor, 'desconto', p.desconto,
                 'renegociado', p.renegociado, 'pago', p.pago, 'saldo', p.saldo,
                 'canceladaEm', p.cancelada_em) order by p.vencimento, p.numero), '[]'::jsonb) as parcelas
          from public.financeiro_parcelas p where p.client_id = p_client_id and p.cobranca_id = c.id) t
     where c.client_id = p_client_id and c.id = any (v_ids)
     order by c.id desc;
end $$;

-- Every payment of one contact (or of one lancamento), newest first. One line per receipt of money,
-- even when it was spread over more than one installment.
create function public.financeiro_pagamentos_do_contato(
  p_client_id uuid, p_phone text default null, p_cursor_data date default null,
  p_cursor_id bigint default null, p_limite integer default 10, p_cobranca_id bigint default null)
returns table (
  id bigint, cobranca_id bigint, descricao text, recebimento_id uuid, valor bigint, pago_em date,
  forma text, vezes smallint, observacao text, comprovante_pagamento_id bigint,
  tem_comprovante boolean, estornado_em timestamptz, motivo_estorno text)
language sql stable set search_path = '' as $$
  with primeiros as (
    select g.id, g.cobranca_id, c.descricao, g.recebimento_id, g.pago_em, g.forma, g.vezes,
           g.observacao, g.estornado_em, g.motivo_estorno
      from public.financeiro_cobrancas c
      join public.financeiro_pagamentos g on g.client_id = c.client_id and g.cobranca_id = c.id
     where c.client_id = p_client_id
       and case when p_cobranca_id is null then c.phone = p_phone else c.id = p_cobranca_id end
       and (p_cursor_id is null or (g.pago_em, g.id) < (p_cursor_data, p_cursor_id))
       and not exists (select 1 from public.financeiro_pagamentos a where a.client_id = g.client_id
             and a.recebimento_id = g.recebimento_id and a.cobranca_id = g.cobranca_id and a.id < g.id)
     order by g.pago_em desc, g.id desc
     limit greatest(1, least(coalesce(p_limite, 10), 50)))
  select x.id, x.cobranca_id, x.descricao, x.recebimento_id, t.valor, x.pago_em, x.forma, x.vezes,
         x.observacao, coalesce(t.com_arquivo, x.id), t.com_arquivo is not null, x.estornado_em,
         x.motivo_estorno
    from primeiros x
    cross join lateral (
      select sum(g.valor)::bigint as valor,
             min(g.id) filter (where g.comprovante_path is not null) as com_arquivo
        from public.financeiro_pagamentos g
       where g.client_id = p_client_id and g.recebimento_id = x.recebimento_id and g.cobranca_id = x.cobranca_id) t
   order by x.pago_em desc, x.id desc
$$;

-- The three numbers of the customer sheet: total = paid plus missing (canceled ones are out).
create function public.financeiro_contato_resumo(p_client_id uuid, p_phone text)
returns table (total bigint, pago bigint, saldo bigint, atrasado bigint)
language sql stable set search_path = '' as $$
  select coalesce(sum(p.valor - p.desconto - p.renegociado) filter (where p.cancelada_em is null), 0)::bigint,
         coalesce(sum(p.pago), 0)::bigint,
         coalesce(sum(p.saldo), 0)::bigint,
         coalesce(sum(p.saldo) filter (where p.vencimento < public.financeiro_hoje()), 0)::bigint
    from public.financeiro_cobrancas c
    join public.financeiro_parcelas p on p.client_id = c.client_id and p.cobranca_id = c.id
   where c.client_id = p_client_id and c.phone = p_phone
$$;

-- The search of "Nova cobranca": saved services plus the active agenda ones, no name twice.
create function public.financeiro_servicos_busca(
  p_client_id uuid, p_busca text default null, p_limite integer default 10)
returns table (nome text, preco bigint)
language plpgsql stable set search_path = '' set plan_cache_mode = 'force_custom_plan' as $$
#variable_conflict use_column
declare
  v_q text := public.sem_acento(btrim(coalesce(p_busca, '')));
begin
  return query
    select x.nome, x.preco from (
      select s.nome, s.preco from public.financeiro_servicos s
       where s.client_id = p_client_id and s.ativo and public.sem_acento(s.nome) like '%' || v_q || '%'
      union all
      select distinct on (public.sem_acento(a.nome)) a.nome, null::bigint from public.agenda_servicos a
       where a.client_id = p_client_id and a.ativo and public.sem_acento(a.nome) like '%' || v_q || '%'
         and not exists (select 1 from public.financeiro_servicos s where s.client_id = p_client_id
               and s.ativo and public.sem_acento(s.nome) = public.sem_acento(a.nome))) x
     order by public.sem_acento(x.nome)
     limit greatest(1, least(coalesce(p_limite, 10), 50));
end $$;

-- The saved list itself, for the "Servicos" dialog: keyset by name.
create function public.financeiro_servicos_pagina(
  p_client_id uuid, p_busca text default null, p_cursor_nome text default null,
  p_cursor_id bigint default null, p_limite integer default 10)
returns table (id bigint, nome text, preco bigint)
language plpgsql stable set search_path = '' set plan_cache_mode = 'force_custom_plan' as $$
#variable_conflict use_column
declare
  v_q text := public.sem_acento(btrim(coalesce(p_busca, '')));
begin
  return query
    select s.id, s.nome, s.preco from public.financeiro_servicos s
     where s.client_id = p_client_id and s.ativo and public.sem_acento(s.nome) like '%' || v_q || '%'
       and (p_cursor_id is null or (public.sem_acento(s.nome), s.id) > (public.sem_acento(p_cursor_nome), p_cursor_id))
     order by public.sem_acento(s.nome), s.id
     limit greatest(1, least(coalesce(p_limite, 10), 50));
end $$;

do $$
declare f text;
begin
  foreach f in array array[
    'financeiro_parcelas_pagina(uuid, text, text, text[], date, timestamptz, bigint, integer)',
    'financeiro_cobrancas_do_contato(uuid, text, bigint, integer, bigint)',
    'financeiro_pagamentos_do_contato(uuid, text, date, bigint, integer, bigint)',
    'financeiro_contato_resumo(uuid, text)',
    'financeiro_servicos_busca(uuid, text, integer)',
    'financeiro_servicos_pagina(uuid, text, text, bigint, integer)']
  loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated, service_role', f);
  end loop;
end $$;
