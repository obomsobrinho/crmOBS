-- Contatos and the owner's Clientes become tables with numbered pages
-- (docs/plano-financeiro-tabelas.md, 9.2 and 10.5).
--
-- Both list functions are live: each is dropped and recreated with `p_pular` LAST and
-- with a default, so the deployed calls by name (cursor included) still match, and there
-- is never a second overload. Same body, grants, security mode and search_path. Two new
-- functions give the exact total with the same WHERE as the page. No table is touched.
-- The filters `aberto` and `atrasado` (who owes) read `financeiro_devedores`, and clientes_contagens counts
-- them too: apply AFTER the financeiro migrations. Apply BEFORE the code that sends `p_pular`.
--
-- Rollback (in one transaction): drop function public.clientes_total(uuid, text, text, text[], timestamptz, timestamptz);
-- drop function public.admin_empresas_total(text, text); then drop the two list functions and
-- clientes_contagens and create them again from 20261002132820 (clientes_pagina, with the grants of
-- 20261001151219), 20261001151219 (clientes_contagens)
-- and 20261214135145 (admin_empresas_pagina, with its revoke and grant).

drop function if exists public.clientes_pagina(uuid, text, text, text[], timestamptz, timestamptz, timestamptz, bigint, integer);
create function public.clientes_pagina(p_client uuid, p_filtro text default 'todos'::text, p_busca text default null::text, p_fora text[] default '{}'::text[], p_hoje timestamp with time zone default null::timestamp with time zone, p_frio_antes timestamp with time zone default null::timestamp with time zone, p_cursor_em timestamp with time zone default null::timestamp with time zone, p_cursor_id bigint default null::bigint, p_limite integer default 10, p_pular integer default 0)
 returns table(id bigint, telefone text, nomewpp text, display_name text, atendimento_ia text, custom_fields jsonb, email text, birth_date date, created_at timestamp with time zone, foto_path text, conversa_id bigint, last_message_at timestamp with time zone, assigned_user_id uuid, tags jsonb, k timestamp with time zone)
 language plpgsql
 stable
 set search_path to ''
 set plan_cache_mode to 'force_custom_plan'
as $function$
#variable_conflict use_column
declare
  v_q text := nullif(public.sem_acento(btrim(coalesce(p_busca, ''))), '');
  v_dig text := regexp_replace(coalesce(p_busca, ''), '\D', '', 'g');
  v_var text[];
  v_lim int := greatest(1, least(coalesce(p_limite, 10), 50));
  v_f text := coalesce(p_filtro, 'todos');
  -- Filters by money: only these phones. Null in every other filter.
  v_so text[];
  v_pula int := greatest(0, least(coalesce(p_pular, 0), 10000000));
  -- The keyset reads stop at the rows skipped plus the page.
  v_ate int;
  v_corte timestamptz;
begin
  v_ate := v_pula + v_lim;
  if v_f in ('aberto', 'atrasado') then
    v_so := public.financeiro_devedores(p_client, v_f = 'atrasado');
  end if;
  -- As variantes do telefone buscado, com e sem o nono digito (variantesSemNove).
  v_var := array[v_dig];
  if length(v_dig) = 11 and substr(v_dig, 3, 1) = '9' then
    v_var := v_var || (left(v_dig, 2) || substr(v_dig, 4));
  end if;
  if length(v_dig) = 13 and left(v_dig, 2) = '55' and substr(v_dig, 5, 1) = '9' then
    v_var := v_var || (left(v_dig, 4) || substr(v_dig, 6));
  end if;

  if v_q is null and v_so is null then
    -- O corte entra na consulta como valor, nao como subconsulta: com um InitPlan o
    -- planejador nao estima a faixa e cai em hash join sobre todos os contatos.
    if v_f in ('todos', 'conversa', 'frio', 'incompleto') then
      select min(s.em) into v_corte
      from (
        select c.last_message_at as em
        from public.conversations c
        join public.dados_cliente d on d.client_id = c.client_id and d.telefone = c.phone
        where c.client_id = p_client
          and c.last_message_at is not null
          and not (split_part(d.telefone, '@', 1) = any (coalesce(p_fora, '{}')))
          and (v_f = 'todos'
            or (v_f = 'conversa' and p_hoje is not null and c.last_message_at >= p_hoje)
            or (v_f = 'frio' and p_frio_antes is not null and c.last_message_at < p_frio_antes)
            or (v_f = 'incompleto' and not (
                  nullif(btrim(coalesce(d.display_name, '')), '') is not null
                  and d.birth_date is not null
                  and nullif(btrim(coalesce(d.email, '')), '') is not null)))
          and (p_cursor_id is null or c.last_message_at <= p_cursor_em)
          and (p_cursor_id is null or c.last_message_at < p_cursor_em
            or (c.last_message_at = p_cursor_em and d.id < p_cursor_id))
        order by c.last_message_at desc nulls last, c.id desc
        limit v_ate
      ) s;
    end if;

    return query
    with g1 as (
      select
        d.id as b_id, d.telefone as b_tel, d.nomewpp as b_nw, d.display_name as b_dn,
        d.atendimento_ia as b_ia, d.custom_fields as b_cf, d.email as b_email,
        d.birth_date as b_nasc, d.created_at as b_criado, d.foto_path as b_foto,
        c.id as b_conv, c.last_message_at as b_em, c.assigned_user_id as b_assigned,
        c.last_message_at as b_k
      from public.conversations c
      join public.dados_cliente d on d.client_id = c.client_id and d.telefone = c.phone
      where v_f in ('todos', 'conversa', 'frio', 'incompleto')
        and c.client_id = p_client
        and c.last_message_at is not null
        and c.last_message_at >= v_corte
        and (p_cursor_id is null or c.last_message_at <= p_cursor_em)
        and not (split_part(d.telefone, '@', 1) = any (coalesce(p_fora, '{}')))
        and (v_f = 'todos'
          or (v_f = 'conversa' and p_hoje is not null and c.last_message_at >= p_hoje)
          or (v_f = 'frio' and p_frio_antes is not null and c.last_message_at < p_frio_antes)
          or (v_f = 'incompleto' and not (
                nullif(btrim(coalesce(d.display_name, '')), '') is not null
                and d.birth_date is not null
                and nullif(btrim(coalesce(d.email, '')), '') is not null)))
        and (p_cursor_id is null or c.last_message_at < p_cursor_em
          or (c.last_message_at = p_cursor_em and d.id < p_cursor_id))
      order by c.last_message_at desc, d.id desc
      limit v_ate
    ),
    g2 as (
      select
        d.id as b_id, d.telefone as b_tel, d.nomewpp as b_nw, d.display_name as b_dn,
        d.atendimento_ia as b_ia, d.custom_fields as b_cf, d.email as b_email,
        d.birth_date as b_nasc, d.created_at as b_criado, d.foto_path as b_foto,
        c.id as b_conv, c.last_message_at as b_em, c.assigned_user_id as b_assigned,
        '-infinity'::timestamptz as b_k
      from (
        -- Contatos sem mensagem, do id maior ao menor. O not exists deixa o planejador
        -- andar o indice (client_id, id desc) e parar no limite.
        select d0.*
        from public.dados_cliente d0
        where (select count(*) from g1) < v_ate
          and v_f in ('todos', 'nunca', 'incompleto')
          and d0.client_id = p_client
          and not exists (
            select 1 from public.conversations c0
            where c0.client_id = d0.client_id and c0.phone = d0.telefone
              and c0.last_message_at is not null)
          and not (split_part(d0.telefone, '@', 1) = any (coalesce(p_fora, '{}')))
          and (v_f in ('todos', 'nunca')
            or (v_f = 'incompleto' and not (
                  nullif(btrim(coalesce(d0.display_name, '')), '') is not null
                  and d0.birth_date is not null
                  and nullif(btrim(coalesce(d0.email, '')), '') is not null)))
          and (p_cursor_id is null or '-infinity'::timestamptz < p_cursor_em
            or ('-infinity'::timestamptz = p_cursor_em and d0.id < p_cursor_id))
        order by d0.id desc
        limit v_ate
      ) d
      left join public.conversations c on c.client_id = d.client_id and c.phone = d.telefone
    ),
    pg as (
      select * from g1
      union all select * from g2
      order by b_k desc, b_id desc
      limit v_lim offset v_pula
    )
    select
      x.b_id, x.b_tel, x.b_nw, x.b_dn, x.b_ia, x.b_cf, x.b_email, x.b_nasc, x.b_criado,
      x.b_foto, x.b_conv, x.b_em, x.b_assigned,
      coalesce((
        select jsonb_agg(jsonb_build_object('name', t.name, 'color', t.color) order by t.name)
        from public.conversation_tags ct
        join public.tags t on t.id = ct.tag_id
        where x.b_conv is not null and ct.conversation_id = x.b_conv
      ), '[]'::jsonb),
      x.b_k
    from pg x
    order by x.b_k desc, x.b_id desc;
  else
    return query
    with tn as (
      select ct.conversation_id as cid, string_agg(t.name, ' ' order by t.name) as nomes
      from public.conversation_tags ct
      join public.tags t on t.id = ct.tag_id
      where ct.client_id = p_client
      group by ct.conversation_id
    ),
    base as (
      select
        d.id as b_id, d.telefone as b_tel, d.nomewpp as b_nw, d.display_name as b_dn,
        d.atendimento_ia as b_ia, d.custom_fields as b_cf, d.email as b_email,
        d.birth_date as b_nasc, d.created_at as b_criado, d.foto_path as b_foto,
        c.id as b_conv, c.last_message_at as b_em, c.assigned_user_id as b_assigned,
        coalesce(c.last_message_at, '-infinity'::timestamptz) as b_k,
        split_part(d.telefone, '@', 1) as b_fone,
        tn.nomes as b_tn
      from public.dados_cliente d
      left join public.conversations c
        on c.client_id = d.client_id and c.phone = d.telefone
      left join tn on tn.cid = c.id
      where d.client_id = p_client
        and (v_so is null or d.telefone = any (v_so))
        and not (split_part(d.telefone, '@', 1) = any (coalesce(p_fora, '{}')))
    ),
    pg as (
      select x.*
      from base x
      where
        (
          v_f = 'todos'
          or v_so is not null
          or (p_filtro = 'conversa' and p_hoje is not null and x.b_em >= p_hoje)
          or (p_filtro = 'frio' and p_frio_antes is not null and x.b_em < p_frio_antes)
          or (p_filtro = 'nunca' and x.b_em is null)
          or (p_filtro = 'incompleto' and not (
                nullif(btrim(coalesce(x.b_dn, '')), '') is not null
                and x.b_nasc is not null
                and nullif(btrim(coalesce(x.b_email, '')), '') is not null))
        )
        and (
          v_q is null
          or public.sem_acento(
            concat_ws(' ', coalesce(x.b_dn, x.b_nw), x.b_email, x.b_tn,
              case when x.b_cf = '{}'::jsonb then null
                   else (select string_agg(v, ' ') from jsonb_each_text(x.b_cf) as f(c, v)) end)
          ) like '%' || v_q || '%'
          or (length(v_dig) >= 2 and exists (
                select 1 from unnest(v_var) vv
                where x.b_fone like '%' || vv || '%'
                   or (case when length(x.b_fone) = 13 and left(x.b_fone, 2) = '55' and substr(x.b_fone, 5, 1) = '9'
                            then left(x.b_fone, 4) || substr(x.b_fone, 6) else x.b_fone end) like '%' || vv || '%'))
        )
        and (
          p_cursor_id is null
          or x.b_k < p_cursor_em
          or (x.b_k = p_cursor_em and x.b_id < p_cursor_id)
        )
      order by x.b_k desc, x.b_id desc
      limit v_lim offset v_pula
    )
    select
      x.b_id, x.b_tel, x.b_nw, x.b_dn, x.b_ia, x.b_cf, x.b_email, x.b_nasc, x.b_criado,
      x.b_foto, x.b_conv, x.b_em, x.b_assigned,
      coalesce((
        select jsonb_agg(jsonb_build_object('name', t.name, 'color', t.color) order by t.name)
        from public.conversation_tags ct
        join public.tags t on t.id = ct.tag_id
        where x.b_conv is not null and ct.conversation_id = x.b_conv
      ), '[]'::jsonb),
      x.b_k
    from pg x
    order by x.b_k desc, x.b_id desc;
  end if;
end;
$function$;
revoke execute on function public.clientes_pagina(uuid, text, text, text[], timestamptz, timestamptz, timestamptz, bigint, integer, integer) from public, anon;
grant execute on function public.clientes_pagina(uuid, text, text, text[], timestamptz, timestamptz, timestamptz, bigint, integer, integer) to authenticated;

drop function if exists public.admin_empresas_pagina(date, text, text, uuid, integer, text, uuid);
create function public.admin_empresas_pagina(
  p_mes date,
  p_busca text default null,
  p_cursor_nome text default null,
  p_cursor_id uuid default null,
  p_limite integer default 10,
  p_situacao text default null,
  p_id uuid default null,
  p_pular integer default 0
) returns table (
  id uuid,
  name text,
  billing_plan text,
  agent_enabled boolean,
  agent_published_at timestamptz,
  ia_limite_tokens bigint,
  tokens_entrada bigint,
  tokens_cache bigint,
  tokens_saida bigint,
  ultima_atividade timestamptz,
  subscription_status text,
  trial_ends_at timestamptz,
  grace_until timestamptz,
  created_at timestamptz,
  tem_instancia boolean,
  vitalicio_desde timestamptz,
  bloqueado_em timestamptz,
  desativada_em timestamptz,
  avisos_falhando_desde timestamptz
)
language plpgsql
stable
security invoker
set search_path = ''
set plan_cache_mode = force_custom_plan
as $$
#variable_conflict use_column
declare
  v_q text := nullif(public.sem_acento(btrim(coalesce(p_busca, ''))), '');
  v_lim int := greatest(1, least(coalesce(p_limite, 10), 50));
  v_sit text := nullif(btrim(coalesce(p_situacao, '')), '');
begin
  -- Os filtros espelham a precedencia de `situacaoDaConta` (lib/admin-alertas.ts):
  -- desativado, depois bloqueado, depois vitalicio, depois o status gravado.
  return query
  with pg as (
    select c.id as e_id, c.name as e_nome, c.billing_plan as e_plano,
      c.agent_enabled as e_ligado, c.agent_published_at as e_pub, c.ia_limite_tokens as e_limite,
      c.subscription_status as e_status, c.trial_ends_at as e_teste, c.grace_until as e_carencia,
      c.created_at as e_criado, (c.evolution_instance is not null) as e_instancia,
      c.vitalicio_desde as e_vitalicio, c.bloqueado_em as e_bloqueado, c.desativada_em as e_desativada,
      c.avisos_falhando_desde as e_avisos
    from public.clients c
    where (p_id is null or c.id = p_id)
      and (v_q is null or public.sem_acento(c.name) like '%' || v_q || '%')
      and (
        v_sit is null
        or (v_sit = 'desativado' and c.desativada_em is not null)
        or (v_sit = 'bloqueado' and c.desativada_em is null and c.bloqueado_em is not null)
        or (v_sit = 'vitalicio' and c.desativada_em is null and c.bloqueado_em is null
            and c.vitalicio_desde is not null)
        or (c.desativada_em is null and c.bloqueado_em is null and c.vitalicio_desde is null
            and c.subscription_status = v_sit)
      )
      and (p_cursor_id is null or (c.name, c.id) > (p_cursor_nome, p_cursor_id))
    order by c.name, c.id
    limit v_lim offset greatest(0, coalesce(p_pular, 0))
  )
  select pg.e_id, pg.e_nome, pg.e_plano, pg.e_ligado, pg.e_pub, pg.e_limite,
    coalesce(m.tokens_entrada, 0)::bigint,
    coalesce(m.tokens_cache, 0)::bigint,
    coalesce(m.tokens_saida, 0)::bigint,
    (select t.created_at from public.agent_turns t
      where t.client_id = pg.e_id
      order by t.created_at desc
      limit 1),
    pg.e_status, pg.e_teste, pg.e_carencia, pg.e_criado, pg.e_instancia,
    pg.e_vitalicio, pg.e_bloqueado, pg.e_desativada, pg.e_avisos
  from pg
  left join public.consumo_ia_mensal m on m.client_id = pg.e_id and m.mes = p_mes
  order by pg.e_nome, pg.e_id;
end;
$$;
revoke execute on function public.admin_empresas_pagina(date, text, text, uuid, integer, text, uuid, integer) from public, anon, authenticated;
grant execute on function public.admin_empresas_pagina(date, text, text, uuid, integer, text, uuid, integer) to service_role;

-- The total of clientes_pagina: the same filter, search and notices number. Invoker, so RLS scopes it.
create function public.clientes_total(
  p_client uuid,
  p_filtro text default 'todos',
  p_busca text default null,
  p_fora text[] default '{}',
  p_hoje timestamptz default null,
  p_frio_antes timestamptz default null
) returns bigint
language plpgsql
stable
set search_path = ''
set plan_cache_mode = force_custom_plan
as $$
declare
  v_q text := nullif(public.sem_acento(btrim(coalesce(p_busca, ''))), '');
  v_dig text := regexp_replace(coalesce(p_busca, ''), '\D', '', 'g');
  v_var text[];
  v_f text := coalesce(p_filtro, 'todos');
  -- Filters by money: only these phones. Null in every other filter.
  v_so text[];
  v_total bigint;
begin
  if v_f in ('aberto', 'atrasado') then
    v_so := public.financeiro_devedores(p_client, v_f = 'atrasado');
  end if;
  v_var := array[v_dig];
  if length(v_dig) = 11 and substr(v_dig, 3, 1) = '9' then
    v_var := v_var || (left(v_dig, 2) || substr(v_dig, 4));
  end if;
  if length(v_dig) = 13 and left(v_dig, 2) = '55' and substr(v_dig, 5, 1) = '9' then
    v_var := v_var || (left(v_dig, 4) || substr(v_dig, 6));
  end if;

  if v_q is null then
    -- No tags and no custom fields to read.
    select count(*) into v_total
    from public.dados_cliente d
    left join public.conversations c on c.client_id = d.client_id and c.phone = d.telefone
    where d.client_id = p_client
      and (v_so is null or d.telefone = any (v_so))
      and not (split_part(d.telefone, '@', 1) = any (coalesce(p_fora, '{}')))
      and (v_f = 'todos'
        or v_so is not null
        or (v_f = 'conversa' and p_hoje is not null and c.last_message_at >= p_hoje)
        or (v_f = 'frio' and p_frio_antes is not null and c.last_message_at < p_frio_antes)
        or (v_f = 'nunca' and c.last_message_at is null)
        or (v_f = 'incompleto' and not (
              nullif(btrim(coalesce(d.display_name, '')), '') is not null
              and d.birth_date is not null
              and nullif(btrim(coalesce(d.email, '')), '') is not null)));
    return v_total;
  end if;

  with tn as (
    select ct.conversation_id as cid, string_agg(t.name, ' ' order by t.name) as nomes
    from public.conversation_tags ct
    join public.tags t on t.id = ct.tag_id
    where ct.client_id = p_client
    group by ct.conversation_id
  )
  select count(*) into v_total
  from public.dados_cliente d
  left join public.conversations c on c.client_id = d.client_id and c.phone = d.telefone
  left join tn on tn.cid = c.id
  cross join lateral (select split_part(d.telefone, '@', 1) as fone) f
  where d.client_id = p_client
    and (v_so is null or d.telefone = any (v_so))
    and not (f.fone = any (coalesce(p_fora, '{}')))
    and (v_f = 'todos'
      or v_so is not null
      or (v_f = 'conversa' and p_hoje is not null and c.last_message_at >= p_hoje)
      or (v_f = 'frio' and p_frio_antes is not null and c.last_message_at < p_frio_antes)
      or (v_f = 'nunca' and c.last_message_at is null)
      or (v_f = 'incompleto' and not (
            nullif(btrim(coalesce(d.display_name, '')), '') is not null
            and d.birth_date is not null
            and nullif(btrim(coalesce(d.email, '')), '') is not null)))
    and (
      public.sem_acento(
        concat_ws(' ', coalesce(d.display_name, d.nomewpp), d.email, tn.nomes,
          case when d.custom_fields = '{}'::jsonb then null
               else (select string_agg(x.v, ' ') from jsonb_each_text(d.custom_fields) as x(c, v)) end)
      ) like '%' || v_q || '%'
      or (length(v_dig) >= 2 and exists (
            select 1 from unnest(v_var) vv
            where f.fone like '%' || vv || '%'
               or (case when length(f.fone) = 13 and left(f.fone, 2) = '55' and substr(f.fone, 5, 1) = '9'
                        then left(f.fone, 4) || substr(f.fone, 6) else f.fone end) like '%' || vv || '%'))
    );
  return v_total;
end;
$$;
revoke execute on function public.clientes_total(uuid, text, text, text[], timestamptz, timestamptz) from public, anon;
grant execute on function public.clientes_total(uuid, text, text, text[], timestamptz, timestamptz) to authenticated;

-- The numbers of the filter, with who owes. Deployed code reads the columns by name.
drop function if exists public.clientes_contagens(uuid, text[], timestamptz, timestamptz);
create function public.clientes_contagens(
  p_client uuid,
  p_fora text[] default '{}',
  p_hoje timestamptz default null,
  p_frio_antes timestamptz default null
)
returns table (todos bigint, conversa bigint, frio bigint, nunca bigint, incompleto bigint, aberto bigint, atrasado bigint)
language plpgsql
stable
security invoker
set search_path = ''
set plan_cache_mode = force_custom_plan
as $$
#variable_conflict use_column
declare
  v_devem text[] := public.financeiro_devedores(p_client, false);
  v_atrasados text[] := public.financeiro_devedores(p_client, true);
begin
  return query
  select
    count(*),
    count(*) filter (where p_hoje is not null and c.last_message_at >= p_hoje),
    count(*) filter (where p_frio_antes is not null and c.last_message_at < p_frio_antes),
    count(*) filter (where c.last_message_at is null),
    count(*) filter (where not (
      nullif(btrim(coalesce(d.display_name, '')), '') is not null
      and d.birth_date is not null
      and nullif(btrim(coalesce(d.email, '')), '') is not null)),
    count(*) filter (where d.telefone = any (v_devem)),
    count(*) filter (where d.telefone = any (v_atrasados))
  from public.dados_cliente d
  left join public.conversations c on c.client_id = d.client_id and c.phone = d.telefone
  where d.client_id = p_client
    and not (split_part(d.telefone, '@', 1) = any (coalesce(p_fora, '{}')));
end;
$$;
revoke execute on function public.clientes_contagens(uuid, text[], timestamptz, timestamptz) from public, anon;
grant execute on function public.clientes_contagens(uuid, text[], timestamptz, timestamptz) to authenticated;

-- The total of admin_empresas_pagina: the same search and situation filter.
create function public.admin_empresas_total(p_busca text default null, p_situacao text default null)
returns bigint
language plpgsql
stable
security invoker
set search_path = ''
set plan_cache_mode = force_custom_plan
as $$
declare
  v_q text := nullif(public.sem_acento(btrim(coalesce(p_busca, ''))), '');
  v_sit text := nullif(btrim(coalesce(p_situacao, '')), '');
begin
  return (
    select count(*)
    from public.clients c
    where (v_q is null or public.sem_acento(c.name) like '%' || v_q || '%')
      and (
        v_sit is null
        or (v_sit = 'desativado' and c.desativada_em is not null)
        or (v_sit = 'bloqueado' and c.desativada_em is null and c.bloqueado_em is not null)
        or (v_sit = 'vitalicio' and c.desativada_em is null and c.bloqueado_em is null
            and c.vitalicio_desde is not null)
        or (c.desativada_em is null and c.bloqueado_em is null and c.vitalicio_desde is null
            and c.subscription_status = v_sit)
      )
  );
end;
$$;
revoke execute on function public.admin_empresas_total(text, text) from public, anon, authenticated;
grant execute on function public.admin_empresas_total(text, text) to service_role;
