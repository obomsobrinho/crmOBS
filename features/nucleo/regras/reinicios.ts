// The customer writes while the AI thinks (D29, D30). `nucleo_fechar_rodada` repeats this rule in SQL.
export const MAX_REINICIOS = 3;

export function decidirRodada(r: {
  versaoLida: number;
  versaoAtual: number;
  reinicios: number;
  pessoaAssumiu: boolean;
}): "enviar" | "repensar" | "descartar" {
  if (r.pessoaAssumiu) return "descartar";
  if (r.versaoAtual > r.versaoLida && r.reinicios < MAX_REINICIOS) return "repensar";
  return "enviar";
}

/** D26: a reply more than 30 minutes late may say sorry. */
export const ATRASO_PARA_DESCULPA_MS = 30 * 60_000;

export function respostaAtrasada(mensagemEmMs: number, agoraMs: number): boolean {
  return agoraMs - mensagemEmMs > ATRASO_PARA_DESCULPA_MS;
}
