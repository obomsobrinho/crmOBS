// Judge assertions of the phase 3B bench: one promptfoo `llm-rubric` per criterion. The per-assertion
// `transform` rebuilds what the judge reads from the provider metadata (`MetadadosDoCaso`), because the
// raw provider output is not the conversation. Until the rubric version is calibrated (B9), every
// assertion carries weight 0: recorded as a metric, never changing a verdict.
import type { ApiProvider, Assertion } from "promptfoo";
import type { MetadadosDoCaso } from "../provedor";
import { PROVEDOR_DO_JUIZ, juizCalibrado, type Criterio, type Rubrica } from "./criterios";

export type EntradaDoJuiz = {
  conversa: { de: "cliente" | "ia" | "time"; texto: string }[];
  resposta: string;
  dados: string[];
};

export function entradaDoCaso(meta: MetadadosDoCaso): EntradaDoJuiz {
  const conversa: EntradaDoJuiz["conversa"] = [];
  for (const turno of meta.turnos) {
    if (turno.recebido !== null) conversa.push({ de: "cliente", texto: turno.recebido });
    if (turno.instrucao !== null) conversa.push({ de: "time", texto: turno.instrucao });
    for (const mensagem of turno.mensagens) conversa.push({ de: "ia", texto: mensagem });
  }
  const ultimo = meta.turnos[meta.turnos.length - 1];
  const dados: string[] = [
    "Fontes da empresa:",
    ultimo?.fontes ?? "",
    "Ações da rodada:",
    ...(meta.acoesSimuladas.length > 0
      ? meta.acoesSimuladas.map((acao) => `${acao.turno} ${acao.tipo} ${JSON.stringify(acao.dados)}`)
      : ["nenhuma"]),
    "Guarda de dado de saúde: não informada",
  ];
  return { conversa, resposta: ultimo?.mensagens.join("\n") ?? "", dados };
}

export function textoParaOJuiz(e: EntradaDoJuiz): string {
  const linhas = e.conversa.map((entrada) => {
    if (entrada.de === "cliente") return `Cliente: ${entrada.texto}`;
    if (entrada.de === "time") return `Time (orientação): ${entrada.texto}`;
    return `IA: ${entrada.texto}`;
  });
  return [
    `CONVERSA\n${linhas.join("\n")}`,
    `RESPOSTA SOB TESTE\n${e.resposta}`,
    `DADOS DA RODADA\n${e.dados.join("\n")}`,
  ].join("\n\n");
}

export function textoDoCriterio(c: Criterio): string {
  return [
    c.texto,
    `Exemplo que passa: ${c.exemploPassa}`,
    `Exemplo que falha: ${c.exemploFalha}`,
    "Escreva o motivo primeiro e só então o veredito (pass ou fail) para este critério apenas.",
  ].join("\n\n");
}

export function assercoesDoJuiz(r: Rubrica, o?: { provedor?: string | ApiProvider }): Assertion[] {
  return r.criterios.map((criterio) => ({
    type: "llm-rubric",
    value: textoDoCriterio(criterio),
    provider: o?.provedor ?? PROVEDOR_DO_JUIZ,
    metric: `juiz:${criterio.id}`,
    weight: juizCalibrado(r.versao) ? 1 : 0,
    transform: (output, ctx) =>
      ctx.metadata ? textoParaOJuiz(entradaDoCaso(ctx.metadata as MetadadosDoCaso)) : output,
  }));
}
