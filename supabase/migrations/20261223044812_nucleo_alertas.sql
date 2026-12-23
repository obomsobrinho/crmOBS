-- Alertas do nucleo ao dono do produto (docs/plano-core-agente-v6.md, 15.2;
-- docs/plano-nucleo-restante.md, R3). A cada 5 minutos o app mede e avisa; o mesmo alerta sai no
-- maximo uma vez por hora. Uma linha por tipo de alerta, sem dado de empresa: nao cresce e nao
-- entra na lista de apagar empresa.

create table public.nucleo_alertas (
  tipo text primary key check (tipo in ('fila', 'falhas', 'envios')),
  enviado_em timestamptz not null default now()
);
alter table public.nucleo_alertas enable row level security;
revoke all on public.nucleo_alertas from anon, authenticated, public;
grant all on public.nucleo_alertas to service_role;

-- So empresa em 'real', e nunca telefone de teste (DDD 00). A regra dos limites mora em
-- features/nucleo/regras/alertas.ts; aqui so se conta.
create function public.nucleo_medir_alertas()
returns jsonb language sql stable set search_path to '' as $$
  with reais as (select id from public.clients where nucleo_modo = 'real'),
  fila as (
    select count(*) as n, min(e.criado_em) as desde
      from public.nucleo_eventos e join reais r on r.id = e.client_id
     where e.tipo = 'mensagem' and e.modo = 'real' and e.consumido_em is null and e.desistiu_em is null
       and e.phone not like '5500%'
  ),
  execucoes as (
    select count(*) as total, count(*) filter (where x.resultado = 'falhou') as falhas
      from public.nucleo_execucoes x join reais r on r.id = x.client_id
     where x.modo = 'real' and x.inicio > now() - interval '15 minutes' and x.resultado is not null
       and x.phone not like '5500%'
  ),
  envios as (
    select count(*) as n
      from public.nucleo_saida s join reais r on r.id = s.client_id
     where s.estado = 'desconhecida' and s.criado_em > now() - interval '1 hour'
       and s.phone not like '5500%'
  )
  select jsonb_build_object(
    'esperando', fila.n,
    'espera_segundos', coalesce(extract(epoch from now() - fila.desde), 0)::int,
    'execucoes', execucoes.total,
    'falhas', execucoes.falhas,
    'envios_sem_resposta', envios.n)
  from fila, execucoes, envios;
$$;

-- true para quem deve mandar: a primeira vez, ou depois de uma hora do ultimo.
create function public.nucleo_reivindicar_alerta(p_tipo text)
returns boolean language plpgsql set search_path to '' as $$
begin
  insert into public.nucleo_alertas as a (tipo) values (p_tipo)
  on conflict (tipo) do update set enviado_em = now()
   where a.enviado_em <= now() - interval '1 hour';
  return found;
end $$;

-- Nenhum destino recebeu: a proxima volta tenta de novo.
create function public.nucleo_liberar_alerta(p_tipo text)
returns void language sql set search_path to '' as $$
  delete from public.nucleo_alertas where tipo = p_tipo;
$$;

revoke execute on function public.nucleo_medir_alertas(), public.nucleo_reivindicar_alerta(text),
  public.nucleo_liberar_alerta(text) from public, anon, authenticated;
grant execute on function public.nucleo_medir_alertas(), public.nucleo_reivindicar_alerta(text),
  public.nucleo_liberar_alerta(text) to service_role;
