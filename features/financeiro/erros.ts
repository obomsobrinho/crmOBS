import { dinheiro } from "@/lib/financeiro";

// Refusal codes of the Financeiro (SQL `raise exception` and the routes) to HTTP status and screen
// sentence. Pure. `detalhe` is the amount in cents some SQL refusals send in DETAIL.

type Recusa = [status: number, frase: string | ((detalhe: number) => string)];

export const RECUSAS = {
  chave_obrigatoria: [422, "Não foi possível identificar o envio. Feche e abra de novo."],
  chave_reusada: [409, "Este envio já foi usado com outros valores. Feche e abra de novo."],
  nao_encontrado: [404, "Não encontrado."],
  contato_nao_encontrado: [404, "Contato não encontrado."],
  numero_de_avisos: [409, "Este é o número de avisos: ele não recebe cobrança."],
  contato_obrigatorio: [422, "Escolha o contato."],
  cobranca_anonimizada: [409, "O contato foi apagado: esta cobrança não muda mais."],
  cobranca_cancelada: [409, "Esta cobrança foi cancelada."],
  cobranca_vazia: [422, "Informe o valor da cobrança."],
  descricao_invalida: [422, "Escreva o que foi feito ou combinado, com até 200 caracteres."],
  referencia_invalida: [422, "A referência passa de 80 caracteres."],
  observacao_invalida: [422, "A observação passa de 200 caracteres."],
  parcela_zero: [422, "Nenhuma parcela pode ser zero."],
  parcela_invalida: [422, "Parcela inválida."],
  parcelas_demais: [422, "Quantidade de parcelas inválida."],
  meses_invalidos: [422, "Quantidade de meses inválida."],
  valor_invalido: [422, "Valor inválido."],
  data_invalida: [422, "Informe a data."],
  data_futura: [422, "A data do pagamento não pode ser no futuro."],
  forma_invalida: [422, "Escolha como foi pago."],
  situacao_invalida: [422, "Escolha Faltou ou Sem cobrança."],
  motivo_obrigatorio: [422, "Informe o motivo."],
  soma_diferente: [422, (d) => `A soma não fecha: ${d > 0 ? "faltam" : "sobram"} ${dinheiro(Math.abs(d))}.`],
  valor_acima: [422, (d) => `O valor passa do que falta: ${dinheiro(d)}.`],
  desconto_acima: [422, (d) => `O desconto passa do saldo: ${dinheiro(d)}.`],
  sem_saldo: [409, "Não há saldo em aberto."],
  parcela_sem_saldo: [409, "Esta parcela já está quitada."],
  ja_estornado: [409, "Este pagamento já foi desfeito."],
  tem_pagamento: [409, "Desfaça o pagamento antes de cancelar a cobrança."],
  mensal_ativo: [409, "Encerre a mensalidade antes de renegociar."],
  sem_mensalidade: [409, "Esta cobrança não tem mensalidade."],
  sem_exito_na_cobranca: [409, "Esta cobrança não tem percentual de êxito."],
  exito_com_pagamento: [409, "O êxito já tem pagamento ou renegociação."],
  horario_nao_cobravel: [409, "Só um horário confirmado que já terminou pode ser lançado."],
  horario_ja_lancado: [409, "Este horário já tem cobrança."],
  despesa_paga: [409, "Esta conta já está paga."],
  despesa_aberta: [409, "Esta conta ainda não foi paga."],
  despesa_cancelada: [409, "Esta conta foi cancelada."],
  comprovante_invalido: [422, "Não foi possível anexar o arquivo. Envie de novo."],
  sem_permissao: [403, "Só o dono vê os totais da empresa."],
} satisfies Record<string, Recusa>;

export type CodigoDoFinanceiro = keyof typeof RECUSAS;

export function ehCodigoDoFinanceiro(c: string): c is CodigoDoFinanceiro {
  return Object.hasOwn(RECUSAS, c);
}

export function recusa(codigo: CodigoDoFinanceiro, detalhe?: string | null): { status: number; frase: string } {
  const [status, frase] = RECUSAS[codigo] as Recusa;
  return { status, frase: typeof frase === "string" ? frase : frase(Number(detalhe ?? 0)) };
}
