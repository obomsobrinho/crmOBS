// The consolidation job (spec 8.4; plan T3-11, TD1 to TD7, TD19, TD20). One model
// call per due conversation: new memories, pending opened and resolved, and a
// summary when the conversation is long. It never throws into the worker: every
// failure is recorded by nucleo_consolidar_falhou and the watermark stays put,
// so the job retries for free (TD1). The embedding price is not recorded: its
// source price could not be verified when this was written (docs/nucleo-progresso.md).
import type { Escopo, LeituraDaConsolidacao } from "./dados";
import { instrucaoDaMemoria } from "../regras/instrucao-da-memoria";
import {
  filtrarMemorias,
  saidaDaConsolidacaoSchema,
  type SaidaDaConsolidacao,
  type MemoriaAceita,
} from "../regras/memoria";
import { filtrarPendenciasContraPedidos } from "../regras/pendencias";
import {
  corteDoResumo,
  lotePulavel,
  montarEntradaDoJob,
  precisaResumir,
} from "../regras/resumo";
import { mascarar } from "../regras/mascarar";
import { respostaHumana } from "../../../lib/mensagem";

export type RespostaDoModeloDeMemoria = {
  cru: unknown;
  tokens: { entrada: number | null; cache: number | null; saida: number | null };
  modelo: string | null;
};

export type DependenciasDaConsolidacao = {
  ler: (e: Escopo) => Promise<LeituraDaConsolidacao>;
  gravar: (a: Parameters<import("./dados").Dados["consolidarGravar"]>[0]) => Promise<{ gravou: boolean }>;
  falhou: (a: Parameters<import("./dados").Dados["consolidarFalhou"]>[0]) => Promise<{ estado: string }>;
  pulou: (e: Escopo, modo: string, de: number, ate: number) => Promise<unknown>;
  /** One strict JSON call, no tools (TD4). Throws on timeout or provider failure. */
  modelo: (p: { instrucao: string; entrada: string }) => Promise<RespostaDoModeloDeMemoria>;
  /** Batched embeddings as vector strings; failure leaves null embeddings (TD10). */
  embeder: (textos: string[]) => Promise<(string | null)[]>;
  custoUsd: (modelo: string | null, tokens: RespostaDoModeloDeMemoria["tokens"]) => number | null;
  agora: () => number;
};

export type ResultadoDaConsolidacao = { estado: "feita" | "pulou" | "falhou" | "desistiu" | "teto" | "nada" };

function textosDoCliente(ler: LeituraDaConsolidacao): string[] {
  return ler.mensagens
    .filter((m) => m.user_message)
    .map((m) => m.user_message ?? "");
}

function entradaDoJob(ler: LeituraDaConsolidacao): string {
  const mensagens = ler.mensagens.map((m) => ({
    id: m.id,
    texto: m.user_message
      ? `o cliente: ${m.user_message}`
      : respostaHumana(m)
        ? `o time: ${m.bot_message ?? ""}`
        : `a IA: ${m.bot_message ?? ""}`,
  }));
  const atuais = ler.memorias
    .map((m) => `- id ${m.id} (${m.categoria}, ${m.quem_disse}): ${m.texto}`)
    .join("\n");
  const abertas = ler.pendencias
    .map((p) => `- id ${p.id}: quer ${p.quer}; já fez ${p.ja_fez}; falta ${p.falta}`)
    .join("\n");
  const pedidos = ler.pedidos_abertos
    .map((p) => `- pedido ${p.id}: ${p.summary ?? ""}`)
    .join("\n");
  const base = montarEntradaDoJob({ resumoAnterior: ler.resumo_anterior?.texto ?? null, mensagens });
  return [
    base,
    atuais ? `MEMÓRIAS ATUAIS:\n${atuais}` : "MEMÓRIAS ATUAIS: (nenhuma)",
    abertas ? `PENDÊNCIAS ABERTAS:\n${abertas}` : "PENDÊNCIAS ABERTAS: (nenhuma)",
    pedidos ? `PEDIDOS DE AJUDA ABERTOS (não crie pendência do mesmo assunto):\n${pedidos}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

export async function executarConsolidacao(
  deps: DependenciasDaConsolidacao,
  escopo: Escopo,
  modo: "observa" | "real",
): Promise<ResultadoDaConsolidacao> {
  const inicio = deps.agora();
  let ler: LeituraDaConsolidacao;
  try {
    ler = await deps.ler(escopo);
  } catch {
    return { estado: "falhou" };
  }
  const de = ler.consolidada_ate;
  const ate = ler.max_mensagem_id;
  if (ler.novas === 0 || ate <= de) return { estado: "nada" };

  // TD5: filler since the watermark advances it with no call.
  if (lotePulavel(textosDoCliente(ler))) {
    await deps.pulou(escopo, modo, de, ate).catch(() => undefined);
    return { estado: "pulou" };
  }

  const tentativas = (ler.tentativas ?? 0) + 1;
  const registrarFalha = async (erro: string, tokens?: RespostaDoModeloDeMemoria["tokens"], modelo?: string | null) => {
    const r = await deps
      .falhou({
        escopo,
        modo,
        de,
        ate,
        tentativas,
        erro,
        ms: deps.agora() - inicio,
        tokens: tokens ?? { entrada: null, cache: null, saida: null },
        custoUsd: deps.custoUsd(modelo ?? null, tokens ?? { entrada: null, cache: null, saida: null }),
      })
      .catch(() => ({ estado: "falhou" }));
    return { estado: r.estado === "desistiu" ? ("desistiu" as const) : ("falhou" as const) };
  };

  let resposta: RespostaDoModeloDeMemoria;
  try {
    resposta = await deps.modelo({
      instrucao: instrucaoDaMemoria(ler.guarda_saude),
      entrada: entradaDoJob(ler),
    });
  } catch (e) {
    return registrarFalha(e instanceof Error ? e.message : "falha no modelo de memória");
  }

  const validada = saidaDaConsolidacaoSchema.safeParse(resposta.cru);
  if (!validada.success) {
    return registrarFalha("resposta do modelo fora do formato", resposta.tokens, resposta.modelo);
  }
  const saida: SaidaDaConsolidacao = validada.data;

  const { aceitas, teto } = filtrarMemorias(
    saida.memorias.map((m) => ({ ...m, texto: mascarar(m.texto) })),
    {
      guardaSaude: ler.guarda_saude,
      existentes: ler.memorias.map((m) => m.texto),
      ativas: ler.ativas,
      agora: deps.agora(),
    },
  );
  const { aceitas: pendenciasAceitas } = filtrarPendenciasContraPedidos(
    saida.pendencias.map((p) => ({
      quer: mascarar(p.quer),
      ja_fez: mascarar(p.ja_fez),
      falta: mascarar(p.falta),
    })),
    ler.pedidos_abertos.map((p) => p.summary ?? ""),
  );

  let memoriasComVetor: MemoriaAceita[] = aceitas;
  if (aceitas.length > 0) {
    try {
      const vetores = await deps.embeder(aceitas.map((m) => m.texto));
      memoriasComVetor = aceitas.map((m, i) => ({ ...m, embedding: vetores[i] ?? null }) as MemoriaAceita & { embedding: string | null });
    } catch {
      memoriasComVetor = aceitas;
    }
  }

  // TD6: a summary only when more than 30 messages are newer than the last one,
  // covering all but the newest 10.
  let resumoTexto: string | null = null;
  let resumoAte: number | null = null;
  if (saida.resumo && precisaResumir(ler.desde_resumo)) {
    const ids = ler.mensagens.map((m) => m.id);
    // The job reads at most the newest 60 (TD7); the cut is over every message
    // id since the last summary, approximated by the newest window we hold:
    // ate = the id 10 before the newest held id, when the window is full.
    const corte = corteDoResumo(ids);
    if (corte.ateMensagemId !== null) {
      resumoTexto = mascarar(saida.resumo);
      resumoAte = corte.ateMensagemId;
    }
  }

  try {
    const gravado = await deps.gravar({
      escopo,
      modo,
      de,
      ate,
      memorias: memoriasComVetor.map((m) => ({
        texto: m.texto,
        categoria: m.categoria,
        quem_disse: m.quem_disse,
        vale_ate: m.vale_ate,
        substitui: m.substitui,
        embedding: (m as MemoriaAceita & { embedding?: string | null }).embedding ?? null,
      })),
      pendencias: pendenciasAceitas,
      resolver: saida.resolver_pendencias,
      resumoTexto,
      resumoAte,
      tokens: resposta.tokens,
      custoUsd: deps.custoUsd(resposta.modelo, resposta.tokens),
      ms: deps.agora() - inicio,
      teto,
    });
    if (!gravado.gravou) return { estado: "nada" };
  } catch (e) {
    return registrarFalha(e instanceof Error ? e.message : "falha ao gravar a memória");
  }
  return { estado: teto ? "teto" : "feita" };
}
