// What the agent core injects into `processTurn` (docs/plano-core-agente-v6.md, 4 and 18): the only engine
// since 2026-12-23 (docs/adr/2026-12-23-one-engine-for-everyone.md).
import type { AgentOutput, AgentRun, runAgent } from "@/lib/agent";
import type { agendaDoTurno } from "@/lib/agenda-servidor";
import type { PedidoEmAberto } from "@/lib/fila-de-pedidos";
import type { AcoesDoTurno } from "@/lib/guardrail";
import type { Conhecimento } from "@/features/nucleo/regras/conhecimento";
import type { Passo } from "@/features/nucleo/server/pensar";
import type { MidiaDoCatalogo } from "@/lib/midias";
import type { createServiceClient } from "@/lib/supabase/service";

/** What the turn already read and hands to the core's model loop. */
export type ContextoDoModelo = {
  agenda: Awaited<ReturnType<typeof agendaDoTurno>>;
  /** The open requests as the model sees them numbered. */
  pedidos: PedidoEmAberto[];
  midias: MidiaDoCatalogo[];
  agoraMs: number;
  agenteId: string | null;
  /** The new reading of the knowledge base; null = today's search. */
  conhecimento?: Conhecimento | null;
};

export type RodadaNoTurno = AgentRun & {
  /** What the tools brought: it counts as a source for the guardrail. */
  fontes: string[];
  /** What was really done, for the claims the reply may make. */
  acoes: AcoesDoTurno;
  /** Every tool that ran, in order; `fechar` may add one. */
  passos: Passo[];
  /** After the final check: requests and accepted values are the core's to write. */
  fechar: (saida: AgentOutput, barrada: boolean) => Promise<{ agendou: boolean; pedidoNaFila: boolean; pedidoAtualizado?: boolean }>;
};

export type NucleoDoTurno = {
  /** `observa`: a client that records writes instead of doing them. */
  svc?: ReturnType<typeof createServiceClient>;
  /** `observa`: no WhatsApp notice leaves. */
  semAvisos?: boolean;
  modeloTimeoutMs?: number;
  buscaTimeoutMs?: number;
  /** Cleaning and masking of what the model reads (F11, F13): the batch and the history. */
  prepararTexto?: (texto: string) => string;
  /**
   * Phase 3 (TD6): the history window follows the summary watermark. Absent,
   * the turn reads today's last 24 rows exactly as before.
   */
  janelaDoHistorico?: { aposMensagemId: number | null; limite: number };
  /** Q4: replies in the last hour counted from the outbox, not from `chat_messages` rows. */
  respostasNaHora?: () => Promise<number>;
  /** The new reading of the knowledge base (`clients.nucleo_conhecimento_novo`), in place of today's search. */
  lerConhecimento?: (pergunta: string, agenteId: string | null) => Promise<Conhecimento>;
  /**
   * The tool loop. The turn itself writes no appointment and no request (the tools do).
   */
  modelo: (chamada: Parameters<typeof runAgent>[0], contexto: ContextoDoModelo) => Promise<RodadaNoTurno>;
};
