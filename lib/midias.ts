// MÍDIAS DO AGENTE (04/11/2026, pedido do dono): a IA pode mandar um vídeo ou
// uma imagem que a empresa cadastrou em `agent_midias` (ex.: o vídeo de "como
// funciona" quando o lead pergunta como funciona).
//
// Módulo PURO (sem I/O): a regra existe uma vez, aqui, e o turno
// (`processTurn`, lib/agent-turn.ts) só lê o banco e assina a URL.
//
// - O modelo escolhe pela DESCRIÇÃO e por QUANDO ENVIAR, escritas por quem
//   cadastrou. Ele nunca vê o arquivo, então nunca descreve o que não está escrito.
// - O campo `midia` da saída só aceita as chaves cadastradas (enum do esquema,
//   `chavesParaOModelo`); qualquer outra coisa vira "" (`escolherMidia`).
// - UMA vez por conversa, por código (`escolherMidia` com as já enviadas), não só
//   pelo prompt. Exceção (dono, 20/12/2026): a pessoa pediu de novo (`pedeDeNovo`).
// - Quem envia é o n8n, depois das mensagens de texto; a linha gravada é
//   `message_type = 'midia_ia'` (`MIDIA_DA_IA`, lib/mensagem.ts), sem
//   `bot_message`, então NÃO conta como resposta da IA nas métricas.

import type { QuemPodeUsar } from "./acesso-do-agente";
import { normalizar } from "./clientes";

/**
 * Os tipos de `agent_midias.tipo` (o mesmo check do banco). `document` (01/12/2026, entrega 4):
 * um PDF da empresa (planos e preços) quando pedirem; o n8n manda pelo ramo "Envia documento
 * da IA" (no ar desde 01/12/2026). Cadastro pela tela: `MidiasDoAgente` (fim deste arquivo).
 */
export const TIPOS_DE_MIDIA = ["video", "image", "document"] as const;
export type TipoDeMidia = (typeof TIPOS_DE_MIDIA)[number];
const MIME_PADRAO: Record<TipoDeMidia, string> = { video: "video/mp4", image: "image/jpeg", document: "application/pdf" };

/** Uma mídia cadastrada, como o turno a lê de `agent_midias`. */
export interface MidiaDoCatalogo {
  chave: string;
  tipo: TipoDeMidia;
  path: string;
  mime: string;
  nomeArquivo: string;
  descricao: string;
  quandoEnviar: string;
  legenda: string;
}

/** O que sai do turno para o n8n enviar (a URL é assinada pelo turno, 1 hora). */
export interface MidiaDoTurno {
  chave: string;
  tipo: TipoDeMidia;
  path: string;
  mime: string;
  nomeArquivo: string;
  legenda: string;
  url: string;
}

/** Pasta das mídias do agente dentro do bucket `whatsapp-media`. */
export const PASTA_DAS_MIDIAS = "biblioteca";

/** Teto de mídias no prompt (o bloco precisa ficar curto). */
export const MAX_MIDIAS_NO_PROMPT = 5;

const CHAVE = /^[a-z0-9_]{1,40}$/;

/** O caminho é da própria empresa, na pasta das mídias do agente. */
export function caminhoDaMidiaValido(clientId: string, path: string): boolean {
  return !!clientId && path.startsWith(`${clientId}/${PASTA_DAS_MIDIAS}/`) && !path.includes("..");
}

/**
 * As linhas de `agent_midias` (ativas) viram o catálogo do turno. Linha torta
 * (chave fora do formato, tipo desconhecido, caminho de outra empresa, sem
 * descrição) fica de fora em silêncio: nunca derruba o atendimento.
 */
export function catalogoDasLinhas(
  clientId: string,
  linhas: {
    chave: string | null;
    tipo: string | null;
    path: string | null;
    mime: string | null;
    nome_arquivo: string | null;
    descricao: string | null;
    quando_enviar: string | null;
    legenda: string | null;
  }[]
): MidiaDoCatalogo[] {
  const vistas = new Set<string>();
  const out: MidiaDoCatalogo[] = [];
  for (const l of linhas) {
    const chave = (l.chave ?? "").trim();
    const tipo = (TIPOS_DE_MIDIA as readonly string[]).includes(l.tipo ?? "") ? (l.tipo as TipoDeMidia) : null;
    const path = (l.path ?? "").trim();
    const descricao = (l.descricao ?? "").trim();
    const quandoEnviar = (l.quando_enviar ?? "").trim();
    if (!CHAVE.test(chave) || !tipo || !descricao || !quandoEnviar || vistas.has(chave)) continue;
    if (!caminhoDaMidiaValido(clientId, path)) continue;
    vistas.add(chave);
    out.push({
      chave,
      tipo,
      path,
      mime: (l.mime ?? "").trim() || MIME_PADRAO[tipo],
      nomeArquivo: (l.nome_arquivo ?? "").trim(),
      descricao,
      quandoEnviar,
      legenda: (l.legenda ?? "").trim(),
    });
    if (out.length >= MAX_MIDIAS_NO_PROMPT) break;
  }
  return out;
}

/** Como a pessoa chama cada tipo de mídia (sem acento, em caixa baixa). */
const NOME_DO_TIPO: Record<TipoDeMidia, RegExp> = {
  video: /\bvideos?\b/,
  image: /\b(fotos?|imagem|imagens)\b/,
  document: /\b(pdf|documentos?|arquivos?)\b/,
};
const PEDIDO_DE_REENVIO =
  /\b(de novo|novamente|outra vez|reenvi\w*|cade|nao (me )?(chegou|chega|recebi|veio|abriu|abre|carregou|mandou|enviou))\b/;

/**
 * A mensagem pode ser um pedido para receber de novo uma mídia já enviada ("cadê o vídeo?",
 * "não chegou")? (dono, 20/12/2026: sem isto a IA dizia "te mandei de novo" e nada saía.)
 * É só o portão de código: quem lê se a pessoa pediu mesmo é o modelo (`blocoDeMidias`).
 */
export function pedeDeNovo(mensagem: string, tipo: TipoDeMidia): boolean {
  const t = normalizar(mensagem);
  return NOME_DO_TIPO[tipo].test(t) || PEDIDO_DE_REENVIO.test(t);
}

/** As já enviadas nesta conversa, pelo caminho gravado (produção) ou pela chave (teste). */
function jaFoi(m: MidiaDoCatalogo, enviadas: Iterable<string>): boolean {
  const ja = new Set(enviadas);
  return ja.has(m.path) || ja.has(m.chave);
}

/** As mídias que podem ir neste turno: as já enviadas só voltam quando a `mensagem` pede de novo. */
export function midiasDisponiveis(catalogo: MidiaDoCatalogo[], enviadas: Iterable<string>, mensagem = ""): MidiaDoCatalogo[] {
  const ja = [...enviadas];
  return catalogo.filter((m) => !jaFoi(m, ja) || pedeDeNovo(mensagem, m.tipo));
}

/** O enum do campo `midia` no esquema do turno: as chaves disponíveis e "". */
export function chavesParaOModelo(disponiveis: MidiaDoCatalogo[]): string[] {
  return [...disponiveis.map((m) => m.chave), ""];
}

/**
 * O campo `midia` do esquema da saída (lib/agent.ts), ou null quando não há
 * chave: aí o esquema fica exatamente o de sempre, sem campo novo.
 */
export function campoMidiaDoEsquema(chaves: string[]): { type: "string"; enum: string[]; description: string } | null {
  const validas = [...new Set(chaves.filter((c) => CHAVE.test(c)))];
  if (validas.length === 0) return null;
  return {
    type: "string",
    enum: [...validas, ""],
    description: 'Chave de uma mídia de MÍDIAS PARA ENVIAR para mandar depois das mensagens, ou "" (o normal).',
  };
}

/** O `midia` que o modelo devolveu, limpo; o catálogo é conferido depois (`escolherMidia`). */
export function midiaDaSaida(v: unknown): string {
  const t = typeof v === "string" ? v.trim() : "";
  return CHAVE.test(t) ? t : "";
}

const ROTULO = { video: "Vídeo", image: "Imagem", document: "Documento" } as const;

/**
 * `### MÍDIAS PARA ENVIAR` do turno, ou null quando não há nada disponível. Vai
 * no fim do prompt (depois da ORIGEM), fora do prefixo do cache: a lista muda
 * quando uma mídia já foi enviada. Fica fora da persona: vale para qualquer
 * empresa que cadastrar mídia.
 */
export function blocoDeMidias(disponiveis: MidiaDoCatalogo[], enviadas: Iterable<string> = []): string | null {
  if (disponiveis.length === 0) return null;
  const ja = [...enviadas];
  const repetidas = disponiveis.filter((m) => jaFoi(m, ja)).map((m) => m.chave);
  return [
    "### MÍDIAS PARA ENVIAR",
    "A empresa cadastrou estas mídias. Você não vê o arquivo: o que cada uma mostra é só o que está escrito abaixo.",
    ...disponiveis.map((m) => `- ${m.chave} (${ROTULO[m.tipo].toLowerCase()}): ${m.descricao} Quando enviar: ${m.quandoEnviar}`),
    'Para enviar, ponha a chave no campo midia; ela vai logo depois das suas mensagens. Só quando a situação de "Quando enviar" aconteceu nesta mensagem; na dúvida, midia vazio. No máximo uma por resposta, e cada uma só uma vez na conversa (as já enviadas aparecem no histórico e saem desta lista).',
    'Quando enviar, diga numa frase curta o que a pessoa vai ver, com base na descrição (ex.: "Te mando um vídeo curto mostrando como funciona."). Nunca diga que mandou uma mídia sem preencher midia, e nunca prometa uma que não está nesta lista.',
    ...(repetidas.length > 0
      ? [
          `Exceção à regra de uma vez só, neste turno: ${repetidas.join(", ")} já foi nesta conversa. Se nesta mensagem a pessoa está pedindo para receber de novo ou diz que não chegou, ponha a chave no campo midia e ela vai de novo, com uma frase curta. Se ela só comentou, midia vazio.`,
        ]
      : []),
  ].join("\n");
}

/**
 * A mídia que o turno manda, ou null. O código decide, não o prompt: chave fora
 * do catálogo, já enviada, guardrail barrando ou turno de retomada (a resposta
 * sai pelo "CRM Envio IA", que não manda mídia) = nada.
 */
export function escolherMidia(a: {
  escolhida: string;
  catalogo: MidiaDoCatalogo[];
  enviadas: Iterable<string>;
  /** A mensagem deste turno: só ela libera o reenvio de uma já enviada. */
  mensagem?: string;
  guardrailBarrou: boolean;
  retomada: boolean;
}): MidiaDoCatalogo | null {
  const chave = a.escolhida.trim();
  if (!chave || a.guardrailBarrou || a.retomada) return null;
  return midiasDisponiveis(a.catalogo, a.enviadas, a.mensagem).find((m) => m.chave === chave) ?? null;
}

/**
 * A linha do histórico para uma mídia que a empresa já mandou: a IA lê o
 * histórico só em texto e, sem isto, não saberia que o vídeo foi.
 */
export function marcaDeMidiaEnviada(m: Pick<MidiaDoCatalogo, "tipo" | "chave" | "descricao"> | null): string {
  if (!m) return "[Mídia enviada pela empresa]";
  const enviada = { video: "Vídeo enviado", image: "Imagem enviada", document: "Documento enviado" }[m.tipo];
  return `[${enviada} pela empresa: ${m.chave}. ${m.descricao}]`;
}

// ---------------------------------------------------------------------------
// CADASTRO PELA TELA (01/12/2026): antes as linhas de `agent_midias` só entravam pelo banco.
// O arquivo sobe por URL assinada no bucket `whatsapp-media` (nunca pelo corpo da rota), na
// pasta `{client_id}/biblioteca/`; a rota grava a linha depois, conferida por `problemaDaMidia`.
// ---------------------------------------------------------------------------

/** Teto de mídias por empresa: o turno lê no máximo estas linhas (`lerMidias`). */
export const MAX_MIDIAS_DA_EMPRESA = 20;

/** Teto do arquivo: o de mídia do WhatsApp (o mesmo do envio manual e da campanha). */
export const MAX_BYTES_DA_MIDIA = 16 * 1024 * 1024;
export const ROTULO_MAX_DA_MIDIA = "16 MB";

/**
 * Os formatos aceitos por tipo, com a extensão do arquivo no bucket. Vídeo e imagem nos
 * formatos que o WhatsApp mostra direto; documento só PDF por enquanto (o caso do dono:
 * planos e valores). Outro formato entra aqui, num lugar só.
 */
export const FORMATOS_DA_MIDIA: Record<TipoDeMidia, Record<string, string>> = {
  video: { "video/mp4": "mp4" },
  image: { "image/jpeg": "jpg", "image/png": "png" },
  document: { "application/pdf": "pdf" },
};

/** O `accept` do campo de arquivo de cada tipo. */
export function acceptDoTipo(tipo: TipoDeMidia): string {
  return Object.entries(FORMATOS_DA_MIDIA[tipo])
    .map(([mime, ext]) => `${mime},.${ext}`)
    .join(",");
}

/** Limites de texto (o bloco do prompt precisa ficar curto). */
export const LIMITES_DA_MIDIA = { descricao: 300, quandoEnviar: 200, legenda: 300, nomeArquivo: 80 } as const;

/** Uma chave a partir do nome do arquivo ("Planos e Valores.pdf" -> "planos_e_valores"). */
export function chaveSugerida(nome: string): string {
  return nome
    .replace(/\.[a-z0-9]{1,8}$/i, "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40);
}

/** O arquivo escolhido cabe no tipo? null = sim; senão, a frase para a tela. */
/** Os formatos aceitos de um tipo, para a tela ("JPG ou PNG"). */
export function formatosAceitos(tipo: TipoDeMidia): string {
  return Object.values(FORMATOS_DA_MIDIA[tipo]).map((e) => e.toUpperCase()).join(" ou ");
}

export function problemaDoArquivo(tipo: TipoDeMidia, mime: string, bytes: number): string | null {
  if (!FORMATOS_DA_MIDIA[tipo][mime]) {
    return `Esse arquivo não serve para ${ROTULO[tipo].toLowerCase()}: use ${formatosAceitos(tipo)}.`;
  }
  if (!(bytes > 0)) return "O arquivo está vazio.";
  if (bytes > MAX_BYTES_DA_MIDIA) return `O arquivo passa de ${ROTULO_MAX_DA_MIDIA}.`;
  return null;
}

/** Os campos escritos de uma mídia, como a tela manda. */
export interface CamposDaMidia {
  chave: string;
  descricao: string;
  quandoEnviar: string;
  legenda: string;
  nomeArquivo: string;
}

/**
 * Os campos conferidos (aparados), ou o primeiro problema, na ordem da tela. Mesma regra
 * de `catalogoDasLinhas`: sem chave válida, descrição ou "quando enviar" a mídia nunca
 * entraria no turno, então a tela não deixa gravar.
 */
export function problemaDaMidia(c: CamposDaMidia): { ok: true; campos: CamposDaMidia } | { ok: false; campo: keyof CamposDaMidia; erro: string } {
  const campos = {
    chave: c.chave.trim(),
    descricao: c.descricao.trim(),
    quandoEnviar: c.quandoEnviar.trim(),
    legenda: c.legenda.trim(),
    nomeArquivo: c.nomeArquivo.trim(),
  };
  if (!CHAVE.test(campos.chave)) return { ok: false, campo: "chave", erro: "A chave usa só letras minúsculas, números e _, até 40." };
  if (!campos.descricao) return { ok: false, campo: "descricao", erro: "Escreva o que a mídia mostra." };
  if (campos.descricao.length > LIMITES_DA_MIDIA.descricao) return { ok: false, campo: "descricao", erro: `A descrição passa de ${LIMITES_DA_MIDIA.descricao} letras.` };
  if (!campos.quandoEnviar) return { ok: false, campo: "quandoEnviar", erro: "Escreva quando o agente deve enviar." };
  if (campos.quandoEnviar.length > LIMITES_DA_MIDIA.quandoEnviar) return { ok: false, campo: "quandoEnviar", erro: `"Quando enviar" passa de ${LIMITES_DA_MIDIA.quandoEnviar} letras.` };
  if (campos.legenda.length > LIMITES_DA_MIDIA.legenda) return { ok: false, campo: "legenda", erro: `A legenda passa de ${LIMITES_DA_MIDIA.legenda} letras.` };
  if (campos.nomeArquivo.length > LIMITES_DA_MIDIA.nomeArquivo) return { ok: false, campo: "nomeArquivo", erro: `O nome no WhatsApp passa de ${LIMITES_DA_MIDIA.nomeArquivo} letras.` };
  return { ok: true, campos };
}

/** O caminho do arquivo novo no bucket: `{client_id}/biblioteca/{uuid}.{ext}`. */
export function caminhoDaMidiaNova(clientId: string, uuid: string, tipo: TipoDeMidia, mime: string): string | null {
  const ext = FORMATOS_DA_MIDIA[tipo][mime];
  return ext ? `${clientId}/${PASTA_DAS_MIDIAS}/${uuid}.${ext}` : null;
}

/** O rótulo do tipo na tela. */
export function rotuloDoTipo(tipo: TipoDeMidia): string {
  return ROTULO[tipo];
}

/** Uma mídia como a tela do `/agente` mostra e edita. */
export interface MidiaDaTela {
  id: number;
  chave: string;
  tipo: TipoDeMidia;
  nomeArquivo: string;
  descricao: string;
  quandoEnviar: string;
  legenda: string;
  ativo: boolean;
  acesso: QuemPodeUsar;
}
