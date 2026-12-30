-- Financeiro reads (docs/plano-financeiro.md, section 5): security invoker (RLS of the caller),
-- p_client_id first and filtered on top of RLS (a user can belong to two companies), 10 per page along
-- a partial index. The tables of the screens take numbered pages (p_pular rows skipped, 0 to 10000,
-- their total in financeiro_total, 20261227120400); the feeds of the customer sheet stay keyset.
-- NOT applied in production.
-- Rollback:
--   drop function public.financeiro_parcelas_pagina(uuid, text, text, text[], integer, integer, date, date),
--     public.financeiro_recebidos_pagina(uuid, date, date, text, text[], integer, integer),
--     public.financeiro_partes_do_recebimento(uuid, bigint, uuid),
--     public.financeiro_cobrancas_do_contato(uuid, text, bigint, integer, bigint),
--     public.financeiro_pagamentos_do_contato(uuid, text, date, bigint, integer, bigint),
--     public.financeiro_contato_resumo(uuid, text),
--     public.financeiro_contato_aberto(uuid, text),
--     public.financeiro_abertos(uuid, text[]),
--     public.financeiro_devedores(uuid, boolean),
--     public.financeiro_servicos_busca(uuid, text, integer),
--     public.financeiro_servicos_pagina(uuid, text, integer, integer),
--     public.financeiro_formas_da_empresa(uuid);

-- The open installments, by due date. p_filtro: atrasadas | aberto (late and to come together) |
-- no_periodo (owed from p_de to p_ate, plus the late ones when it is running today, so the list adds up
-- to a_receber of financeiro_resumo). The WHERE is repeated by financeiro_total: change both.
-- p_fora: digit spellings of the notices number (lib/inbox-lista.ts foraDaLista).
create function public.financeiro_parcelas_pagina(
  p_client_id uuid, p_filtro text default 'atrasadas', p_busca text default null,
  p_fora text[] default '{}', p_pular integer default 0, p_limite integer default 10,
  p_de date default null, p_ate date default null)
returns table (
  id bigint, cobranca_id bigint, numero integer, tipo text, ordem integer, ordem_total integer,
  vencimento date, valor bigint, pago bigint, saldo bigint, total bigint,
  phone text, contato_nome text, descricao text, referencia text)
language plpgsql stable set search_path = '' set plan_cache_mode = 'force_custom_plan' as $$
#variable_conflict use_column
declare
  v_hoje date := public.financeiro_hoje();
  v_q text := nullif(public.sem_acento(btrim(coalesce(p_busca, ''))), '');
  v_lim integer := greatest(1, least(coalesce(p_limite, 10), 50));
  v_pular integer := greatest(0, least(coalesce(p_pular, 0), 10000));
  v_fora text[] := coalesce(p_fora, '{}');
  v_ids bigint[];
  v_de date := case when p_filtro = 'no_periodo' and not coalesce(v_hoje between p_de and p_ate, false) then p_de end;
  v_ate date := case p_filtro when 'aberto' then 'infinity'::date when 'no_periodo' then p_ate else v_hoje - 1 end;
begin
  select array_agg(x.id order by x.vencimento, x.id) into v_ids from (
    select p.id, p.vencimento from public.financeiro_parcelas p
     where p.client_id = p_client_id and p.saldo > 0 and p.cancelada_em is null
       and (v_de is null or p.vencimento >= v_de) and p.vencimento <= v_ate
       and (v_q is null or public.sem_acento(p.busca) like '%' || v_q || '%')
       and (cardinality(v_fora) = 0 or not exists (select 1 from public.financeiro_cobrancas c
             where c.id = p.cobranca_id and split_part(c.phone, '@', 1) = any (v_fora)))
     order by p.vencimento, p.id limit v_lim offset v_pular) x;

    -- Only the page joins the charge. ordem/ordem_total: "2 de 4" among the installments with something
  -- paid or still owed, by due date then id (lib/financeiro.ts `ordemNaCobranca`). total is the lancamento's.
  return query
    select p.id, p.cobranca_id, p.numero, p.tipo, n.ordem, n.ordem_total, p.vencimento, p.valor, p.pago,
           p.saldo, n.total, c.phone, c.contato_nome, c.descricao, c.referencia
      from unnest(v_ids) with ordinality as u(id, n)
      join public.financeiro_parcelas p on p.client_id = p_client_id and p.id = u.id
      join public.financeiro_cobrancas c on c.client_id = p_client_id and c.id = p.cobranca_id
      cross join lateral (
        select (count(*) filter (where x.conta and (x.vencimento, x.id) <= (p.vencimento, p.id)))::integer as ordem,
               (count(*) filter (where x.conta))::integer as ordem_total,
               coalesce(sum(x.liquido), 0)::bigint as total
          from (select o.id, o.vencimento, o.tipo = 'parte' and not (o.pago = 0 and o.saldo = 0) as conta,
                       o.valor - o.desconto - o.renegociado as liquido
                  from public.financeiro_parcelas o
                 where o.client_id = p.client_id and o.cobranca_id = p.cobranca_id
                   and o.cancelada_em is null) x) n
     order by u.n;
end $$;

-- Which parts of the lancamento one receipt paid: "2 de 4", or "1 e 2 de 4" when it was spread. Same
-- rule of ordem/ordem_total as financeiro_parcelas_pagina (lib/financeiro.ts `ordemNaCobranca`).
create function public.financeiro_partes_do_recebimento(p_client_id uuid, p_cobranca_id bigint, p_recebimento_id uuid)
returns table (ordens integer[], ordem_total integer, com_exito boolean)
language sql stable set search_path = '' as $$
  with x as (
    select o.id, o.vencimento, o.tipo,
           o.cancelada_em is null and o.tipo = 'parte' and not (o.pago = 0 and o.saldo = 0) as conta
      from public.financeiro_parcelas o
     where o.client_id = p_client_id and o.cobranca_id = p_cobranca_id),
  n as (
    select x.id, x.tipo, x.conta,
           (count(*) filter (where x.conta) over (order by x.vencimento, x.id))::integer as ordem
      from x)
  select coalesce(array_agg(n.ordem order by n.ordem) filter (where n.conta), '{}'),
         (select (count(*) filter (where x.conta))::integer from x),
         coalesce(bool_or(n.tipo = 'exito'), false)
    from n
   where n.id in (select g.parcela_id from public.financeiro_pagamentos g
                   where g.client_id = p_client_id and g.cobranca_id = p_cobranca_id
                     and g.recebimento_id = p_recebimento_id)
$$;

-- The lancamentos of one contact, newest first, with their services and installments (customer sheet
-- and contact card). With p_id, that one only, whatever the contact (a deleted one has no phone).
-- atendimentos: the appointments of the service, soonest first, 50 at most: the charge's own one
-- (proprio) and, while the charge is not canceled, the ones included in it. Held ones never appear.
create function public.financeiro_cobrancas_do_contato(
  p_client_id uuid, p_phone text default null, p_cursor_id bigint default null,
  p_limite integer default 10, p_id bigint default null)
returns table (
  id bigint, phone text, contato_nome text, descricao text, referencia text, created_at timestamptz,
  valor_bruto bigint, desconto bigint, desconto_motivo text, exito_percentual numeric,
  exito_situacao text, cancelada_em timestamptz, motivo_cancelamento text, anonimizada_em timestamptz,
  total bigint, pago bigint, saldo bigint, atrasado bigint, itens jsonb, parcelas jsonb, substituida_por bigint,
  atendimentos jsonb)
language plpgsql stable set search_path = '' set plan_cache_mode = 'force_custom_plan' as $$
#variable_conflict use_column
declare
  v_hoje date := public.financeiro_hoje();
  v_lim integer := greatest(1, least(coalesce(p_limite, 10), 50));
  v_ids bigint[];
  v_fone text;
begin
  if p_id is not null then
    v_ids := array[p_id];
  else
    -- An appointment may carry the other ninth digit spelling of its contact ("Já incluso" asks with
    -- the appointment's number): a number that is no contact reads the one contact it spells.
    if not exists (select 1 from public.dados_cliente d where d.client_id = p_client_id and d.telefone = p_phone) then
      select min(d.telefone) into v_fone from public.dados_cliente d
       where d.client_id = p_client_id and d.telefone = any (public.financeiro_grafias(p_phone))
      having count(*) = 1;
    end if;
    v_fone := coalesce(v_fone, p_phone);
    select array_agg(x.id) into v_ids from (
      select c.id from public.financeiro_cobrancas c
       where c.client_id = p_client_id and c.phone = v_fone
         and (p_cursor_id is null or c.id < p_cursor_id)
       order by c.id desc limit v_lim) x;
  end if;
  return query
    select c.id, c.phone, c.contato_nome, c.descricao, c.referencia, c.created_at, c.valor_bruto,
           c.desconto, c.desconto_motivo, c.exito_percentual, c.exito_situacao, c.cancelada_em,
           c.motivo_cancelamento, c.anonimizada_em, t.total, t.pago, t.saldo, t.atrasado,
           (select coalesce(jsonb_agg(jsonb_build_object('nome', i.nome, 'valor', i.valor) order by i.ordem), '[]'::jsonb)
              from public.financeiro_itens i where i.client_id = p_client_id and i.cobranca_id = c.id),
           t.parcelas, c.substituida_por,
           (select coalesce(jsonb_agg(jsonb_build_object('id', y.id, 'servico', y.servico_nome, 'inicio', y.inicio,
                     'fim', y.fim, 'status', y.status, 'proprio', y.proprio) order by y.inicio, y.id), '[]'::jsonb)
              from (select a.id, a.servico_nome, a.inicio, a.fim, a.status, a.id is not distinct from c.agendamento_id as proprio
                      from public.agendamentos a
                     where a.client_id = p_client_id and a.status <> 'segurado'
                       and a.id in (select c.agendamento_id
                                    union all
                                    select h.agendamento_id from public.financeiro_horarios h
                                     where h.client_id = p_client_id and h.cobranca_id = c.id and h.situacao = 'incluso'
                                       and c.cancelada_em is null)
                     order by a.inicio, a.id limit 50) y)
      from public.financeiro_cobrancas c
      cross join lateral (
        select coalesce(sum(p.valor - p.desconto - p.renegociado) filter (where p.cancelada_em is null), 0)::bigint as total,
               coalesce(sum(p.pago), 0)::bigint as pago,
               coalesce(sum(p.saldo), 0)::bigint as saldo,
               coalesce(sum(p.saldo) filter (where p.vencimento < v_hoje), 0)::bigint as atrasado,
               coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'numero', p.numero, 'tipo', p.tipo,
                 'vencimento', p.vencimento, 'valor', p.valor, 'desconto', p.desconto,
                 'renegociado', p.renegociado, 'pago', p.pago, 'saldo', p.saldo,
                 'canceladaEm', p.cancelada_em) order by p.vencimento, p.id), '[]'::jsonb) as parcelas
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
  forma text, forma_id bigint, forma_nome text, vezes smallint, observacao text, comprovante_pagamento_id bigint,
  tem_comprovante boolean, estornado_em timestamptz, motivo_estorno text,
  ordens integer[], ordem_total integer, com_exito boolean)
language plpgsql stable set search_path = '' set plan_cache_mode = 'force_custom_plan' as $$
#variable_conflict use_column
declare
  v_cobrancas bigint[];
  v_ids bigint[];
begin
  -- Two plain branches, so each one is found by its index.
  if p_cobranca_id is null then
    select array_agg(c.id) into v_cobrancas from public.financeiro_cobrancas c
     where c.client_id = p_client_id and c.phone = p_phone;
  else
    v_cobrancas := array[p_cobranca_id];
  end if;
  select array_agg(x.id) into v_ids from (
    select g.id from public.financeiro_pagamentos g
     where g.client_id = p_client_id and g.cobranca_id = any (v_cobrancas)
       and (p_cursor_id is null or (g.pago_em, g.id) < (p_cursor_data, p_cursor_id))
       and not exists (select 1 from public.financeiro_pagamentos a where a.client_id = g.client_id
             and a.recebimento_id = g.recebimento_id and a.cobranca_id = g.cobranca_id and a.id < g.id)
     order by g.pago_em desc, g.id desc
     limit greatest(1, least(coalesce(p_limite, 10), 50))) x;
  return query
    select g.id, g.cobranca_id, c.descricao, g.recebimento_id, t.valor, g.pago_em, g.forma, g.forma_id,
           g.forma_nome, g.vezes, g.observacao, coalesce(t.com_arquivo, g.id), t.com_arquivo is not null, g.estornado_em,
           g.motivo_estorno, pt.ordens, pt.ordem_total, pt.com_exito
      from unnest(v_ids) with ordinality as u(id, n)
      join public.financeiro_pagamentos g on g.client_id = p_client_id and g.id = u.id
      join public.financeiro_cobrancas c on c.client_id = p_client_id and c.id = g.cobranca_id
      cross join lateral (
        select sum(o.valor)::bigint as valor,
               min(o.id) filter (where o.comprovante_path is not null) as com_arquivo
          from public.financeiro_pagamentos o
         where o.client_id = p_client_id and o.recebimento_id = g.recebimento_id and o.cobranca_id = g.cobranca_id) t
      cross join lateral public.financeiro_partes_do_recebimento(p_client_id, g.cobranca_id, g.recebimento_id) pt
     order by u.n;
end $$;

-- "Recebidos": every valid receipt from p_de to p_ate, newest first, one line each, so the list
-- adds up to "Entrou" (financeiro_resumo) except the notices number (p_fora, S12). Walks
-- financeiro_pagamentos_do_mes inside the period and filters there: the search (contact name,
-- reference, services) never reads another period. Any member. The WHERE is repeated by
-- financeiro_total: change both.
create function public.financeiro_recebidos_pagina(
  p_client_id uuid, p_de date, p_ate date, p_busca text default null, p_fora text[] default '{}',
  p_pular integer default 0, p_limite integer default 10)
returns table (
  id bigint, cobranca_id bigint, descricao text, recebimento_id uuid, valor bigint, pago_em date,
  forma text, forma_id bigint, forma_nome text, vezes smallint, observacao text, comprovante_pagamento_id bigint,
  tem_comprovante boolean, phone text, contato_nome text, referencia text,
  ordens integer[], ordem_total integer, com_exito boolean)
language plpgsql stable set search_path = '' set plan_cache_mode = 'force_custom_plan' as $$
#variable_conflict use_column
declare
  v_q text := nullif(public.sem_acento(btrim(coalesce(p_busca, ''))), '');
  v_fora text[] := coalesce(p_fora, '{}');
  v_ids bigint[];
begin
  select array_agg(x.id order by x.pago_em desc, x.id desc) into v_ids from (
    select g.id, g.pago_em from public.financeiro_pagamentos g
      join public.financeiro_cobrancas c on c.client_id = g.client_id and c.id = g.cobranca_id
     where g.client_id = p_client_id and g.estornado_em is null and g.pago_em >= p_de and g.pago_em <= p_ate
       and not exists (select 1 from public.financeiro_pagamentos a where a.client_id = g.client_id
             and a.recebimento_id = g.recebimento_id and a.cobranca_id = g.cobranca_id and a.id < g.id)
       and (c.phone is null or not (split_part(c.phone, '@', 1) = any (v_fora)))
       and (v_q is null
            or public.sem_acento(concat_ws(' ', c.contato_nome, c.referencia, c.descricao)) like '%' || v_q || '%')
     order by g.pago_em desc, g.id desc
     limit greatest(1, least(coalesce(p_limite, 10), 50)) offset greatest(0, least(coalesce(p_pular, 0), 10000))) x;
  return query
    select g.id, g.cobranca_id, c.descricao, g.recebimento_id, t.valor, g.pago_em, g.forma, g.forma_id,
           g.forma_nome, g.vezes, g.observacao, coalesce(t.com_arquivo, g.id), t.com_arquivo is not null, c.phone,
           c.contato_nome, c.referencia, pt.ordens, pt.ordem_total, pt.com_exito
      from unnest(v_ids) with ordinality as u(id, n)
      join public.financeiro_pagamentos g on g.client_id = p_client_id and g.id = u.id
      join public.financeiro_cobrancas c on c.client_id = p_client_id and c.id = g.cobranca_id
      cross join lateral (
        select sum(o.valor)::bigint as valor,
               min(o.id) filter (where o.comprovante_path is not null) as com_arquivo
          from public.financeiro_pagamentos o
         where o.client_id = p_client_id and o.recebimento_id = g.recebimento_id and o.cobranca_id = g.cobranca_id) t
      cross join lateral public.financeiro_partes_do_recebimento(p_client_id, g.cobranca_id, g.recebimento_id) pt
     order by u.n;
end $$;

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

-- The "Financeiro" block of the contact card: every charge of the contact with a balance, late first
-- then by due date (its oldest open installment), so the rows add up to the lead whatever their number.
-- parcela* is that installment, numbered like financeiro_parcelas_pagina (lib/financeiro.ts
-- `ordemNaCobranca`). ultima: the newest charge, null when the contact has none.
create function public.financeiro_contato_aberto(p_client_id uuid, p_phone text)
returns jsonb language sql stable set search_path = '' as $$
  with cobranca as (
    select c.id, c.descricao from public.financeiro_cobrancas c
     where c.client_id = p_client_id and c.phone = p_phone),
  parcela as (
    select p.id, p.cobranca_id, p.tipo, p.vencimento, p.saldo,
           p.tipo = 'parte' and p.cancelada_em is null and not (p.pago = 0 and p.saldo = 0) as conta
      from public.financeiro_parcelas p
      join cobranca c on c.id = p.cobranca_id
     where p.client_id = p_client_id),
  numerada as (
    select x.*,
           count(*) filter (where x.conta) over (partition by x.cobranca_id order by x.vencimento, x.id) as ordem,
           count(*) filter (where x.conta) over (partition by x.cobranca_id) as ordem_total,
           sum(x.saldo) over (partition by x.cobranca_id) as falta,
           coalesce(sum(x.saldo) filter (where x.vencimento < public.financeiro_hoje())
             over (partition by x.cobranca_id), 0) as atrasado,
           count(*) filter (where x.saldo > 0 and x.vencimento < public.financeiro_hoje())
             over (partition by x.cobranca_id) as atrasadas
      from parcela x),
  primeira as (
    select distinct on (n.cobranca_id) n.* from numerada n
     where n.saldo > 0
     order by n.cobranca_id, n.vencimento, n.id)
  select jsonb_build_object(
    'ultima', (select max(c.id) from cobranca c),
    'linhas', coalesce((
      select jsonb_agg(jsonb_build_object(
          'cobrancaId', x.cobranca_id, 'descricao', c.descricao, 'saldo', x.falta, 'atrasado', x.atrasado,
          'atrasadas', x.atrasadas, 'tipo', x.tipo, 'ordem', case when x.conta then x.ordem else 0 end,
          'ordemTotal', x.ordem_total, 'vencimento', x.vencimento, 'parcela', x.saldo)
        order by x.vencimento, x.cobranca_id)
        from primeira x join cobranca c on c.id = x.cobranca_id), '[]'::jsonb))
$$;

-- The column "Em aberto" of one page of Contatos: only the phones that have a live charge, 50 at most. A
-- courtesy has no installment and comes back with zeros.
create function public.financeiro_abertos(p_client_id uuid, p_phones text[])
returns table (phone text, saldo bigint, atrasado bigint, pago bigint)
language sql stable set search_path = '' as $$
  select c.phone, coalesce(sum(p.saldo), 0)::bigint,
         coalesce(sum(p.saldo) filter (where p.vencimento < public.financeiro_hoje()), 0)::bigint,
         coalesce(sum(p.pago), 0)::bigint
    from public.financeiro_cobrancas c
    left join public.financeiro_parcelas p on p.client_id = c.client_id and p.cobranca_id = c.id and p.cancelada_em is null
   where c.client_id = p_client_id and c.cancelada_em is null and c.phone = any (p_phones[1:50])
   group by c.phone
$$;

-- Who owes something (p_atrasados: something late), for the filters of Contatos (clientes_pagina,
-- clientes_total and clientes_contagens, 20261230120000_listas_em_paginas.sql).
create function public.financeiro_devedores(p_client_id uuid, p_atrasados boolean)
returns text[] language sql stable set search_path = '' as $$
  select coalesce(array_agg(distinct c.phone), '{}')
    from public.financeiro_parcelas p
    join public.financeiro_cobrancas c on c.client_id = p.client_id and c.id = p.cobranca_id
   where p.client_id = p_client_id and p.saldo > 0 and p.cancelada_em is null and c.phone is not null
     and (not p_atrasados or p.vencimento < public.financeiro_hoje())
$$;

-- The search of "Nova cobranca": the active services, in or out of the agenda.
create function public.financeiro_servicos_busca(
  p_client_id uuid, p_busca text default null, p_limite integer default 10)
returns table (nome text, preco bigint)
language plpgsql stable set search_path = '' set plan_cache_mode = 'force_custom_plan' as $$
#variable_conflict use_column
declare
  v_q text := public.sem_acento(btrim(coalesce(p_busca, '')));
begin
  return query
    select s.nome, s.preco from public.agenda_servicos s
     where s.client_id = p_client_id and s.ativo and public.sem_acento(s.nome) like '%' || v_q || '%'
     order by public.sem_acento(s.nome)
     limit greatest(1, least(coalesce(p_limite, 10), 50));
end $$;

-- The services themselves, by name. The WHERE is repeated by financeiro_total: change both.
create function public.financeiro_servicos_pagina(
  p_client_id uuid, p_busca text default null, p_pular integer default 0, p_limite integer default 10)
returns table (id bigint, nome text, preco bigint, na_agenda boolean, duracao_min integer,
  descricao text, inclui text, combinar_antes text)
language plpgsql stable set search_path = '' set plan_cache_mode = 'force_custom_plan' as $$
#variable_conflict use_column
declare
  v_q text := public.sem_acento(btrim(coalesce(p_busca, '')));
begin
  return query
    select s.id, s.nome, s.preco, s.na_agenda, s.duracao_min, s.descricao, s.inclui, s.combinar_antes from public.agenda_servicos s
     where s.client_id = p_client_id and s.ativo and public.sem_acento(s.nome) like '%' || v_q || '%'
     order by public.sem_acento(s.nome), s.id
     limit greatest(1, least(coalesce(p_limite, 10), 50)) offset greatest(0, least(coalesce(p_pular, 0), 10000));
end $$;

-- The payment methods of the company, for the charge forms and the settings: the ready ones that are
-- on, the installment limit and every custom one (a short list, the form shows only the active ones).
create function public.financeiro_formas_da_empresa(p_client_id uuid)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'formas', to_jsonb(coalesce((select k.formas from public.financeiro_config k where k.client_id = p_client_id),
      array['pix', 'cartao_credito', 'cartao_debito', 'dinheiro'])),
    'vezesMaximo', coalesce((select k.vezes_maximo from public.financeiro_config k where k.client_id = p_client_id), 24),
    'personalizadas', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'nome', x.nome, 'ativa', x.ativa)
        order by public.sem_acento(x.nome), x.id)
        from public.financeiro_formas x where x.client_id = p_client_id), '[]'::jsonb))
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'financeiro_parcelas_pagina(uuid, text, text, text[], integer, integer, date, date)',
    'financeiro_recebidos_pagina(uuid, date, date, text, text[], integer, integer)',
    'financeiro_partes_do_recebimento(uuid, bigint, uuid)',
    'financeiro_cobrancas_do_contato(uuid, text, bigint, integer, bigint)',
    'financeiro_pagamentos_do_contato(uuid, text, date, bigint, integer, bigint)',
    'financeiro_contato_resumo(uuid, text)',
    'financeiro_contato_aberto(uuid, text)',
    'financeiro_abertos(uuid, text[])',
    'financeiro_devedores(uuid, boolean)',
    'financeiro_servicos_busca(uuid, text, integer)',
    'financeiro_servicos_pagina(uuid, text, integer, integer)',
    'financeiro_formas_da_empresa(uuid)']
  loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated, service_role', f);
  end loop;
end $$;
