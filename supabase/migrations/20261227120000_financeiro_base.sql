-- Financeiro (docs/plano-financeiro.md): the tenant's own receivables. Tables, isolation, grants and
-- the shared helpers. Money is integer cents; due and payment dates are civil dates in Sao Paulo.
-- Not to be confused with the Atenda subscription (billing_events, lib/asaas.ts).
-- The link to the agenda (financeiro_horarios, the appointment key and its indexes) is in
-- 20261227120300_financeiro_agenda.sql. Apply every *_financeiro_* migration together.
-- NOT applied in production.
-- Rollback (after rolling back the later financeiro migrations):
--   drop table public.financeiro_eventos, public.financeiro_pagamentos, public.financeiro_parcelas,
--     public.financeiro_itens, public.financeiro_cobrancas, public.financeiro_servicos;
--   drop function public.financeiro_dia_sp(timestamptz), public.financeiro_hoje(),
--     public.financeiro_busca(text, text), public.financeiro_travar_contato(uuid, text);
--   drop trigger financeiro_nome_do_contato on public.dados_cliente;
--   drop function public.financeiro_atualizar_nome(), public.financeiro_nome_do_contato(text, text);

create extension if not exists pg_trgm with schema extensions;

create function public.financeiro_dia_sp(p_instante timestamptz)
returns date language sql stable set search_path = '' as
  $$ select (p_instante at time zone 'America/Sao_Paulo')::date $$;

create function public.financeiro_hoje()
returns date language sql stable set search_path = '' as
  $$ select public.financeiro_dia_sp(now()) $$;

-- The search text copied to each installment (name and reference).
create function public.financeiro_busca(p_nome text, p_referencia text)
returns text language sql immutable set search_path = '' as
  $$ select nullif(btrim(concat_ws(' ', p_nome, p_referencia)), '') $$;

-- One queue per company and contact: creating a charge and deleting the contact never cross
-- (apagar_contato_e_financeiro). Always the FIRST lock of a transaction, before any row. Its own key
-- space (two keys), apart from the agent core's per contact locks.
create function public.financeiro_travar_contato(p_client_id uuid, p_phone text)
returns void language sql set search_path = '' as
  $$ select pg_advisory_xact_lock(hashtext('financeiro_contato'), hashtext(p_client_id::text || p_phone)) $$;

-- lib/inbox.ts `nomeDoContato`: display_name before the WhatsApp name; blank and "Voce" are no name.
create function public.financeiro_nome_do_contato(p_display_name text, p_nomewpp text)
returns text language sql immutable set search_path = '' as $$
  select coalesce(
    (select n from (select regexp_replace(p_display_name, '^\s+|\s+$', '', 'g') as n) x
      where n <> '' and lower(n) not in (U&'voc\00EA', 'voce')),
    (select n from (select regexp_replace(p_nomewpp, '^\s+|\s+$', '', 'g') as n) x
      where n <> '' and lower(n) not in (U&'voc\00EA', 'voce')))
$$;

-- One lancamento: the services done for one contact. The sum of its items is valor_bruto; desconto
-- is on the whole of it. descricao is built from the item names.
create table public.financeiro_cobrancas (
  id bigint generated always as identity primary key,
  client_id uuid not null references public.clients(id) on delete cascade,
  -- Null only after the contact was deleted (anonimizada_em set).
  phone text,
  contato_nome text,
  descricao text not null check (char_length(descricao) between 1 and 200),
  referencia text check (referencia is null or char_length(referencia) <= 80),
  agendamento_id bigint,
  valor_bruto bigint not null default 0 check (valor_bruto >= 0 and valor_bruto <= 100000000000),
  desconto bigint not null default 0 check (desconto >= 0),
  desconto_motivo text check (desconto_motivo is null or char_length(desconto_motivo) <= 200),
  exito_percentual numeric(5,2) check (exito_percentual > 0 and exito_percentual <= 100),
  exito_base bigint check (exito_base > 0 and exito_base <= 100000000000),
  exito_situacao text check (exito_situacao in ('a_definir', 'definido', 'sem_exito')),
  chave uuid not null,
  criado_por uuid,
  created_at timestamptz not null default now(),
  cancelada_em timestamptz,
  cancelada_por uuid,
  motivo_cancelamento text check (motivo_cancelamento is null or char_length(motivo_cancelamento) <= 200),
  -- Set on a canceled charge replaced by "Corrigir".
  substituida_por bigint,
  anonimizada_em timestamptz,
  constraint financeiro_cobrancas_dono unique (client_id, id),
  constraint financeiro_cobrancas_chave unique (client_id, chave),
  constraint financeiro_cobrancas_contato check (phone is not null or anonimizada_em is not null),
  constraint financeiro_cobrancas_substituta foreign key (client_id, substituida_por)
    references public.financeiro_cobrancas (client_id, id) on delete set null (substituida_por)
);
create index financeiro_cobrancas_do_contato on public.financeiro_cobrancas (client_id, phone, id desc);

create table public.financeiro_itens (
  id bigint generated always as identity primary key,
  client_id uuid not null references public.clients(id) on delete cascade,
  cobranca_id bigint not null,
  nome text not null check (char_length(nome) between 1 and 120),
  valor bigint not null check (valor >= 0 and valor <= 100000000000),
  ordem smallint not null check (ordem between 1 and 20),
  created_at timestamptz not null default now(),
  constraint financeiro_itens_dono unique (client_id, id),
  constraint financeiro_itens_ordem unique (cobranca_id, ordem),
  constraint financeiro_itens_cobranca foreign key (client_id, cobranca_id)
    references public.financeiro_cobrancas (client_id, id) on delete cascade
);
create index financeiro_itens_da_cobranca on public.financeiro_itens (client_id, cobranca_id, ordem);

-- The saved list of services, the one price list (not personal data, it stays when a contact goes).
create table public.financeiro_servicos (
  id bigint generated always as identity primary key,
  client_id uuid not null references public.clients(id) on delete cascade,
  nome text not null check (char_length(nome) between 1 and 120),
  preco bigint check (preco >= 0 and preco <= 100000000000),
  ativo boolean not null default true,
  created_at timestamptz not null default now(),
  constraint financeiro_servicos_dono unique (client_id, id)
);
create unique index financeiro_servicos_nome on public.financeiro_servicos (client_id, public.sem_acento(nome))
  where ativo;
create index financeiro_servicos_busca on public.financeiro_servicos
  using gin (public.sem_acento(nome) extensions.gin_trgm_ops);

create table public.financeiro_parcelas (
  id bigint generated always as identity primary key,
  client_id uuid not null references public.clients(id) on delete cascade,
  cobranca_id bigint not null,
  numero integer not null check (numero > 0),
  tipo text not null check (tipo in ('parte', 'exito')),
  vencimento date not null,
  valor bigint not null check (valor > 0 and valor <= 100000000000),
  desconto bigint not null default 0 check (desconto >= 0),
  renegociado bigint not null default 0 check (renegociado >= 0),
  pago bigint not null default 0 check (pago >= 0),
  saldo bigint generated always as
    (case when cancelada_em is not null then 0::bigint else valor - desconto - renegociado - pago end) stored not null,
  busca text,
  cancelada_em timestamptz,
  created_at timestamptz not null default now(),
  constraint financeiro_parcelas_dono unique (client_id, id),
  constraint financeiro_parcelas_da_cobranca unique (client_id, cobranca_id, id),
  constraint financeiro_parcelas_numero unique (cobranca_id, numero),
  constraint financeiro_parcelas_limite check (desconto + renegociado + pago <= valor),
  constraint financeiro_parcelas_cobranca foreign key (client_id, cobranca_id)
    references public.financeiro_cobrancas (client_id, id) on delete cascade
);
create index financeiro_parcelas_abertas on public.financeiro_parcelas (client_id, vencimento, id)
  where saldo > 0 and cancelada_em is null;
create index financeiro_parcelas_busca on public.financeiro_parcelas
  using gin (public.sem_acento(busca) extensions.gin_trgm_ops);

create table public.financeiro_pagamentos (
  id bigint generated always as identity primary key,
  client_id uuid not null references public.clients(id) on delete cascade,
  cobranca_id bigint not null,
  parcela_id bigint not null,
  recebimento_id uuid not null,
  valor bigint not null check (valor > 0 and valor <= 100000000000),
  pago_em date not null,
  forma text not null check (forma in
    ('pix', 'dinheiro', 'cartao_credito', 'cartao_debito', 'transferencia', 'boleto', 'outro')),
  -- A card paid in installments is ONE payment; null is 1x.
  vezes smallint check (vezes between 2 and 24),
  observacao text check (observacao is null or char_length(observacao) <= 200),
  comprovante_path text,
  registrado_por uuid,
  created_at timestamptz not null default now(),
  estornado_em timestamptz,
  estornado_por uuid,
  motivo_estorno text check (motivo_estorno is null or char_length(motivo_estorno) <= 200),
  constraint financeiro_pagamentos_dono unique (client_id, id),
  constraint financeiro_pagamentos_vezes check (vezes is null or forma = 'cartao_credito'),
  constraint financeiro_pagamentos_recebimento unique (client_id, recebimento_id, parcela_id),
  constraint financeiro_pagamentos_parcela foreign key (client_id, cobranca_id, parcela_id)
    references public.financeiro_parcelas (client_id, cobranca_id, id) on delete cascade
);
create index financeiro_pagamentos_da_cobranca on public.financeiro_pagamentos (client_id, cobranca_id, id);
create index financeiro_pagamentos_do_mes on public.financeiro_pagamentos (client_id, pago_em desc, id desc)
  where estornado_em is null;

-- One row per write, same transaction. detalhe: ids, cents, dates, kinds and method only, so the
-- contact anonymization never needs to rewrite it.
create table public.financeiro_eventos (
  id bigint generated always as identity primary key,
  client_id uuid not null references public.clients(id) on delete cascade,
  entidade text not null check (entidade in ('cobranca', 'horario', 'despesa', 'servico')),
  entidade_id bigint not null,
  acao text not null,
  chave uuid,
  detalhe jsonb not null default '{}'::jsonb,
  por uuid,
  por_nome text,
  created_at timestamptz not null default now(),
  constraint financeiro_eventos_dono unique (client_id, id)
);
create unique index financeiro_eventos_chave on public.financeiro_eventos (client_id, chave) where chave is not null;
create index financeiro_eventos_da_entidade on public.financeiro_eventos (client_id, entidade, entidade_id, id desc);

-- The contact name of a charge (and the search text of its installments) follows the contact; the
-- last known one stays when the contact has no name. Security definer: the browser renames the contact
-- and has no write grant here. Two statements, so the second sees installments committed meanwhile.
create function public.financeiro_atualizar_nome()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_nome text := public.financeiro_nome_do_contato(new.display_name, new.nomewpp);
  v_ids bigint[];
begin
  if v_nome is null then return null; end if;
  with mudou as (
    update public.financeiro_cobrancas c set contato_nome = v_nome
     where c.client_id = new.client_id and c.phone = new.telefone and c.contato_nome is distinct from v_nome
     returning c.id)
  select array_agg(id) into v_ids from mudou;
  if v_ids is not null then
    update public.financeiro_parcelas p set busca = public.financeiro_busca(v_nome, c.referencia)
      from public.financeiro_cobrancas c
     where p.client_id = new.client_id and p.cobranca_id = any (v_ids)
       and c.client_id = p.client_id and c.id = p.cobranca_id;
  end if;
  return null;
end $$;
create trigger financeiro_nome_do_contato after insert or update of display_name, nomewpp on public.dados_cliente
  for each row execute function public.financeiro_atualizar_nome();

alter table public.financeiro_cobrancas enable row level security;
alter table public.financeiro_itens enable row level security;
alter table public.financeiro_servicos enable row level security;
alter table public.financeiro_parcelas enable row level security;
alter table public.financeiro_pagamentos enable row level security;
alter table public.financeiro_eventos enable row level security;

create policy financeiro_cobrancas_do_tenant on public.financeiro_cobrancas for select to authenticated
  using (client_id in (select uc.client_id from public.user_clients uc where uc.user_id = (select auth.uid())));
create policy financeiro_itens_do_tenant on public.financeiro_itens for select to authenticated
  using (client_id in (select uc.client_id from public.user_clients uc where uc.user_id = (select auth.uid())));
create policy financeiro_servicos_do_tenant on public.financeiro_servicos for select to authenticated
  using (client_id in (select uc.client_id from public.user_clients uc where uc.user_id = (select auth.uid())));
create policy financeiro_parcelas_do_tenant on public.financeiro_parcelas for select to authenticated
  using (client_id in (select uc.client_id from public.user_clients uc where uc.user_id = (select auth.uid())));
create policy financeiro_pagamentos_do_tenant on public.financeiro_pagamentos for select to authenticated
  using (client_id in (select uc.client_id from public.user_clients uc where uc.user_id = (select auth.uid())));
create policy financeiro_eventos_do_dono on public.financeiro_eventos for select to authenticated
  using (client_id in (select uc.client_id from public.user_clients uc
                        where uc.user_id = (select auth.uid()) and uc.role = 'dono'));

revoke all on public.financeiro_cobrancas, public.financeiro_itens, public.financeiro_servicos, public.financeiro_parcelas, public.financeiro_pagamentos,
  public.financeiro_eventos from anon, authenticated;
grant select on public.financeiro_cobrancas, public.financeiro_itens, public.financeiro_servicos, public.financeiro_parcelas, public.financeiro_pagamentos,
  public.financeiro_eventos to authenticated;
grant all on public.financeiro_cobrancas, public.financeiro_itens, public.financeiro_servicos, public.financeiro_parcelas, public.financeiro_pagamentos,
  public.financeiro_eventos to service_role;

revoke execute on function public.financeiro_dia_sp(timestamptz), public.financeiro_hoje(),
  public.financeiro_busca(text, text) from public, anon;
grant execute on function public.financeiro_dia_sp(timestamptz), public.financeiro_hoje(),
  public.financeiro_busca(text, text) to authenticated, service_role;
revoke execute on function public.financeiro_atualizar_nome() from public, anon, authenticated;
revoke execute on function public.financeiro_travar_contato(uuid, text),
  public.financeiro_nome_do_contato(text, text) from public, anon, authenticated;
grant execute on function public.financeiro_travar_contato(uuid, text),
  public.financeiro_nome_do_contato(text, text) to service_role;
