-- Resumo diário das falhas do agente (01/12/2026, dono: "resumo diário" no grupo da OBS).
-- Soma no banco as falhas gravadas em agent_turns.falhas desde p_desde, por empresa e etapa
-- (nunca linhas para contar no servidor). service_role só; quem chama é /api/falhas/resumo.
-- NÃO APLICADA ainda: aplicar fora do horário de atendimento (recarrega o cache do PostgREST).
create or replace function public.falhas_do_dia(p_desde timestamptz)
returns table(empresa text, etapa text, n bigint)
language sql
stable
set search_path to ''
as $function$
  select c.name, f->>'etapa', count(*)
  from public.agent_turns t
  join public.clients c on c.id = t.client_id
  cross join lateral jsonb_array_elements(t.falhas) f
  where t.created_at >= p_desde and t.falhas is not null and not t.dry_run
  group by c.name, f->>'etapa'
  order by count(*) desc
  limit 50;
$function$;

revoke execute on function public.falhas_do_dia(timestamptz) from anon, authenticated, public;
grant execute on function public.falhas_do_dia(timestamptz) to service_role;
