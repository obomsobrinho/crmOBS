import { EXTRA_SEAT_BRL_FROM_4, EXTRA_SEAT_BRL_UP_TO_3, PLAN_ORDER, PLANS, type PlanKey } from "./billing";
import { conversasDoTeto, LIMITE_POR_PLANO } from "./custo-ia";
import { numeroBR, plural } from "./format";

// O QUE CADA PLANO MOSTRA NA TELA (decisão do dono, 02/12/2026): só o que o sistema
// aplica. Atendentes (o limite do convite, `seatState`), 1 número de WhatsApp (a
// arquitetura só tem um) e a IA do mês pelo teto real (`LIMITE_POR_PLANO`, devolvido em
// conversas por `conversasDoTeto`). Conversas por mês, funis, relatório por atendente e
// suporte prioritário de `PLANS` NÃO aparecem: nada os aplica. Puro, para o Perfil, o
// modal de cobrança e os testes lerem a mesma frase.

export interface ResumoDoPlano {
  key: PlanKey;
  nome: string;
  preco: number;
  atendentes: number;
  numeros: number;
  conversasDeIa: number;
  /** As linhas do cartão, na ordem. */
  itens: string[];
}

export function resumoDoPlano(k: PlanKey): ResumoDoPlano {
  const p = PLANS[k];
  const conversas = conversasDoTeto(LIMITE_POR_PLANO[k]);
  const atendentes = `${p.seats} ${plural(p.seats, "atendente", "atendentes")}`;
  return {
    key: k,
    nome: p.name,
    preco: p.priceBRL,
    atendentes: p.seats,
    numeros: p.numbers,
    conversasDeIa: conversas,
    itens: [
      `Até ${atendentes} além de você`,
      `${p.numbers} número de WhatsApp`,
      `IA com fôlego para cerca de ${numeroBR(conversas)} conversas por mês`,
    ],
  };
}

/** O que existe em todos os planos (nada aqui é travado por plano). */
export const EM_TODOS_OS_PLANOS = [
  "Conversas e contatos",
  "Agente que responde sozinho",
  "Pedidos de ajuda",
  "Pipeline",
  "Painel",
] as const;

/**
 * O DEGRAU de cada plano na tabela de preços (ajuste do dono, 03/12/2026): o primeiro lista
 * tudo o que vem incluso; os outros, "Tudo do <anterior> e mais:" só com o que muda (mais
 * atendentes e mais IA). Sai dos mesmos números de `resumoDoPlano`, nada além do que o
 * sistema aplica.
 */
export function degrauDoPlano(k: PlanKey): { titulo: string; itens: string[] } {
  const p = resumoDoPlano(k);
  const anterior = PLAN_ORDER[PLAN_ORDER.indexOf(k) - 1];
  if (!anterior) return { titulo: "Tudo que está incluso:", itens: [...p.itens, ...EM_TODOS_OS_PLANOS] };
  const a = resumoDoPlano(anterior);
  const itens: string[] = [];
  if (p.atendentes !== a.atendentes) itens.push(p.itens[0]);
  if (p.numeros !== a.numeros) itens.push(p.itens[1]);
  if (p.conversasDeIa !== a.conversasDeIa) itens.push(p.itens[2]);
  return { titulo: `Tudo do ${a.nome} e mais:`, itens };
}

/** A linha do atendente extra, dos preços de `lib/billing.ts`. */
export const LINHA_DO_ATENDENTE_EXTRA =
  `Atendente além do incluído: R$ ${EXTRA_SEAT_BRL_UP_TO_3} por mês cada, a partir do 4º extra, R$ ${EXTRA_SEAT_BRL_FROM_4}. ` +
  "Ao descer de plano, ninguém da equipe é removido.";

/** O que a confirmação da troca de plano diz que muda, e quando. */
export function oQueMudaNaTroca(de: PlanKey | null, para: PlanKey): string[] {
  const novo = resumoDoPlano(para);
  const sobe = de === null || PLANS[para].priceBRL > PLANS[de].priceBRL;
  return [
    sobe
      ? `Agora: até ${novo.atendentes} ${plural(novo.atendentes, "atendente", "atendentes")} além de você e IA para cerca de ${numeroBR(novo.conversasDeIa)} conversas por mês.`
      : `Agora: o limite passa a ${novo.atendentes} ${plural(novo.atendentes, "atendente", "atendentes")} além de você e IA para cerca de ${numeroBR(novo.conversasDeIa)} conversas por mês. Ninguém da equipe é removido.`,
    `Na próxima cobrança: R$ ${novo.preco} por mês, sem diferença proporcional. A cobrança deste mês não muda.`,
  ];
}
