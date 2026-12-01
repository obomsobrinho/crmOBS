-- Três estados de resposta por lead na campanha (dono, 01/12/2026): sem resposta ('enviado'),
-- só robô ('robo': só chegou resposta automática, pela trava de código ou pela IA do turno) e
-- 'respondeu' (uma pessoa escreveu, mesmo depois de um robô). O estado só sobe: robo -> respondeu.
-- respondeu_em guarda a hora da primeira resposta (a do robô, enquanto for 'robo').
-- "Quem não respondeu" inclui quem só teve robô (dono: para ele não houve resposta).
alter table public.prospeccao_campanha_leads drop constraint prospeccao_campanha_leads_status_check;
alter table public.prospeccao_campanha_leads add constraint prospeccao_campanha_leads_status_check
  check (status in ('na_fila', 'enviado', 'robo', 'respondeu', 'falhou', 'parou'));

create or replace function public.prospeccao_em_observacao(p_desde timestamptz)
returns table(campanha_id uuid, lead_id uuid, client_id uuid, telefone text, status text, enviado_em timestamptz, respondeu_em timestamptz)
language sql stable set search_path to ''
as $function$
  select cl.campanha_id, cl.lead_id, c.client_id, l.telefone, cl.status, cl.enviado_em, cl.respondeu_em
  from public.prospeccao_campanha_leads cl
  join public.prospeccao_campanhas c on c.id = cl.campanha_id
  join public.prospeccao_leads l on l.id = cl.lead_id
  where cl.enviado_em >= p_desde
    and cl.status in ('enviado', 'robo', 'respondeu')
    and c.client_id is not null
    and l.telefone is not null
  order by cl.enviado_em;
$function$;

create or replace function public.prospeccao_registrar_respostas(p_itens jsonb, p_inicio_do_dia timestamptz, p_paradas integer, p_motivo text)
returns integer
language plpgsql
set search_path to ''
as $function$
declare
  v_item jsonb;
  v_campanhas uuid[] := '{}';
  v_campanha uuid;
  v_pausadas int := 0;
begin
  for v_item in select * from jsonb_array_elements(coalesce(p_itens, '[]'::jsonb)) loop
    v_campanha := (v_item->>'campanha_id')::uuid;
    -- Só robô: só sai de 'enviado' (nunca rebaixa quem já respondeu).
    if v_item->>'robo_em' is not null then
      update public.prospeccao_campanha_leads
         set status = 'robo', respondeu_em = (v_item->>'robo_em')::timestamptz
       where campanha_id = v_campanha and lead_id = (v_item->>'lead_id')::uuid and status = 'enviado';
    end if;
    if v_item->>'respondeu_em' is not null then
      update public.prospeccao_campanha_leads
         set status = 'respondeu', respondeu_em = (v_item->>'respondeu_em')::timestamptz
       where campanha_id = v_campanha and lead_id = (v_item->>'lead_id')::uuid and status in ('enviado', 'robo');
    end if;
    if v_item->>'parou_em' is not null then
      update public.prospeccao_campanha_leads
         set status = 'parou',
             respondeu_em = coalesce(respondeu_em, (v_item->>'parou_em')::timestamptz)
       where campanha_id = v_campanha and lead_id = (v_item->>'lead_id')::uuid and status in ('enviado', 'robo', 'respondeu');
      update public.prospeccao_leads
         set parou_em = coalesce(parou_em, (v_item->>'parou_em')::timestamptz)
       where id = (v_item->>'lead_id')::uuid;
      v_campanhas := array_append(v_campanhas, v_campanha);
    end if;
  end loop;
  for v_campanha in select distinct x from unnest(v_campanhas) as x loop
    if (select count(*) from public.prospeccao_campanha_leads cl
          join public.prospeccao_leads l on l.id = cl.lead_id
         where cl.campanha_id = v_campanha and cl.status = 'parou' and l.parou_em >= p_inicio_do_dia) > p_paradas
       and public.prospeccao_pausar_campanha(null, v_campanha, p_motivo) = 'ok' then
      v_pausadas := v_pausadas + 1;
    end if;
  end loop;
  return v_pausadas;
end;
$function$;

create or replace function public.prospeccao_leads_do_filtro(p_busca uuid default null, p_so_bons boolean default false, p_so_sem_site boolean default false, p_origem uuid default null, p_limite integer default null, p_incluir_contatados boolean default false)
returns table(id uuid, nome text, pontuacao integer, total bigint)
language sql stable
set search_path to ''
set plan_cache_mode to 'force_custom_plan'
as $function$
  select l.id, l.nome, l.pontuacao, count(*) over () as total
  from public.prospeccao_leads l
  where l.parou_em is null
    and l.telefone is not null
    and l.marcacao is distinct from 'descartado'
    and case
      when p_origem is not null then exists (
        select 1 from public.prospeccao_campanha_leads o
        where o.campanha_id = p_origem and o.lead_id = l.id and o.status in ('enviado', 'robo'))
      else
        (coalesce(p_incluir_contatados, false)
          or not exists (select 1 from public.prospeccao_campanha_leads cl where cl.lead_id = l.id))
        and (p_busca is null or exists (
          select 1 from public.prospeccao_busca_leads bl where bl.busca_id = p_busca and bl.lead_id = l.id))
        and (not coalesce(p_so_bons, false) or l.marcacao = 'bom')
        and (not coalesce(p_so_sem_site, false) or l.site_classe <> 'sim')
    end
  order by l.pontuacao desc, l.nome, l.id
  limit p_limite;
$function$;
