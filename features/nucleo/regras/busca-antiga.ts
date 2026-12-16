// Old conversation search rules (spec 8.5; plan T3-05, TD11). Pure: query
// cleaning, excerpt building and the fixed nothing-found text. Who said it goes
// through lib/mensagem.ts, never a new opinion about who replied.
import { ehNumeroDeAvisos } from "../../../lib/avisos";
import { diaMesHoraSP } from "../../../lib/fuso";
import { respostaHumana } from "../../../lib/mensagem";
import { mascarar } from "./mascarar";

export const MIN_CARACTERES_DA_BUSCA = 3;
export const MAX_TRECHOS_DA_BUSCA = 5;
export const MAX_CARACTERES_DO_TRECHO = 240;

/** Trim, minimum length, strip tsquery operators the model may paste. */
export function limparConsulta(texto: string): string | null {
  const limpo = texto
    .replace(/[*&|!<>():]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return limpo.length >= MIN_CARACTERES_DA_BUSCA ? limpo : null;
}

export type LinhaDaBusca = {
  id: number;
  phone: string;
  user_message: string | null;
  bot_message: string | null;
  message_type: string | null;
  created_at: string | null;
};

export function quemDisse(linha: Pick<LinhaDaBusca, "user_message" | "bot_message" | "message_type">): string {
  if (linha.user_message?.trim()) return "o cliente";
  if (respostaHumana({ bot_message: linha.bot_message, message_type: linha.message_type })) return "o time";
  return "a IA";
}

/**
 * Rows become excerpts (240 characters, date in Sao Paulo, who said it,
 * masked). A row of the notices number is never turned into an excerpt.
 */
export function montarTrechos(
  linhas: readonly LinhaDaBusca[],
  numeroDeAvisos: string | null,
): string[] {
  const trechos: string[] = [];
  for (const linha of linhas) {
    if (numeroDeAvisos && ehNumeroDeAvisos(linha.phone, numeroDeAvisos)) continue;
    const texto = (linha.user_message ?? linha.bot_message ?? "").trim();
    if (!texto) continue;
    const quando = linha.created_at ? diaMesHoraSP(linha.created_at) : "";
    trechos.push(mascarar(`[${quando}] ${quemDisse(linha)}: ${texto.slice(0, MAX_CARACTERES_DO_TRECHO)}`));
    if (trechos.length >= MAX_TRECHOS_DA_BUSCA) break;
  }
  return trechos;
}

export const TEXTO_SEM_RESULTADO_DA_BUSCA =
  "Nada foi encontrado nas conversas antigas com este contato sobre isso. Pergunte ao cliente, nunca invente.";

export function textoDoResultadoDaBusca(trechos: readonly string[]): string {
  if (trechos.length === 0) return TEXTO_SEM_RESULTADO_DA_BUSCA;
  return `Trechos de conversas antigas com este contato:\n${trechos.join("\n")}`;
}
