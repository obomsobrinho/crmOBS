-- Agent core phase 3 (docs/nucleo-plano-fase-3.md). Applied in production on 2026-12-16 at the owner's
-- order, after 20261214135153 nucleo trava vencida.
-- Rollback: drop the functions and tables this file creates, drop the two new columns, and recreate
-- nucleo_tem_trabalho as in 20261214135124 nucleo fase 2.

do $$
begin
  begin
    create extension if not exists vector with schema extensions;
  exception when others then
    raise notice 'vector extension unavailable here: %', sqlerrm;
  end;
  begin
    create extension if not exists unaccent with schema extensions;
  exception when others then
    raise notice 'unaccent extension unavailable here: %', sqlerrm;
  end;
end $$;

alter table public.clients add column if not exists guarda_dado_de_saude boolean not null default false;
alter table public.nucleo_conversas add column if not exists consolidada_ate bigint not null default 0;

create table public.nucleo_resumos (
  id bigint generated always as identity primary key,
  client_id uuid not null references public.clients(id) on delete cascade,
  phone text not null,
  texto text not null,
  ate_mensagem_id bigint not null,
  modo text not null default 'observa' check (modo in ('observa', 'real', 'teste')),
  criado_em timestamptz not null default now()
);
create unique index nucleo_resumos_ate on public.nucleo_resumos (client_id, phone, ate_mensagem_id);
create index nucleo_resumos_recentes on public.nucleo_resumos (client_id, phone, id desc);

create table public.nucleo_pendencias (
  id bigint generated always as identity primary key,
  client_id uuid not null references public.clients(id) on delete cascade,
  phone text not null,
  quer text not null default '',
  ja_fez text not null default '',
  falta text not null default '',
  vale_ate timestamptz,
  resolvida_em timestamptz,
  handoff_id bigint references public.handoffs(id) on delete set null,
  modo text not null default 'observa' check (modo in ('observa', 'real', 'teste')),
  criado_em timestamptz not null default now()
);
create index nucleo_pendencias_recentes on public.nucleo_pendencias (client_id, phone, id desc)
  where resolvida_em is null;

create table public.nucleo_memorias (
  id bigint generated always as identity primary key,
  client_id uuid not null references public.clients(id) on delete cascade,
  phone text not null,
  texto text not null,
  categoria text not null check (categoria in ('preferencia', 'restricao', 'necessidade', 'saude', 'outro')),
  quem_disse text not null check (quem_disse in ('cliente', 'time')),
  mensagem_id bigint,
  dita_em timestamptz,
  vale_ate timestamptz,
  substituida_por bigint references public.nucleo_memorias(id) on delete set null,
  apagada_em timestamptz,
  embedding extensions.vector(1536),
  modo text not null default 'observa' check (modo in ('observa', 'real', 'teste')),
  criado_em timestamptz not null default now()
);
create index nucleo_memorias_do_contato on public.nucleo_memorias (client_id, phone)
  where apagada_em is null;
create index nucleo_memorias_recentes on public.nucleo_memorias (client_id, phone, id desc)
  where apagada_em is null;

create table public.nucleo_consolidacoes (
  id bigint generated always as identity primary key,
  client_id uuid not null references public.clients(id) on delete cascade,
  phone text not null,
  estado text not null check (estado in ('feita', 'pulou', 'falhou', 'desistiu', 'teto')),
  de_mensagem_id bigint not null default 0,
  ate_mensagem_id bigint,
  tokens_entrada int,
  tokens_cache int,
  tokens_saida int,
  custo_usd numeric,
  ms int,
  erro text,
  modo text not null default 'observa' check (modo in ('observa', 'real', 'teste')),
  tentativas int not null default 1,
  proxima_em timestamptz,
  criado_em timestamptz not null default now()
);
create index nucleo_consolidacoes_recentes on public.nucleo_consolidacoes (client_id, phone, id desc);

do $$
begin
  execute 'alter table public.nucleo_resumos enable row level security';
  execute 'alter table public.nucleo_pendencias enable row level security';
  execute 'alter table public.nucleo_memorias enable row level security';
  execute 'alter table public.nucleo_consolidacoes enable row level security';
  execute 'revoke all on public.nucleo_resumos, public.nucleo_pendencias, public.nucleo_memorias, public.nucleo_consolidacoes from anon, authenticated, public';
  execute 'grant all on public.nucleo_resumos, public.nucleo_pendencias, public.nucleo_memorias, public.nucleo_consolidacoes to service_role';
  execute 'grant select (id, client_id, phone, texto, ate_mensagem_id, modo, criado_em) on public.nucleo_resumos to authenticated';
  execute 'grant select (id, client_id, phone, quer, ja_fez, falta, vale_ate, resolvida_em, handoff_id, modo, criado_em) on public.nucleo_pendencias to authenticated';
  execute 'grant select (id, client_id, phone, texto, categoria, quem_disse, mensagem_id, dita_em, vale_ate, substituida_por, apagada_em, modo, criado_em) on public.nucleo_memorias to authenticated';
end $$;

create policy nucleo_resumos_do_tenant on public.nucleo_resumos for select to authenticated
  using (exists (select 1 from public.user_clients u where u.client_id = nucleo_resumos.client_id and u.user_id = (select auth.uid())));
create policy nucleo_pendencias_do_tenant on public.nucleo_pendencias for select to authenticated
  using (exists (select 1 from public.user_clients u where u.client_id = nucleo_pendencias.client_id and u.user_id = (select auth.uid())));
create policy nucleo_memorias_do_tenant on public.nucleo_memorias for select to authenticated
  using (exists (select 1 from public.user_clients u where u.client_id = nucleo_memorias.client_id and u.user_id = (select auth.uid())));

create function public.nucleo_memorias_contar(p_client_id uuid, p_phone text)
returns int language plpgsql stable set search_path to '' as $$
begin
  return (select count(*)::int from public.nucleo_memorias m
    where m.client_id = p_client_id and m.phone = p_phone
      and m.apagada_em is null and m.substituida_por is null
      and (m.vale_ate is null or m.vale_ate > now()));
end $$;

create function public.nucleo_contexto_da_memoria(
  p_client_id uuid, p_phone text,
  p_embedding extensions.vector(1536) default null)
returns jsonb language plpgsql stable set search_path to '' set plan_cache_mode = force_custom_plan as $$
declare
  v_resumo jsonb;
  v_total int;
  v_mems jsonb;
  v_janela_inicio bigint;
begin
  select to_jsonb(r) into v_resumo
    from (select x.id, x.texto, x.ate_mensagem_id, x.criado_em
            from public.nucleo_resumos x
           where x.client_id = p_client_id and x.phone = p_phone
           order by x.id desc limit 1) r;
  v_total := public.nucleo_memorias_contar(p_client_id, p_phone);
  select case
    when v_resumo is not null then (v_resumo->>'ate_mensagem_id')::bigint + 1
    else coalesce((select m.id from public.chat_messages m
                    where m.client_id = p_client_id and m.phone = p_phone
                    order by m.id desc offset 23 limit 1),
                  (select min(m.id) from public.chat_messages m
                    where m.client_id = p_client_id and m.phone = p_phone))
  end into v_janela_inicio;
  if v_total > 8 and p_embedding is not null then
    select coalesce(jsonb_agg(to_jsonb(m) order by m.distancia, m.id desc), '[]'::jsonb) into v_mems
      from (select s.id, s.texto, s.categoria, s.quem_disse, s.mensagem_id, s.dita_em, s.vale_ate, s.criado_em, s.distancia
              from (select x.id, x.texto, x.categoria, x.quem_disse, x.mensagem_id, x.dita_em, x.vale_ate, x.criado_em,
                           x.embedding <=> p_embedding as distancia
                      from public.nucleo_memorias x
                     where x.client_id = p_client_id and x.phone = p_phone
                       and x.apagada_em is null and x.substituida_por is null
                       and (x.vale_ate is null or x.vale_ate > now())
                     order by (x.embedding is null), x.embedding <=> p_embedding, x.id desc
                     limit 8) s) m;
  elsif v_total > 8 then
    select coalesce(jsonb_agg(to_jsonb(m) order by m.id desc), '[]'::jsonb) into v_mems
      from (select x.id, x.texto, x.categoria, x.quem_disse, x.mensagem_id, x.dita_em, x.vale_ate, x.criado_em
              from public.nucleo_memorias x
             where x.client_id = p_client_id and x.phone = p_phone
               and x.apagada_em is null and x.substituida_por is null
               and (x.vale_ate is null or x.vale_ate > now())
             order by x.id desc
             limit 8) m;
  else
    select coalesce(jsonb_agg(to_jsonb(m) order by m.id), '[]'::jsonb) into v_mems
      from (select x.id, x.texto, x.categoria, x.quem_disse, x.mensagem_id, x.dita_em, x.vale_ate, x.criado_em
              from public.nucleo_memorias x
             where x.client_id = p_client_id and x.phone = p_phone
               and x.apagada_em is null and x.substituida_por is null
               and (x.vale_ate is null or x.vale_ate > now())
             order by x.id) m;
  end if;
  return jsonb_build_object(
    'resumo', v_resumo,
    'janela_inicio_id', v_janela_inicio,
    'tem_antigas', exists (select 1 from public.chat_messages m
                            where m.client_id = p_client_id and m.phone = p_phone
                              and m.id < coalesce(v_janela_inicio, 0)),
    'guarda_saude', coalesce((select c.guarda_dado_de_saude from public.clients c where c.id = p_client_id), false),
    'pendencias', coalesce((
      select jsonb_agg(to_jsonb(p) order by p.id)
        from (select x.id, x.quer, x.ja_fez, x.falta, x.vale_ate, x.resolvida_em, x.handoff_id
                from public.nucleo_pendencias x
               where x.client_id = p_client_id and x.phone = p_phone
                 and x.resolvida_em is null
                 and (x.vale_ate is null or x.vale_ate > now())
               order by x.id desc limit 20) p), '[]'::jsonb),
    'memorias', v_mems
  );
end $$;

create function public.nucleo_consolidar_ler(p_client_id uuid, p_phone text)
returns jsonb language plpgsql stable set search_path to '' as $$
declare
  v_ate bigint;
  v_resumo_ate bigint;
  v_resumo jsonb;
begin
  select coalesce(c.consolidada_ate, 0) into v_ate
    from public.nucleo_conversas c
   where c.client_id = p_client_id and c.phone = p_phone;
  v_ate := coalesce(v_ate, 0);
  select x.ate_mensagem_id, to_jsonb(x) into v_resumo_ate, v_resumo
    from public.nucleo_resumos x
   where x.client_id = p_client_id and x.phone = p_phone
   order by x.id desc limit 1;
  return jsonb_build_object(
    'guarda_saude', coalesce((select c.guarda_dado_de_saude from public.clients c where c.id = p_client_id), false),
    'consolidada_ate', v_ate,
    'resumo_anterior', v_resumo,
    'resumo_ate', v_resumo_ate,
    'novas', (select count(*)::int from public.chat_messages m
               where m.client_id = p_client_id and m.phone = p_phone and m.id > v_ate),
    'desde_resumo', (select count(*)::int from public.chat_messages m
                      where m.client_id = p_client_id and m.phone = p_phone
                        and m.id > coalesce(v_resumo_ate, 0)),
    'max_mensagem_id', (select coalesce(max(m.id), v_ate) from public.chat_messages m
                         where m.client_id = p_client_id and m.phone = p_phone),
    'tentativas', case
      when exists (select 1 from public.chat_messages m
                    where m.client_id = p_client_id and m.phone = p_phone
                      and m.id > coalesce((select max(x.ate_mensagem_id) from public.nucleo_consolidacoes x
                                            where x.client_id = p_client_id and x.phone = p_phone
                                              and x.estado in ('falhou', 'desistiu')), 0))
        and exists (select 1 from public.nucleo_consolidacoes x
                     where x.client_id = p_client_id and x.phone = p_phone and x.estado = 'desistiu')
      then 0
      else coalesce((select max(x.tentativas) from public.nucleo_consolidacoes x
                      where x.client_id = p_client_id and x.phone = p_phone
                        and x.estado = 'falhou' and x.ate_mensagem_id > v_ate), 0)
    end,
    'memorias', coalesce((
      select jsonb_agg(to_jsonb(x) order by x.id)
        from (select m.id, m.texto, m.categoria, m.quem_disse, m.vale_ate
                from public.nucleo_memorias m
               where m.client_id = p_client_id and m.phone = p_phone
                 and m.apagada_em is null and m.substituida_por is null
                 and (m.vale_ate is null or m.vale_ate > now())
               order by m.id) x), '[]'::jsonb),
    'ativas', (select count(*)::int from public.nucleo_memorias m
                where m.client_id = p_client_id and m.phone = p_phone
                  and m.apagada_em is null and m.substituida_por is null
                  and (m.vale_ate is null or m.vale_ate > now())),
    'pendencias', coalesce((
      select jsonb_agg(to_jsonb(x) order by x.id)
        from (select p.id, p.quer, p.ja_fez, p.falta, p.vale_ate, p.handoff_id
                from public.nucleo_pendencias p
               where p.client_id = p_client_id and p.phone = p_phone
                 and p.resolvida_em is null
                 and (p.vale_ate is null or p.vale_ate > now())
               order by p.id) x), '[]'::jsonb),
    'pedidos_abertos', coalesce((
      select jsonb_agg(to_jsonb(x) order by x.id)
        from (select h.id, h.summary, h.motivo
                from public.handoffs h
               where h.client_id = p_client_id and h.phone = p_phone and h.closed_at is null
               order by h.id) x), '[]'::jsonb),
    'mensagens', coalesce((
      select jsonb_agg(to_jsonb(x) order by x.id)
        from (select m.id, m.user_message, m.bot_message, m.message_type, m.created_at
                from (select m2.*
                        from public.chat_messages m2
                       where m2.client_id = p_client_id and m2.phone = p_phone and m2.id > v_ate
                       order by m2.id desc limit 60) m
               order by m.id) x), '[]'::jsonb)
  );
end $$;

create function public.nucleo_consolidacoes_devidas(p_limite int default 3)
returns table (client_id uuid, phone text, consolidada_ate bigint, novas int)
language plpgsql stable set search_path to '' set plan_cache_mode = force_custom_plan as $$
begin
  -- Per conversation (lateral), never a group by over every company's messages: nucleo_tem_trabalho
  -- calls this from the 10 s cron.
  return query
  select c.client_id, c.phone, c.consolidada_ate,
         (select count(*)::int from public.chat_messages m
           where m.client_id = c.client_id and m.phone = c.phone and m.id > c.consolidada_ate) as novas
    from public.nucleo_conversas c
    join public.clients cl on cl.id = c.client_id
    cross join lateral (
      select max(m.id) as max_id, max(coalesce(m.created_at, now())) as ultima_em
        from public.chat_messages m
       where m.client_id = c.client_id and m.phone = c.phone
    ) u
   where cl.nucleo_modo in ('observa', 'real')
     and u.max_id > c.consolidada_ate
     and u.ultima_em < now() - interval '60 seconds'
     and (c.trava_ate is null or c.trava_ate <= now())
     and not exists (select 1 from public.nucleo_eventos e
                      where e.client_id = c.client_id and e.phone = c.phone
                        and e.consumido_em is null and e.desistiu_em is null)
     and not exists (select 1 from public.nucleo_saida s
                      where s.client_id = c.client_id and s.phone = c.phone
                        and s.estado in ('pendente', 'enviando', 'desconhecida'))
     and not exists (select 1 from public.nucleo_consolidacoes f
                      where f.client_id = c.client_id and f.phone = c.phone
                        and f.estado = 'falhou' and f.proxima_em > now()
                        and not exists (select 1 from public.chat_messages m
                                         where m.client_id = c.client_id and m.phone = c.phone
                                           and m.id > coalesce(f.ate_mensagem_id, 0)))
   order by u.ultima_em
   limit greatest(coalesce(p_limite, 3), 0);
end $$;

create function public.nucleo_consolidar_falhou(
  p_client_id uuid, p_phone text, p_modo text,
  p_de bigint default 0, p_ate bigint default null,
  p_tentativas int default 1, p_erro text default null, p_ms int default null,
  p_tokens_entrada int default null, p_tokens_cache int default null, p_tokens_saida int default null,
  p_custo_usd numeric default null)
returns jsonb language plpgsql set search_path to '' as $$
declare v_estado text; v_proxima timestamptz;
begin
  v_estado := case when coalesce(p_tentativas, 1) >= 3 then 'desistiu' else 'falhou' end;
  v_proxima := now() + case coalesce(p_tentativas, 1)
    when 1 then interval '1 minute'
    when 2 then interval '10 minutes'
    else interval '60 minutes' end;
  insert into public.nucleo_consolidacoes
    (client_id, phone, estado, de_mensagem_id, ate_mensagem_id, tokens_entrada, tokens_cache,
     tokens_saida, custo_usd, ms, erro, modo, tentativas, proxima_em)
  values
    (p_client_id, p_phone, v_estado, coalesce(p_de, 0), p_ate, p_tokens_entrada, p_tokens_cache,
     p_tokens_saida, p_custo_usd, p_ms, left(coalesce(p_erro, ''), 500),
     case when p_modo in ('observa', 'real', 'teste') then p_modo else 'observa' end,
     greatest(coalesce(p_tentativas, 1), 1), v_proxima);
  return jsonb_build_object('estado', v_estado, 'proxima_em', v_proxima);
end $$;

create function public.nucleo_consolidar_pulou(
  p_client_id uuid, p_phone text, p_modo text, p_de bigint, p_ate bigint)
returns jsonb language plpgsql set search_path to '' as $$
begin
  perform 1 from public.nucleo_conversas c
   where c.client_id = p_client_id and c.phone = p_phone for update;
  if not found then
    insert into public.nucleo_conversas (client_id, phone, consolidada_ate)
    values (p_client_id, p_phone, p_ate)
    on conflict (client_id, phone) do update set consolidada_ate = greatest(public.nucleo_conversas.consolidada_ate, excluded.consolidada_ate);
  else
    update public.nucleo_conversas c set consolidada_ate = greatest(c.consolidada_ate, p_ate)
     where c.client_id = p_client_id and c.phone = p_phone;
  end if;
  insert into public.nucleo_consolidacoes (client_id, phone, estado, de_mensagem_id, ate_mensagem_id, modo)
  values (p_client_id, p_phone, 'pulou', coalesce(p_de, 0), p_ate,
    case when p_modo in ('observa', 'real', 'teste') then p_modo else 'observa' end);
  return jsonb_build_object('estado', 'pulou');
end $$;

create function public.nucleo_consolidar_gravar(
  p_client_id uuid, p_phone text, p_modo text,
  p_de bigint, p_ate bigint,
  p_memorias jsonb default '[]'::jsonb,
  p_pendencias jsonb default '[]'::jsonb,
  p_resolver bigint[] default '{}',
  p_resumo_texto text default null,
  p_resumo_ate bigint default null,
  p_tokens_entrada int default null, p_tokens_cache int default null, p_tokens_saida int default null,
  p_custo_usd numeric default null, p_ms int default null, p_teto boolean default false)
returns jsonb language plpgsql set search_path to '' as $$
declare
  v_guarda boolean;
  v_atual bigint;
  v_novas int := 0;
  v_resumo_feito boolean := false;
  v_teto boolean := coalesce(p_teto, false);
  v_item jsonb;
  v_texto text;
  v_id bigint;
  v_substitui bigint;
  v_ativas int;
begin
  select coalesce(c.guarda_dado_de_saude, false) into v_guarda
    from public.clients c where c.id = p_client_id;

  insert into public.nucleo_conversas (client_id, phone, consolidada_ate)
  values (p_client_id, p_phone, 0)
  on conflict (client_id, phone) do nothing;
  select c.consolidada_ate into v_atual
    from public.nucleo_conversas c
   where c.client_id = p_client_id and c.phone = p_phone for update;

  if v_atual >= coalesce(p_ate, 0) and exists (
    select 1 from public.nucleo_consolidacoes x
     where x.client_id = p_client_id and x.phone = p_phone
       and x.estado in ('feita', 'teto', 'pulou') and x.ate_mensagem_id = p_ate
  ) then
    return jsonb_build_object('gravou', false, 'motivo', 'ja_feita');
  end if;

  if coalesce(p_memorias, '[]'::jsonb) <> '[]'::jsonb then
    for v_item in select value from jsonb_array_elements(coalesce(p_memorias, '[]'::jsonb)) loop
      v_texto := btrim(coalesce(v_item->>'texto', ''));
      continue when v_texto = '';
      continue when length(v_texto) > 200;
      continue when v_texto ~ '\d{3}\.\d{3}\.\d{3}-\d{2}' or v_texto ~ '(^|[^0-9])[0-9]{11}([^0-9]|$)'
        or v_texto ~ '\d{1,2}\.\d{3}\.\d{3}-[0-9Xx]';
      continue when not v_guarda and coalesce(v_item->>'categoria', '') = 'saude';
      continue when exists (select 1 from public.nucleo_memorias m
                             where m.client_id = p_client_id and m.phone = p_phone
                               and m.apagada_em is null and m.substituida_por is null
                               and lower(btrim(m.texto)) = lower(v_texto));
      select count(*)::int into v_ativas from public.nucleo_memorias m
       where m.client_id = p_client_id and m.phone = p_phone
         and m.apagada_em is null and m.substituida_por is null
         and (m.vale_ate is null or m.vale_ate > now());
      if v_ativas >= 50 then
        v_teto := true;
        continue;
      end if;
      v_substitui := nullif(v_item->>'substitui', '')::bigint;
      if v_substitui is not null and not exists (
        select 1 from public.nucleo_memorias m
         where m.client_id = p_client_id and m.phone = p_phone
           and m.id = v_substitui and m.apagada_em is null and m.substituida_por is null
      ) then
        v_substitui := null;
      end if;
      insert into public.nucleo_memorias
        (client_id, phone, texto, categoria, quem_disse, mensagem_id, dita_em, vale_ate, embedding, modo)
      values (
        p_client_id, p_phone, v_texto,
        case when coalesce(v_item->>'categoria', '') in ('preferencia', 'restricao', 'necessidade', 'saude', 'outro')
             then v_item->>'categoria' else 'outro' end,
        case when coalesce(v_item->>'quem_disse', '') = 'time' then 'time' else 'cliente' end,
        nullif(v_item->>'mensagem_id', '')::bigint,
        nullif(v_item->>'dita_em', '')::timestamptz,
        nullif(v_item->>'vale_ate', '')::timestamptz,
        nullif(v_item->>'embedding', '')::extensions.vector(1536),
        case when p_modo in ('observa', 'real', 'teste') then p_modo else 'observa' end
      ) returning id into v_id;
      v_novas := v_novas + 1;
      if v_substitui is not null then
        update public.nucleo_memorias m set substituida_por = v_id
         where m.client_id = p_client_id and m.phone = p_phone and m.id = v_substitui;
      end if;
    end loop;
  end if;

  if coalesce(p_pendencias, '[]'::jsonb) <> '[]'::jsonb then
    for v_item in select value from jsonb_array_elements(coalesce(p_pendencias, '[]'::jsonb)) loop
      continue when btrim(coalesce(v_item->>'quer', '')) = ''
        and btrim(coalesce(v_item->>'ja_fez', '')) = ''
        and btrim(coalesce(v_item->>'falta', '')) = '';
      insert into public.nucleo_pendencias
        (client_id, phone, quer, ja_fez, falta, vale_ate, modo)
      values (
        p_client_id, p_phone,
        left(coalesce(v_item->>'quer', ''), 300),
        left(coalesce(v_item->>'ja_fez', ''), 300),
        left(coalesce(v_item->>'falta', ''), 300),
        now() + interval '14 days',
        case when p_modo in ('observa', 'real', 'teste') then p_modo else 'observa' end
      );
    end loop;
  end if;

  if coalesce(p_resolver, '{}') <> '{}' then
    update public.nucleo_pendencias p set resolvida_em = now()
     where p.client_id = p_client_id and p.phone = p_phone
       and p.id = any (p_resolver) and p.resolvida_em is null;
  end if;

  if p_resumo_texto is not null and btrim(p_resumo_texto) <> '' and p_resumo_ate is not null then
    insert into public.nucleo_resumos (client_id, phone, texto, ate_mensagem_id, modo)
    values (p_client_id, p_phone, p_resumo_texto, p_resumo_ate,
      case when p_modo in ('observa', 'real', 'teste') then p_modo else 'observa' end)
    on conflict (client_id, phone, ate_mensagem_id) do nothing;
    v_resumo_feito := found;
  end if;

  update public.nucleo_conversas c
     set consolidada_ate = greatest(c.consolidada_ate, coalesce(p_ate, c.consolidada_ate))
   where c.client_id = p_client_id and c.phone = p_phone;

  insert into public.nucleo_consolidacoes
    (client_id, phone, estado, de_mensagem_id, ate_mensagem_id, tokens_entrada, tokens_cache,
     tokens_saida, custo_usd, ms, modo, tentativas)
  values
    (p_client_id, p_phone, case when v_teto then 'teto' else 'feita' end,
     coalesce(p_de, 0), p_ate, p_tokens_entrada, p_tokens_cache, p_tokens_saida,
     p_custo_usd, p_ms,
     case when p_modo in ('observa', 'real', 'teste') then p_modo else 'observa' end, 1);

  return jsonb_build_object('gravou', true, 'memorias', v_novas, 'resumo', v_resumo_feito, 'teto', v_teto);
end $$;

create function public.nucleo_apagar_memoria(p_client_id uuid, p_phone text, p_id bigint)
returns jsonb language plpgsql set search_path to '' as $$
begin
  update public.nucleo_memorias m
     set apagada_em = now(), texto = '', embedding = null
   where m.client_id = p_client_id and m.phone = p_phone and m.id = p_id and m.apagada_em is null;
  return jsonb_build_object('apagou', found);
end $$;

create function public.nucleo_apagar_memorias(p_client_id uuid, p_phone text)
returns int language plpgsql set search_path to '' as $$
declare v_n int;
begin
  with apagadas as (
    update public.nucleo_memorias m
       set apagada_em = now(), texto = '', embedding = null
     where m.client_id = p_client_id and m.phone = p_phone and m.apagada_em is null
    returning m.id
  ) select count(*)::int into v_n from apagadas;
  return v_n;
end $$;

create function public.nucleo_apagar_memorias_de_saude(p_client_id uuid)
returns int language plpgsql set search_path to '' as $$
declare v_n int;
begin
  with apagadas as (
    update public.nucleo_memorias m
       set apagada_em = now(), texto = '', embedding = null
     where m.client_id = p_client_id and m.categoria = 'saude' and m.apagada_em is null
    returning m.id
  ) select count(*)::int into v_n from apagadas;
  return v_n;
end $$;

create function public.nucleo_buscar_conversa_antiga(
  p_client_id uuid, p_phone text, p_texto text, p_antes_de bigint, p_limite int default 5)
returns table (id bigint, phone text, user_message text, bot_message text, message_type text, created_at timestamptz)
language plpgsql stable set search_path to '' set plan_cache_mode = force_custom_plan as $$
declare
  v_limite int := least(greatest(coalesce(p_limite, 5), 1), 5);
  v_termos text[];
  v_and tsquery;
  v_or tsquery;
  v_tem_and boolean;
begin
  v_termos := coalesce((
    select array_agg(t) from (
      select trim(both from t) as t
        from unnest(string_to_array(extensions.unaccent(lower(coalesce(p_texto, ''))), ' ')) as t
       where length(trim(both from t)) >= 2
    ) s), '{}'::text[]);
  if coalesce(array_length(v_termos, 1), 0) = 0 then return; end if;
  v_and := to_tsquery('portuguese', (select string_agg(quote_literal(t), ' & ') from unnest(v_termos) as t));
  v_or := to_tsquery('portuguese', (select string_agg(quote_literal(t), ' | ') from unnest(v_termos) as t));

  select exists (
    select 1 from public.chat_messages m
     where m.client_id = p_client_id and m.phone = p_phone
       and (p_antes_de is null or m.id < p_antes_de)
       and to_tsvector('portuguese', extensions.unaccent(coalesce(m.user_message, '') || ' ' || coalesce(m.bot_message, ''))) @@ v_and
  ) into v_tem_and;

  if v_tem_and then
    return query
      select m.id, m.phone, m.user_message, m.bot_message, m.message_type, m.created_at
        from public.chat_messages m
       where m.client_id = p_client_id and m.phone = p_phone
         and (p_antes_de is null or m.id < p_antes_de)
         and to_tsvector('portuguese', extensions.unaccent(coalesce(m.user_message, '') || ' ' || coalesce(m.bot_message, ''))) @@ v_and
       order by ts_rank(to_tsvector('portuguese', extensions.unaccent(coalesce(m.user_message, '') || ' ' || coalesce(m.bot_message, ''))),
                        v_and) desc, m.created_at desc nulls last, m.id desc
       limit v_limite;
  else
    return query
      select m.id, m.phone, m.user_message, m.bot_message, m.message_type, m.created_at
        from public.chat_messages m
       where m.client_id = p_client_id and m.phone = p_phone
         and (p_antes_de is null or m.id < p_antes_de)
         and to_tsvector('portuguese', extensions.unaccent(coalesce(m.user_message, '') || ' ' || coalesce(m.bot_message, ''))) @@ v_or
       order by ts_rank(to_tsvector('portuguese', extensions.unaccent(coalesce(m.user_message, '') || ' ' || coalesce(m.bot_message, ''))),
                        v_or) desc, m.created_at desc nulls last, m.id desc
       limit v_limite;
  end if;
end $$;

create function public.nucleo_admin_consolidacoes(
  p_client_id uuid, p_phone text,
  p_antes_em timestamptz default null, p_antes_id bigint default null)
returns table (
  id bigint, phone text, estado text, tokens_entrada int, tokens_cache int, tokens_saida int,
  custo_usd numeric, ms int, erro text, modo text, tentativas int, criado_em timestamptz)
language plpgsql stable set search_path to '' set plan_cache_mode = force_custom_plan as $$
begin
  return query
    select x.id, x.phone, x.estado, x.tokens_entrada, x.tokens_cache, x.tokens_saida,
           x.custo_usd, x.ms, x.erro, x.modo, x.tentativas, x.criado_em
      from public.nucleo_consolidacoes x
     where x.client_id = p_client_id
       and (p_phone is null or x.phone = p_phone)
       and (p_antes_id is null or (x.criado_em, x.id) < (p_antes_em, p_antes_id))
     order by x.criado_em desc, x.id desc
     limit 10;
end $$;

create or replace function public.nucleo_tem_trabalho()
returns boolean language sql stable set search_path to '' as $$
  select exists (
    select 1 from public.nucleo_conversas c
     where c.pronta_em <= now() and (c.trava_ate is null or c.trava_ate <= now())
       and exists (select 1 from public.nucleo_eventos e
                    where e.client_id = c.client_id and e.phone = c.phone and e.consumido_em is null
                      and e.desistiu_em is null and e.disponivel_em <= now()))
  or exists (select 1 from public.nucleo_saida s where s.estado = 'pendente' and s.proxima_em <= now())
  or exists (select 1 from public.nucleo_saida s
              where s.estado = 'enviando' and s.enviando_em < now() - interval '60 seconds')
  or exists (select 1 from public.nucleo_saida s where s.estado = 'desconhecida' and s.conferida_em is null)
  or exists (select 1 from public.nucleo_conversas c where c.volta_da_ia_em <= now())
  or exists (select 1 from public.agendamentos a where a.status = 'segurado' and a.segurado_ate <= now())
  or exists (select 1 from public.nucleo_consolidacoes_devidas(1) d);
$$;

revoke all on function public.nucleo_memorias_contar(uuid, text) from public, anon, authenticated;
revoke all on function public.nucleo_contexto_da_memoria(uuid, text, extensions.vector) from public, anon, authenticated;
revoke all on function public.nucleo_consolidar_ler(uuid, text) from public, anon, authenticated;
revoke all on function public.nucleo_consolidacoes_devidas(int) from public, anon, authenticated;
revoke all on function public.nucleo_consolidar_falhou(uuid, text, text, bigint, bigint, int, text, int, int, int, int, numeric) from public, anon, authenticated;
revoke all on function public.nucleo_consolidar_pulou(uuid, text, text, bigint, bigint) from public, anon, authenticated;
revoke all on function public.nucleo_consolidar_gravar(uuid, text, text, bigint, bigint, jsonb, jsonb, bigint[], text, bigint, int, int, int, numeric, int, boolean) from public, anon, authenticated;
revoke all on function public.nucleo_apagar_memoria(uuid, text, bigint) from public, anon, authenticated;
revoke all on function public.nucleo_apagar_memorias(uuid, text) from public, anon, authenticated;
revoke all on function public.nucleo_apagar_memorias_de_saude(uuid) from public, anon, authenticated;
revoke all on function public.nucleo_buscar_conversa_antiga(uuid, text, text, bigint, int) from public, anon, authenticated;
revoke all on function public.nucleo_admin_consolidacoes(uuid, text, timestamptz, bigint) from public, anon, authenticated;
grant execute on function public.nucleo_memorias_contar(uuid, text),
  public.nucleo_contexto_da_memoria(uuid, text, extensions.vector),
  public.nucleo_consolidar_ler(uuid, text),
  public.nucleo_consolidacoes_devidas(int),
  public.nucleo_consolidar_falhou(uuid, text, text, bigint, bigint, int, text, int, int, int, int, numeric),
  public.nucleo_consolidar_pulou(uuid, text, text, bigint, bigint),
  public.nucleo_consolidar_gravar(uuid, text, text, bigint, bigint, jsonb, jsonb, bigint[], text, bigint, int, int, int, numeric, int, boolean),
  public.nucleo_apagar_memoria(uuid, text, bigint),
  public.nucleo_apagar_memorias(uuid, text),
  public.nucleo_apagar_memorias_de_saude(uuid),
  public.nucleo_buscar_conversa_antiga(uuid, text, text, bigint, int),
  public.nucleo_admin_consolidacoes(uuid, text, timestamptz, bigint)
  to service_role;
