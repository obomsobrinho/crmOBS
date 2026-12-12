// "Can the AI speak?" (spec 7.1), in the order of the spec. Each fact comes from the module that owns it
// (lib/billing.ts, lib/custo-ia.ts, lib/teto-de-respostas.ts, lib/resposta-automatica.ts, lib/avisos.ts);
// this only orders them. A fact left out is "no".
export type FatosDaFala = {
  numeroDeAvisos?: boolean;
  desativada?: boolean;
  bloqueada?: boolean;
  noTetoDoMes?: boolean;
  agenteDesligado?: boolean;
  pessoaAtendendo?: boolean;
  noTetoPorHora?: boolean;
  robo?: boolean;
};

export type MotivoDeSilencio =
  | "numero_de_avisos"
  | "desativada"
  | "assinatura"
  | "limite_ia"
  | "nao_publicado"
  | "pessoa_atendendo"
  | "teto_por_hora"
  | "resposta_automatica";

const ORDEM: readonly [keyof FatosDaFala, MotivoDeSilencio][] = [
  ["numeroDeAvisos", "numero_de_avisos"],
  ["desativada", "desativada"],
  ["bloqueada", "assinatura"],
  ["noTetoDoMes", "limite_ia"],
  ["agenteDesligado", "nao_publicado"],
  ["pessoaAtendendo", "pessoa_atendendo"],
  ["noTetoPorHora", "teto_por_hora"],
  ["robo", "resposta_automatica"],
];

export function podeFalar(fatos: FatosDaFala): { pode: true } | { pode: false; motivo: MotivoDeSilencio } {
  const primeiro = ORDEM.find(([fato]) => fatos[fato]);
  return primeiro ? { pode: false, motivo: primeiro[1] } : { pode: true };
}

/** `dados_cliente.atendimento_ia`: only 'pause' means a person attends (data.md). */
export function pessoaAtende(atendimentoIa: string | null | undefined): boolean {
  return atendimentoIa === "pause";
}
