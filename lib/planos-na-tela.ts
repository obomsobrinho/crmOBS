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

/** O selo de cada plano na tabela de preços (decisão do dono, 03/12/2026, texto exato). */
export const SELO_DO_PLANO: Record<PlanKey, string> = {
  essencial: "Para começar",
  profissional: "Mais vendido",
  avancado: "Mais completo",
};

/** O plano em destaque na tabela (o "Mais vendido"), maior e com o único botão cheio. */
export const PLANO_EM_DESTAQUE: PlanKey = "profissional";

/**
 * O que todo plano tem, com o MESMO texto da seção de planos do site (`obm2.0`,
 * `src/content/atenda.ts`, `plans.included`). Só recurso que o app já faz.
 */
export const INCLUSO_EM_TODOS = [
  "1 número de WhatsApp",
  "IA que responde só com o que você ensinou",
  "Tom de voz e objetivo do atendimento do seu jeito",
  "Pedido de ajuda com aviso no seu WhatsApp",
  "Suas orientações viram regra para a próxima vez",
  "Funil com cada cliente na etapa certa",
  "Painel com os resultados do atendimento",
] as const;

/** Os recursos a mais de `PLANS.features`, com o texto do site. */
const EXTRAS: { chave: "atribuicao" | "suportePrioritario"; texto: string }[] = [
  { chave: "atribuicao", texto: "Transferir conversas entre atendentes" },
  { chave: "suportePrioritario", texto: "Suporte prioritário" },
];

export interface LinhaDoPlano {
  texto: string;
  /** Cresce ou é novo em relação ao plano anterior (no primeiro: o que cresce). */
  destaque: boolean;
}

/**
 * As linhas de um cartão da tabela de preços (decisão do dono, 03/12/2026): a lista é
 * ACUMULADA, então um plano maior nunca tem menos linhas que o anterior. Primeiro o que
 * cresce (clientes atendidos por mês, do teto real de IA, e atendentes), depois os recursos
 * a mais, depois o que vem em todos. O que muda ou é novo em relação ao plano anterior vem
 * em destaque. Textos do site; números do código.
 */
export function linhasDoPlano(k: PlanKey): LinhaDoPlano[] {
  const p = resumoDoPlano(k);
  const anterior = PLAN_ORDER[PLAN_ORDER.indexOf(k) - 1];
  const a = anterior ? resumoDoPlano(anterior) : null;
  const linhas: LinhaDoPlano[] = [
    { texto: `Até ${numeroBR(p.conversasDeIa)} clientes atendidos por mês`, destaque: !a || a.conversasDeIa !== p.conversasDeIa },
    { texto: `${p.atendentes} ${plural(p.atendentes, "atendente", "atendentes")} além do dono`, destaque: !a || a.atendentes !== p.atendentes },
  ];
  for (const e of EXTRAS) {
    if (PLANS[k].features[e.chave]) {
      linhas.push({ texto: e.texto, destaque: !anterior || !PLANS[anterior].features[e.chave] });
    }
  }
  for (const t of INCLUSO_EM_TODOS) linhas.push({ texto: t, destaque: false });
  return linhas;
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
