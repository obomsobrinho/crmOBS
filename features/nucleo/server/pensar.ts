// The core's model loop (docs/nucleo-plano-fase-2.md, T2-02, T2-08 to T2-11). No database here: the tools,
// the reply check, the clock and the model are injected.
import type { AgentOutput, AgentRun, ChamadaDoModelo, MensagemExtra, TurnUsage, runAgent } from "@/lib/agent";
import { custoEstimadoUsd } from "@/lib/custo-ia";
import { LIMITE_DE_CHAMADAS, LIMITE_DE_CUSTO_USD, LIMITE_DE_TEMPO_MS, TEMPO_MINIMO_DA_REPETICAO_MS } from "../regras/constantes";
import {
  chaveDaChamada,
  FERRAMENTAS,
  ferramentasDaChamada,
  lerArgumentos,
  tempoDaFerramenta,
  type Argumentos,
  type NomeDaFerramenta,
} from "../regras/ferramentas";
import { valeRepetirNoTurno } from "../regras/falhas";
import { AGRADECE_O_RETORNO, VOU_CHAMAR_ALGUEM } from "../regras/textos";

export type Modelo = typeof runAgent;
export type ParametrosDoModelo = Parameters<Modelo>[0];

export type EstadoDaFerramenta = "lido" | "feita" | "recusada" | "desconhecida" | "faria" | "erro";

export type ResultadoDaFerramenta = {
  estado: EstadoDaFerramenta;
  /** What the model reads as the tool answer. */
  texto: string;
  /** Text the tool brought that counts as a source of values (knowledge, system). */
  fontes?: string[];
  /** A fixed reply that ends the turn (D19). */
  resposta?: string;
  /** Nothing was done because the person still has to confirm (cancel or move). */
  esperaSim?: boolean;
  /** The fixed team return sentence goes out by code after the model reply (C02). */
  avisaVolta?: boolean;
  /** Fields of the final reply decided by the tool. */
  saida?: Partial<Pick<AgentOutput, "action" | "summary" | "preferencia_horario" | "midia" | "motivo">>;
};

/** `porFalha`: the code itself is calling the team, the model did not ask for it. */
export type Executar = (nome: NomeDaFerramenta, args: Argumentos, porFalha?: boolean) => Promise<ResultadoDaFerramenta>;

export type Passo = { tipo: "ferramenta" | "conferencia"; dados: { [k: string]: string | number | boolean | null } };
export type Limite = "chamadas" | "tempo" | "custo";

export type Pensado = AgentRun & {
  passos: Passo[];
  /** Sources the tools brought during the turn. */
  fontes: string[];
  chamadasAoModelo: number;
  limite: Limite | null;
  /** Write tools that ran and answered `feita` (or `faria`, when nothing is written). */
  feitas: NomeDaFerramenta[];
};

/** What the team reads when the loop stops at a limit (approved phase 1 text). */
export const RESUMO_DA_FALHA = "A IA não conseguiu responder esta conversa.";
const TEMPO = Symbol("tempo");
const escreve = (n: NomeDaFerramenta) => FERRAMENTAS[n].efeito === "escreve";

async function comTempo<T>(p: Promise<T>, ms: number): Promise<T | typeof TEMPO> {
  let t: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([p, new Promise<typeof TEMPO>((r) => (t = setTimeout(() => r(TEMPO), ms)))]);
  } finally {
    clearTimeout(t);
  }
}

/** A write that failed or timed out may have happened: it is never repeated and never affirmed (T3). */
const semResposta = (nome: NomeDaFerramenta, motivo: string): ResultadoDaFerramenta =>
  escreve(nome)
    ? { estado: "desconhecida", texto: `Não foi possível confirmar se a ação foi feita (${motivo}). Não afirme que foi feita.` }
    : { estado: "erro", texto: JSON.stringify({ erro: motivo }) };

const somar = (a: number | null, b: number | null) => (a === null && b === null ? null : (a ?? 0) + (b ?? 0));

export async function pensar(p: {
  chamada: ParametrosDoModelo;
  regras: string;
  nomes: NomeDaFerramenta[];
  executar: Executar;
  /** Reason the reply cannot go out, or null. Asked once: the model gets one chance to redo it. */
  conferir: (saida: AgentOutput, fontes: string[], feitas: string[]) => string | null;
  /** C11: the person refused and said goodbye, read by code; the reply is the fixed line whatever the model wrote. */
  recusou?: boolean;
  /** What the code fixes in the reply before the check; `ultima` = the model already had its second chance. */
  arrumar?: (saida: AgentOutput, feitas: string[], ultima: boolean) => AgentOutput;
  /** D6 sentence for outside business hours, or null. */
  voltaDoTime?: string | null;
  /** The reply asks the other side for a person: the return sentence of OUR team is never appended to it. */
  semVolta?: (saida: AgentOutput) => boolean;
  /**
   * C06: what the code decided before the model (`reserva-por-codigo.ts`). `chamada` runs first as if the
   * model had called it; `sistema` is the instruction that goes with it (with a `chamada`, only when it was
   * done, unless `sempre`). The D19 sentence the tool answers is added to the reply by code if the model did not write it.
   */
  preparo?: { sistema?: string; chamada?: { nome: NomeDaFerramenta; args: Argumentos }; sempre?: boolean } | null;
  /** What the model has to know before its first call whatever `preparo` did. */
  avisos?: string | null;
  modelo: Modelo;
  agora?: () => number;
}): Promise<Pensado> {
  const agora = p.agora ?? Date.now;
  const inicio = agora();
  const extras: MensagemExtra[] = [];
  const passos: Passo[] = [];
  const fontes: string[] = [];
  const feitas: NomeDaFerramenta[] = [];
  const vistas = new Map<string, string>();
  let avisaVolta = false;
  let ajustes: ResultadoDaFerramenta["saida"] = {};
  let uso = null as TurnUsage | null;
  let custo = 0;
  let chamadas = 0;
  let conferida = false;
  let repetida = false;
  let modeloUsado = p.chamada.model ?? "";
  const definicoes = ferramentasDaChamada(p.nomes);

  const fim = (output: AgentOutput, limite: Limite | null = null): Pensado => ({
    output,
    usage: uso,
    model: modeloUsado,
    passos,
    fontes,
    chamadasAoModelo: chamadas,
    limite,
    feitas,
  });
  const resposta = (messages: string[]): AgentOutput => ({
    messages,
    action: "none",
    summary: "",
    preferencia_horario: "",
    pedido_novo: false,
    motivo: "",
    pedido_aberto: 0,
    informacao_nova: false,
    agenda: { acao: "", servico: "", dia: "", periodo: "", hora: "", agendamento: "" },
    midia: "",
    ...ajustes,
  });

  async function rodar(nome: NomeDaFerramenta, args: Argumentos, porFalha = false): Promise<ResultadoDaFerramenta> {
    const t0 = agora();
    let r: ResultadoDaFerramenta;
    try {
      const resposta = await comTempo(p.executar(nome, args, porFalha), tempoDaFerramenta(nome));
      r = resposta === TEMPO ? semResposta(nome, "tempo_esgotado") : resposta;
    } catch {
      r = semResposta(nome, "falha");
    }
    passos.push({ tipo: "ferramenta", dados: { nome, estado: r.estado, ms: agora() - t0, ...(porFalha ? { porFalha } : {}) } });
    if (r.fontes) fontes.push(...r.fontes);
    if (r.avisaVolta) avisaVolta = true;
    if (escreve(nome) && (r.estado === "feita" || r.estado === "faria")) feitas.push(nome);
    if (r.saida) ajustes = { ...ajustes, ...r.saida };
    return r;
  }

  /** Stops at a limit: a person is called and the customer gets the fixed sentence (W3). */
  async function noLimite(limite: Limite): Promise<Pensado> {
    const r = await rodar("chamar_pessoa", { resumo: RESUMO_DA_FALHA, cliente_pediu: false, horario: null }, true);
    ajustes = { ...ajustes, ...r.saida, action: "pausar", summary: RESUMO_DA_FALHA };
    return fim(resposta([VOU_CHAMAR_ALGUEM, ...(p.voltaDoTime ? [p.voltaDoTime] : [])]), limite);
  }

  // C06: a named day and time was booked by code before the model; it reads the result like any tool answer.
  let fraseDaReserva: string | null = null;
  if (p.preparo?.chamada) {
    const { nome, args } = p.preparo.chamada;
    const id = "codigo-1";
    const r = await rodar(nome, args);
    vistas.set(chaveDaChamada(nome, args), r.texto);
    extras.push({ role: "assistant", content: null, tool_calls: [{ id, type: "function", function: { name: nome, arguments: JSON.stringify(args) } }] });
    extras.push({ role: "tool", tool_call_id: id, content: r.texto });
    if (r.estado === "feita" || r.estado === "faria") fraseDaReserva = r.resposta ?? null;
  }
  if (p.preparo?.sistema && (!p.preparo.chamada || p.preparo.sempre || fraseDaReserva)) extras.push({ role: "system", content: p.preparo.sistema });
  if (p.avisos) extras.push({ role: "system", content: p.avisos });

  for (;;) {
    const gasto = agora() - inicio;
    if (chamadas >= LIMITE_DE_CHAMADAS) return noLimite("chamadas");
    if (gasto >= LIMITE_DE_TEMPO_MS) return noLimite("tempo");
    if (custo >= LIMITE_DE_CUSTO_USD) return noLimite("custo");

    const pedido: ParametrosDoModelo = {
      ...p.chamada,
      // The model's own timeout applies per call, never past what is left of the message's budget.
      timeoutMs: Math.min(p.chamada.timeoutMs ?? LIMITE_DE_TEMPO_MS, LIMITE_DE_TEMPO_MS - gasto),
      nucleo: { regras: p.regras },
      // The last call has to answer: another tool there would end the turn with nothing said to the person.
      ferramentas: { definicoes, ...(chamadas === LIMITE_DE_CHAMADAS - 1 ? { escolha: "none" as const } : {}) },
      extras: [...extras],
    };
    let r: AgentRun;
    chamadas++;
    try {
      r = await p.modelo(pedido);
    } catch (e) {
      // 15.1: one more try in the same message; after that the queue takes over (regras/falhas.ts).
      if (repetida || !valeRepetirNoTurno(e) || LIMITE_DE_TEMPO_MS - (agora() - inicio) < TEMPO_MINIMO_DA_REPETICAO_MS) throw e;
      repetida = true;
      continue;
    }
    modeloUsado = r.model;
    if (r.usage) {
      uso = {
        inputTokens: somar(uso?.inputTokens ?? null, r.usage.inputTokens),
        outputTokens: somar(uso?.outputTokens ?? null, r.usage.outputTokens),
        cachedInputTokens: somar(uso?.cachedInputTokens ?? null, r.usage.cachedInputTokens),
      };
      custo +=
        custoEstimadoUsd(
          { entrada: r.usage.inputTokens ?? 0, saida: r.usage.outputTokens ?? 0, cache: r.usage.cachedInputTokens ?? 0 },
          r.model
        ) ?? 0;
    }

    if (r.chamadas?.length) {
      extras.push({
        role: "assistant",
        content: null,
        tool_calls: r.chamadas.map((c) => ({ id: c.id, type: "function", function: { name: c.nome, arguments: c.argumentos } })),
      });
      let fixa: string | null = null;
      for (const c of r.chamadas) {
        const texto = await atender(c);
        extras.push({ role: "tool", tool_call_id: c.id, content: texto.texto });
        fixa ??= texto.resposta ?? null;
      }
      if (fixa) return fim(resposta([fixa]));
      continue;
    }

    let saida: AgentOutput = { ...r.output, ...ajustes, ...(p.recusou ? { parou_de_puxar: true } : {}) };
    // D28: whoever said they are not interested gets one short fixed line.
    if (saida.parou_de_puxar) saida = { ...saida, messages: [AGRADECE_O_RETORNO], action: "none", summary: "", midia: "" };
    else if (p.arrumar) saida = p.arrumar(saida, feitas, conferida);
    const motivo = conferida ? null : p.conferir(saida, fontes, feitas);
    if (motivo === null) {
      // C02: the team return sentence goes out by code, once, as the last part.
      // C06: the D19 sentence of a booking made by code always goes out, once, in the reply.
      if (fraseDaReserva && !saida.messages.some((m) => m.includes(fraseDaReserva!))) {
        saida = { ...saida, messages: [...saida.messages, fraseDaReserva] };
      }
      const volta = p.voltaDoTime;
      if (avisaVolta && volta && !p.semVolta?.(saida) && !saida.messages.some((m) => m.includes(volta))) {
        saida = { ...saida, messages: [...saida.messages, volta] };
      }
      return fim(saida);
    }
    conferida = true;
    passos.push({ tipo: "conferencia", dados: { recusada: true, motivo } });
    extras.push({ role: "system", content: `Sua resposta anterior não pode ser enviada (${motivo}). Responda de novo sem isso.` });
  }

  async function atender(c: ChamadaDoModelo): Promise<{ texto: string; resposta?: string }> {
    const lidos = lerArgumentos(c.nome, c.argumentos);
    if (!lidos.ok) {
      passos.push({ tipo: "ferramenta", dados: { nome: c.nome, estado: "recusada", erro: lidos.erro } });
      return { texto: JSON.stringify({ erro: lidos.erro, detalhe: lidos.detalhe }) };
    }
    if (!p.nomes.includes(lidos.nome)) return { texto: JSON.stringify({ erro: "ferramenta_indisponivel" }) };
    const chave = chaveDaChamada(lidos.nome, lidos.args);
    const anterior = vistas.get(chave);
    if (anterior !== undefined) return { texto: `Já chamada neste turno. Resultado: ${anterior}` };
    const r = await rodar(lidos.nome, lidos.args);
    vistas.set(chave, r.texto);
    return r;
  }
}
