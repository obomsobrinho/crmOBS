-- Nucleo do agente, fase 1 (docs/plano-core-agente-v6.md, secoes 5, 6, 10, 12 e 25 item 9):
-- fila de eventos, trava por conversa, execucoes e passos do painel, acoes feitas e caixa de saida.
-- Toda empresa nasce em `nucleo_modo = desligado`: aplicar isto nao muda nenhum atendimento.
-- Tabelas novas: RLS ligada e sem politica, nada para anon nem authenticated, so service_role.
-- Funcoes: recebem p_client_id (ou o token da trava) e so service_role executa.
-- Retencao: enquanto a conta existir (D7); saem com a empresa (TABELAS_DO_CLIENTE, lib/admin-purga.ts).
-- A copia inteira do que o modelo leu (nucleo_execucoes.copia_lida) vive 7 dias (F14, migracao do cron).
-- Indice de whatsapp_id sem concurrently: nao roda em transacao e a tabela e pequena (Q6).

-- 1. Colunas em tabelas que ja existem ------------------------------------------------------------

alter table public.clients
  add column nucleo_modo text not null default 'desligado' check (nucleo_modo in ('desligado', 'observa', 'real')),
  add column nucleo_real_desde timestamptz;
comment on column public.clients.nucleo_modo is 'Motor de atendimento da empresa. So o dono do produto muda, direto no banco.';
comment on column public.clients.nucleo_real_desde is 'Quando virou real: a reconciliacao nunca olha antes disso. Preenchida pelo trigger.';

create function public.nucleo_marcar_real_desde()
returns trigger language plpgsql set search_path to '' as $$
begin
  if new.nucleo_modo = 'real' and old.nucleo_modo is distinct from 'real' then
    new.nucleo_real_desde := now();
  end if;
  return new;
end $$;
create trigger clients_nucleo_real_desde before update of nucleo_modo on public.clients
  for each row execute function public.nucleo_marcar_real_desde();

alter table public.chat_messages add column whatsapp_id text;
create index chat_messages_whatsapp_id on public.chat_messages (client_id, whatsapp_id) where whatsapp_id is not null;

alter table public.dados_cliente
  add column ia_pausa_origem text check (ia_pausa_origem in ('respondeu', 'botao'));
grant update (ia_pausa_origem) on public.dados_cliente to authenticated;

-- A origem so existe enquanto a conversa esta pausada, quem quer que reative.
create function public.nucleo_limpar_origem_da_pausa()
returns trigger language plpgsql set search_path to '' as $$
begin
  if new.atendimento_ia is distinct from 'pause' then
    new.ia_pausa_origem := null;
  end if;
  return new;
end $$;
create trigger dados_cliente_origem_da_pausa before insert or update on public.dados_cliente
  for each row execute function public.nucleo_limpar_origem_da_pausa();

alter table public.handoffs
  add column origem text check (origem in ('cliente', 'falha')),
  add column executando_em timestamptz,
  add column execucao_erro text;
comment on column public.handoffs.executando_em is 'O nucleo esta fazendo o que o time respondeu; o pedido so fecha depois.';
comment on column public.handoffs.execucao_erro is 'Por que a ordem do time nao foi feita; o pedido continua aberto.';

-- 2. Tabelas do nucleo ----------------------------------------------------------------------------

create table public.nucleo_conversas (
  client_id uuid not null references public.clients(id) on delete cascade,
  phone text not null,
  versao bigint not null default 0,
  trava_token uuid,
  trava_ate timestamptz,
  primeira_em timestamptz,
  pronta_em timestamptz,
  rodada_id uuid,
  reinicios int not null default 0,
  primary key (client_id, phone)
);
create index nucleo_conversas_prontas on public.nucleo_conversas (pronta_em) where pronta_em is not null;
create index nucleo_conversas_travadas on public.nucleo_conversas (client_id, trava_ate) where trava_ate is not null;

create table public.nucleo_eventos (
  id bigint generated always as identity primary key,
  client_id uuid not null references public.clients(id) on delete cascade,
  phone text not null,
  tipo text not null check (tipo in ('mensagem', 'orientacao', 'mensagem_do_time')),
  modo text not null check (modo in ('observa', 'real')),
  chave text not null,
  dados jsonb not null default '{}'::jsonb,
  chat_message_id bigint,
  media_path text,
  disponivel_em timestamptz not null default now(),
  criado_em timestamptz not null default now(),
  rodada_id uuid,
  consumido_em timestamptz,
  tentativas int not null default 0,
  primeira_falha_em timestamptz,
  desistiu_em timestamptz,
  erro text,
  unique (client_id, chave)
);
create index nucleo_eventos_pendentes on public.nucleo_eventos (client_id, phone, id)
  where consumido_em is null and desistiu_em is null;
create index nucleo_eventos_rodada on public.nucleo_eventos (rodada_id) where rodada_id is not null;

create table public.nucleo_execucoes (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete cascade,
  phone text not null,
  rodada_id uuid not null,
  motor_versao text not null,
  modo text not null check (modo in ('observa', 'real', 'teste')),
  inicio timestamptz not null default now(),
  fim timestamptz,
  resultado text check (resultado in ('enviou', 'quieta', 'descartada', 'pediu_pessoa', 'falhou')),
  motivo text,
  tokens_entrada int,
  tokens_saida int,
  tokens_cache int,
  custo_usd numeric,
  agente_id uuid,
  copia_lida jsonb
);
create index nucleo_execucoes_lista on public.nucleo_execucoes (client_id, inicio desc, id desc);
create index nucleo_execucoes_copia on public.nucleo_execucoes (inicio) where copia_lida is not null;
create index nucleo_execucoes_conversa on public.nucleo_execucoes (client_id, phone, inicio desc, id desc);

create table public.nucleo_passos (
  id bigint generated always as identity primary key,
  execucao_id uuid not null references public.nucleo_execucoes(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  ordem int not null,
  tipo text not null check (tipo in ('contexto', 'modelo', 'ferramenta', 'conferencia', 'saida')),
  resumo jsonb not null default '{}'::jsonb,
  ms int,
  erro text
);
create index nucleo_passos_execucao on public.nucleo_passos (execucao_id, ordem);
create index nucleo_passos_client on public.nucleo_passos (client_id, id);

create table public.nucleo_acoes (
  id bigint generated always as identity primary key,
  client_id uuid not null references public.clients(id) on delete cascade,
  phone text not null,
  rodada_id uuid not null,
  chave text not null,
  tipo text not null check (tipo in ('marcar', 'remarcar', 'cancelar', 'confirmar_presenca', 'abrir_pedido')),
  argumentos jsonb not null default '{}'::jsonb,
  estado text not null check (estado in ('feita', 'recusada')),
  resultado jsonb,
  alvo_id text,
  criado_em timestamptz not null default now(),
  unique (client_id, chave)
);
create index nucleo_acoes_rodada on public.nucleo_acoes (client_id, rodada_id);

create table public.nucleo_saida (
  id bigint generated always as identity primary key,
  client_id uuid not null references public.clients(id) on delete cascade,
  phone text not null,
  execucao_id uuid not null references public.nucleo_execucoes(id) on delete cascade,
  rodada_id uuid not null,
  parte int not null,
  tipo text not null check (tipo in ('texto', 'midia')),
  conteudo text not null default '',
  midia jsonb,
  destino text not null default 'cliente' check (destino in ('cliente', 'aviso')),
  sem_digitar boolean not null default false,
  versao_lida bigint not null default 0,
  reinicios int not null default 0,
  agente_extra boolean not null default false,
  estado text not null default 'pendente'
    check (estado in ('pendente', 'enviando', 'aceita', 'recusada', 'desconhecida', 'descartada')),
  tentativas int not null default 0,
  proxima_em timestamptz not null default now(),
  enviando_em timestamptz,
  whatsapp_id text,
  chat_message_id bigint,
  entregue_em timestamptz,
  falhou_em timestamptz,
  conferida_em timestamptz,
  erro text,
  criado_em timestamptz not null default now(),
  unique (execucao_id, parte)
);
create index nucleo_saida_client on public.nucleo_saida (client_id, id);
create index nucleo_saida_abertas on public.nucleo_saida (client_id, phone, id) where estado in ('pendente', 'enviando');
create index nucleo_saida_prontas on public.nucleo_saida (proxima_em) where estado = 'pendente';
create index nucleo_saida_desconhecidas on public.nucleo_saida (id) where estado = 'desconhecida' and conferida_em is null;
create index nucleo_saida_aceitas on public.nucleo_saida (client_id, phone, enviando_em) where estado = 'aceita';

do $$
declare t text;
begin
  foreach t in array array['nucleo_conversas', 'nucleo_eventos', 'nucleo_execucoes', 'nucleo_passos', 'nucleo_acoes', 'nucleo_saida'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated, public', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;

-- 3. Entrada ---------------------------------------------------------------------------------------

-- Empurra a espera do agrupamento (features/nucleo/regras/agrupamento.ts: mesma conta).
create function public.nucleo_empurrar(p_client_id uuid, p_phone text, p_na_hora boolean)
returns timestamptz language plpgsql set search_path to '' as $$
declare v_pronta timestamptz;
begin
  insert into public.nucleo_conversas (client_id, phone) values (p_client_id, p_phone)
  on conflict do nothing;
  update public.nucleo_conversas c
     set versao = c.versao + (case when p_na_hora then 0 else 1 end),
         primeira_em = coalesce(c.primeira_em, now()),
         pronta_em = case
           when p_na_hora then now()
           else least(
             greatest(coalesce(c.primeira_em, now()) + interval '15 seconds', now() + interval '5 seconds'),
             coalesce(c.primeira_em, now()) + interval '47 seconds')
         end
   where c.client_id = p_client_id and c.phone = p_phone
   returning c.pronta_em into v_pronta;
  return v_pronta;
end $$;

-- Mensagem do cliente: linha em chat_messages (so em real) e evento na MESMA transacao (6.2).
-- Repetida (mesma chave): nada muda, a nao ser o media_path da segunda chamada (4.4).
create function public.nucleo_receber(
  p_client_id uuid, p_phone text, p_modo text, p_chave text, p_dados jsonb, p_abre_turno boolean,
  p_texto text default null, p_nome text default null, p_tipo_da_mensagem text default 'text',
  p_whatsapp_id text default null, p_chat_message_id bigint default null, p_media_path text default null)
returns table (novo boolean, evento_id bigint, chat_message_id bigint, pronta_em timestamptz)
language plpgsql set search_path to '' as $$
declare
  v_evento bigint;
  v_chat bigint := p_chat_message_id;
  v_pronta timestamptz;
begin
  insert into public.nucleo_eventos (client_id, phone, tipo, modo, chave, dados, media_path)
  values (p_client_id, p_phone, 'mensagem', p_modo, p_chave, p_dados, p_media_path)
  on conflict (client_id, chave) do nothing
  returning id into v_evento;

  if v_evento is null then
    update public.nucleo_eventos e set media_path = p_media_path
     where e.client_id = p_client_id and e.chave = p_chave and e.media_path is null and p_media_path is not null;
    if found and p_modo = 'real' then
      update public.chat_messages m set media_url = p_media_path, media_type = m.message_type
        from public.nucleo_eventos e
       where e.client_id = p_client_id and e.chave = p_chave and m.id = e.chat_message_id and m.client_id = p_client_id;
    end if;
    return query select false, e.id, e.chat_message_id, null::timestamptz
      from public.nucleo_eventos e where e.client_id = p_client_id and e.chave = p_chave;
    return;
  end if;

  if p_modo = 'real' then
    insert into public.dados_cliente (client_id, telefone, nomewpp)
    values (p_client_id, p_phone, p_nome)
    on conflict (client_id, telefone) do nothing;
    insert into public.chat_messages (client_id, phone, user_message, nomewpp, message_type, whatsapp_id, media_url, media_type)
    values (p_client_id, p_phone, p_texto, p_nome, p_tipo_da_mensagem, p_whatsapp_id, p_media_path,
            case when p_media_path is not null then p_tipo_da_mensagem end)
    returning id into v_chat;
  end if;
  update public.nucleo_eventos set chat_message_id = v_chat where id = v_evento;

  if p_abre_turno then
    v_pronta := public.nucleo_empurrar(p_client_id, p_phone, false);
  else
    -- Figurinha, contato e afins ficam gravados e nao abrem turno.
    update public.nucleo_eventos set consumido_em = now() where id = v_evento;
  end if;
  return query select true, v_evento, v_chat, v_pronta;
end $$;

-- Alguem digitou no WhatsApp da empresa (12.4). So para empresa em real.
-- Devolve 'repetida', 'eco' (nossa), 'reativou' ("Atendimento finalizado") ou 'pausou'.
create function public.nucleo_mensagem_do_time(
  p_client_id uuid, p_phone text, p_chave text, p_texto text, p_tipo_da_mensagem text,
  p_whatsapp_id text default null, p_media_path text default null)
returns text language plpgsql set search_path to '' as $$
declare v_evento bigint; v_chat bigint;
begin
  if exists (
    select 1 from public.nucleo_saida s
     where s.client_id = p_client_id and s.phone = p_phone and s.destino = 'cliente'
       and s.estado in ('enviando', 'aceita')
       and case
         when p_whatsapp_id is not null and s.whatsapp_id is not null then s.whatsapp_id = p_whatsapp_id
         else s.enviando_em > now() - interval '2 minutes' and s.conteudo = p_texto
       end
  ) then
    return 'eco';
  end if;

  insert into public.nucleo_eventos (client_id, phone, tipo, modo, chave, dados, consumido_em)
  values (p_client_id, p_phone, 'mensagem_do_time', 'real', p_chave, '{}'::jsonb, now())
  on conflict (client_id, chave) do nothing
  returning id into v_evento;
  if v_evento is null then return 'repetida'; end if;

  -- Texto exato, como o n8n de hoje: so reativa, nada e gravado (Q7).
  if p_texto = 'Atendimento finalizado' then
    update public.dados_cliente set atendimento_ia = 'reativada'
     where client_id = p_client_id and telefone = p_phone;
    return 'reativou';
  end if;

  insert into public.chat_messages (client_id, phone, bot_message, message_type, whatsapp_id, media_url)
  values (p_client_id, p_phone, p_texto, p_tipo_da_mensagem, p_whatsapp_id, p_media_path)
  returning id into v_chat;
  update public.nucleo_eventos set chat_message_id = v_chat where id = v_evento;
  -- Ja pausada fica como esta: nunca por cima de 'botao' (nem de origem nula, que vale 'botao').
  update public.dados_cliente set atendimento_ia = 'pause', ia_pausa_origem = 'respondeu'
   where client_id = p_client_id and telefone = p_phone and atendimento_ia is distinct from 'pause';
  return 'pausou';
end $$;

-- O time respondeu um pedido (12.3): o evento e a marca no pedido, juntos. Nao fecha o pedido.
create function public.nucleo_orientacao(p_client_id uuid, p_handoff_id bigint, p_instrucao text, p_user_id uuid)
returns text language plpgsql set search_path to '' as $$
declare v_phone text;
begin
  update public.handoffs h
     set executando_em = now(), execucao_erro = null, instruction = p_instrucao
   where h.client_id = p_client_id and h.id = p_handoff_id and h.closed_at is null and h.executando_em is null
   returning h.phone into v_phone;
  if v_phone is null then return null; end if;
  -- Orientar religa a IA e tira o responsavel, como a rota de hoje (IA e pessoa nunca atendem juntas).
  update public.dados_cliente set atendimento_ia = 'ativa' where client_id = p_client_id and telefone = v_phone;
  update public.conversations set assigned_user_id = null, pending_instruction = null,
         pending_instruction_at = null, pending_instruction_by = null
   where client_id = p_client_id and phone = v_phone;
  insert into public.nucleo_eventos (client_id, phone, tipo, modo, chave, dados)
  values (p_client_id, v_phone, 'orientacao', 'real',
          'orientacao:' || p_handoff_id || ':' || extract(epoch from clock_timestamp())::text,
          jsonb_build_object('handoff_id', p_handoff_id, 'instrucao', p_instrucao, 'user_id', p_user_id));
  perform public.nucleo_empurrar(p_client_id, v_phone, true);
  return v_phone;
end $$;

-- 4. Trava (6.4, 6.5) ------------------------------------------------------------------------------

-- Uma conversa pronta por chamada: a empresa com menos conversas rodando primeiro, depois a mais antiga.
create function public.nucleo_pegar_conversa(p_trava_segundos int default 90, p_max_por_empresa int default 5)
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
  select c.client_id, c.phone into v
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

  return query
    update public.nucleo_conversas c
       set trava_token = gen_random_uuid(),
           trava_ate = now() + make_interval(secs => p_trava_segundos),
           rodada_id = coalesce(c.rodada_id, gen_random_uuid())
     where c.client_id = v.client_id and c.phone = v.phone
     returning c.client_id, c.phone, c.trava_token, c.rodada_id, c.versao, c.reinicios;
end $$;

-- false = a trava foi perdida: quem chama para na hora.
create function public.nucleo_renovar_trava(p_client_id uuid, p_phone text, p_token uuid, p_trava_segundos int default 90)
returns boolean language plpgsql set search_path to '' as $$
begin
  update public.nucleo_conversas c set trava_ate = now() + make_interval(secs => p_trava_segundos)
   where c.client_id = p_client_id and c.phone = p_phone and c.trava_token = p_token and c.trava_ate > now();
  return found;
end $$;

-- Solta sem fechar (etapa que nao coube, ou midia ainda nao chegou): a rodada continua.
create function public.nucleo_soltar(p_client_id uuid, p_phone text, p_token uuid, p_em_ms int default 0)
returns boolean language plpgsql set search_path to '' as $$
begin
  update public.nucleo_conversas c
     set trava_token = null, trava_ate = null, pronta_em = now() + make_interval(secs => p_em_ms / 1000.0)
   where c.client_id = p_client_id and c.phone = p_phone and c.trava_token = p_token;
  return found;
end $$;

-- Falha (6.5): conta nos eventos, agenda a proxima tentativa e solta. A regra da espera e do
-- "desistir" e do TypeScript (features/nucleo/regras/falhas.ts).
create function public.nucleo_registrar_falha(
  p_client_id uuid, p_phone text, p_token uuid, p_eventos bigint[], p_espera_ms int, p_erro text, p_desistir boolean)
returns boolean language plpgsql set search_path to '' as $$
begin
  perform 1 from public.nucleo_conversas c
    where c.client_id = p_client_id and c.phone = p_phone and c.trava_token = p_token for update;
  if not found then return false; end if;
  update public.nucleo_eventos e
     set tentativas = e.tentativas + 1,
         primeira_falha_em = coalesce(e.primeira_falha_em, now()),
         disponivel_em = now() + make_interval(secs => p_espera_ms / 1000.0),
         desistiu_em = case when p_desistir then now() end,
         erro = left(p_erro, 300)
   where e.client_id = p_client_id and e.phone = p_phone and e.id = any (p_eventos);
  update public.nucleo_conversas c
     set trava_token = null, trava_ate = null,
         pronta_em = case when p_desistir then null else now() + make_interval(secs => p_espera_ms / 1000.0) end,
         primeira_em = case when p_desistir then null else c.primeira_em end,
         rodada_id = case when p_desistir then null else c.rodada_id end,
         reinicios = case when p_desistir then 0 else c.reinicios end
   where c.client_id = p_client_id and c.phone = p_phone;
  return true;
end $$;

-- 5. Fechar a rodada (10.2) ------------------------------------------------------------------------

-- "Mudou alguma coisa?" e a caixa de saida, numa transacao so.
-- 'perdeu_trava': nada escrito. 'repensar': chegou mensagem (ate 3 vezes, D29), solta a mesma rodada.
-- 'pessoa' / 'desligada': consome os eventos e nao manda nada. 'fechada': partes na caixa de saida.
-- p_partes: [{tipo, conteudo, midia, destino, sem_digitar}], na ordem.
create function public.nucleo_fechar_rodada(
  p_client_id uuid, p_phone text, p_token uuid, p_versao_lida bigint, p_eventos bigint[],
  p_execucao_id uuid, p_partes jsonb default '[]'::jsonb, p_agente_extra boolean default false)
returns text language plpgsql set search_path to '' as $$
declare
  v public.nucleo_conversas%rowtype;
  v_resultado text := 'fechada';
  v_partes jsonb := coalesce(p_partes, '[]'::jsonb);
begin
  select * into v from public.nucleo_conversas c
   where c.client_id = p_client_id and c.phone = p_phone for update;
  if not found or v.trava_token is distinct from p_token or v.trava_ate <= now() then
    return 'perdeu_trava';
  end if;

  if jsonb_array_length(v_partes) > 0 then
    if exists (select 1 from public.dados_cliente d
                where d.client_id = p_client_id and d.telefone = p_phone and d.atendimento_ia = 'pause') then
      v_resultado := 'pessoa';
    elsif not p_agente_extra and exists (
      select 1 from public.clients k where k.id = p_client_id and k.agent_enabled is false) then
      v_resultado := 'desligada';
    end if;
  end if;

  if v_resultado = 'fechada' and v.versao > p_versao_lida and v.reinicios < 3 then
    update public.nucleo_conversas c set trava_token = null, trava_ate = null, reinicios = c.reinicios + 1
     where c.client_id = p_client_id and c.phone = p_phone;
    return 'repensar';
  end if;

  if v_resultado <> 'fechada' then
    -- O aviso a empresa sai mesmo com a conversa assumida (10.3).
    select coalesce(jsonb_agg(x), '[]'::jsonb) into v_partes
      from jsonb_array_elements(v_partes) x where x->>'destino' = 'aviso';
  end if;

  insert into public.nucleo_saida
    (client_id, phone, execucao_id, rodada_id, parte, tipo, conteudo, midia, destino, sem_digitar,
     versao_lida, reinicios, agente_extra)
  select p_client_id, p_phone, p_execucao_id, v.rodada_id, (n - 1)::int,
         coalesce(x->>'tipo', 'texto'), coalesce(x->>'conteudo', ''), x->'midia',
         coalesce(x->>'destino', 'cliente'), coalesce((x->>'sem_digitar')::boolean, false),
         greatest(p_versao_lida, v.versao), v.reinicios, p_agente_extra
    from jsonb_array_elements(v_partes) with ordinality as t(x, n);

  update public.nucleo_eventos e set consumido_em = now(), rodada_id = v.rodada_id
   where e.client_id = p_client_id and e.phone = p_phone and e.id = any (p_eventos);

  update public.nucleo_conversas c
     set trava_token = null, trava_ate = null, rodada_id = null, reinicios = 0,
         primeira_em = case when exists (
             select 1 from public.nucleo_eventos e where e.client_id = p_client_id and e.phone = p_phone
               and e.consumido_em is null and e.desistiu_em is null) then now() end,
         pronta_em = case when exists (
             select 1 from public.nucleo_eventos e where e.client_id = p_client_id and e.phone = p_phone
               and e.consumido_em is null and e.desistiu_em is null) then coalesce(c.pronta_em, now()) end
   where c.client_id = p_client_id and c.phone = p_phone;
  return v_resultado;
end $$;

-- 6. Envio (10.3) ----------------------------------------------------------------------------------

-- A proxima parte que pode sair, ja marcada como 'enviando'. Parte em 'enviando' ha mais de
-- p_abandono_segundos vira 'desconhecida' (nunca reenviada, D24).
create function public.nucleo_pegar_parte(p_abandono_segundos int default 60)
returns setof public.nucleo_saida language plpgsql set search_path to '' as $$
declare v_id bigint;
begin
  perform pg_advisory_xact_lock(hashtext('nucleo_pegar_parte'));
  update public.nucleo_saida s set estado = 'desconhecida', falhou_em = now()
   where s.estado = 'enviando' and s.enviando_em < now() - make_interval(secs => p_abandono_segundos);

  select s.id into v_id from public.nucleo_saida s
   where s.estado = 'pendente' and s.proxima_em <= now()
     and (s.destino = 'aviso' or not exists (
       select 1 from public.nucleo_saida a
        where a.client_id = s.client_id and a.phone = s.phone and a.destino = 'cliente' and a.id < s.id
          and (a.estado in ('pendente', 'enviando')
               or (a.execucao_id = s.execucao_id and a.estado in ('desconhecida', 'recusada')))))
   order by s.proxima_em, s.id
   limit 1
   for update of s skip locked;
  if v_id is null then return; end if;
  return query update public.nucleo_saida s set estado = 'enviando', enviando_em = now()
    where s.id = v_id returning s.*;
end $$;

-- A conferencia antes de CADA parte ao cliente (10.3): 'enviar', 'descartar' ou 'repensar' (D30).
create function public.nucleo_conferir_parte(p_parte_id bigint)
returns text language plpgsql set search_path to '' as $$
declare
  s public.nucleo_saida%rowtype;
  v_versao bigint;
begin
  select * into s from public.nucleo_saida where id = p_parte_id for update;
  if not found or s.estado <> 'enviando' then return 'descartar'; end if;
  if s.destino = 'aviso' then return 'enviar'; end if;

  if exists (select 1 from public.dados_cliente d
              where d.client_id = s.client_id and d.telefone = s.phone and d.atendimento_ia = 'pause')
     or (not s.agente_extra and exists (
       select 1 from public.clients k where k.id = s.client_id and k.agent_enabled is false)) then
    update public.nucleo_saida set estado = 'descartada'
     where execucao_id = s.execucao_id and destino = 'cliente' and estado in ('pendente', 'enviando');
    return 'descartar';
  end if;

  select c.versao into v_versao from public.nucleo_conversas c
   where c.client_id = s.client_id and c.phone = s.phone for update;
  -- Mensagem nova ANTES de a primeira parte sair: nada vai, a IA pensa de novo com tudo (D30).
  if s.parte = 0 and s.tentativas = 0 and v_versao > s.versao_lida and s.reinicios < 3 then
    update public.nucleo_saida set estado = 'descartada'
     where execucao_id = s.execucao_id and destino = 'cliente' and estado in ('pendente', 'enviando');
    update public.nucleo_eventos set consumido_em = null
     where client_id = s.client_id and phone = s.phone and rodada_id = s.rodada_id and tipo <> 'mensagem_do_time';
    update public.nucleo_conversas
       set rodada_id = s.rodada_id, reinicios = s.reinicios + 1,
           primeira_em = coalesce(primeira_em, now()), pronta_em = coalesce(pronta_em, now())
     where client_id = s.client_id and phone = s.phone;
    return 'repensar';
  end if;
  return 'enviar';
end $$;

-- Resultado do envio. 'aceita' grava chat_messages (uma linha por parte). 'recusada' tenta de novo
-- em 10 s, 1 min e 5 min (D25) e depois desiste. 'nao_achada': a desconhecida que nao apareceu no
-- WhatsApp fica assim e as partes seguintes nao saem (D24).
-- Devolve o estado final e se desistiu (quem chama avisa a empresa).
create function public.nucleo_marcar_parte(
  p_parte_id bigint, p_resultado text, p_whatsapp_id text default null, p_erro text default null)
returns table (estado text, desistiu boolean) language plpgsql set search_path to '' as $$
declare
  s public.nucleo_saida%rowtype;
  v_chat bigint;
  v_espera int;
begin
  select * into s from public.nucleo_saida where id = p_parte_id for update;
  if not found or s.estado not in ('enviando', 'desconhecida') then
    return query select s.estado, false;
    return;
  end if;

  if p_resultado = 'aceita' then
    if s.destino = 'cliente' then
      insert into public.chat_messages (client_id, phone, bot_message, message_type, whatsapp_id, media_url, media_type)
      values (s.client_id, s.phone,
              case when s.tipo = 'texto' then s.conteudo end,
              case when s.tipo = 'texto' then 'text' else 'midia_ia' end,
              p_whatsapp_id, s.midia->>'path', s.midia->>'tipo')
      returning id into v_chat;
    end if;
    update public.nucleo_saida set estado = 'aceita', whatsapp_id = p_whatsapp_id, chat_message_id = v_chat,
           entregue_em = now(), falhou_em = null, erro = null
     where id = s.id;
    return query select 'aceita'::text, false;
  elsif p_resultado = 'recusada' then
    v_espera := case s.tentativas when 0 then 10 when 1 then 60 when 2 then 300 end;
    update public.nucleo_saida set
           estado = case when v_espera is null then 'recusada' else 'pendente' end,
           tentativas = tentativas + 1,
           proxima_em = now() + make_interval(secs => coalesce(v_espera, 0)),
           enviando_em = null, falhou_em = now(), erro = left(p_erro, 300)
     where id = s.id;
    if v_espera is null then
      update public.nucleo_saida x set estado = 'descartada'
       where x.execucao_id = s.execucao_id and x.destino = s.destino and x.parte > s.parte and x.estado = 'pendente'
         and s.destino = 'cliente';
    end if;
    return query select case when v_espera is null then 'recusada' else 'pendente' end, v_espera is null;
  elsif p_resultado = 'desconhecida' then
    update public.nucleo_saida set estado = 'desconhecida', falhou_em = now(), erro = left(p_erro, 300) where id = s.id;
    return query select 'desconhecida'::text, false;
  elsif p_resultado = 'nao_achada' then
    update public.nucleo_saida set estado = 'desconhecida', conferida_em = now() where id = s.id;
    update public.nucleo_saida x set estado = 'descartada'
     where x.execucao_id = s.execucao_id and x.destino = 'cliente' and x.parte > s.parte and x.estado = 'pendente';
    return query select 'desconhecida'::text, false;
  else
    raise exception 'resultado desconhecido: %', p_resultado;
  end if;
end $$;

-- Q4: o teto de 30 por hora conta RESPOSTAS (execucoes com parte aceita), nao linhas.
create function public.nucleo_respostas_na_hora(p_client_id uuid, p_phone text)
returns int language sql stable set search_path to '' as $$
  select count(distinct s.execucao_id)::int from public.nucleo_saida s
   where s.client_id = p_client_id and s.phone = p_phone and s.destino = 'cliente'
     and s.estado = 'aceita' and s.enviando_em > now() - interval '1 hour';
$$;

-- Ha o que fazer? Condicao do pg_cron: a mesma de nucleo_pegar_conversa e nucleo_pegar_parte.
create function public.nucleo_tem_trabalho()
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
  or exists (select 1 from public.nucleo_saida s where s.estado = 'desconhecida' and s.conferida_em is null);
$$;

-- 7. Leitura e escrita do worker: todo acesso do nucleo passa por funcoes (features/nucleo/server/dados.ts).

create function public.nucleo_empresa(p_instancia text default null, p_client_id uuid default null)
returns jsonb language sql stable set search_path to '' as $$
  select jsonb_build_object('id', c.id, 'modo', c.nucleo_modo, 'instancia', c.evolution_instance,
                            'avisos', c.notify_group_jid, 'nome', c.name, 'real_desde', c.nucleo_real_desde)
    from public.clients c
   where (p_client_id is not null and c.id = p_client_id)
      or (p_client_id is null and c.evolution_instance = p_instancia)
   limit 1;
$$;

create function public.nucleo_empresas_reais()
returns table (id uuid, instancia text, avisos text, real_desde timestamptz)
language sql stable set search_path to '' as $$
  select c.id, c.evolution_instance, c.notify_group_jid, c.nucleo_real_desde
    from public.clients c
   where c.nucleo_modo = 'real' and c.evolution_instance is not null;
$$;

-- Observa: o que o time digitou so e registrado (18).
create function public.nucleo_observado(p_client_id uuid, p_phone text, p_chave text)
returns void language sql set search_path to '' as $$
  insert into public.nucleo_eventos (client_id, phone, tipo, modo, chave, consumido_em)
  values (p_client_id, p_phone, 'mensagem_do_time', 'observa', p_chave, now())
  on conflict (client_id, chave) do nothing;
$$;

create function public.nucleo_proxima_em(p_client_id uuid, p_phone text)
returns timestamptz language sql stable set search_path to '' as $$
  select c.pronta_em from public.nucleo_conversas c where c.client_id = p_client_id and c.phone = p_phone;
$$;

-- Tudo que a rodada precisa saber, numa leitura.
create function public.nucleo_ler_rodada(p_client_id uuid, p_phone text, p_rodada_id uuid)
returns jsonb language sql stable set search_path to '' as $$
  select jsonb_build_object(
    'atendimento_ia', (select d.atendimento_ia from public.dados_cliente d
                        where d.client_id = p_client_id and d.telefone = p_phone),
    'nome', (select coalesce(d.display_name, d.nomewpp) from public.dados_cliente d
              where d.client_id = p_client_id and d.telefone = p_phone),
    'midia_anterior_falhou', coalesce((
      select (e.dados->>'sem_midia')::boolean from public.nucleo_eventos e
       where e.client_id = p_client_id and e.phone = p_phone and e.consumido_em is not null
         and e.dados ? 'sem_midia' order by e.id desc limit 1), false),
    'eventos', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', e.id, 'tipo', e.tipo, 'modo', e.modo, 'dados', e.dados, 'media_path', e.media_path,
               'chat_message_id', e.chat_message_id, 'criado_em', e.criado_em, 'tentativas', e.tentativas,
               'primeira_falha_em', e.primeira_falha_em, 'texto', m.user_message, 'tipo_da_mensagem', m.message_type,
               'whatsapp_id', m.whatsapp_id) order by e.id)
        from public.nucleo_eventos e
        left join public.chat_messages m on m.id = e.chat_message_id and m.client_id = e.client_id
       where e.client_id = p_client_id and e.phone = p_phone and e.consumido_em is null
         -- Todos os pendentes, mesmo os que esperam nova tentativa: uma mensagem nova leva tudo junto.
         and e.desistiu_em is null), '[]'::jsonb),
    'acoes', coalesce((
      select jsonb_agg(jsonb_build_object('tipo', a.tipo, 'resultado', a.resultado) order by a.id)
        from public.nucleo_acoes a where a.client_id = p_client_id and a.rodada_id = p_rodada_id), '[]'::jsonb)
  );
$$;

-- Midia lida (7.3): o texto fica na mensagem, e um reinicio nao le de novo.
create function public.nucleo_gravar_leitura(p_client_id uuid, p_evento_id bigint, p_texto text, p_sem_midia boolean)
returns void language plpgsql set search_path to '' as $$
declare v_chat bigint;
begin
  update public.nucleo_eventos e set dados = e.dados || jsonb_build_object('lida', true, 'sem_midia', p_sem_midia)
   where e.client_id = p_client_id and e.id = p_evento_id returning e.chat_message_id into v_chat;
  update public.chat_messages m set user_message = p_texto
   where m.client_id = p_client_id and m.id = v_chat;
end $$;

create function public.nucleo_iniciar_execucao(p_client_id uuid, p_phone text, p_rodada_id uuid, p_motor text, p_modo text)
returns uuid language sql set search_path to '' as $$
  insert into public.nucleo_execucoes (client_id, phone, rodada_id, motor_versao, modo)
  values (p_client_id, p_phone, p_rodada_id, p_motor, p_modo) returning id;
$$;

create function public.nucleo_encerrar_execucao(
  p_execucao_id uuid, p_resultado text, p_motivo text default null, p_tokens_entrada int default null,
  p_tokens_saida int default null, p_tokens_cache int default null, p_custo_usd numeric default null,
  p_agente_id uuid default null, p_copia jsonb default null)
returns void language sql set search_path to '' as $$
  update public.nucleo_execucoes set fim = now(), resultado = p_resultado, motivo = left(p_motivo, 300),
         tokens_entrada = p_tokens_entrada, tokens_saida = p_tokens_saida, tokens_cache = p_tokens_cache,
         custo_usd = p_custo_usd, agente_id = p_agente_id, copia_lida = p_copia
   where id = p_execucao_id;
$$;

create function public.nucleo_passo(
  p_execucao_id uuid, p_tipo text, p_resumo jsonb, p_ms int default null, p_erro text default null)
returns void language sql set search_path to '' as $$
  insert into public.nucleo_passos (execucao_id, client_id, ordem, tipo, resumo, ms, erro)
  select e.id, e.client_id, (select count(*) from public.nucleo_passos p where p.execucao_id = e.id),
         p_tipo, p_resumo, p_ms, left(p_erro, 300)
    from public.nucleo_execucoes e where e.id = p_execucao_id;
$$;

create function public.nucleo_registrar_acao(
  p_client_id uuid, p_phone text, p_rodada_id uuid, p_chave text, p_tipo text, p_resultado jsonb)
returns boolean language plpgsql set search_path to '' as $$
begin
  insert into public.nucleo_acoes (client_id, phone, rodada_id, chave, tipo, estado, resultado)
  values (p_client_id, p_phone, p_rodada_id, p_chave, p_tipo, 'feita', p_resultado)
  on conflict (client_id, chave) do nothing;
  return found;
end $$;

-- Pedido nascido de falha (F5): um aberto por conversa. null = ja havia um.
create function public.nucleo_abrir_pedido_de_falha(p_client_id uuid, p_phone text, p_resumo text)
returns bigint language plpgsql set search_path to '' as $$
declare v_id bigint;
begin
  perform pg_advisory_xact_lock(hashtext(p_client_id::text || p_phone));
  if exists (select 1 from public.handoffs h where h.client_id = p_client_id and h.phone = p_phone
              and h.closed_at is null and h.origem = 'falha') then
    return null;
  end if;
  insert into public.handoffs (client_id, phone, summary, origem)
  values (p_client_id, p_phone, p_resumo, 'falha') returning id into v_id;
  update public.conversations c set handoff_at = coalesce(c.handoff_at, now())
   where c.client_id = p_client_id and c.phone = p_phone;
  return v_id;
end $$;

create function public.nucleo_pedido_avisado(p_client_id uuid, p_handoff_id bigint)
returns void language sql set search_path to '' as $$
  update public.handoffs set avisado_em = now() where client_id = p_client_id and id = p_handoff_id;
$$;

-- O fim de uma ordem do time: com erro, o pedido fica aberto com o motivo.
create function public.nucleo_orientacao_fim(p_client_id uuid, p_handoff_id bigint, p_erro text default null)
returns void language sql set search_path to '' as $$
  update public.handoffs set executando_em = null, execucao_erro = left(p_erro, 300)
   where client_id = p_client_id and id = p_handoff_id;
$$;

create function public.nucleo_pegar_desconhecida()
returns setof public.nucleo_saida language sql stable set search_path to '' as $$
  select * from public.nucleo_saida
   where estado = 'desconhecida' and conferida_em is null and falhou_em < now() - interval '5 seconds'
   order by id limit 1;
$$;

-- 8. Painel do dono (15.3) ------------------------------------------------------------------------

-- 10 execucoes por vez, da mais nova para a mais antiga (keyset por inicio e id), com os passos e os
-- envios de cada uma, lidos so depois do limite. p_conversa_de e o id de uma execucao da conversa a
-- filtrar (o telefone nao vai para a URL); um id que nao e desta empresa nao devolve nada.
create function public.nucleo_admin_execucoes(
  p_client_id uuid, p_conversa_de uuid default null,
  p_antes_inicio timestamptz default null, p_antes_id uuid default null)
returns table (
  id uuid, phone text, inicio timestamptz, fim timestamptz, modo text, motor_versao text,
  resultado text, motivo text, tokens_entrada int, tokens_saida int, tokens_cache int,
  custo_usd numeric, copia_lida jsonb, passos jsonb, envios jsonb)
language plpgsql stable set search_path to '' set plan_cache_mode = force_custom_plan as $$
declare v_phone text;
begin
  if p_conversa_de is not null then
    select x.phone into v_phone from public.nucleo_execucoes x
     where x.client_id = p_client_id and x.id = p_conversa_de;
    if v_phone is null then return; end if;
  end if;
  return query
    with pagina as (
      select e.* from public.nucleo_execucoes e
       where e.client_id = p_client_id
         and (v_phone is null or e.phone = v_phone)
         and (p_antes_id is null or (e.inicio, e.id) < (p_antes_inicio, p_antes_id))
       order by e.inicio desc, e.id desc
       limit 10
    )
    select p.id, p.phone, p.inicio, p.fim, p.modo, p.motor_versao, p.resultado, p.motivo,
           p.tokens_entrada, p.tokens_saida, p.tokens_cache, p.custo_usd, p.copia_lida,
           coalesce((select jsonb_agg(jsonb_build_object(
                       'ordem', s.ordem, 'tipo', s.tipo, 'resumo', s.resumo, 'ms', s.ms, 'erro', s.erro)
                     order by s.ordem, s.id)
                       from public.nucleo_passos s
                      where s.execucao_id = p.id and s.client_id = p_client_id), '[]'::jsonb),
           coalesce((select jsonb_agg(jsonb_build_object(
                       'id', o.id, 'parte', o.parte, 'tipo', o.tipo, 'destino', o.destino, 'conteudo', o.conteudo,
                       'estado', o.estado, 'tentativas', o.tentativas, 'criado_em', o.criado_em,
                       'enviando_em', o.enviando_em, 'entregue_em', o.entregue_em, 'falhou_em', o.falhou_em,
                       'erro', o.erro)
                     order by o.parte, o.id)
                       from public.nucleo_saida o
                      where o.execucao_id = p.id and o.client_id = p_client_id), '[]'::jsonb)
      from pagina p
     order by p.inicio desc, p.id desc;
end $$;

do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname like 'nucleo\_%' loop
    execute format('revoke execute on function %s from anon, authenticated, public', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
