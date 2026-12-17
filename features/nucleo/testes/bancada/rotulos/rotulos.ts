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

/** One line of the labels file (T3B-17). `motor` says which engine wrote `resposta`. */
export type Rotulo = {
  id: string;
  motor: Motor;
  conversa: Linha[];
  resposta: string;
  rotulo: "certo" | "errado";
  respostaCerta?: string;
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
export type LinhaDaPlanilha = Record<Chave, string>;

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
        motor,
        conversa,
        resposta: resposta.join("\n"),
        rotulo,
        ...(certa ? { respostaCerta: certa } : {}),
      });
    }
  });
  return erros.length ? { ok: false, erros } : { ok: true, rotulos };
}
