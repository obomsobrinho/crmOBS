-- Help-request notice tracking and the central's contact counts (owner, 06/12/2026).
-- 1) handoffs.avisado_em: when the team was last told about the request, set only when a WhatsApp
--    notice was actually delivered. null = nobody was told (pending). It drives the retry on the
--    contact's next turn and the 30 minute throttle of the update notice.
-- 2) Backfill: every existing request counts as told (opened_at), so old open requests do not
--    suddenly notify; EXCEPT an OPEN request whose opening turn recorded an aviso_pedido failure
--    (handoff 917 of 05/12/2026), which stays null and notifies on the contact's next turn.
-- 3) admin_cliente_contatos: contacts of one company for the central (conversations with a
--    message, one row per client and phone), without the DDD 00 test phone and the notices number.
-- Additive only: one nullable column, one new function.
-- ORDER: apply BEFORE the app deploy that reads handoffs.avisado_em. Without the column the open-request
-- read of the turn fails and every help request would open as a new one (it degrades to the duplicate).

alter table public.handoffs add column if not exists avisado_em timestamptz;

update public.handoffs h
set avisado_em = h.opened_at
where h.avisado_em is null
  and not (
    h.closed_at is null
    and exists (
      select 1
      from public.agent_turns t
      where t.client_id = h.client_id
        and t.phone = h.phone
        and t.created_at between h.opened_at - interval '1 minute' and h.opened_at + interval '2 minutes'
        and t.falhas @> '[{"etapa":"aviso_pedido"}]'::jsonb
    )
  );

-- Total contacts and contacts with a message in the last 30 days. `p_fora` = the spellings of the
-- notices number (grafiasDoNumeroDeAvisos, lib/avisos.ts), compared like admin_pedidos_por_motivo.
-- DDD 00 phones (digits start with 5500) are the e2e test conversation (telefoneImpossivel).
create or replace function public.admin_cliente_contatos(
  p_client uuid,
  p_fora text[] default '{}',
  p_desde timestamptz default now() - interval '30 days'
)
returns table(total integer, ativos integer)
language sql
stable
set search_path = ''
as $$
  select
    count(*)::integer,
    (count(*) filter (where c.last_message_at >= p_desde))::integer
  from public.conversations c
  where c.client_id = p_client
    and c.last_message_at is not null
    and regexp_replace(c.phone, '\D', '', 'g') !~ '^5500'
    and not (split_part(c.phone, '@', 1) = any (coalesce(p_fora, '{}')));
$$;

revoke execute on function public.admin_cliente_contatos(uuid, text[], timestamptz) from anon, public, authenticated;
grant execute on function public.admin_cliente_contatos(uuid, text[], timestamptz) to service_role;
