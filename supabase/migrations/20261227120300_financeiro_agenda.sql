-- Financeiro and the agenda (docs/plano-financeiro.md, O1 and P1): the unique key that lets a charge
-- point at an appointment of the SAME company, "Faltou"/"Sem cobranca", and the "Falta lancar"
-- queue, with the price of the saved service of the same name. NOT applied in production.
-- Rollback:
--   drop function public.financeiro_falta_lancar(uuid, text[], timestamptz, bigint, integer),
--     public.financeiro_falta_lancar_total(uuid, text[]);
--   drop trigger financeiro_horario_cobrado on public.agendamentos;
--   drop function public.financeiro_proteger_horario();
--   drop table public.financeiro_horarios;
--   drop index public.financeiro_cobrancas_horario_vivo;
--   alter table public.financeiro_cobrancas drop constraint financeiro_cobrancas_horario;
--   alter table public.agendamentos drop constraint agendamentos_do_dono;

alter table public.agendamentos add constraint agendamentos_do_dono unique (client_id, id);

-- Only agendamento_id is cleared when the appointment goes away, never client_id.
alter table public.financeiro_cobrancas add constraint financeiro_cobrancas_horario
  foreign key (client_id, agendamento_id) references public.agendamentos (client_id, id)
  on delete set null (agendamento_id);
create unique index financeiro_cobrancas_horario_vivo on public.financeiro_cobrancas (agendamento_id)
  where cancelada_em is null and agendamento_id is not null;

-- A charged appointment is not canceled nor moved (it would be charged twice). The team route
-- answers 409; the AI only touches future slots, which are never charged. Deleting is not refused.
create function public.financeiro_proteger_horario()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.financeiro_cobrancas c
              where c.agendamento_id = old.id and c.cancelada_em is null) then
    raise exception 'horario_ja_lancado';
  end if;
  return new;
end $$;
revoke execute on function public.financeiro_proteger_horario() from public, anon, authenticated;
create trigger financeiro_horario_cobrado before update of status, inicio, fim on public.agendamentos
  for each row when (old.status is distinct from new.status or old.inicio is distinct from new.inicio
    or old.fim is distinct from new.fim)
  execute function public.financeiro_proteger_horario();

create table public.financeiro_horarios (
  id bigint generated always as identity primary key,
  client_id uuid not null references public.clients(id) on delete cascade,
  agendamento_id bigint not null,
  situacao text not null check (situacao in ('faltou', 'sem_cobranca')),
  por uuid,
  created_at timestamptz not null default now(),
  constraint financeiro_horarios_dono unique (client_id, id),
  constraint financeiro_horarios_um unique (agendamento_id),
  constraint financeiro_horarios_agendamento foreign key (client_id, agendamento_id)
    references public.agendamentos (client_id, id) on delete cascade
);
alter table public.financeiro_horarios enable row level security;
create policy financeiro_horarios_do_tenant on public.financeiro_horarios for select to authenticated
  using (client_id in (select uc.client_id from public.user_clients uc where uc.user_id = (select auth.uid())));
revoke all on public.financeiro_horarios from anon, authenticated;
grant select on public.financeiro_horarios to authenticated;
grant all on public.financeiro_horarios to service_role;

-- Past confirmed appointments with no live charge and no answer. 'segurado' and 'cancelado' never
-- enter. Order (inicio desc, id desc) walks agendamentos_do_tenant backwards.
create function public.financeiro_falta_lancar(
  p_client_id uuid, p_fora text[] default '{}', p_cursor_em timestamptz default null,
  p_cursor_id bigint default null, p_limite integer default 10)
returns table (
  id bigint, phone text, nome text, display_name text, nomewpp text, servico_id bigint,
  servico_nome text, inicio timestamptz, fim timestamptz, preco bigint)
language plpgsql stable set search_path = '' set plan_cache_mode = 'force_custom_plan' as $$
#variable_conflict use_column
declare
  v_fora text[] := coalesce(p_fora, '{}');
  v_agora timestamptz := now();
begin
  return query
    select a.id, a.phone, a.nome, d.display_name, d.nomewpp, a.servico_id, a.servico_nome,
           a.inicio, a.fim, s.preco
      from (select x.* from public.agendamentos x
             where x.client_id = p_client_id and x.status = 'confirmado' and x.fim <= v_agora
               and (p_cursor_id is null or (x.inicio, x.id) < (p_cursor_em, p_cursor_id))
               and not (split_part(x.phone, '@', 1) = any (v_fora))
               and not exists (select 1 from public.financeiro_cobrancas c
                     where c.agendamento_id = x.id and c.cancelada_em is null)
               and not exists (select 1 from public.financeiro_horarios h where h.agendamento_id = x.id)
             order by x.inicio desc, x.id desc
             limit greatest(1, least(coalesce(p_limite, 10), 50))) a
      left join public.dados_cliente d on d.client_id = p_client_id and d.telefone = a.phone
      left join public.financeiro_servicos s on s.client_id = p_client_id and s.ativo
        and public.sem_acento(s.nome) = public.sem_acento(a.servico_nome)
     order by a.inicio desc, a.id desc;
end $$;

-- Counts up to 100 ("99+").
create function public.financeiro_falta_lancar_total(p_client_id uuid, p_fora text[] default '{}')
returns integer language sql stable set search_path = '' as $$
  select count(*)::integer from (
    select 1 from public.agendamentos a
     where a.client_id = p_client_id and a.status = 'confirmado' and a.fim <= now()
       and not (split_part(a.phone, '@', 1) = any (coalesce(p_fora, '{}')))
       and not exists (select 1 from public.financeiro_cobrancas c
             where c.agendamento_id = a.id and c.cancelada_em is null)
       and not exists (select 1 from public.financeiro_horarios h where h.agendamento_id = a.id)
     limit 100) x
$$;

revoke execute on function public.financeiro_falta_lancar(uuid, text[], timestamptz, bigint, integer),
  public.financeiro_falta_lancar_total(uuid, text[]) from public, anon;
grant execute on function public.financeiro_falta_lancar(uuid, text[], timestamptz, bigint, integer),
  public.financeiro_falta_lancar_total(uuid, text[]) to authenticated, service_role;
