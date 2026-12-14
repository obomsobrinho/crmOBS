-- R3 (O10, F1, F5): a worker that dies loses its 90 s lease and the conversation is taken again.
-- The pending events count one failed attempt, so a message that always kills the worker cannot
-- loop forever without ever reaching the give-up rule (features/nucleo/regras/falhas.ts).
-- Phase 1 is in production: this file replaces the function, it does not edit the applied one.

create or replace function public.nucleo_pegar_conversa(p_trava_segundos int default 90, p_max_por_empresa int default 5)
returns table (client_id uuid, phone text, trava_token uuid, rodada_id uuid, versao bigint, reinicios int)
language plpgsql set search_path to '' as $$
declare v record;
begin
  -- As escolhas entram em fila (cada uma leva milissegundos): o limite por empresa fica exato.
  perform pg_advisory_xact_lock(hashtext('nucleo_pegar_conversa'));
  with rodando as (
    select r.client_id, count(*) as n from public.nucleo_conversas r
     where r.trava_ate > now() group by r.client_id
  )
  select c.client_id, c.phone, c.trava_ate into v
    from public.nucleo_conversas c
    left join rodando r on r.client_id = c.client_id
   where c.pronta_em <= now()
     and (c.trava_ate is null or c.trava_ate <= now())
     and coalesce(r.n, 0) < p_max_por_empresa
     and exists (
       select 1 from public.nucleo_eventos e
        where e.client_id = c.client_id and e.phone = c.phone
          and e.consumido_em is null and e.desistiu_em is null and e.disponivel_em <= now())
   order by coalesce(r.n, 0), c.pronta_em
   limit 1
   for update of c skip locked;
  if not found then return; end if;

  -- A lease that ran out with the token still there means a dead worker: one failed attempt.
  if v.trava_ate is not null then
    update public.nucleo_eventos e
       set tentativas = e.tentativas + 1,
           primeira_falha_em = coalesce(e.primeira_falha_em, now()),
           erro = coalesce(e.erro, 'worker morreu: trava vencida')
     where e.client_id = v.client_id and e.phone = v.phone
       and e.consumido_em is null and e.desistiu_em is null;
  end if;

  return query
    update public.nucleo_conversas c
       set trava_token = gen_random_uuid(),
           trava_ate = now() + make_interval(secs => p_trava_segundos),
           rodada_id = coalesce(c.rodada_id, gen_random_uuid())
     where c.client_id = v.client_id and c.phone = v.phone
     returning c.client_id, c.phone, c.trava_token, c.rodada_id, c.versao, c.reinicios;
end $$;
