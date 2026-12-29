import { NextResponse } from "next/server";
import { lerCorpo, sessaoDaRota } from "@/lib/rota";
import { corpoDaConfigDaAgenda } from "@/features/agenda/schemas";
import { createServiceClient } from "@/lib/supabase/service";
import { DURACAO_MAX, DURACAO_MIN, normalizarConfigDaAgenda } from "@/lib/agenda";
import { VALOR_MAXIMO, chaveDoServico } from "@/lib/financeiro";
import { horarioCadastrado } from "@/lib/horarios";
import { paraJson } from "@/lib/json";

// Configuração da agenda: regras (`clients.agenda_config`), serviços e a coluna
// "Agendado" do funil (`agenda_etapa_do_funil`). Só o
// DONO (D14). A tabela de serviços é a mesma do Financeiro: esta tela só vê os que atendem na
// agenda (`na_agenda`). Serviço que sai da lista vira `na_agenda = false` (continua existindo
// para cobrar; agendamentos antigos apontam para ele e guardam o nome). Um nome novo igual ao de
// um serviço fora da agenda liga aquele serviço, em vez de criar outro.
const NOME_REPETIDO = "já existe um serviço com este nome";

type Servico = { id: number | null; nome: string; duracaoMin: number; preco?: number | null };

/** O serviço ativo com o mesmo nome (sem acento, como o índice único), na agenda ou não; null se não há. */
async function servicoComNome(svc: ReturnType<typeof createServiceClient>, clientId: string, nome: string) {
  const pagina = (depois?: { nome: string; id: number }) =>
    svc.rpc("financeiro_servicos_pagina", {
      p_client_id: clientId,
      p_busca: nome,
      p_limite: 50,
      p_cursor_nome: depois?.nome,
      p_cursor_id: depois?.id,
    });
  let r = await pagina();
  for (;;) {
    if (r.error) return { erro: r.error };
    const achado = r.data.find((x) => chaveDoServico(x.nome) === chaveDoServico(nome));
    if (achado || r.data.length < 50) return { achado: achado ?? null };
    r = await pagina(r.data[r.data.length - 1]);
  }
}

export async function PUT(req: Request) {
  const r = await sessaoDaRota({ dono: "só o dono configura a agenda", ativa: true, revalidar: true });
  if ("erro" in r) return r.erro;
  const mine = r.mine;

  // O corpo cruza o esquema (`features/agenda/schemas.ts`); os campos são conferidos abaixo, como antes.
  const lido = await lerCorpo(req, corpoDaConfigDaAgenda, { motivo: true });
  if ("erro" in lido) return lido.erro;
  const body = lido.dados;
  const config = normalizarConfigDaAgenda(body.config);
  const lista = Array.isArray(body.servicos) ? body.servicos.slice(0, 20) : [];
  const servicos: Servico[] = [];
  for (const s of lista as { id?: unknown; nome?: unknown; duracaoMin?: unknown; preco?: unknown }[]) {
    const nome = typeof s?.nome === "string" ? s.nome.trim().slice(0, 80) : "";
    const dur = typeof s?.duracaoMin === "number" ? s.duracaoMin : NaN;
    if (!nome || !Number.isInteger(dur) || dur < DURACAO_MIN || dur > DURACAO_MAX) {
      return NextResponse.json({ error: "cada serviço precisa de nome e duração válida" }, { status: 400 });
    }
    // `preco` ausente não mexe no que está gravado (a montagem não o envia); null é "sem preço".
    const preco = s.preco;
    if (preco !== undefined && preco !== null && !(typeof preco === "number" && Number.isInteger(preco) && preco > 0 && preco <= VALOR_MAXIMO)) {
      return NextResponse.json({ error: "valor de serviço inválido" }, { status: 400 });
    }
    servicos.push({ id: typeof s.id === "number" ? s.id : null, nome, duracaoMin: dur, preco });
  }
  if (new Set(servicos.map((s) => chaveDoServico(s.nome))).size !== servicos.length) {
    return NextResponse.json({ error: NOME_REPETIDO }, { status: 409 });
  }
  if (config.ativa && servicos.length === 0) {
    return NextResponse.json({ error: "cadastre pelo menos um serviço para ligar a agenda" }, { status: 400 });
  }

  const svc = createServiceClient();
  // Primeira ativação sem horário próprio: vem a CÓPIA do horário de atendimento
  // (decisão do dono, 28/10/2026). Depois disso, os dois andam separados.
  if (config.ativa && !config.horario) {
    const { data: c } = await svc.from("clients").select("agent_config").eq("id", mine.id).maybeSingle();
    config.horario = horarioCadastrado(c?.agent_config ?? null);
  }
  const { data: atuais, error: lErr } = await svc
    .from("agenda_servicos")
    .select("id, nome")
    .eq("client_id", mine.id)
    .eq("ativo", true)
    .eq("na_agenda", true);
  if (lErr) return NextResponse.json({ error: "agenda indisponível" }, { status: 503 });

  // Nomes novos ou trocados são conferidos contra TODOS os serviços antes de qualquer gravação.
  const nomesAtuais = new Map((atuais ?? []).map((a) => [a.id, chaveDoServico(a.nome)]));
  const manter = new Set(servicos.filter((s) => s.id !== null).map((s) => s.id));
  for (const s of servicos) {
    if (s.id !== null && nomesAtuais.get(s.id) === chaveDoServico(s.nome)) continue;
    const r = await servicoComNome(svc, mine.id, s.nome);
    if (r.erro) return NextResponse.json({ error: "agenda indisponível" }, { status: 503 });
    if (!r.achado || r.achado.id === s.id) continue;
    if (s.id === null && !manter.has(r.achado.id)) {
      s.id = r.achado.id;
      manter.add(s.id);
      continue;
    }
    const fora = !r.achado.na_agenda ? " fora da agenda: use outro nome, ou remova este e adicione um novo com esse nome" : "";
    return NextResponse.json({ error: NOME_REPETIDO + fora }, { status: 409 });
  }

  const sair = (atuais ?? []).map((a) => a.id).filter((id) => !manter.has(id));
  const erros: string[] = [];
  let repetido = false;
  if (sair.length > 0) {
    const { error } = await svc.from("agenda_servicos").update({ na_agenda: false }).eq("client_id", mine.id).in("id", sair);
    if (error) erros.push(error.message);
  }
  for (const [ordem, s] of servicos.entries()) {
    const dados = {
      nome: s.nome,
      duracao_min: s.duracaoMin,
      ordem,
      ...(s.preco !== undefined ? { preco: s.preco } : {}),
    };
    const { error } = s.id
      ? await svc
          .from("agenda_servicos")
          .update({ ...dados, ativo: true, na_agenda: true })
          .eq("id", s.id)
          .eq("client_id", mine.id)
      : await svc.from("agenda_servicos").insert({ client_id: mine.id, ...dados });
    // Outra pessoa gravou o mesmo nome entre a conferência e aqui: o índice único recusa.
    if (error?.code === "23505") repetido = true;
    else if (error) erros.push(error.message);
  }
  const { error: cErr } = await svc.from("clients").update({ agenda_config: paraJson(config) }).eq("id", mine.id);
  if (cErr) erros.push(cErr.message);
  // A coluna "Agendado" do funil existe só com a agenda ligada (decisão do dono).
  const { error: eErr } = await svc.rpc("agenda_etapa_do_funil", { p_client: mine.id, p_ativa: config.ativa });
  if (eErr) erros.push(eErr.message);
  if (erros.length > 0) {
    console.error("falha ao salvar a agenda:", erros.join("; "));
    return NextResponse.json({ error: "não foi possível salvar tudo" }, { status: 500 });
  }
  if (repetido) return NextResponse.json({ error: NOME_REPETIDO }, { status: 409 });

  const { data: salvos } = await svc
    .from("agenda_servicos")
    .select("id, nome, duracao_min, preco")
    .eq("client_id", mine.id)
    .eq("ativo", true)
    .eq("na_agenda", true)
    .order("ordem")
    .order("id");
  return NextResponse.json({
    ok: true,
    config,
    servicos: (salvos ?? []).map((s) => ({ id: s.id, nome: s.nome, duracaoMin: s.duracao_min, preco: s.preco })),
  });
}
