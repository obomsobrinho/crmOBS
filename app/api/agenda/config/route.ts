import { NextResponse } from "next/server";
import { lerCorpo, sessaoDaRota } from "@/lib/rota";
import { corpoDaConfigDaAgenda } from "@/features/agenda/schemas";
import { createServiceClient } from "@/lib/supabase/service";
import { DURACAO_MAX, DURACAO_MIN, SERVICOS_NA_AGENDA_MAX, normalizarConfigDaAgenda } from "@/lib/agenda";
import { ehCodigoDoFinanceiro, recusa } from "@/features/financeiro/erros";
import { VALOR_MAXIMO, chaveDoServico } from "@/lib/financeiro";
import { horarioCadastrado } from "@/lib/horarios";
import { paraJson } from "@/lib/json";

// Configuração da agenda: regras (`clients.agenda_config`), serviços e a coluna
// "Agendado" do funil (`agenda_etapa_do_funil`). Só o
// DONO (D14). A tabela de serviços é a mesma do Financeiro: esta tela só vê os que atendem na
// agenda (`na_agenda`). Serviço que sai da lista vira `na_agenda = false` (continua existindo
// para cobrar; agendamentos antigos apontam para ele e guardam o nome). Um nome novo igual ao de
// um serviço fora da agenda liga aquele serviço, em vez de criar outro. A lista é gravada numa
// transação só, pela função `agenda_salvar_servicos`; serviço removido em outra tela não volta.
const NOME_REPETIDO = "já existe um serviço com este nome";

type Servico = { id: number | null; nome: string; duracaoMin: number; preco?: number | null };

export async function PUT(req: Request) {
  const r = await sessaoDaRota({ dono: "só o dono configura a agenda", ativa: true, revalidar: true });
  if ("erro" in r) return r.erro;
  const mine = r.mine;

  // O corpo cruza o esquema (`features/agenda/schemas.ts`); os campos são conferidos abaixo, como antes.
  const lido = await lerCorpo(req, corpoDaConfigDaAgenda, { motivo: true });
  if ("erro" in lido) return lido.erro;
  const body = lido.dados;
  const config = normalizarConfigDaAgenda(body.config);
  const lista = Array.isArray(body.servicos) ? body.servicos : [];
  if (lista.length > SERVICOS_NA_AGENDA_MAX) {
    const r = recusa("limite_da_agenda");
    return NextResponse.json({ error: r.frase }, { status: r.status });
  }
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
    servicos.push({ id: Number.isSafeInteger(s.id) ? (s.id as number) : null, nome, duracaoMin: dur, preco });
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
  // Os serviços primeiro, todos ou nenhum (SQL `agenda_salvar_servicos`): lista recusada não muda nada.
  const { error: lErr } = await svc.rpc("agenda_salvar_servicos", { p_client_id: mine.id, p_servicos: paraJson(servicos) });
  if (lErr) {
    if (lErr.message === "servico_repetido") return NextResponse.json({ error: NOME_REPETIDO }, { status: 409 });
    if (ehCodigoDoFinanceiro(lErr.message)) {
      const r = recusa(lErr.message);
      return NextResponse.json({ error: r.frase }, { status: r.status });
    }
    console.error("falha ao salvar os serviços da agenda:", lErr.message);
    return NextResponse.json({ error: "agenda indisponível" }, { status: 503 });
  }
  const erros: string[] = [];
  const { error: cErr } = await svc.from("clients").update({ agenda_config: paraJson(config) }).eq("id", mine.id);
  if (cErr) erros.push(cErr.message);
  // A coluna "Agendado" do funil existe só com a agenda ligada (decisão do dono).
  const { error: eErr } = await svc.rpc("agenda_etapa_do_funil", { p_client: mine.id, p_ativa: config.ativa });
  if (eErr) erros.push(eErr.message);
  if (erros.length > 0) {
    console.error("falha ao salvar a agenda:", erros.join("; "));
    return NextResponse.json({ error: "não foi possível salvar tudo" }, { status: 500 });
  }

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
