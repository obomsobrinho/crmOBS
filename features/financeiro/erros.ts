import { LIMITE_DE_SERVICOS_NA_AGENDA, SEM_SERVICO_NA_AGENDA } from "@/lib/agenda";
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
  descricao_invalida: [422, "Escreva a descrição, com até 200 caracteres."],
  item_invalido: [422, "Escreva o nome de cada serviço (de 1 a 20 serviços, até 120 caracteres)."],
  texto_longo: [422, "A descrição vai até 300 caracteres, o que inclui até 600 e o que combinar antes até 200."],
  servico_repetido: [409, "Já existe um serviço com este nome."],
  motivo_invalido: [422, "O motivo passa de 200 caracteres."],
  vezes_invalidas: [422, "Escolha um número de vezes dentro do limite, só no cartão de crédito."],
  forma_desligada: [409, "Essa forma de pagamento foi desligada. Escolha outra."],
  forma_repetida: [409, "Já existe uma forma de pagamento com este nome."],
  ultima_forma: [409, "Deixe pelo menos uma forma de pagamento ligada."],
  nome_de_forma_invalido: [422, "Escreva o nome da forma de pagamento, com até 40 caracteres."],
  duracao_invalida: [422, "Informe uma duração de 5 a 480 minutos."],
  nome_longo_da_agenda: [422, "Para atender na agenda, o nome do serviço tem até 80 caracteres."],
  ultimo_servico_da_agenda: [409, SEM_SERVICO_NA_AGENDA],
  limite_da_agenda: [409, LIMITE_DE_SERVICOS_NA_AGENDA],
  agenda_lista_mudou: [409, "A lista de serviços mudou em outra tela. Recarregue a página e tente de novo."],
  nome_fora_da_agenda: [409, "já existe um serviço com este nome fora da agenda: use outro nome, ou remova este e adicione um novo com esse nome"],
  referencia_invalida: [422, "A referência passa de 80 caracteres."],
  observacao_invalida: [422, "A observação passa de 200 caracteres."],
  parcela_zero: [422, "Nenhuma parcela pode ser zero."],
  parcelas_demais: [422, "Quantidade de parcelas inválida."],
  valor_invalido: [422, "Valor inválido."],
  data_invalida: [422, "Informe a data."],
  data_futura: [422, "A data do pagamento não pode ser no futuro."],
  forma_invalida: [422, "Escolha como foi pago."],
  situacao_invalida: [422, "Situação inválida."],
  motivo_obrigatorio: [422, "Informe o motivo."],
  soma_diferente: [422, (d) => `A soma não fecha: ${d > 0 ? "faltam" : "sobram"} ${dinheiro(Math.abs(d))}.`],
  valor_acima: [422, (d) => `O valor passa do que falta: ${dinheiro(d)}.`],
  desconto_acima: [422, (d) => `O desconto passa do valor: ${dinheiro(d)}.`],
  sem_saldo: [409, "Não há saldo em aberto."],
  parcela_sem_saldo: [409, "Esta parcela já está quitada."],
  ja_estornado: [409, "Este pagamento já foi desfeito."],
  tem_pagamento: [409, "Desfaça o pagamento antes de cancelar a cobrança."],
  sem_exito_na_cobranca: [409, "Esta cobrança não tem percentual de êxito."],
  exito_com_pagamento: [409, "O êxito já tem pagamento ou renegociação."],
  horario_nao_cobravel: [409, "Só um horário confirmado que já terminou pode ser lançado."],
  horario_ja_lancado: [409, "Este horário já tem cobrança."],
  horario_incluso: [409, "Este horário já está incluso em outra cobrança. Desfaça antes de cobrar."],
  despesa_paga: [409, "Esta conta já está paga."],
  despesa_aberta: [409, "Esta conta ainda não foi paga."],
  despesa_cancelada: [409, "Esta conta foi cancelada."],
  comprovante_invalido: [422, "Não foi possível anexar o arquivo. Envie de novo."],
  comprovante_so_dono: [403, "Só o dono pode trocar um comprovante."],
  desconto_so_dono: [403, "Só o dono pode dar desconto."],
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
