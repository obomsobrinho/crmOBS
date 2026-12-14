// What the reply may quote (spec 10.2 and 11; plan T2-14, T14). The value the CONTACT typed is never a
// source (D33): this module takes no contact text at all.
import { numberSet, valoresCitados } from "../../../lib/guardrail";

export type Origem = "prompt" | "conhecimento" | "agenda" | "pessoa";
/** One entry of `nucleo_saida.valores`. `base` = version of the company base it was read from. */
export type ValorAceito = { valor: string; origem: Origem; fonte: string; base?: string };

export type EntradaDasFontes = {
  versaoDaBase: string;
  prompt: string;
  conhecimento: { fonte: string; texto: string }[];
  /** Agenda and contact data, read again in every round. */
  sistema: { fonte: string; texto: string }[];
  /** D32: orders of the team on requests still open. */
  ordensAbertas: { handoffId: number; texto: string }[];
  /** Values already sent to this contact. */
  aceitos: ValorAceito[];
};

export type Fontes = {
  /** The shape `applyGuardrail` takes. */
  persona: string;
  conhecimento: string[];
  ordem: string | null;
  de: Map<string, { origem: Origem; fonte: string }>;
};

export function conjuntoDeFontes(a: EntradaDasFontes): Fontes {
  const de: Fontes["de"] = new Map();
  const juntar = (texto: string, origem: Origem, fonte: string) => {
    for (const n of numberSet(texto)) if (!de.has(n)) de.set(n, { origem, fonte });
  };
  // O12, C25: a value a person typed stays valid after its request closed. A value from the base falls
  // when the base changed; a system value is read again, so the old one is dropped.
  const guardados = a.aceitos.filter(
    (v) => v.origem === "pessoa" || (v.origem !== "agenda" && v.base === a.versaoDaBase),
  );
  for (const o of a.ordensAbertas) juntar(o.texto, "pessoa", `pedido ${o.handoffId}`);
  juntar(a.prompt, "prompt", "prompt");
  for (const c of a.conhecimento) juntar(c.texto, "conhecimento", c.fonte);
  for (const s of a.sistema) juntar(s.texto, "agenda", s.fonte);
  for (const v of guardados) juntar(v.valor, v.origem, v.fonte);
  return {
    persona: a.prompt,
    conhecimento: [...a.conhecimento.map((c) => c.texto), ...a.sistema.map((s) => s.texto), ...guardados.map((v) => v.valor)],
    ordem: a.ordensAbertas.map((o) => o.texto).join("\n") || null,
    de,
  };
}

/** The prices of an accepted reply with where each came from. */
export function valoresDaResposta(mensagens: string[], fontes: Fontes, versaoDaBase: string): ValorAceito[] {
  const vistos = new Map<string, ValorAceito>();
  for (const v of valoresCitados(mensagens.join("\n"))) {
    const origem = fontes.de.get(v.numero);
    if (!origem) continue;
    const base = origem.origem === "prompt" || origem.origem === "conhecimento" ? { base: versaoDaBase } : {};
    vistos.set(v.numero, { valor: v.texto.replace(/\.+$/, ""), ...origem, ...base });
  }
  return [...vistos.values()];
}
