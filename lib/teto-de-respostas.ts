// TETO DE RESPOSTAS POR CONVERSA (01/12/2026, agente sólido C, dono): o agente nunca
// passa de N respostas numa conversa dentro de uma janela móvel de 1 hora, em todas as
// empresas. No teto o turno NÃO chama o modelo, passa a conversa ao time pelo pedido de
// ajuda de sempre e o diagnóstico leva a contagem. Caso real: Sanglard (13/11/2026), o
// Tony e o robô de um escritório trocando mensagens.
//
// 30 por hora (dono, 01/12/2026): uma rede alta, só para o laço que a IA e a trava não
// pegarem; gente de verdade nunca passou de 10 (consulta de produção de 01/12/2026). Quem
// identifica o robô é a IA (`blocoDoRobo`, lib/resposta-automatica.ts). null = desligado.
// Puro: sem I/O.
// (why: docs/adr/2026-12-01-reply-ceiling-per-conversation-off-until-owner-picks.md)

/** Respostas da IA por conversa numa hora; null = desligado (o dono escolhe o número). */
export const TETO_DE_RESPOSTAS_POR_HORA: number | null = 30;

/** A janela móvel do teto. */
export const JANELA_DO_TETO_MS = 60 * 60_000;

/** A conversa já chegou ao teto? `respostas` = respostas da IA na última hora, antes deste turno. */
export function chegouAoTeto(respostas: number, teto: number | null = TETO_DE_RESPOSTAS_POR_HORA): boolean {
  return teto !== null && teto > 0 && respostas >= teto;
}

/** O resumo do pedido de ajuda aberto pelo teto (o time lê na fila e no aviso). */
export function resumoDoTeto(respostas: number): string {
  return `A IA parou de responder nesta conversa: ${respostas} respostas na última hora. Confira se do outro lado é uma pessoa.`;
}
