import { CAMPOS_CONHECIDOS, CAMPO_EMPRESA, textoParaLead } from "./regras";

// A SEQUÊNCIA DE UMA CAMPANHA (27/11/2026, entrega 3 de docs/plano-agentes-por-campanha.md,
// seções 4.3 e 6). Regras puras: as partes de uma variante (texto, áudio, imagem, vídeo,
// documento) na ordem, os campos da lista (`{destaque}`, `{pdf}`: as colunas da planilha
// daquele lead), o que deixa um lead fora da fila, o link do Google Drive que vira download
// direto e o texto gravado no envio (com uma marca por arquivo). Quem baixa e manda é o cron.

export const TIPOS_DE_PARTE = ["texto", "audio", "imagem", "video", "documento"] as const;
export type TipoDeParte = (typeof TIPOS_DE_PARTE)[number];

export const ehTipoDeParte = (v: unknown): v is TipoDeParte => typeof v === "string" && (TIPOS_DE_PARTE as readonly string[]).includes(v);

/** Uma parte que chegou do navegador (o rascunho): valida a forma, sem confiar em nada. */
export function linhaDaParteDe(v: unknown): LinhaDaParte | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const curto = (x: unknown, max: number) => (x === null || x === undefined ? null : typeof x === "string" && x.length <= max ? x : undefined);
  if (!ehTipoDeParte(o.tipo)) return null;
  const variante = o.variante;
  const ordem = o.ordem;
  if (typeof variante !== "number" || !Number.isInteger(variante) || variante < 0 || variante > 2) return null;
  if (typeof ordem !== "number" || !Number.isInteger(ordem) || ordem < 0 || ordem >= MAXIMO_DE_PARTES) return null;
  const texto = curto(o.texto, 4000);
  const link = curto(o.link, 2000);
  const arquivo_path = curto(o.arquivo_path, 200);
  const mime = curto(o.mime, 200);
  const nome_arquivo = curto(o.nome_arquivo, 200);
  if ([texto, link, arquivo_path, mime, nome_arquivo].some((x) => x === undefined)) return null;
  const origem = o.origem === "link" || o.origem === "arquivo" ? o.origem : null;
  return { tipo: o.tipo, variante, ordem, texto, origem, link, arquivo_path, mime, nome_arquivo } as LinhaDaParte;
}

/** O teto de um arquivo baixado ou enviado (o da Evolution para mídia). */
export const MAXIMO_DO_ARQUIVO = 16 * 1024 * 1024;

/** Uma parte como fica em `prospeccao_partes`. */
export interface ParteDaSequencia {
  tipo: TipoDeParte;
  texto?: string | null;
  origem?: "link" | "arquivo" | null;
  link?: string | null;
  arquivo_path?: string | null;
  mime?: string | null;
  nome_arquivo?: string | null;
}

/**
 * Partes por variante, no máximo. Limite TÉCNICO, não de negócio: a sequência inteira sai
 * dentro de um tick do cron (120 s) e o turno de quem responde no meio espera ela acabar
 * dentro dos 60 s da rota do cérebro. Com 3 a 8 s de "digitando" por parte, 6 partes cabem.
 */
export const MAXIMO_DE_PARTES = 6;

/** O "digitando..." antes de cada parte: 3 a 8 s, sorteado (plano, seção 6). */
export function atrasoDaParte(sorteio = Math.random()): number {
  return Math.round(3_000 + sorteio * 5_000);
}

/** Quanto uma sequência pode levar: o atraso máximo por parte e 15 s por arquivo (baixar e entregar). */
export function tempoMaximoDaSequencia(partes: ParteDaSequencia[]): number {
  return partes.reduce((t, p) => t + 8_000 + (p.tipo === "texto" ? 0 : 15_000), 0);
}

/** Uma linha de `prospeccao_partes`. */
export type LinhaDaParte = ParteDaSequencia & { variante: number; ordem: number };

/** Quantas variantes a campanha tem: as da sequência, ou as de texto da campanha antiga. */
export function quantasVariantes(linhas: LinhaDaParte[], textos: string[]): number {
  return linhas.length > 0 ? new Set(linhas.map((l) => l.variante)).size : textos.length;
}

/** As partes de UMA variante, na ordem; sem sequência, o texto antigo dela. */
export function partesDaVarianteN(linhas: LinhaDaParte[], variante: number, textos: string[]): ParteDaSequencia[] {
  const daVariante = linhas.filter((l) => l.variante === variante).sort((a, b) => a.ordem - b.ordem);
  return partesDaVariante(daVariante, textos[variante]);
}

/** Uma campanha sem partes manda o texto da variante como uma parte só (nada migra). */
export function partesDaVariante(partes: ParteDaSequencia[], textoDaVariante: string | null | undefined): ParteDaSequencia[] {
  if (partes.length > 0) return partes;
  return textoDaVariante && textoDaVariante.trim() ? [{ tipo: "texto", texto: textoDaVariante }] : [];
}

/** O cabeçalho da planilha como chave de campo (uma regra só, a da importação). */
export { chaveDoCabecalho } from "./planilha-de-leads";

const CAMPO = /\{(\w+)\}/g;
const camposDe = (s: string | null | undefined): string[] => (s ? [...s.matchAll(CAMPO)].map((m) => m[1]) : []);

/** Os campos da LISTA que a sequência usa (sem `{empresa}` e `{saudacao}`, que são do código). */
export function camposDaSequencia(partes: ParteDaSequencia[]): string[] {
  const usados = new Set<string>();
  for (const p of partes) {
    const onde = p.tipo === "texto" ? [p.texto] : [p.origem === "link" ? p.link : null, p.nome_arquivo];
    for (const s of onde) for (const c of camposDe(s)) if (!CAMPOS_CONHECIDOS.has(c)) usados.add(c);
  }
  return [...usados];
}

/** Os campos que a sequência usa e o lead não tem (vazios): com algum, o lead fica fora da fila. */
export function faltasDoLead(partes: ParteDaSequencia[], campos: Record<string, unknown>): string[] {
  return camposDaSequencia(partes).filter((c) => typeof campos[c] !== "string" || !(campos[c] as string).trim());
}

/** Problemas da sequência antes de iniciar (o editor e o servidor dizem a mesma frase). */
export function problemasDaSequencia(partes: ParteDaSequencia[], camposDaLista: string[] | null): string[] {
  if (partes.length === 0) return ["A sequência está vazia"];
  const p: string[] = [];
  const textos = partes.filter((x) => x.tipo === "texto");
  if (textos.some((x) => !x.texto?.trim())) p.push("Há uma mensagem de texto vazia");
  // A mesma regra da mensagem única: sem nada do lead parece disparo. Um campo da lista num
  // texto também personaliza (a frase do lead já vem pronta na planilha, D1a; a sequência
  // aprovada no canvas de 27/11/2026 traz {destaque} e nenhum {empresa} nos textos).
  const personaliza = (t: string | null | undefined) => !!t && (t.includes(CAMPO_EMPRESA) || camposDaSequencia([{ tipo: "texto", texto: t }]).length > 0);
  if (!textos.some((x) => personaliza(x.texto))) p.push("Use {empresa} ou um campo da lista em algum texto");
  for (const x of partes) {
    if (x.tipo === "texto") continue;
    if (x.origem === "link" && !x.link?.trim()) p.push("Há um arquivo sem link");
    if (x.origem === "arquivo" && !x.arquivo_path) p.push("Há um arquivo não enviado");
    if (x.origem === "arquivo" && camposDe(x.arquivo_path).length > 0) p.push("Arquivo enviado não aceita campos");
  }
  // null = campos da lista desconhecidos aqui (o servidor ao iniciar): o cron tira da fila quem não tem.
  const desconhecido = camposDaLista && camposDaSequencia(partes).find((c) => !camposDaLista.includes(c));
  if (desconhecido) p.push(`Campo desconhecido: {${desconhecido}}`);
  return [...new Set(p)];
}

/**
 * O link que o cron baixa: o de compartilhar do Google Drive (`/file/d/<id>/...` ou
 * `open?id=<id>`) vira o download direto; qualquer outro link segue igual. Só http(s).
 */
export function linkParaBaixar(link: string): string | null {
  let u: URL;
  try {
    u = new URL(link.trim());
  } catch {
    return null;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  if (u.hostname === "drive.google.com") {
    const id = u.pathname.match(/\/file\/d\/([\w-]+)/)?.[1] ?? u.searchParams.get("id");
    if (id) return `https://drive.google.com/uc?export=download&id=${id}`;
  }
  return u.toString();
}

/** Troca os campos da lista num link ou nome de arquivo (sem `{empresa}`/`{saudacao}`). */
function comCampos(s: string, campos: Record<string, string>): string {
  return s.replace(CAMPO, (todo, c: string) => (c in campos && !CAMPOS_CONHECIDOS.has(c) ? campos[c].trim() : todo));
}

/** Uma parte pronta para um lead: o texto final, ou o arquivo a baixar com o nome que aparece. */
export type ParteDoLead =
  | { tipo: "texto"; texto: string }
  | { tipo: Exclude<TipoDeParte, "texto">; link: string | null; arquivoPath: string | null; mime: string | null; nome: string | null };

/** As partes de uma variante prontas para um lead, no instante `em` do envio. */
export function partesParaLead(
  partes: ParteDaSequencia[],
  lead: { empresa: string; cidade?: string | null; campos: Record<string, string> },
  em: number
): ParteDoLead[] {
  return partes.map((p): ParteDoLead => {
    if (p.tipo === "texto") return { tipo: "texto", texto: textoParaLead(comCampos(p.texto ?? "", lead.campos), lead.empresa, { em, cidade: lead.cidade }) };
    return {
      tipo: p.tipo,
      link: p.origem === "link" && p.link ? linkParaBaixar(comCampos(p.link, lead.campos)) : null,
      arquivoPath: p.origem === "arquivo" ? (p.arquivo_path ?? null) : null,
      mime: p.mime ?? null,
      // O nome no WhatsApp troca os campos da lista E {empresa}/{saudacao}, como um texto
      // (teste do dono de 01/12/2026: "Prévia do site - {empresa}.pdf" saiu sem trocar).
      nome: p.nome_arquivo ? textoParaLead(comCampos(p.nome_arquivo, lead.campos), lead.empresa, { em, cidade: lead.cidade }).trim() || null : null,
    };
  });
}

const ROTULO_DO_TIPO: Record<Exclude<TipoDeParte, "texto">, string> = {
  audio: "áudio",
  imagem: "imagem",
  video: "vídeo",
  documento: "documento",
};

/**
 * O texto gravado no envio (`prospeccao_campanha_leads.texto`), para a seção ORIGEM e o
 * histórico: os textos na ordem e uma marca por arquivo (`[documento: Prévia.pdf]`).
 * Num envio que falhou no meio, só as partes que saíram.
 */
export function textoGravado(partes: ParteDoLead[]): string {
  return partes
    .map((p) => (p.tipo === "texto" ? p.texto : `[${ROTULO_DO_TIPO[p.tipo]}${p.nome ? `: ${p.nome}` : ""}]`))
    .join("\n\n");
}

/** O tipo do arquivo baixado confere com a parte? (o cron recusa o que não confere). */
export function mimeConfere(tipo: Exclude<TipoDeParte, "texto">, mime: string | null | undefined): boolean {
  const m = (mime ?? "").toLowerCase().split(";")[0].trim();
  if (!m) return false;
  if (tipo === "imagem") return m.startsWith("image/");
  if (tipo === "video") return m.startsWith("video/");
  if (tipo === "audio") return m.startsWith("audio/");
  return m !== "text/html";
}

/** Os campos de uma linha de `prospeccao_busca_leads` (jsonb): só os valores de texto. */
export function camposDaLinha(v: unknown): Record<string, string> {
  if (!v || typeof v !== "object" || Array.isArray(v)) return {};
  return Object.fromEntries(Object.entries(v as Record<string, unknown>).filter((e): e is [string, string] => typeof e[1] === "string"));
}

/** O primeiro texto de cada variante (o que a ORIGEM e a lista de campanhas mostram). */
export function primeirosTextos(linhas: LinhaDaParte[]): string[] {
  const variantes = [...new Set(linhas.map((l) => l.variante))].sort((a, b) => a - b);
  return variantes.map(
    (v) =>
      linhas
        .filter((l) => l.variante === v && l.tipo === "texto")
        .sort((a, b) => a.ordem - b.ordem)[0]?.texto ?? "",
  );
}
