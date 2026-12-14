-- Agent core, phase 2, held slot (D11; docs/nucleo-plano-fase-2.md T2-35). Reviewed alone. NOT applied
-- in production: only with the owner's explicit order, outside attendance hours, BEFORE nucleo_fase_2.
-- Rollback: delete the rows with status 'segurado', recreate the status check and the exclusion
-- constraint with 'confirmado' only, drop segurado_ate.
-- The exclusion constraint keeps the client_id term: a hold of one company never blocks another (C21).
-- The partial indexes of 20261028193508 stay on 'confirmado': their readers only want booked slots.

alter table public.agendamentos add column segurado_ate timestamptz;
alter table public.agendamentos drop constraint agendamentos_status_check;
alter table public.agendamentos add constraint agendamentos_status_check
  check (status in ('confirmado', 'cancelado', 'segurado'));
alter table public.agendamentos add constraint agendamentos_segurado_coerente
  check ((status = 'segurado') = (segurado_ate is not null));
alter table public.agendamentos drop constraint agendamentos_sem_sobreposicao;
alter table public.agendamentos add constraint agendamentos_sem_sobreposicao
  exclude using gist (client_id with =, tstzrange(inicio, fim) with &&)
  where (status in ('confirmado', 'segurado'));
create index agendamentos_segurados on public.agendamentos (segurado_ate) where status = 'segurado';
