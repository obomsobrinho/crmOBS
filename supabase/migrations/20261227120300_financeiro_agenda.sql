-- Financeiro and the agenda (docs/plano-financeiro.md, O1 and P1; docs/plano-financeiro-servico-unico.md,
-- sections 3 and 5): the unique key that lets a charge point at an appointment of the SAME company,
-- "Faltou" and "Ja incluso", the "Previstos" and "A confirmar" (financeiro_falta_lancar) reads with
-- the CURRENT price of the service, and the timeline of one contact. NOT applied in production.
-- Rollback:
--   drop function public.financeiro_falta_lancar(uuid, text[], integer, integer, text),
--     public.financeiro_falta_lancar_total(uuid, text[], text, integer),
--     public.financeiro_previstos(uuid, text[], integer, integer, text),
--     public.financeiro_previstos_total(uuid, text[], text),
--     public.financeiro_linha_do_tempo(uuid, text, timestamptz, text, bigint, integer),
--     public.financeiro_preco_do_horario(uuid, bigint, text);
--   drop trigger financeiro_horario_cobrado on public.agendamentos;
--   drop function public.financeiro_proteger_horario();
--   drop trigger financeiro_horario_remarcado on public.agendamentos;
--   drop function public.financeiro_levar_incluso();
--   drop table public.financeiro_horarios;
--   drop index public.financeiro_cobrancas_horario_vivo, public.agendamentos_do_contato_todos;
--   alter table public.financeiro_cobrancas drop constraint financeiro_cobrancas_horario;
--   alter table public.agendamentos drop constraint agendamentos_do_dono;

alter table public.agendamentos add constraint agendamentos_do_dono unique (client_id, id);
-- The timeline reads one contact's appointments of every status (agendamentos_do_contato is partial).
create index agendamentos_do_contato_todos on public.agendamentos (client_id, phone, inicio desc, id desc);

-- Only agendamento_id is cleared when the appointment goes away, never client_id.
alter table public.financeiro_cobrancas add constraint financeiro_cobrancas_horario
  foreign key (client_id, agendamento_id) references public.agendamentos (client_id, id)
  on delete set null (agendamento_id);
create unique index financeiro_cobrancas_horario_vivo on public.financeiro_cobrancas (agendamento_id)
  where cancelada_em is null and agendamento_id is not null;

-- A charged appointment is not canceled nor moved (it would be charged twice). The team route
-- answers 409; the AI only touches future slots, which are never charged. Deleting is not refused.
-- Moving a missed one ('faltou') drops the answer: it was about the old time, and without this the
-- appointment would never return to "A confirmar". 'incluso' survives a move: it is about the
-- service, not the time.
create function public.financeiro_proteger_horario()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.financeiro_cobrancas c
              where c.agendamento_id = old.id and c.cancelada_em is null) then
    raise exception 'horario_ja_lancado';
  end if;
  if old.inicio is distinct from new.inicio or old.fim is distinct from new.fim then
    delete from public.financeiro_horarios h
     where h.client_id = old.client_id and h.agendamento_id = old.id and h.situacao = 'faltou';
  end if;
  return new;
end $$;
revoke execute on function public.financeiro_proteger_horario() from public, anon, authenticated;
create trigger financeiro_horario_cobrado before update of status, inicio, fim on public.agendamentos
  for each row when (old.status is distinct from new.status or old.inicio is distinct from new.inicio
    or old.fim is distinct from new.fim)
  execute function public.financeiro_proteger_horario();

-- The answer of an appointment that has no charge of its own: missed (past only), or included in a
-- charge, past or future (which answers it only while that charge is not canceled).
create table public.financeiro_horarios (
  id bigint generated always as identity primary key,
  client_id uuid not null references public.clients(id) on delete cascade,
  agendamento_id bigint not null,
  situacao text not null check (situacao in ('faltou', 'incluso')),
  cobranca_id bigint,
  por uuid,
  created_at timestamptz not null default now(),
  constraint financeiro_horarios_dono unique (client_id, id),
  constraint financeiro_horarios_um unique (agendamento_id),
  constraint financeiro_horarios_incluso check ((situacao = 'incluso') = (cobranca_id is not null)),
  constraint financeiro_horarios_agendamento foreign key (client_id, agendamento_id)
    references public.agendamentos (client_id, id) on delete cascade,
  constraint financeiro_horarios_cobranca foreign key (client_id, cobranca_id)
    references public.financeiro_cobrancas (client_id, id) on delete cascade
);
create index financeiro_horarios_da_cobranca on public.financeiro_horarios (client_id, cobranca_id)
  where cobranca_id is not null;
alter table public.financeiro_horarios enable row level security;
create policy financeiro_horarios_do_tenant on public.financeiro_horarios for select to authenticated
  using (client_id in (select uc.client_id from public.user_clients uc where uc.user_id = (select auth.uid())));
revoke all on public.financeiro_horarios from anon, authenticated;
grant select on public.financeiro_horarios to authenticated;
grant all on public.financeiro_horarios to service_role;

-- Rescheduling never moves a row: it cancels it and writes a new one with remarcado_de (the agent's
-- nucleo_remarcar and the team's remarcarAgendamento). 'incluso' follows to the new one once it is
-- confirmed, or the same service would be charged twice. A refused move or a hold that expires moves
-- nothing. A target that already has an answer keeps it, so the reschedule never fails on this.
create function public.financeiro_levar_incluso()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.financeiro_horarios h set agendamento_id = new.id
   where h.client_id = new.client_id and h.agendamento_id = new.remarcado_de and h.situacao = 'incluso'
     and not exists (select 1 from public.financeiro_horarios x where x.agendamento_id = new.id);
  return null;
end $$;
revoke execute on function public.financeiro_levar_incluso() from public, anon, authenticated;
create trigger financeiro_horario_remarcado after insert or update of status, remarcado_de on public.agendamentos
  for each row when (new.remarcado_de is not null and new.status = 'confirmado')
  execute function public.financeiro_levar_incluso();

-- The CURRENT price of an appointment's service: by servico_id, without it by the active service of
-- the same name.
create function public.financeiro_preco_do_horario(p_client_id uuid, p_servico_id bigint, p_servico_nome text)
returns bigint language sql stable set search_path = '' as $$
  select case when p_servico_id is not null then
    (select s.preco from public.agenda_servicos s where s.client_id = p_client_id and s.id = p_servico_id)
  else
    (select s.preco from public.agenda_servicos s where s.client_id = p_client_id and s.ativo
        and public.sem_acento(s.nome) = public.sem_acento(p_servico_nome))
  end
$$;

-- "A confirmar": past confirmed appointments with no live charge and no answer. 'segurado' and
-- 'cancelado' never enter. Order (inicio desc, id desc) walks agendamentos_do_tenant backwards.
-- p_busca is the contact's name. The WHERE is repeated by financeiro_falta_lancar_total.
create function public.financeiro_falta_lancar(
  p_client_id uuid, p_fora text[] default '{}', p_pular integer default 0,
  p_limite integer default 10, p_busca text default null)
returns table (
  id bigint, phone text, nome text, display_name text, nomewpp text, servico_id bigint,
  servico_nome text, inicio timestamptz, fim timestamptz, preco bigint)
language plpgsql stable set search_path = '' set plan_cache_mode = 'force_custom_plan' as $$
#variable_conflict use_column
declare
  v_fora text[] := coalesce(p_fora, '{}');
  v_q text := nullif(public.sem_acento(btrim(coalesce(p_busca, ''))), '');
  v_agora timestamptz := now();
begin
  return query
    select a.id, a.phone, a.nome, d.display_name, d.nomewpp, a.servico_id, a.servico_nome,
           a.inicio, a.fim, public.financeiro_preco_do_horario(p_client_id, a.servico_id, a.servico_nome)
      from (select x.* from public.agendamentos x
             where x.client_id = p_client_id and x.status = 'confirmado' and x.fim <= v_agora
               and not (split_part(x.phone, '@', 1) = any (v_fora))
               and (v_q is null or public.sem_acento(coalesce((select public.financeiro_nome_do_contato(k.display_name, k.nomewpp)
                     from public.dados_cliente k where k.client_id = p_client_id and k.telefone = x.phone), x.nome))
                     like '%' || v_q || '%')
               and not exists (select 1 from public.financeiro_cobrancas c
                     where c.agendamento_id = x.id and c.cancelada_em is null)
               and not exists (select 1 from public.financeiro_horarios h where h.agendamento_id = x.id
                     and (h.cobranca_id is null or exists (select 1 from public.financeiro_cobrancas c
                           where c.client_id = h.client_id and c.id = h.cobranca_id and c.cancelada_em is null)))
             order by x.inicio desc, x.id desc
             limit greatest(1, least(coalesce(p_limite, 10), 50)) offset greatest(0, least(coalesce(p_pular, 0), 10000))) a
      left join public.dados_cliente d on d.client_id = p_client_id and d.telefone = a.phone
     order by a.inicio desc, a.id desc;
end $$;

-- Counts up to p_limite (100 is the badge's "99+"); null counts all, for the numbered pages.
create function public.financeiro_falta_lancar_total(
  p_client_id uuid, p_fora text[] default '{}', p_busca text default null, p_limite integer default 100)
returns integer language sql stable set search_path = '' as $$
  select count(*)::integer from (
    select 1 from public.agendamentos a
     where a.client_id = p_client_id and a.status = 'confirmado' and a.fim <= now()
       and not (split_part(a.phone, '@', 1) = any (coalesce(p_fora, '{}')))
       and (nullif(btrim(p_busca), '') is null
            or public.sem_acento(coalesce((select public.financeiro_nome_do_contato(k.display_name, k.nomewpp)
                  from public.dados_cliente k where k.client_id = p_client_id and k.telefone = a.phone), a.nome))
               like '%' || public.sem_acento(btrim(p_busca)) || '%')
       and not exists (select 1 from public.financeiro_cobrancas c
             where c.agendamento_id = a.id and c.cancelada_em is null)
       and not exists (select 1 from public.financeiro_horarios h where h.agendamento_id = a.id
             and (h.cobranca_id is null or exists (select 1 from public.financeiro_cobrancas c
                   where c.client_id = h.client_id and c.id = h.cobranca_id and c.cancelada_em is null)))
     limit p_limite) x
$$;

-- "Previstos": confirmed appointments that have not ended, soonest first. Never summed in "A
-- receber". One included in a live charge is left out: its value is already in that charge. The inicio
-- bound keeps the index walk out of the past (a service lasts up to 480 min). The WHERE is repeated by
-- financeiro_previstos_total: change both.
create function public.financeiro_previstos(
  p_client_id uuid, p_fora text[] default '{}', p_pular integer default 0,
  p_limite integer default 10, p_busca text default null)
returns table (
  id bigint, phone text, nome text, display_name text, nomewpp text, servico_id bigint,
  servico_nome text, inicio timestamptz, fim timestamptz, preco bigint)
language plpgsql stable set search_path = '' set plan_cache_mode = 'force_custom_plan' as $$
#variable_conflict use_column
declare
  v_fora text[] := coalesce(p_fora, '{}');
  v_q text := nullif(public.sem_acento(btrim(coalesce(p_busca, ''))), '');
  v_agora timestamptz := now();
begin
  return query
    select a.id, a.phone, a.nome, d.display_name, d.nomewpp, a.servico_id, a.servico_nome,
           a.inicio, a.fim, public.financeiro_preco_do_horario(p_client_id, a.servico_id, a.servico_nome)
      from (select x.* from public.agendamentos x
             where x.client_id = p_client_id and x.status = 'confirmado' and x.fim > v_agora
               and x.inicio > v_agora - interval '1 day'
               and not exists (select 1 from public.financeiro_horarios h
                     join public.financeiro_cobrancas c on c.client_id = h.client_id and c.id = h.cobranca_id
                    where h.agendamento_id = x.id and h.situacao = 'incluso' and c.cancelada_em is null)
               and not (split_part(x.phone, '@', 1) = any (v_fora))
               and (v_q is null or public.sem_acento(coalesce((select public.financeiro_nome_do_contato(k.display_name, k.nomewpp)
                     from public.dados_cliente k where k.client_id = p_client_id and k.telefone = x.phone), x.nome))
                     like '%' || v_q || '%')
             order by x.inicio, x.id
             limit greatest(1, least(coalesce(p_limite, 10), 50)) offset greatest(0, least(coalesce(p_pular, 0), 10000))) a
      left join public.dados_cliente d on d.client_id = p_client_id and d.telefone = a.phone
     order by a.inicio, a.id;
end $$;

-- The line above "Previstos": how many, the sum of their current prices and how many have none.
create function public.financeiro_previstos_total(
  p_client_id uuid, p_fora text[] default '{}', p_busca text default null)
returns table (quantidade integer, soma bigint, sem_valor integer)
language sql stable set search_path = '' as $$
  select count(*)::integer, coalesce(sum(x.preco), 0)::bigint, (count(*) filter (where x.preco is null))::integer
    from (select public.financeiro_preco_do_horario(p_client_id, a.servico_id, a.servico_nome) as preco
            from public.agendamentos a
           where a.client_id = p_client_id and a.status = 'confirmado' and a.fim > now()
             and a.inicio > now() - interval '1 day'
             and not exists (select 1 from public.financeiro_horarios h
                     join public.financeiro_cobrancas c on c.client_id = h.client_id and c.id = h.cobranca_id
                    where h.agendamento_id = a.id and h.situacao = 'incluso' and c.cancelada_em is null)
             and not (split_part(a.phone, '@', 1) = any (coalesce(p_fora, '{}')))
             and (nullif(btrim(p_busca), '') is null
                  or public.sem_acento(coalesce((select public.financeiro_nome_do_contato(k.display_name, k.nomewpp)
                        from public.dados_cliente k where k.client_id = p_client_id and k.telefone = a.phone), a.nome))
                     like '%' || public.sem_acento(btrim(p_busca)) || '%')) x
$$;

-- The timeline of one contact, newest first, keyset (em, tipo, id). 'horario' rows: every appointment
-- but held ones, at inicio, carrying its live charge when it has one (one row, never two). 'cobranca'
-- rows: every charge that is not on such a row, and every canceled one of an appointment, at its
-- creation; a charge replaced by "Corrigir" does not appear, a canceled one does. em is cut to
-- milliseconds so the cursor survives a JS date.
-- preco is the current price of the appointment's service; resposta is 'faltou' or 'incluso' (only
-- while the including charge is live), with that charge's description in incluso_descricao; total to
-- ultimo_pagamento are null with no charge. The situation word is decided by lib/financeiro.ts.
create function public.financeiro_linha_do_tempo(
  p_client_id uuid, p_phone text, p_cursor_em timestamptz default null, p_cursor_tipo text default null,
  p_cursor_id bigint default null, p_limite integer default 10)
returns table (
  tipo text, id bigint, em timestamptz, agendamento_id bigint, cobranca_id bigint, servico text,
  fim timestamptz, status text, origem text, confirmado_em timestamptz, resposta text,
  incluso_cobranca_id bigint, preco bigint, total bigint, pago bigint, saldo bigint, atrasado bigint,
  ultimo_pagamento date, valor_bruto bigint, desconto bigint, cancelada_em timestamptz,
  exito_percentual numeric, exito_situacao text, incluso_descricao text)
language plpgsql stable set search_path = '' set plan_cache_mode = 'force_custom_plan' as $$
#variable_conflict use_column
declare
  v_hoje date := public.financeiro_hoje();
  v_lim integer := greatest(1, least(coalesce(p_limite, 10), 50));
  v_fones text[] := public.financeiro_fones_do_contato(p_client_id, p_phone);
begin
  return query
  with horarios as (
    select 'horario'::text as tipo, x.id, date_trunc('milliseconds', x.inicio) as em
      from public.agendamentos x
     where x.client_id = p_client_id and x.phone = any (v_fones) and x.status <> 'segurado'
       and (p_cursor_id is null
            or (date_trunc('milliseconds', x.inicio), 'horario'::text, x.id) < (p_cursor_em, p_cursor_tipo, p_cursor_id))
     order by 3 desc, 2 desc limit v_lim),
  soltas as (
    select 'cobranca'::text as tipo, x.id, date_trunc('milliseconds', x.created_at) as em
      from public.financeiro_cobrancas x
     where x.client_id = p_client_id and x.phone = p_phone and x.substituida_por is null
       and (x.agendamento_id is null or x.cancelada_em is not null or not exists (select 1 from public.agendamentos a
             where a.client_id = p_client_id and a.id = x.agendamento_id and a.status <> 'segurado'
               and a.phone = any (v_fones)))
       and (p_cursor_id is null
            or (date_trunc('milliseconds', x.created_at), 'cobranca'::text, x.id) < (p_cursor_em, p_cursor_tipo, p_cursor_id))
     order by 3 desc, 2 desc limit v_lim),
  pagina as (
    select u.tipo, u.id, u.em from (select * from horarios union all select * from soltas) u
     order by u.em desc, u.tipo desc, u.id desc limit v_lim)
  select k.tipo, k.id, k.em, coalesce(a.id, c.agendamento_id), c.id,
         coalesce(a.servico_nome, c.descricao), a.fim, a.status, a.origem, a.confirmado_em,
         h.situacao, h.cobranca_id,
         case when a.id is not null then public.financeiro_preco_do_horario(p_client_id, a.servico_id, a.servico_nome) end,
         t.total, t.pago, t.saldo, t.atrasado, g.ultimo, c.valor_bruto, c.desconto, c.cancelada_em,
         c.exito_percentual, c.exito_situacao,
         (select i.descricao from public.financeiro_cobrancas i where i.client_id = p_client_id and i.id = h.cobranca_id)
    from pagina k
    left join public.agendamentos a on k.tipo = 'horario' and a.client_id = p_client_id and a.id = k.id
    left join lateral (
      select case when k.tipo = 'cobranca' then k.id else
        (select v.id from public.financeiro_cobrancas v
          where v.agendamento_id = k.id and v.client_id = p_client_id and v.cancelada_em is null) end as id) r on true
    left join public.financeiro_cobrancas c on c.client_id = p_client_id and c.id = r.id
    left join public.financeiro_horarios h on h.client_id = p_client_id and h.agendamento_id = a.id
      and (h.cobranca_id is null or exists (select 1 from public.financeiro_cobrancas i
            where i.client_id = h.client_id and i.id = h.cobranca_id and i.cancelada_em is null))
    left join lateral (
      select coalesce(sum(p.valor - p.desconto - p.renegociado) filter (where p.cancelada_em is null), 0)::bigint as total,
             coalesce(sum(p.pago), 0)::bigint as pago,
             coalesce(sum(p.saldo), 0)::bigint as saldo,
             coalesce(sum(p.saldo) filter (where p.vencimento < v_hoje), 0)::bigint as atrasado
        from public.financeiro_parcelas p where p.client_id = p_client_id and p.cobranca_id = c.id) t on c.id is not null
    left join lateral (
      select max(y.pago_em) as ultimo from public.financeiro_pagamentos y
       where y.client_id = p_client_id and y.cobranca_id = c.id and y.estornado_em is null) g on true
   order by k.em desc, k.tipo desc, k.id desc;
end $$;

do $$
declare f text;
begin
  foreach f in array array[
    'financeiro_preco_do_horario(uuid, bigint, text)',
    'financeiro_falta_lancar(uuid, text[], integer, integer, text)',
    'financeiro_falta_lancar_total(uuid, text[], text, integer)',
    'financeiro_previstos(uuid, text[], integer, integer, text)',
    'financeiro_previstos_total(uuid, text[], text)',
    'financeiro_linha_do_tempo(uuid, text, timestamptz, text, bigint, integer)']
  loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated, service_role', f);
  end loop;
end $$;
