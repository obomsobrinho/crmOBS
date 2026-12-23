// PEDIDOS DE AJUDA: dois resumos falam do mesmo assunto? Regra PURA, usada pelas
// ferramentas do núcleo (`features/nucleo/server/ferramentas.ts`) e pelas pendências
// (`features/nucleo/regras/pendencias.ts`): sem palavra de assunto em comum, é pedido novo
// (docs/adr/2026-09-27-handoff-queue-and-handoffs-table.md).

import { normalizar } from "./clientes";

// Palavras que aparecem em QUALQUER pedido de ajuda e por isso não dizem o
// assunto ("cliente quer falar com uma pessoa do time sobre..."). Fora delas,
// uma palavra em comum basta para dois resumos serem do mesmo assunto.
const PALAVRAS_DE_PEDIDO = new Set([
  "cliente", "quer", "queria", "pediu", "pedido", "pede", "falar", "fala", "pessoa", "alguem",
  "time", "equipe", "humano", "atendente", "sobre", "contato", "retorno", "resposta", "responder",
  "ajuda", "saber", "perguntou", "pergunta", "verificar", "confirmar", "dono", "voces", "para",
  "com", "uma", "mais", "ainda", "agora", "direto", "depois", "entender", "conversar", "cobrou",
  "cobra", "insistiu", "novamente", "tambem", "outra", "outro", "coisa", "assunto", "questao",
]);
function palavrasDeAssunto(texto: string): Set<string> {
  return new Set(
    normalizar(texto)
      .split(/[^a-z0-9]+/)
      .filter((p) => p.length >= 4 && !PALAVRAS_DE_PEDIDO.has(p))
  );
}
/** Dois resumos de pedido falam do mesmo assunto? (uma palavra de assunto em comum) */
export function mesmoAssunto(a: string, b: string): boolean {
  const pa = palavrasDeAssunto(a);
  if (pa.size === 0) return true; // resumo vazio de assunto: não dá para dizer que é novo
  for (const p of palavrasDeAssunto(b)) if (pa.has(p)) return true;
  return false;
}

export interface PedidoEmAberto {
  id: number;
  summary: string | null;
  motivo: string | null;
  /** `handoffs.avisado_em`: quando o time foi avisado de verdade; null = ninguém foi (aviso pendente). */
  avisado_em?: string | null;
}

