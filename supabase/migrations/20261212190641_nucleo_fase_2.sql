-- Agent core, phase 2 (docs/nucleo-plano-fase-2.md). NOT applied in production: only with the owner's
-- explicit order, outside attendance hours, after 20261212190000_nucleo_agenda_segurado.
-- Rollback: drop what this file creates and recreate nucleo_admin_execucoes, nucleo_tem_trabalho and the
-- nucleo_eventos type check as in 20261212130452.

-- T2-00: the executions list also returns what the current engine answered.
drop function public.nucleo_admin_execucoes(uuid, uuid, timestamptz, uuid);
create function public.nucleo_admin_execucoes(
  p_client_id uuid, p_conversa_de uuid default null,
  p_antes_inicio timestamptz default null, p_antes_id uuid default null)
returns table (
  id uuid, phone text, inicio timestamptz, fim timestamptz, modo text, motor_versao text,
  resultado text, motivo text, tokens_entrada int, tokens_saida int, tokens_cache int,
  custo_usd numeric, copia_lida jsonb, passos jsonb, envios jsonb, atual jsonb)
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
                      where o.execucao_id = p.id and o.client_id = p_client_id), '[]'::jsonb),
           -- observa: what today's engine answered to the same customer message.
           coalesce((select jsonb_agg(r.bot_message order by r.id)
                       from (select c.id, c.bot_message
                               from public.chat_messages c
                              where p.modo = 'observa' and c.client_id = p_client_id and c.phone = p.phone
                                and c.id >= (select (s.resumo->>'historicoAte')::bigint from public.nucleo_passos s
                                              where s.execucao_id = p.id and s.tipo = 'contexto' limit 1)
                                and c.bot_message is not null
                                and c.message_type is distinct from 'manual'
                                and c.message_type is distinct from 'imported'
                                and c.created_at <= p.inicio + interval '3 minutes'
                              order by c.id limit 5) r), '[]'::jsonb)
      from pagina p
     order by p.inicio desc, p.id desc;
end $$;

-- T2-41, T2-42, T2-46: events and timers of the clock.
alter table public.nucleo_conversas
  add column volta_da_ia_em timestamptz,
  add column parou_de_puxar_em timestamptz,
  add column puxada_em timestamptz;
create index nucleo_conversas_volta on public.nucleo_conversas (volta_da_ia_em) where volta_da_ia_em is not null;
alter table public.nucleo_eventos drop constraint nucleo_eventos_tipo_check;
alter table public.nucleo_eventos add constraint nucleo_eventos_tipo_check check (tipo in
  ('mensagem', 'orientacao', 'mensagem_do_time', 'lembrete', 'retomada', 'volta_da_ia', 'pedido_venceu'));

-- T2-13, T2-29: checked values of each part; the request a notice part belongs to.
alter table public.nucleo_saida
  add column valores jsonb check (valores is null or jsonb_typeof(valores) = 'array'),
  add column handoff_id bigint references public.handoffs(id) on delete set null;

-- T2-27: who opened the request (O7) and the slot held for it (D11). Old rows stay NULL.
alter table public.handoffs drop constraint handoffs_origem_check;
alter table public.handoffs add constraint handoffs_origem_check check (origem in ('cliente', 'falha', 'ia'));
alter table public.handoffs
  add column horario_segurado_id bigint references public.agendamentos(id) on delete set null;

-- T2-17: offers of slots the contact may still choose.
create table public.nucleo_propostas (
  id bigint generated always as identity primary key,
  client_id uuid not null references public.clients(id) on delete cascade,
  phone text not null,
  opcoes jsonb not null default '[]'::jsonb check (jsonb_typeof(opcoes) = 'array'),
  versao_da_conversa bigint not null,
  expira_em timestamptz not null,
  estado text not null default 'aberta' check (estado in ('aberta', 'usada', 'substituida', 'vencida')),
  criado_em timestamptz not null default now()
);
create unique index nucleo_propostas_aberta on public.nucleo_propostas (client_id, phone) where estado = 'aberta';
create index nucleo_propostas_contato on public.nucleo_propostas (client_id, phone, id);

-- T2-32: one daily list per company and day (T11).
create table public.nucleo_lista_enviada (
  client_id uuid not null references public.clients(id) on delete cascade,
  dia date not null,
  enviada_em timestamptz not null default now(),
  primary key (client_id, dia)
);

do $$
declare t text;
begin
  foreach t in array array['nucleo_propostas', 'nucleo_lista_enviada'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated, public', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;

-- T2-42, T2-47: the contact's message starts the D5 timer (pause born of a reply only) and clears the
-- "stop starting conversations" mark; a team message cancels the timer.
create function public.nucleo_ao_chegar_evento()
returns trigger language plpgsql set search_path to '' as $$
begin
  if new.modo <> 'real' then return new; end if;
  if new.tipo = 'mensagem' then
    insert into public.nucleo_conversas as c (client_id, phone, volta_da_ia_em)
    values (new.client_id, new.phone,
      case when exists (select 1 from public.dados_cliente d
                         where d.client_id = new.client_id and d.telefone = new.phone
                           and d.atendimento_ia = 'pause' and d.ia_pausa_origem = 'respondeu')
           -- Keep equal to VOLTA_DA_IA_MS (features/nucleo/regras/constantes.ts).
           then new.criado_em + interval '10 minutes' end)
    on conflict (client_id, phone)
    do update set volta_da_ia_em = excluded.volta_da_ia_em, parou_de_puxar_em = null;
  elsif new.tipo = 'mensagem_do_time' then
    update public.nucleo_conversas c set volta_da_ia_em = null
     where c.client_id = new.client_id and c.phone = new.phone;
  end if;
  return new;
end $$;
create trigger nucleo_eventos_ao_chegar after insert on public.nucleo_eventos
  for each row execute function public.nucleo_ao_chegar_evento();

-- A notice part accepted by WhatsApp marks its request as notified.
create function public.nucleo_ao_aceitar_aviso()
returns trigger language plpgsql set search_path to '' as $$
begin
  update public.handoffs h set avisado_em = now() where h.id = new.handoff_id and h.client_id = new.client_id;
  return new;
end $$;
create trigger nucleo_saida_aviso_aceito after update of estado on public.nucleo_saida
  for each row when (new.estado = 'aceita' and old.estado is distinct from 'aceita' and new.handoff_id is not null)
  execute function public.nucleo_ao_aceitar_aviso();

-- T2-18: proposals. An option is {id, servico, servicoId, inicio, expiraEm, versaoDaConversa}.
create function public.nucleo_proposta_vencer(p_client_id uuid)
returns int language plpgsql set search_path to '' as $$
declare v int;
begin
  update public.nucleo_propostas p set estado = 'vencida'
   where p.client_id = p_client_id and p.estado = 'aberta' and p.expira_em <= now();
  get diagnostics v = row_count;
  return v;
end $$;

create function public.nucleo_proposta_ler(p_client_id uuid, p_phone text)
returns jsonb language plpgsql set search_path to '' as $$
declare v public.nucleo_propostas%rowtype;
begin
  select * into v from public.nucleo_propostas p
   where p.client_id = p_client_id and p.phone = p_phone and p.estado = 'aberta' and p.expira_em > now();
  if not found then return null; end if;
  return jsonb_build_object('id', v.id, 'estado', v.estado, 'expiraEm', v.expira_em, 'opcoes', v.opcoes);
end $$;

-- D12: options accumulate; the same slot offered again keeps its id and first version.
create function public.nucleo_proposta_acrescentar(p_client_id uuid, p_phone text, p_opcoes jsonb, p_versao bigint)
returns jsonb language plpgsql set search_path to '' as $$
declare
  v public.nucleo_propostas%rowtype;
  v_opcoes jsonb := '[]'::jsonb;
  o jsonb;
  i int;
  v_maior int := 0;
begin
  perform pg_advisory_xact_lock(hashtext(p_client_id::text || p_phone));
  update public.nucleo_propostas p set estado = 'vencida'
   where p.client_id = p_client_id and p.phone = p_phone and p.estado = 'aberta' and p.expira_em <= now();
  select * into v from public.nucleo_propostas p
   where p.client_id = p_client_id and p.phone = p_phone and p.estado = 'aberta' for update;
  if found then v_opcoes := v.opcoes; end if;
  select coalesce(max((x->>'id')::int), 0) into v_maior
    from public.nucleo_propostas p, jsonb_array_elements(p.opcoes) x
   where p.client_id = p_client_id and p.phone = p_phone;
  for o in select * from jsonb_array_elements(p_opcoes) loop
    i := null;
    select (t.n - 1)::int into i from jsonb_array_elements(v_opcoes) with ordinality t(x, n)
     where t.x->>'servico' = o->>'servico' and (t.x->>'inicio')::timestamptz = (o->>'inicio')::timestamptz;
    if i is null then
      v_maior := v_maior + 1;
      v_opcoes := v_opcoes || jsonb_build_array(o || jsonb_build_object('id', v_maior, 'versaoDaConversa', p_versao));
    else
      v_opcoes := jsonb_set(v_opcoes, array[i::text, 'expiraEm'], o->'expiraEm');
    end if;
  end loop;
  if jsonb_array_length(v_opcoes) = 0 then return null; end if;
  if v.id is null then
    insert into public.nucleo_propostas (client_id, phone, opcoes, versao_da_conversa, expira_em)
    select p_client_id, p_phone, v_opcoes, p_versao, max((x->>'expiraEm')::timestamptz)
      from jsonb_array_elements(v_opcoes) x
    returning * into v;
  else
    update public.nucleo_propostas p
       set opcoes = v_opcoes, versao_da_conversa = p_versao,
           expira_em = (select max((x->>'expiraEm')::timestamptz) from jsonb_array_elements(v_opcoes) x)
     where p.id = v.id returning * into v;
  end if;
  return jsonb_build_object('id', v.id, 'estado', v.estado, 'expiraEm', v.expira_em, 'opcoes', v.opcoes);
end $$;

-- A new offer that replaces what was on the table.
create function public.nucleo_proposta_abrir(p_client_id uuid, p_phone text, p_opcoes jsonb, p_versao bigint)
returns jsonb language plpgsql set search_path to '' as $$
begin
  perform pg_advisory_xact_lock(hashtext(p_client_id::text || p_phone));
  update public.nucleo_propostas p set estado = 'substituida'
   where p.client_id = p_client_id and p.phone = p_phone and p.estado = 'aberta';
  return public.nucleo_proposta_acrescentar(p_client_id, p_phone, p_opcoes, p_versao);
end $$;

create function public.nucleo_proposta_consumir(p_client_id uuid, p_proposta_id bigint)
returns boolean language plpgsql set search_path to '' as $$
begin
  update public.nucleo_propostas p set estado = 'usada'
   where p.id = p_proposta_id and p.client_id = p_client_id and p.estado = 'aberta' and p.expira_em > now();
  return found;
end $$;

-- T2-20: was this write already done? A refused one is not done.
create function public.nucleo_acao_feita(p_client_id uuid, p_chave text)
returns jsonb language sql stable set search_path to '' as $$
  select jsonb_build_object('tipo', a.tipo, 'alvo_id', a.alvo_id, 'resultado', a.resultado)
    from public.nucleo_acoes a where a.client_id = p_client_id and a.chave = p_chave and a.estado = 'feita';
$$;

-- T2-21: the write tools. Each one, in one transaction: already done (natural key), target of this
-- contact, execute, record in nucleo_acoes. Opening hours and minimum notice are checked before the
-- call by lib/agenda.ts (`validarHorario`), the one place of those rules; here: company, service,
-- future start, blocked periods and overlap. An overlap is 'recusada' with motivo 'ocupado'.
create function public.nucleo_anotar_acao(
  p_client_id uuid, p_phone text, p_rodada_id uuid, p_chave text, p_tipo text, p_estado text,
  p_resultado jsonb, p_alvo text)
returns jsonb language plpgsql set search_path to '' as $$
begin
  insert into public.nucleo_acoes (client_id, phone, rodada_id, chave, tipo, estado, resultado, alvo_id)
  values (p_client_id, p_phone, p_rodada_id, p_chave, p_tipo, p_estado, p_resultado, p_alvo)
  on conflict (client_id, chave) do update
    set estado = excluded.estado, resultado = excluded.resultado, alvo_id = excluded.alvo_id
    where public.nucleo_acoes.estado = 'recusada';
  return jsonb_build_object('estado', p_estado, 'alvo_id', p_alvo, 'resultado', p_resultado);
end $$;

-- The slot itself: the new row, or the refusal. Never records an action.
create function public.nucleo_inserir_horario(
  p_client_id uuid, p_phone text, p_servico_id bigint, p_inicio timestamptz, p_status text,
  p_resumo text, p_remarcado_de bigint)
returns jsonb language plpgsql set search_path to '' as $$
declare v_servico public.agenda_servicos%rowtype; v_fim timestamptz; v_id bigint;
begin
  select * into v_servico from public.agenda_servicos s
   where s.id = p_servico_id and s.client_id = p_client_id and s.ativo;
  if not found then return jsonb_build_object('motivo', 'servico'); end if;
  if p_inicio <= now() then return jsonb_build_object('motivo', 'passou'); end if;
  v_fim := p_inicio + make_interval(mins => v_servico.duracao_min);
  if exists (select 1 from public.agenda_bloqueios b
              where b.client_id = p_client_id and b.inicio < v_fim and b.fim > p_inicio) then
    return jsonb_build_object('motivo', 'ocupado');
  end if;
  begin
    insert into public.agendamentos
      (client_id, phone, nome, servico_id, servico_nome, inicio, fim, status, segurado_ate, origem, resumo, remarcado_de)
    values (p_client_id, p_phone,
      (select coalesce(d.display_name, d.nomewpp) from public.dados_cliente d
        where d.client_id = p_client_id and d.telefone = p_phone),
      v_servico.id, v_servico.nome, p_inicio, v_fim, p_status,
      case when p_status = 'segurado' then p_inicio end, 'ia', left(nullif(btrim(p_resumo), ''), 500), p_remarcado_de)
    returning id into v_id;
  exception when exclusion_violation then
    return jsonb_build_object('motivo', 'ocupado');
  end;
  return jsonb_build_object('id', v_id, 'servico', v_servico.nome, 'inicio', p_inicio, 'fim', v_fim);
end $$;

create function public.nucleo_marcar(
  p_client_id uuid, p_phone text, p_rodada_id uuid, p_chave text, p_servico_id bigint,
  p_inicio timestamptz, p_resumo text default null, p_proposta_id bigint default null)
returns jsonb language plpgsql set search_path to '' as $$
declare v_feita jsonb; v jsonb;
begin
  perform pg_advisory_xact_lock(hashtext(p_client_id::text || p_phone));
  v_feita := public.nucleo_acao_feita(p_client_id, p_chave);
  if v_feita is not null then return v_feita || jsonb_build_object('estado', 'feita', 'repetida', true); end if;
  if p_proposta_id is not null and not exists (
    select 1 from public.nucleo_propostas p where p.id = p_proposta_id and p.client_id = p_client_id
       and p.phone = p_phone and p.estado = 'aberta' and p.expira_em > now()) then
    return public.nucleo_anotar_acao(p_client_id, p_phone, p_rodada_id, p_chave, 'marcar', 'recusada',
      jsonb_build_object('motivo', 'proposta'), null);
  end if;
  v := public.nucleo_inserir_horario(p_client_id, p_phone, p_servico_id, p_inicio, 'confirmado', p_resumo, null);
  if v->>'id' is null then
    return public.nucleo_anotar_acao(p_client_id, p_phone, p_rodada_id, p_chave, 'marcar', 'recusada', v, null);
  end if;
  if p_proposta_id is not null then perform public.nucleo_proposta_consumir(p_client_id, p_proposta_id); end if;
  return public.nucleo_anotar_acao(p_client_id, p_phone, p_rodada_id, p_chave, 'marcar', 'feita', v, v->>'id');
end $$;

create function public.nucleo_remarcar(
  p_client_id uuid, p_phone text, p_rodada_id uuid, p_chave text, p_agendamento_id bigint,
  p_inicio timestamptz, p_proposta_id bigint default null)
returns jsonb language plpgsql set search_path to '' as $$
declare v_feita jsonb; v jsonb; v_antigo public.agendamentos%rowtype;
begin
  perform pg_advisory_xact_lock(hashtext(p_client_id::text || p_phone));
  v_feita := public.nucleo_acao_feita(p_client_id, p_chave);
  if v_feita is not null then return v_feita || jsonb_build_object('estado', 'feita', 'repetida', true); end if;
  select * into v_antigo from public.agendamentos a
   where a.id = p_agendamento_id and a.client_id = p_client_id and a.phone = p_phone
     and a.status = 'confirmado' and a.inicio > now() for update;
  if not found or v_antigo.servico_id is null then
    return public.nucleo_anotar_acao(p_client_id, p_phone, p_rodada_id, p_chave, 'remarcar', 'recusada',
      jsonb_build_object('motivo', 'alvo'), p_agendamento_id::text);
  end if;
  if p_proposta_id is not null and not exists (
    select 1 from public.nucleo_propostas p where p.id = p_proposta_id and p.client_id = p_client_id
       and p.phone = p_phone and p.estado = 'aberta' and p.expira_em > now()) then
    return public.nucleo_anotar_acao(p_client_id, p_phone, p_rodada_id, p_chave, 'remarcar', 'recusada',
      jsonb_build_object('motivo', 'proposta'), p_agendamento_id::text);
  end if;
  -- The old slot leaves first so the new one may touch it; a refusal brings it back.
  update public.agendamentos a set status = 'cancelado', cancelado_em = now(), cancelado_por = 'cliente'
   where a.id = v_antigo.id;
  v := public.nucleo_inserir_horario(p_client_id, p_phone, v_antigo.servico_id, p_inicio, 'confirmado',
    v_antigo.resumo, v_antigo.id);
  if v->>'id' is null then
    update public.agendamentos a set status = 'confirmado', cancelado_em = null, cancelado_por = null
     where a.id = v_antigo.id;
    return public.nucleo_anotar_acao(p_client_id, p_phone, p_rodada_id, p_chave, 'remarcar', 'recusada', v, v_antigo.id::text);
  end if;
  if p_proposta_id is not null then perform public.nucleo_proposta_consumir(p_client_id, p_proposta_id); end if;
  return public.nucleo_anotar_acao(p_client_id, p_phone, p_rodada_id, p_chave, 'remarcar', 'feita', v, v->>'id');
end $$;

create function public.nucleo_cancelar(
  p_client_id uuid, p_phone text, p_rodada_id uuid, p_chave text, p_agendamento_id bigint)
returns jsonb language plpgsql set search_path to '' as $$
declare v_feita jsonb; v jsonb;
begin
  perform pg_advisory_xact_lock(hashtext(p_client_id::text || p_phone));
  v_feita := public.nucleo_acao_feita(p_client_id, p_chave);
  if v_feita is not null then return v_feita || jsonb_build_object('estado', 'feita', 'repetida', true); end if;
  update public.agendamentos a set status = 'cancelado', cancelado_em = now(), cancelado_por = 'cliente'
   where a.id = p_agendamento_id and a.client_id = p_client_id and a.phone = p_phone
     and a.status = 'confirmado' and a.inicio > now()
   returning jsonb_build_object('id', a.id, 'servico', a.servico_nome, 'inicio', a.inicio) into v;
  return public.nucleo_anotar_acao(p_client_id, p_phone, p_rodada_id, p_chave, 'cancelar',
    case when v is null then 'recusada' else 'feita' end, coalesce(v, jsonb_build_object('motivo', 'alvo')),
    p_agendamento_id::text);
end $$;

-- T2-07: only an appointment whose reminder went out can be confirmed.
create function public.nucleo_confirmar_presenca(
  p_client_id uuid, p_phone text, p_rodada_id uuid, p_chave text, p_agendamento_id bigint)
returns jsonb language plpgsql set search_path to '' as $$
declare v_feita jsonb; v jsonb;
begin
  perform pg_advisory_xact_lock(hashtext(p_client_id::text || p_phone));
  v_feita := public.nucleo_acao_feita(p_client_id, p_chave);
  if v_feita is not null then return v_feita || jsonb_build_object('estado', 'feita', 'repetida', true); end if;
  update public.agendamentos a set confirmado_em = coalesce(a.confirmado_em, now())
   where a.id = p_agendamento_id and a.client_id = p_client_id and a.phone = p_phone
     and a.status = 'confirmado' and a.inicio > now() and a.lembrete_enviado_em is not null
   returning jsonb_build_object('id', a.id, 'servico', a.servico_nome, 'inicio', a.inicio) into v;
  return public.nucleo_anotar_acao(p_client_id, p_phone, p_rodada_id, p_chave, 'confirmar_presenca',
    case when v is null then 'recusada' else 'feita' end, coalesce(v, jsonb_build_object('motivo', 'sem_lembrete')),
    p_agendamento_id::text);
end $$;

-- T2-28, T2-36: opens or updates a help request (one per subject, D14: the caller matches the subject
-- and passes p_atualizar_id), holds the asked slot, and keeps the notice on the action so a restarted
-- round still sends it. In p_aviso, '{id}' becomes the request id. A held slot that is taken still
-- opens the request.
create function public.nucleo_chamar_pessoa(
  p_client_id uuid, p_phone text, p_rodada_id uuid, p_chave text, p_resumo text, p_origem text,
  p_motivo text default null, p_atualizar_id bigint default null, p_servico_id bigint default null,
  p_inicio timestamptz default null, p_agente_id uuid default null, p_aviso text default null)
returns jsonb language plpgsql set search_path to '' as $$
declare v_feita jsonb; v_id bigint; v_horario jsonb; v_novo boolean := false; v jsonb;
begin
  perform pg_advisory_xact_lock(hashtext(p_client_id::text || p_phone));
  v_feita := public.nucleo_acao_feita(p_client_id, p_chave);
  if v_feita is not null then return v_feita || jsonb_build_object('estado', 'feita', 'repetida', true); end if;
  if p_atualizar_id is not null then
    update public.handoffs h set summary = p_resumo, atualizado_em = now(), motivo = coalesce(p_motivo, h.motivo)
     where h.id = p_atualizar_id and h.client_id = p_client_id and h.phone = p_phone and h.closed_at is null
     returning h.id into v_id;
  end if;
  if v_id is null then
    insert into public.handoffs (client_id, phone, summary, motivo, origem, agente_id)
    values (p_client_id, p_phone, p_resumo, p_motivo, p_origem, p_agente_id) returning id into v_id;
    v_novo := true;
    update public.conversations c set handoff_at = coalesce(c.handoff_at, now())
     where c.client_id = p_client_id and c.phone = p_phone;
  end if;
  if p_servico_id is not null and p_inicio is not null
     and not exists (select 1 from public.handoffs h where h.id = v_id and h.horario_segurado_id is not null) then
    v_horario := public.nucleo_inserir_horario(p_client_id, p_phone, p_servico_id, p_inicio, 'segurado', p_resumo, null);
    if v_horario->>'id' is not null then
      update public.handoffs h set horario_segurado_id = (v_horario->>'id')::bigint where h.id = v_id;
    end if;
  end if;
  v := jsonb_build_object('handoffId', v_id, 'novo', v_novo, 'segurado', v_horario->>'id' is not null,
    'aviso', replace(p_aviso, '{id}', v_id::text));
  return public.nucleo_anotar_acao(p_client_id, p_phone, p_rodada_id, p_chave, 'abrir_pedido', 'feita', v, v_id::text);
end $$;

-- "nao pode", or the slot time arrived: the hold was never an appointment, so the row goes away.
create function public.nucleo_liberar_segurado(p_client_id uuid, p_handoff_id bigint)
returns jsonb language plpgsql set search_path to '' as $$
declare v jsonb;
begin
  delete from public.agendamentos a
   using public.handoffs h
   where h.id = p_handoff_id and h.client_id = p_client_id and a.id = h.horario_segurado_id
     and a.client_id = p_client_id and a.status = 'segurado'
   returning jsonb_build_object('phone', a.phone, 'servico', a.servico_nome, 'inicio', a.inicio) into v;
  return v;
end $$;

-- "pode": the held row becomes the appointment, same id.
create function public.nucleo_confirmar_segurado(
  p_client_id uuid, p_handoff_id bigint, p_rodada_id uuid, p_chave text)
returns jsonb language plpgsql set search_path to '' as $$
declare v_feita jsonb; v jsonb; v_phone text;
begin
  v_feita := public.nucleo_acao_feita(p_client_id, p_chave);
  if v_feita is not null then return v_feita || jsonb_build_object('estado', 'feita', 'repetida', true); end if;
  update public.agendamentos a set status = 'confirmado', segurado_ate = null
    from public.handoffs h
   where h.id = p_handoff_id and h.client_id = p_client_id and a.id = h.horario_segurado_id
     and a.client_id = p_client_id and a.status = 'segurado'
   returning jsonb_build_object('id', a.id, 'servico', a.servico_nome, 'inicio', a.inicio, 'fim', a.fim), a.phone
    into v, v_phone;
  if v is null then
    return jsonb_build_object('estado', 'recusada', 'resultado', jsonb_build_object('motivo', 'alvo'));
  end if;
  return public.nucleo_anotar_acao(p_client_id, v_phone, p_rodada_id, p_chave, 'marcar', 'feita', v, v->>'id');
end $$;

-- T2-32, D3, D23. The opening rule repeats features/nucleo/regras/lista-do-dia.ts: keep the two equal.
create function public.nucleo_lista_devida(p_client_id uuid)
returns boolean language sql stable set search_path to '' as $$
  with t as (select (now() at time zone 'America/Sao_Paulo') as local),
  h as (
    select k.agent_config->'hours'->((array['dom','seg','ter','qua','qui','sex','sab'])[extract(dow from t.local)::int + 1]) as d,
           t.local
      from public.clients k, t
     where k.id = p_client_id and k.nucleo_modo = 'real' and k.notify_group_jid is not null
       and coalesce((k.agent_config->>'hoursConfirmed')::boolean, true))
  select exists (
    select 1 from h
     where coalesce((h.d->>'open')::boolean, false)
       and h.local::time >= (h.d->>'from')::time
       and (h.local::time < (h.d->>'to')::time or (h.d->>'to')::time <= (h.d->>'from')::time)
       and not exists (select 1 from public.nucleo_lista_enviada l where l.client_id = p_client_id and l.dia = h.local::date)
       and exists (select 1 from public.handoffs o where o.client_id = p_client_id and o.closed_at is null));
$$;

create function public.nucleo_listas_devidas()
returns table (client_id uuid) language sql stable set search_path to '' as $$
  select k.id from public.clients k where k.nucleo_modo = 'real' and public.nucleo_lista_devida(k.id);
$$;

create function public.nucleo_lista_do_dia(p_client_id uuid)
returns jsonb language sql stable set search_path to '' as $$
  select jsonb_build_object(
    'hours', k.agent_config->'hours',
    'hoursConfirmed', k.agent_config->'hoursConfirmed',
    'pedidos', coalesce((
      select jsonb_agg(jsonb_build_object('id', h.id, 'abertoEm', h.opened_at, 'resumo', h.summary) order by h.opened_at, h.id)
        from public.handoffs h where h.client_id = p_client_id and h.closed_at is null), '[]'::jsonb))
    from public.clients k where k.id = p_client_id;
$$;

-- One notice part a day; a second tick finds the mark and writes nothing.
create function public.nucleo_lista_registrar(p_client_id uuid, p_dia date, p_texto text, p_motor text)
returns boolean language plpgsql set search_path to '' as $$
declare v_exec uuid; v_destino text; v_rodada uuid := gen_random_uuid();
begin
  insert into public.nucleo_lista_enviada (client_id, dia) values (p_client_id, p_dia) on conflict do nothing;
  if not found then return false; end if;
  select k.notify_group_jid into v_destino from public.clients k where k.id = p_client_id;
  insert into public.nucleo_execucoes (client_id, phone, rodada_id, motor_versao, modo, fim, resultado, motivo)
  values (p_client_id, v_destino, v_rodada, p_motor, 'real', now(), 'enviou', 'lista do dia') returning id into v_exec;
  insert into public.nucleo_saida (client_id, phone, execucao_id, rodada_id, parte, tipo, conteudo, destino, sem_digitar, agente_extra)
  values (p_client_id, v_destino, v_exec, v_rodada, 0, 'texto', p_texto, 'aviso', true, true);
  return true;
end $$;

-- T2-34, T2-37a, T2-43: the clock. Returns how many events it created. Every timer is idempotent.
create function public.nucleo_relogio()
returns int language plpgsql set search_path to '' as $$
declare r record; v_n int := 0; v_texto text; v_evento bigint;
begin
  for r in
    select c.client_id, c.phone, c.volta_da_ia_em from public.nucleo_conversas c
     where c.volta_da_ia_em <= now() for update skip locked
  loop
    update public.nucleo_conversas c set volta_da_ia_em = null where c.client_id = r.client_id and c.phone = r.phone;
    -- Still paused by a reply (never by the button), and the company still on the core.
    update public.dados_cliente d set atendimento_ia = 'ativa'
     where d.client_id = r.client_id and d.telefone = r.phone and d.atendimento_ia = 'pause'
       and d.ia_pausa_origem = 'respondeu'
       and exists (select 1 from public.clients k where k.id = r.client_id and k.nucleo_modo = 'real');
    if not found then continue; end if;
    -- What the contact wrote since the last thing anyone sent.
    select string_agg(m.user_message, E' \n ' order by m.id) into v_texto
      from public.chat_messages m
     where m.client_id = r.client_id and m.phone = r.phone and m.user_message is not null
       and m.id > coalesce((select max(x.id) from public.chat_messages x
                             where x.client_id = r.client_id and x.phone = r.phone and x.bot_message is not null), 0);
    if v_texto is null then continue; end if;
    v_evento := null;
    insert into public.nucleo_eventos (client_id, phone, tipo, modo, chave, dados)
    values (r.client_id, r.phone, 'volta_da_ia', 'real',
      'volta:' || r.phone || ':' || extract(epoch from r.volta_da_ia_em)::bigint,
      jsonb_build_object('texto', v_texto))
    on conflict (client_id, chave) do nothing returning id into v_evento;
    if v_evento is not null then
      perform public.nucleo_empurrar(r.client_id, r.phone, true);
      v_n := v_n + 1;
    end if;
  end loop;

  for r in
    select h.client_id, h.phone, h.id as handoff_id, a.servico_nome, a.inicio
      from public.agendamentos a
      join public.handoffs h on h.horario_segurado_id = a.id and h.client_id = a.client_id
     where a.status = 'segurado' and a.segurado_ate <= now()
     for update of a skip locked
  loop
    if public.nucleo_liberar_segurado(r.client_id, r.handoff_id) is null then continue; end if;
    v_evento := null;
    insert into public.nucleo_eventos (client_id, phone, tipo, modo, chave, dados)
    values (r.client_id, r.phone, 'pedido_venceu', 'real', 'venceu:' || r.handoff_id,
      jsonb_build_object('handoff_id', r.handoff_id, 'servico', r.servico_nome, 'inicio', r.inicio))
    on conflict (client_id, chave) do nothing returning id into v_evento;
    if v_evento is not null then
      perform public.nucleo_empurrar(r.client_id, r.phone, true);
      v_n := v_n + 1;
    end if;
  end loop;
  return v_n;
end $$;

-- T2-13: the parts carry their checked values and, for a notice, the request.
create or replace function public.nucleo_fechar_rodada(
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
     versao_lida, reinicios, agente_extra, valores, handoff_id)
  select p_client_id, p_phone, p_execucao_id, v.rodada_id, (n - 1)::int,
         coalesce(x->>'tipo', 'texto'), coalesce(x->>'conteudo', ''), x->'midia',
         coalesce(x->>'destino', 'cliente'), coalesce((x->>'sem_digitar')::boolean, false),
         greatest(p_versao_lida, v.versao), v.reinicios, p_agente_extra,
         nullif(x->'valores', 'null'::jsonb), (x->>'handoff_id')::bigint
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
  -- T2-34: due timers, the same conditions as nucleo_relogio() and the worker's daily list.
  or exists (select 1 from public.nucleo_conversas c where c.volta_da_ia_em <= now())
  or exists (select 1 from public.agendamentos a where a.status = 'segurado' and a.segurado_ate <= now())
  or exists (select 1 from public.nucleo_listas_devidas());
$$;

-- Every nucleo_* function is for service_role only (keep this block last).
-- D10: the customer said they are not interested; the next message of theirs clears it (trigger above).
create function public.nucleo_parou_de_puxar(p_client_id uuid, p_phone text)
returns void language sql set search_path to '' as $$
  update public.nucleo_conversas c set parou_de_puxar_em = now()
   where c.client_id = p_client_id and c.phone = p_phone;
$$;

-- Spec 10.2: the values already accepted in this conversation, newest first.
create function public.nucleo_valores_aceitos(p_client_id uuid, p_phone text)
returns jsonb language sql stable set search_path to '' as $$
  select coalesce(jsonb_agg(v.x), '[]'::jsonb) from (
    select x from public.nucleo_saida s, jsonb_array_elements(s.valores) x
     where s.client_id = p_client_id and s.phone = p_phone and s.valores is not null
     order by s.id desc limit 50) v;
$$;

-- T2-38: the slot a request is holding, or null.
create function public.nucleo_horario_segurado(p_client_id uuid, p_handoff_id bigint)
returns timestamptz language sql stable set search_path to '' as $$
  select a.inicio from public.handoffs h
    join public.agendamentos a on a.id = h.horario_segurado_id and a.client_id = h.client_id
   where h.id = p_handoff_id and h.client_id = p_client_id and a.status = 'segurado';
$$;

-- D9, T2-37b: a message the AI would start outside business hours waits for the opening.
create function public.nucleo_adiar(p_client_id uuid, p_phone text, p_token uuid, p_eventos bigint[], p_ate timestamptz)
returns void language plpgsql set search_path to '' as $$
begin
  update public.nucleo_conversas c set trava_token = null, trava_ate = null, pronta_em = p_ate, primeira_em = now()
   where c.client_id = p_client_id and c.phone = p_phone and c.trava_token = p_token;
  if found then
    update public.nucleo_eventos e set disponivel_em = p_ate
     where e.client_id = p_client_id and e.phone = p_phone and e.id = any (p_eventos);
  end if;
end $$;

-- O4, T2-58: consecutive earlier rounds that were nothing but media the AI could not obtain.
create function public.nucleo_falhas_de_midia(p_client_id uuid, p_phone text, p_rodada_id uuid)
returns int language sql stable set search_path to '' as $$
  with r as (
    select e.rodada_id, max(e.id) as ultimo, bool_and(coalesce((e.dados->>'sem_midia')::boolean, false)) as falhou
      from public.nucleo_eventos e
     where e.client_id = p_client_id and e.phone = p_phone and e.tipo = 'mensagem'
       and e.consumido_em is not null and e.rodada_id is not null and e.rodada_id <> p_rodada_id
     group by e.rodada_id)
  select count(*)::int from r
   where r.falhou and r.ultimo > coalesce((select max(x.ultimo) from r x where not x.falhou), 0);
$$;

do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname like 'nucleo\_%' loop
    execute format('revoke execute on function %s from anon, authenticated, public', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
