// The knowledge base as the core reads it (docs/plano-core-agente-v6.md, 13.2 and 13.3): whole when it is
// small, searched when it is big. Only for companies with `clients.nucleo_conhecimento_novo`.
import { juntarTrechos } from "../../../lib/trechos";

/** "Small" (docs/plano-nucleo-restante.md, R4): up to 6,000 tokens, estimated at 4 characters each. */
export const LIMITE_DA_BASE_PEQUENA = 6_000 * 4;
export const TRECHOS_DA_BUSCA = 5;

export type Conhecimento = {
  /** `inteiro`: everything this agent may use is here, so the search tool is not offered. */
  modo: "inteiro" | "busca";
  /** The texts, also the source of values of the reply check. */
  textos: string[];
  /** Search only, one per text: closeness by meaning, 0 when only the words matched. */
  similaridades: number[];
  /** What the model reads; null = nothing to say. */
  bloco: string | null;
};

export type BaseInteira = { caracteres: number; documentos: { titulo: string; trechos: string[] }[] | null };
export type TrechoAchado = { titulo: string; trecho: string; similaridade: number | null };

const COMO_USAR = "Use como fonte de verdade. Se a resposta não estiver aqui nem nas outras seções, diga que vai confirmar com o time.";
/** D8 (13.3). */
const DISCORDAM =
  "Se dois documentos disserem coisas diferentes sobre o mesmo ponto, não responda esse ponto nem escolha um deles: responda o resto e use chamar_pessoa, dizendo no resumo quais são os dois documentos e em que eles discordam.";

/** The chunk says which document it came from; the ones made before 2026-12-23 do not carry it. */
export const comOrigem = (t: Pick<TrechoAchado, "titulo" | "trecho">) => (t.trecho.startsWith("Documento: ") ? t.trecho : `Documento: ${t.titulo}\n${t.trecho}`);

/** The whole base, or null when it is big (`documentos` null) and has to be searched. */
export function baseInteira(base: BaseInteira): Conhecimento | null {
  if (base.documentos === null) return null;
  const textos = base.documentos.map((d) => `--- documento: ${d.titulo} ---\n${juntarTrechos(d.trechos)}`);
  return {
    modo: "inteiro",
    textos,
    similaridades: [],
    bloco: textos.length === 0 ? null : ["### BASE DE CONHECIMENTO", `Todos os documentos da empresa. ${COMO_USAR}`, DISCORDAM, ...textos].join("\n\n"),
  };
}

export function daBusca(achados: readonly TrechoAchado[]): Conhecimento {
  const bons = achados.filter((t) => t.trecho.trim() !== "");
  const textos = bons.map(comOrigem);
  return {
    modo: "busca",
    textos,
    similaridades: bons.map((t) => t.similaridade ?? 0),
    bloco:
      textos.length === 0
        ? null
        : ["### BASE DE CONHECIMENTO (trechos recuperados)", `Trechos dos documentos da empresa relevantes para esta mensagem. ${COMO_USAR}`, DISCORDAM, ...textos.map((t, i) => `--- trecho ${i + 1} ---\n${t}`)].join("\n\n"),
  };
}
