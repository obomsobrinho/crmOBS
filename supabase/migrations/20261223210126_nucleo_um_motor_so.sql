-- Um motor so (docs/adr/2026-12-23-one-engine-for-everyone.md): toda empresa atende pelo nucleo.
-- Empresa nova nasce em 'real', e as que ainda nao estavam passam agora. O gatilho marca a hora
-- tambem no insert: a reconciliacao nunca olha mensagem de antes dela.

create or replace function public.nucleo_marcar_real_desde()
returns trigger language plpgsql set search_path to '' as $$
begin
  if new.nucleo_modo = 'real' and (tg_op = 'INSERT' or old.nucleo_modo is distinct from 'real') then
    new.nucleo_real_desde := now();
  end if;
  return new;
end $$;

drop trigger clients_nucleo_real_desde on public.clients;
create trigger clients_nucleo_real_desde before insert or update of nucleo_modo on public.clients
  for each row execute function public.nucleo_marcar_real_desde();

alter table public.clients alter column nucleo_modo set default 'real';

update public.clients set nucleo_modo = 'real' where nucleo_modo <> 'real';
