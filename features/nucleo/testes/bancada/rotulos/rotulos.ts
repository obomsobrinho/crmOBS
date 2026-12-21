// The owner's label sheet of the bench (T3B-21, docs/nucleo-plano-fase-3b.md). PURE: no I/O.
// `planilha.ts` reads production (read only) and writes/reads the .xlsx; this module holds the row shape,
// the sheet columns and the conversion of a filled sheet into the labels file of T3B-17 (JSON lines).
// Real rows only ever live in `features/nucleo/testes/bancada/dados-reais/` (gitignored, B7).

/** Who wrote a line of the conversation. `time` = a person of the company (manual message). */
export type Autor = "cliente" | "ia" | "time";
export type Linha = { de: Autor; texto: string };

/** One `observa` execution of OBS as the owner will read it. */
export type RodadaReal = {
  /** `nucleo_execucoes.id`. */
  id: string;
  /** ISO time the execution started. */
  inicio: string;
  /** The conversation before the round (oldest first). */
  antes: Linha[];
  /** What the customer wrote in the round. */
  cliente: string[];
  /** The core's reply (observa: never sent). Empty = the core stayed quiet. */
  nucleo: string[];
  /** The core's check refused the reply. */
  barrada: boolean;
  /** What today's engine sent to the same messages. */
  atual: string[];
};

export type Motor = "nucleo" | "atual";

/** Which tab of the sheet a label came from (campaign tab: the AI acts as seller). */
export type Aba = "atendimento" | "campanha";

/** Who decided a label: the owner in words, a rule of his (prompt or decision), or Claude's reading he later confirmed. */
export type Origem = "dono" | "regra" | "leitura";

/** The "de onde veio" cell. Empty = not said; anything else = null (an error, never a guess). */
export function lerOrigem(valor: string): Origem | "" | null {
  const v = valor.trim().toLowerCase();
  if (v === "") return "";
  if (v === "você respondeu") return "dono";
  if (v.startsWith("regra sua")) return "regra";
  if (v === "leitura minha") return "leitura";
  return null;
}

/** One line of the labels file (T3B-17). `motor` says which engine wrote `resposta`. */
export type Rotulo = {
  id: string;
  aba: Aba;
  motor: Motor;
  conversa: Linha[];
  resposta: string;
  rotulo: "certo" | "errado";
  respostaCerta?: string;
  origem?: Origem;
};

/** Sheet columns, in order. The owner fills only the four `rotulo`/`certa` columns. */
export const COLUNAS = [
  { chave: "id", titulo: "id", largura: 12 },
  { chave: "quando", titulo: "quando", largura: 16 },
  { chave: "antes", titulo: "conversa antes", largura: 50 },
  { chave: "cliente", titulo: "o que o cliente escreveu", largura: 40 },
  { chave: "nucleo", titulo: "resposta do núcleo", largura: 50 },
  { chave: "rotuloNucleo", titulo: "núcleo: certo ou errado", largura: 14 },
  { chave: "certaNucleo", titulo: "núcleo: a resposta certa", largura: 40 },
  { chave: "atual", titulo: "resposta do motor atual", largura: 50 },
  { chave: "rotuloAtual", titulo: "motor atual: certo ou errado", largura: 14 },
  { chave: "certaAtual", titulo: "motor atual: a resposta certa", largura: 40 },
] as const;

export type Chave = (typeof COLUNAS)[number]["chave"];
/** `origem` is the optional "de onde veio" column, added by hand after the sheet was made. */
export type LinhaDaPlanilha = Record<Chave, string> & { origem?: string };

const ROTULO_DO_AUTOR: Record<Autor, string> = { cliente: "Cliente", ia: "IA", time: "Time" };

/** The sheet row of one round (label columns empty). `quando` is formatted by the caller (São Paulo). */
export function linhaDaPlanilha(r: RodadaReal, quando: string): LinhaDaPlanilha {
  return {
    id: r.id,
    quando,
    antes: r.antes.map((l) => `${ROTULO_DO_AUTOR[l.de]}: ${l.texto}`).join("\n"),
    cliente: r.cliente.join("\n"),
    nucleo: r.nucleo.length ? `${r.barrada ? "[a conferência barrou] " : ""}${r.nucleo.join("\n")}` : "(ficou quieto)",
    rotuloNucleo: "",
    certaNucleo: "",
    atual: r.atual.length ? r.atual.join("\n") : "(sem resposta registrada)",
    rotuloAtual: "",
    certaAtual: "",
  };
}

function lerRotulo(valor: string): "certo" | "errado" | "" | null {
  const v = valor.trim().toLowerCase();
  if (v === "") return "";
  if (v === "certo" || v === "errado") return v;
  return null;
}

/**
 * The filled sheet plus the rounds it was made from (same ids) become the labels file.
 * Empty label = not labeled (skipped). Any other value than "certo"/"errado", a label on a missing reply,
 * or a row id that is not among the rounds is an error: nothing is converted (never a guess).
 */
export function rotulosDaPlanilha(linhas: LinhaDaPlanilha[], rodadas: RodadaReal[]): { ok: true; rotulos: Rotulo[] } | { ok: false; erros: string[] } {
  const porId = new Map(rodadas.map((r) => [r.id, r]));
  const erros: string[] = [];
  const rotulos: Rotulo[] = [];
  linhas.forEach((l, i) => {
    const n = i + 2; // row 1 is the header
    const r = porId.get(l.id.trim());
    if (!r) {
      erros.push(`linha ${n}: id ${l.id} não está nas rodadas da planilha`);
      return;
    }
    const origem = lerOrigem(l.origem ?? "");
    if (origem === null) {
      erros.push(`linha ${n}: "${l.origem}" não é uma origem conhecida`);
      return;
    }
    const conversa: Linha[] = [...r.antes, ...r.cliente.map((texto) => ({ de: "cliente" as const, texto }))];
    for (const [motor, chaveRotulo, chaveCerta, resposta] of [
      ["nucleo", "rotuloNucleo", "certaNucleo", r.nucleo],
      ["atual", "rotuloAtual", "certaAtual", r.atual],
    ] as const) {
      const rotulo = lerRotulo(l[chaveRotulo]);
      if (rotulo === null) {
        erros.push(`linha ${n}: "${l[chaveRotulo]}" não é certo nem errado`);
        continue;
      }
      if (rotulo === "") continue;
      if (resposta.length === 0) {
        erros.push(`linha ${n}: rótulo do ${motor === "nucleo" ? "núcleo" : "motor atual"} numa resposta que não existe`);
        continue;
      }
      const certa = l[chaveCerta].trim();
      rotulos.push({
        id: `${r.id}:${motor}`,
        aba: "atendimento",
        motor,
        conversa,
        resposta: resposta.join("\n"),
        rotulo,
        ...(certa ? { respostaCerta: certa } : {}),
        ...(origem ? { origem } : {}),
      });
    }
  });
  return erros.length ? { ok: false, erros } : { ok: true, rotulos };
}

// ---------------------------------------------------------------------------------------------
// Campaign tab (owner, 2026-12-17): conversations the owner's prospecting started, answered by today's engine
// with the AI as SELLER. One row per AI reply to something the lead wrote. Never mixed with the attendant tab.

/** One AI reply of a campaign conversation, as the owner reads it. */
export type RodadaDeCampanha = {
  /** `c:<campaign 8>:<lead 8>:<chat_messages id>`: no phone, no name. */
  id: string;
  inicio: string;
  /** The conversation before the reply, opener included as context (never a row to label). */
  antes: Linha[];
  /** What the lead wrote since the last reply. */
  cliente: string[];
  resposta: string;
};

/** A `chat_messages` row, only what the grouping needs. */
export type MensagemDaConversa = {
  id: number;
  user_message: string | null;
  bot_message: string | null;
  message_type: string | null;
  created_at: string;
};

const TIPOS_DO_TIME = new Set(["manual", "imported"]);
const TIPOS_FORA = new Set(["lembrete"]);

/**
 * Turns the messages a lead exchanged after the campaign send into the rows of the campaign tab.
 * Reply = `respostaDaIa` (lib/mensagem.ts): non empty `bot_message`, not manual, imported or reminder.
 * A reply with nothing new from the lead before it (a retomada) is context, not a row. A blank but not null
 * `bot_message` is counted in `vazias` (stored empty) and never becomes a row.
 */
export function rodadasDeCampanha(
  prefixo: string,
  abertura: string | null,
  mensagens: MensagemDaConversa[],
): { rodadas: RodadaDeCampanha[]; vazias: number } {
  const rodadas: RodadaDeCampanha[] = [];
  const historico: Linha[] = abertura?.trim() ? [{ de: "ia", texto: abertura.trim() }] : [];
  let pendentes: string[] = [];
  let vazias = 0;
  for (const m of mensagens) {
    const cliente = m.user_message?.trim() ?? "";
    if (cliente) pendentes.push(cliente);
    if (m.bot_message === null || TIPOS_FORA.has(m.message_type ?? "")) continue;
    const texto = m.bot_message.trim();
    if (!texto) {
      vazias++;
      continue;
    }
    if (TIPOS_DO_TIME.has(m.message_type ?? "")) {
      for (const p of pendentes) historico.push({ de: "cliente", texto: p });
      pendentes = [];
      historico.push({ de: "time", texto });
      continue;
    }
    if (pendentes.length) {
      rodadas.push({ id: `${prefixo}:${m.id}`, inicio: m.created_at, antes: [...historico], cliente: pendentes, resposta: texto });
    }
    for (const p of pendentes) historico.push({ de: "cliente", texto: p });
    pendentes = [];
    historico.push({ de: "ia", texto });
  }
  return { rodadas, vazias };
}

/** Columns of the campaign tab. The owner fills only the last two. */
export const COLUNAS_DA_CAMPANHA = [
  { chave: "id", titulo: "id", largura: 22 },
  { chave: "quando", titulo: "quando", largura: 16 },
  { chave: "antes", titulo: "conversa antes (a primeira linha da IA é a abertura da campanha)", largura: 50 },
  { chave: "cliente", titulo: "o que o lead escreveu", largura: 40 },
  { chave: "resposta", titulo: "resposta da IA (vendedora)", largura: 50 },
  { chave: "rotulo", titulo: "certo ou errado", largura: 14 },
  { chave: "certa", titulo: "a resposta certa", largura: 40 },
] as const;

export type LinhaDaAbaDeCampanha = Record<(typeof COLUNAS_DA_CAMPANHA)[number]["chave"], string> & { origem?: string };

export function linhaDaAbaDeCampanha(r: RodadaDeCampanha, quando: string): LinhaDaAbaDeCampanha {
  return {
    id: r.id,
    quando,
    antes: r.antes.map((l) => `${ROTULO_DO_AUTOR[l.de]}: ${l.texto}`).join("\n"),
    cliente: r.cliente.join("\n"),
    resposta: r.resposta,
    rotulo: "",
    certa: "",
  };
}

/** Same rules as `rotulosDaPlanilha` (empty = skipped, anything else than certo/errado = error), one label per row. */
export function rotulosDaAbaDeCampanha(
  linhas: LinhaDaAbaDeCampanha[],
  rodadas: RodadaDeCampanha[],
): { ok: true; rotulos: Rotulo[] } | { ok: false; erros: string[] } {
  const porId = new Map(rodadas.map((r) => [r.id, r]));
  const erros: string[] = [];
  const rotulos: Rotulo[] = [];
  linhas.forEach((l, i) => {
    const n = i + 2;
    const r = porId.get(l.id.trim());
    if (!r) {
      erros.push(`aba campanha, linha ${n}: id ${l.id} não está nas rodadas da campanha`);
      return;
    }
    const rotulo = lerRotulo(l.rotulo);
    if (rotulo === null) {
      erros.push(`aba campanha, linha ${n}: "${l.rotulo}" não é certo nem errado`);
      return;
    }
    if (rotulo === "") return;
    const origem = lerOrigem(l.origem ?? "");
    if (origem === null) {
      erros.push(`aba campanha, linha ${n}: "${l.origem}" não é uma origem conhecida`);
      return;
    }
    const certa = l.certa.trim();
    rotulos.push({
      id: r.id,
      aba: "campanha",
      motor: "atual",
      conversa: [...r.antes, ...r.cliente.map((texto) => ({ de: "cliente" as const, texto }))],
      resposta: r.resposta,
      rotulo,
      ...(certa ? { respostaCerta: certa } : {}),
      ...(origem ? { origem } : {}),
    });
  });
  return erros.length ? { ok: false, erros } : { ok: true, rotulos };
}
