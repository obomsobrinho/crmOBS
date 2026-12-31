-- The campaign message shown inside the conversation (owner, 31/12/2026: "nao consigo ver o que eu
-- mesmo enviei"). The send lives in `prospeccao_campanha_leads`, closed to the browser, and is never a
-- row of `chat_messages` (it would count as a reply in the panel and in the history of the agent).
--
-- security definer because those tables have no grant for `authenticated`; the company comes from
-- `user_clients` of who calls, never from a parameter. Only the sent text and its time leave here.
-- `p_fones`: the spellings of the phone in digits (`grafiasDeDigitos`, lib/avisos.ts).
--
-- Idempotent: create or replace.

create or replace function public.campanhas_da_conversa(p_fones text[])
returns table (campanha_id uuid, enviado_em timestamptz, texto text)
language sql
stable
security definer
set search_path = ''
as $$
  select cl.campanha_id, cl.enviado_em, cl.texto
  from public.prospeccao_leads l
  join public.prospeccao_campanha_leads cl on cl.lead_id = l.id
  join public.prospeccao_campanhas c on c.id = cl.campanha_id
  where l.telefone = any (p_fones)
    and cl.enviado_em is not null
    and coalesce(cl.texto, '') <> ''
    and c.client_id in (
      select uc.client_id from public.user_clients uc where uc.user_id = (select auth.uid())
    )
  order by cl.enviado_em;
$$;

revoke all on function public.campanhas_da_conversa(text[]) from public, anon;
grant execute on function public.campanhas_da_conversa(text[]) to authenticated;

comment on function public.campanhas_da_conversa(text[]) is
  'Campaign messages sent to a phone by the companies of who calls (text and time), for the open conversation.';
