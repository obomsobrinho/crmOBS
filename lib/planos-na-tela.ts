import { EXTRA_SEAT_BRL_FROM_4, EXTRA_SEAT_BRL_UP_TO_3, PLANS, type PlanKey } from "./billing";
import { conversasDoTeto, LIMITE_POR_PLANO } from "./custo-ia";
import { numeroBR, plural } from "./format";

// O QUE CADA PLANO MOSTRA NA TELA (decisão do dono, 02/12/2026): só o que o sistema
// aplica. Atendentes (o limite do convite, `seatState`), 1 número de WhatsApp (a
// arquitetura só tem um) e a IA do mês pelo teto real (`LIMITE_POR_PLANO`, devolvido em
// conversas por `conversasDoTeto`). Conversas por mês, funis e relatório por atendente de
// `PLANS` NÃO aparecem: nada os aplica. A exceção pendente são os dois recursos do site em
// `RECURSOS_A_MAIS`. Puro, para o Perfil, o modal de cobrança e os testes lerem a mesma frase.

export interface ResumoDoPlano {
  key: PlanKey;
  nome: string;
  preco: number;
  atendentes: number;
  numeros: number;
  conversasDeIa: number;
}

export function resumoDoPlano(k: PlanKey): ResumoDoPlano {
  const p = PLANS[k];
  const conversas = conversasDoTeto(LIMITE_POR_PLANO[k]);
  return {
    key: k,
    nome: p.name,
    preco: p.priceBRL,
    atendentes: p.seats,
    numeros: p.numbers,
    conversasDeIa: conversas,
  };
}

/** O selo de cada plano na tabela de preços (decisão do dono, 03/12/2026, texto exato). */
export const SELO_DO_PLANO: Record<PlanKey, string> = {
  essencial: "Para começar",
  profissional: "Mais vendido",
  avancado: "Mais completo",
};

/** O plano em destaque na tabela (o "Mais vendido"), maior e com o botão premium. */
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

/**
 * OS RECURSOS QUE SÓ ALGUNS PLANOS TÊM, com o texto do site. ÚNICO lugar para mudar quem
 * tem o quê na tabela. Decisão pendente do dono (03/12/2026): hoje nada no código trava
 * nenhum dos dois por plano (a transferência existe em todo plano; suporte prioritário é
 * compromisso, não software), e ficam como no site até ele decidir.
 */
export const RECURSOS_A_MAIS: readonly { texto: string; planos: readonly PlanKey[] }[] = [
  { texto: "Transferir conversas entre atendentes", planos: ["profissional", "avancado"] },
  { texto: "Suporte prioritário", planos: ["avancado"] },
];

export interface LinhaDoPlano {
  texto: string;
  /** O plano tem (check verde) ou não tem (X, linha apagada). */
  tem: boolean;
}

/**
 * As linhas de um cartão da tabela de preços (decisão do dono, 03/12/2026): as MESMAS
 * linhas, na mesma ordem, nos três planos. Primeiro o que cresce, com o número de cada
 * plano (clientes atendidos por mês, do teto real de IA, e atendentes), depois os recursos
 * a mais (`tem` falso no plano que não os tem), depois o que vem em todos. Textos do site;
 * números do código.
 */
export function linhasDoPlano(k: PlanKey): LinhaDoPlano[] {
  const p = resumoDoPlano(k);
  return [
    { texto: `Até ${numeroBR(p.conversasDeIa)} clientes atendidos por mês`, tem: true },
    { texto: `${p.atendentes} ${plural(p.atendentes, "atendente", "atendentes")} além do dono`, tem: true },
    ...RECURSOS_A_MAIS.map((r) => ({ texto: r.texto, tem: r.planos.includes(k) })),
    ...INCLUSO_EM_TODOS.map((texto) => ({ texto, tem: true })),
  ];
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
