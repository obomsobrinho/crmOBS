import {
  cobrancaEstaEmAberto,
  fimDoAcessoAoCancelar,
  fimDoPeriodoPago,
  formaDePagamento,
  situacaoDaCobranca,
  type AccessKind,
  type AcessoAoCancelar,
  type CobrancaParaEscolher,
  type FormaDePagamento,
  type SituacaoDaCobranca,
} from "./billing";
import { inicioDoDiaSPIso } from "./fuso";

// O que as rotas de cobrança do Perfil devolvem ao browser (`/api/billing/conta`,
// `/api/billing/pagamentos`, `/api/billing/fatura`) e como uma resposta do Asaas vira
// isso. PURO: as rotas leem o gateway e passam o objeto cru por aqui; a tela só desenha.
// Nada inventado: campo que o Asaas não mandou fica `null`.

/** A cobrança do Asaas como estas regras a leem (subconjunto de `AsaasPayment`). */
export interface CobrancaDoGateway {
  id: string;
  status: string;
  value: number;
  dueDate: string;
  invoiceUrl?: string | null;
  billingType?: string | null;
  description?: string | null;
  transactionReceiptUrl?: string | null;
  creditCard?: { creditCardNumber?: string | null } | null;
}

/** Uma linha do histórico de pagamentos (10 por vez, a mais recente primeiro). */
export interface LinhaDoHistorico {
  id: string;
  vencimento: string;
  valor: number;
  descricao: string | null;
  forma: FormaDePagamento | null;
  /** Final do cartão, quando o Asaas mandou (`creditCard.creditCardNumber`). */
  finalDoCartao: string | null;
  situacao: SituacaoDaCobranca;
  /** Comprovante, só de cobrança paga. */
  recibo: string | null;
  /** Página para pagar, só de cobrança em aberto. */
  pagar: string | null;
}

export function linhaDoHistorico(c: CobrancaDoGateway): LinhaDoHistorico {
  const situacao = situacaoDaCobranca(c.status);
  const final = (c.creditCard?.creditCardNumber ?? "").replace(/\D/g, "").slice(-4);
  return {
    id: c.id,
    vencimento: c.dueDate,
    valor: c.value,
    descricao: c.description?.trim() || null,
    forma: formaDePagamento(c.billingType),
    finalDoCartao: final.length === 4 ? final : null,
    situacao,
    recibo: situacao === "paga" ? c.transactionReceiptUrl || null : null,
    pagar: cobrancaEstaEmAberto(c) ? c.invoiceUrl || null : null,
  };
}

/** A fatura que a pessoa tem que pagar, como o modal e o Perfil a mostram. */
export interface FaturaEmAberto {
  valor: number;
  vencimento: string;
  vencida: boolean;
}

export function faturaEmAberto(c: CobrancaDoGateway | null): FaturaEmAberto | null {
  if (!c || !cobrancaEstaEmAberto(c)) return null;
  return { valor: c.value, vencimento: c.dueDate, vencida: c.status === "OVERDUE" };
}

/** O resumo da aba "Plano e pagamento" (o plano em si vem da sessão, `billing_plan`). */
export interface ResumoDaCobranca {
  assinatura: {
    valor: number;
    proximoVencimento: string;
    forma: FormaDePagamento | null;
  } | null;
  pagador: {
    nome: string;
    email: string | null;
    /** O documento com o meio escondido: a tela nunca recebe o número inteiro. */
    documento: string | null;
  } | null;
  fatura: FaturaEmAberto | null;
  /**
   * O que o cancelamento gravaria agora (`acessoAoCancelar`, a MESMA conta do `DELETE`):
   * a tela promete exatamente esta data. `null` = cancelar trava na hora.
   */
  acessoAoCancelar: AcessoAoCancelar | null;
}

/**
 * Até quando vai o acesso de quem cancelar AGORA, a partir das cobranças da assinatura e
 * da conta (`fimDoAcessoAoCancelar`, lib/billing.ts). Uma função para o `DELETE` (que
 * grava em `grace_until`) e para o resumo do Perfil (que mostra a data): as duas nunca
 * divergem. O dia de `fimDoPeriodoPago` vale a partir da meia-noite de São Paulo.
 */
export function acessoAoCancelar(
  cobrancas: readonly CobrancaParaEscolher[],
  conta: { kind: AccessKind; trialEndsAt: string | null; graceUntil: string | null },
  agora: Date,
): AcessoAoCancelar | null {
  const fim = fimDoPeriodoPago(cobrancas);
  return fimDoAcessoAoCancelar({
    ...conta,
    fimDoPeriodoPagoIso: fim ? inicioDoDiaSPIso(fim) : null,
    agora,
  });
}

/** Só dígitos de um CPF ou CNPJ digitado (a máscara sai). */
export function digitosDoDocumento(v: string | null | undefined): string {
  return (v ?? "").replace(/\D/g, "");
}

/** Dígitos de um CPF (11) ou CNPJ (14) completo: o que o Asaas aceita. */
export function documentoCompleto(digitos: string): boolean {
  return /^\d{11}$|^\d{14}$/.test(digitos);
}

/**
 * CPF ou CNPJ com o começo e o fim escondidos (`***.456.789-**`,
 * `**.345.678/0001-**`). Outro tamanho: `null`, nunca um formato chutado.
 */
export function documentoEscondido(cpfCnpj: string | null | undefined): string | null {
  const d = digitosDoDocumento(cpfCnpj);
  if (d.length === 11) return `***.${d.slice(3, 6)}.${d.slice(6, 9)}-**`;
  if (d.length === 14) return `**.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-**`;
  return null;
}
