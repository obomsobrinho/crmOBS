import { FUSO } from "../lib/fuso";

// A REGRA DO REINDEX DEPOIS DAS SUÍTES QUE GRAVAM EM PRODUÇÃO (dono, 02/12/2026; P17 de
// docs/plano-pacote-final-atenda.md): índice acima de 5 vezes o tamanho da tabela em
// `chat_messages` ou `conversations` reindexa as DUAS, nunca no horário de atendimento.
// Pura (tamanhos e relógio entram, a decisão sai), lida por `e2e/reindex.teardown.ts`.
// (why: docs/adr/2026-11-16-production-database-is-not-a-test-bench.md)

export const TABELAS_DO_REINDEX = ["chat_messages", "conversations"] as const;
export const LIMITE_DO_INCHACO = 5;
/** O horário de atendimento (São Paulo): das 8h às 18h o reindex só é medido. */
export const ATENDIMENTO = { inicioHora: 8, fimHora: 18 } as const;

export interface TamanhoDaTabela {
  nome: string;
  tabela: number;
  indices: number;
}

export interface DecisaoDoReindex {
  razoes: Record<string, number | null>;
  acima: string[];
  emAtendimento: boolean;
  reindexar: boolean;
}

/** A hora cheia em São Paulo (0 a 23). */
export function horaSP(agora: number): number {
  const h = new Intl.DateTimeFormat("en-US", { timeZone: FUSO, hour: "numeric", hourCycle: "h23" }).format(agora);
  return Number(h) % 24;
}

export function decidirReindex(tamanhos: TamanhoDaTabela[], agora: number): DecisaoDoReindex {
  const razoes: Record<string, number | null> = {};
  for (const t of tamanhos) razoes[t.nome] = t.tabela > 0 ? Math.round((t.indices / t.tabela) * 100) / 100 : null;
  const acima = tamanhos.filter((t) => (razoes[t.nome] ?? 0) > LIMITE_DO_INCHACO).map((t) => t.nome);
  const hora = horaSP(agora);
  const emAtendimento = hora >= ATENDIMENTO.inicioHora && hora < ATENDIMENTO.fimHora;
  return { razoes, acima, emAtendimento, reindexar: acima.length > 0 && !emAtendimento };
}
