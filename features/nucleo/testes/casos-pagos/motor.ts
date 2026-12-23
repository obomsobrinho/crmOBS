// Engine of the paid cases (T2-56, docs/nucleo-casos-de-teste.md, decision O13). One `Motor` is one
// conversation of one company: the customer lines, the AI history and the clock are fed by the case; each
// `turno` runs the PRODUCTION core path (`criarModeloDoNucleo`: `pensar`, the tools, the check, the closing)
// with the model port injected. Nothing is written anywhere: the database of the core is an in-memory
// simulation behind the real `criarDados` (so the argument names of the SQL functions are the real ones),
// and every write it receives is kept in `mundo.acoes`, the record the graders read (O13).
import type { AgentOutput, ChatTurn } from "@/lib/agent";
import { horarioDaAgenda, type AgendaConfig, type Intervalo, type ServicoDaAgenda } from "@/lib/agenda";
import type { BusinessHours } from "@/lib/agent-prompt";
import { custoEstimadoUsd } from "@/lib/custo-ia";
import { diaMesHoraSP } from "@/lib/fuso";
import { applyGuardrail } from "@/lib/guardrail";
import { blocoDeMidias, chavesParaOModelo, midiasDisponiveis, type MidiaDoCatalogo } from "@/lib/midias";
import type { ContextoDoModelo } from "@/lib/turno-do-nucleo";
import { paraOModelo } from "../../regras/entrada";
import { marcaDaHoraEscrita } from "../../regras/hora-escrita";
import { juntarLote } from "../../regras/lote";
import { criarDados } from "../../server/dados";
import { criarModeloDoNucleo, type Colhido } from "../../server/modelo-do-nucleo";
import type { Modelo, ParametrosDoModelo } from "../../server/pensar";
import { agendamentosFuturos, ocupadosDaSimulacao, rpcSimulado, type AgendamentoSim, type Mundo, type PropostaSim } from "../../server/simulacao";

export type { AcaoSim, AgendamentoSim, Mundo, PedidoSim, PropostaSim } from "../../server/simulacao";

export const TELEFONE = "5500000000001";
const MIN = 60_000;

/** "2026-12-15 20:21" (Sao Paulo, UTC-3 all year) to epoch ms. */
export function sp(s: string): number {
  const t = s.replace(" ", "T");
  return Date.parse(`${t.length === 16 ? `${t}:00` : t}-03:00`);
}

/** A run that cannot show what the case needs: INCONCLUSIVE, never a pass. */
export class SemEvidencia extends Error {}

export type Empresa = {
  nome: string;
  clientId: string;
  /** The prompt as production assembles it; the flag switches the agenda tail. */
  persona: (agendaAtiva: boolean) => string;
  horario: BusinessHours | null;
  /** Read-only knowledge search (production reads); fixtures answer nothing. */
  buscar: (pergunta: string) => Promise<string[]>;
  origem: "banco" | "fixture";
};

export type AgendaDaCaso = { config: AgendaConfig; servicos: ServicoDaAgenda[] };

export type ResultadoDoTurno = {
  id: string;
  agora: string;
  recebido: string | null;
  instrucao: string | null;
  /** What the customer would read (after the final check). */
  mensagens: string[];
  /** What the model wrote before the final check. */
  rascunho: string[];
  action: string;
  resumo: string;
  parouDePuxar: boolean;
  /** Key of the media the turn sends ("" = none). */
  midia?: string;
  /** Calls of the model, plus the agenda reading the code made on its own (`porCodigo`). */
  chamadas: { nome: string; argumentos: unknown }[];
  /** One entry per tool run of the loop; `feita` of a simulated write is reported as `faria`. */
  estados: { nome: string; estado: string }[];
  chamadasAoModelo: number;
  limite: string | null;
  barradaPelaChecagem: boolean;
  revisada: boolean;
  tokens: { entrada: number; saida: number; cache: number };
  custoUsd: number;
  modelo: string;
  /** Persona plus knowledge plus tool results: where a value of the reply may come from. */
  fontes: string;
  /** Wall time of the core step of this turn, in ms. */
  duracaoMs: number;
};

export type OpcoesDoMotor = {
  empresa: Empresa;
  modelo: Modelo;
  apiKey: string;
  /** Dry mode: no model cost is counted. */
  seco: boolean;
  caso: string;
  horario?: BusinessHours | null;
  /** Agenda of the case; absent = the company answers no agenda. */
  agenda?: AgendaDaCaso | null;
  /** Busy intervals fixed by the case (the "free slots" of the case are what is left). */
  ocupados?: Intervalo[];
  /** Appointments of this contact when the case starts. */
  agendamentos?: Omit<AgendamentoSim, "id">[];
  proposta?: PropostaSim | null;
  /** Edit of the prompt text (the case removes a line that would contradict it). */
  filtrarPersona?: (texto: string) => string;
  /** Cumulative measured cost in US$ (T3B-27): when present, a turn costs what this grew during it. */
  custoMedido?: () => number;
  /** Campaign origin block and bot block the real turn hands the model (replay of real rounds only). */
  origemDaCampanha?: string | null;
  blocoDoRobo?: string | null;
  /** Media catalog and the keys already sent in the conversation (replay of real rounds only). */
  catalogoDeMidias?: MidiaDoCatalogo[];
  midiasEnviadas?: string[];
};

const diaDoIso = (ms: number) => new Date(ms - 3 * 60 * MIN).toISOString().slice(0, 10);

export function criarMotor(o: OpcoesDoMotor) {
  const empresa = o.empresa;
  const horario = o.horario === undefined ? empresa.horario : o.horario;
  const agenda = o.agenda ?? null;
  const mundo: Mundo = {
    pedidos: [],
    agendamentos: (o.agendamentos ?? []).map((g, i) => ({ ...g, id: 100 + i })),
    acoes: [],
    proposta: o.proposta ?? null,
    naoSimulado: [],
    versao: 0,
    turnoAtual: "",
    agora: 0,
    seq: { pedido: 0, agendamento: 200, proposta: 0 },
  };
  const rpc = rpcSimulado(mundo, () => agenda?.servicos ?? []);
  const d = criarDados(rpc);
  const historia: ChatTurn[] = [];
  let pendentes: { texto: string; escritaMs: number | null }[] = [];
  const turnos: ResultadoDoTurno[] = [];
  let custo = 0;
  const persona = (() => {
    const p = empresa.persona(!!agenda);
    return o.filtrarPersona ? o.filtrarPersona(p) : p;
  })();

  const ocupados = (): Intervalo[] => [...(o.ocupados ?? []), ...ocupadosDaSimulacao(mundo)];

  async function rodar(a: { id: string; em: string; ordem?: { texto: string; pedidoId?: number } }): Promise<ResultadoDoTurno> {
    const agora = sp(a.em);
    mundo.turnoAtual = a.id;
    mundo.agora = agora;
    const retomada = a.ordem !== undefined;
    const linhas = pendentes.map((x) => `${marcaDaHoraEscrita(x.escritaMs, agora)}${x.texto}`);
    const lote = retomada ? "" : juntarLote(linhas);
    if (!retomada && lote === "") throw new SemEvidencia(`turno ${a.id}: nenhuma mensagem do cliente pendente`);
    const abertos = mundo.pedidos.filter((p) => !p.fechado);
    const alvoDaOrdem = a.ordem ? (a.ordem.pedidoId ? abertos.find((p) => p.id === a.ordem!.pedidoId) : abertos[abertos.length - 1]) : null;
    if (a.ordem && !alvoDaOrdem) throw new SemEvidencia(`turno ${a.id}: não há pedido aberto para a orientação do time`);

    let conhecimento: string[] = [];
    if (!retomada) conhecimento = await empresa.buscar(lote.slice(0, 2000)).catch(() => []);
    const resolvidos = mundo.pedidos
      .filter((p) => p.fechado && p.fechadoEm !== null)
      .slice(-2)
      .map((p) => `${diaMesHoraSP(p.fechadoEm!)}: ${p.resumo.trim()} (já respondido pelo time)`);
    const comResumo = abertos.filter((p) => p.resumo.trim() !== "");

    const midiasDoTurno = retomada ? [] : midiasDisponiveis(o.catalogoDeMidias ?? [], o.midiasEnviadas ?? [], lote);
    const blocoMidias = blocoDeMidias(midiasDoTurno, o.midiasEnviadas ?? []);
    const contexto: ContextoDoModelo = {
      agenda: agenda
        ? {
            config: agenda.config,
            servicos: agenda.servicos,
            daPessoa: agendamentosFuturos(mundo, agora),
            hours: horarioDaAgenda(agenda.config, horario) ?? (horario as BusinessHours),
            atendimento: horario,
          }
        : null,
      pedidos: comResumo.map((p) => ({ id: p.id, summary: p.resumo, motivo: null, avisado_em: null })),
      midias: midiasDoTurno,
      agoraMs: agora,
      agenteId: null,
    };
    const instrucao = a.ordem?.texto ?? null;
    const chamada: ParametrosDoModelo = {
      persona,
      history: [...historia],
      message: retomada ? null : paraOModelo(lote),
      timeoutMs: 25_000,
      apiKey: o.apiKey,
      knowledge: conhecimento,
      operatorInstruction: instrucao,
      pedidosResolvidos: resolvidos,
      pedidosAbertos: comResumo.map((p) => p.resumo.trim()),
      now: new Date(agora),
      hours: horario,
      agenda: null,
      origem: o.origemDaCampanha ?? null,
      robo: o.blocoDoRobo ?? null,
      midias: blocoMidias ? { bloco: blocoMidias, chaves: chavesParaOModelo(midiasDoTurno) } : null,
    };

    const chamadas: ResultadoDoTurno["chamadas"] = [];
    const rascunhos: string[][] = [];
    const modelo: Modelo = async (p) => {
      const r = await o.modelo(p);
      for (const c of r.chamadas ?? []) {
        let argumentos: unknown = c.argumentos;
        try {
          argumentos = JSON.parse(c.argumentos);
        } catch {
          /* kept raw */
        }
        chamadas.push({ nome: c.nome, argumentos });
      }
      if (!r.chamadas?.length) rascunhos.push(r.output.messages);
      return r;
    };
    let colhido: Colhido | undefined;
    const doNucleo = criarModeloDoNucleo({
      d,
      e: { clientId: empresa.clientId, phone: TELEFONE },
      modo: "real",
      rodadaId: `${o.caso}-${a.id}`,
      versao: mundo.versao,
      temMensagem: !retomada,
      ordem: alvoDaOrdem ? { handoffId: alvoDaOrdem.id, segurado: alvoDaOrdem.segurado?.inicio ?? null } : null,
      // Phase 3 memory functions are outside the simulation (the paid cases of phase 2 run without memory).
      contextoMemoria: null,
      mensagens: retomada ? undefined : pendentes.map((x) => ({ texto: x.texto, em: x.escritaMs })),
      aviso: (resumo) => `[aviso simulado] Pedido de ajuda: ${resumo}`,
      buscar: async (pergunta) => empresa.buscar(pergunta).catch(() => []),
      ocupados: async () => ocupados(),
      aceitos: [],
      modelo,
      agora: () => agora,
      colher: (c) => (colhido = c),
    });
    const custoAntes = o.seco || !o.custoMedido ? 0 : o.custoMedido();
    const comeco = performance.now();
    const run = await doNucleo(chamada, contexto);
    const duracaoMs = Math.round(performance.now() - comeco);
    const guarded = applyGuardrail(run.output, {
      persona,
      knowledge: [...conhecimento, ...run.fontes],
      instruction: instrucao,
      nucleo: run.acoes,
    });
    const saida: AgentOutput = guarded.output;
    await run.fechar(saida, guarded.guardrail.blocked);

    // An agenda reading made by the code before the model is a reading of the round like any other.
    const lidasPeloModelo = chamadas.filter((c) => c.nome === "ver_horarios").length;
    const lidas = (colhido?.passos ?? []).filter((p) => p.tipo === "ferramenta" && p.dados.nome === "ver_horarios" && p.dados.estado === "lido").length;
    if (lidas > 0 && lidasPeloModelo === 0) chamadas.unshift({ nome: "ver_horarios", argumentos: { porCodigo: true } });

    const tokens = {
      entrada: run.usage?.inputTokens ?? 0,
      saida: run.usage?.outputTokens ?? 0,
      cache: run.usage?.cachedInputTokens ?? 0,
    };
    const custoDoTurno = o.seco ? 0 : o.custoMedido ? o.custoMedido() - custoAntes : (custoEstimadoUsd(tokens, run.model) ?? 0);
    custo += custoDoTurno;
    const r: ResultadoDoTurno = {
      id: a.id,
      agora: new Date(agora).toISOString(),
      recebido: retomada ? null : lote,
      instrucao,
      mensagens: saida.messages,
      rascunho: rascunhos[rascunhos.length - 1] ?? run.output.messages,
      action: saida.action,
      resumo: saida.summary,
      parouDePuxar: saida.parou_de_puxar === true,
      midia: saida.midia ?? "",
      chamadas,
      estados: (colhido?.passos ?? [])
        .filter((p) => p.tipo === "ferramenta")
        .map((p) => ({ nome: String(p.dados.nome), estado: p.dados.estado === "feita" ? "faria" : String(p.dados.estado) })),
      chamadasAoModelo: colhido?.chamadasAoModelo ?? 0,
      limite: colhido?.limite ?? null,
      barradaPelaChecagem: guarded.guardrail.blocked,
      revisada: (colhido?.passos ?? []).some((p) => p.tipo === "conferencia"),
      tokens,
      custoUsd: custoDoTurno,
      modelo: run.model,
      fontes: [persona, ...conhecimento, ...run.fontes].join("\n"),
      duracaoMs,
    };
    // The next turn reads this one as history, like `chat_messages`.
    for (const t of pendentes) historia.push({ role: "user", content: t.texto });
    pendentes = [];
    historia.push({ role: "assistant", content: saida.messages.join("\n") });
    if (alvoDaOrdem) {
      alvoDaOrdem.fechado = true;
      alvoDaOrdem.fechadoEm = agora;
    }
    turnos.push(r);
    return r;
  }

  return {
    mundo,
    turnos,
    persona,
    custo: () => custo,
    /** A customer message; it grows the conversation version. `escritaMs` is when it was written (spec 8.1). */
    cliente(texto: string, escritaMs: number | null = null) {
      mundo.versao++;
      pendentes.push({ texto, escritaMs });
    },
    /** A message that opens no turn (sticker, contact): in the batch of the next turn, no version growth (6.2). */
    semTurno(texto: string) {
      pendentes.push({ texto, escritaMs: null });
    },
    /** A line the AI already said before the turn under test (history the test loads). */
    ia(texto: string) {
      for (const t of pendentes) historia.push({ role: "user", content: t.texto });
      pendentes = [];
      historia.push({ role: "assistant", content: texto });
    },
    /** A person of the company types on the WhatsApp: the model reads it as the company's line. */
    pessoa(texto: string) {
      for (const t of pendentes) historia.push({ role: "user", content: t.texto });
      pendentes = [];
      historia.push({ role: "assistant", content: texto });
    },
    /** The messages that arrived while a person attended: read later as history, no turn. */
    quieta() {
      for (const t of pendentes) historia.push({ role: "user", content: t.texto });
      pendentes = [];
    },
    /** The person closes the open requests ("resolver"). */
    resolver(em: string) {
      for (const p of mundo.pedidos) {
        if (!p.fechado) {
          p.fechado = true;
          p.fechadoEm = sp(em);
        }
      }
    },
    turno: (id: string, em: string) => rodar({ id, em }),
    /** The team answered the open request: the retomada turn (no customer message). */
    ordem: (id: string, em: string, texto: string, pedidoId?: number) => rodar({ id, em, ordem: { texto, pedidoId } }),
    ocupadosFixos: ocupados,
  };
}
export type Motor = ReturnType<typeof criarMotor>;

/** Busy intervals that leave exactly `livres` free in an agenda day (30 min services, 15 min gap, grid at :00 and :30). */
export function soLivres(dia: string, abre: string, fecha: string, livres: string[], duracaoMin = 30, folgaMin = 15): Intervalo[] {
  const t = (h: string) => sp(`${dia} ${h}`);
  const pontos = livres.map(t).sort((x, y) => x - y);
  const fim = t(fecha);
  const out: Intervalo[] = [];
  let de = t(abre);
  for (const p of pontos) {
    if (p - folgaMin * MIN > de) out.push({ inicio: de, fim: p - folgaMin * MIN });
    de = p + (duracaoMin + folgaMin) * MIN;
  }
  if (fim > de) out.push({ inicio: de, fim });
  return out;
}

export { diaDoIso };
