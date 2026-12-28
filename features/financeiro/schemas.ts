import { z } from "zod";
import {
  COMPROVANTE_MAX_BYTES,
  EXTENSAO_DO_COMPROVANTE,
  FORMAS,
  ITENS_MAXIMO,
  NOME_DO_ITEM_MAXIMO,
  PARCELAS_MAXIMO,
  VALOR_MAXIMO,
  VEZES_MAXIMO,
  diferencaDaSoma,
  percentualValido,
  totalDosItens,
  type TipoDeComprovante,
} from "@/lib/financeiro";

// Input schemas of `app/api/financeiro/**` (docs/plano-financeiro.md). Each message is a screen
// sentence (the routes read with `motivo: true`). The company always comes from the session, never
// from the body. What depends on the database (balance, state, contact) is decided in SQL.

const chave = z.uuid("Chave do envio inválida.");
const centavos = z
  .int("Informe o valor.")
  .positive("O valor precisa ser maior que zero.")
  .max(VALOR_MAXIMO, "Valor alto demais.");
const data = z.iso.date("Informe a data.");
const id = z.int("Item inválido.").positive("Item inválido.");
const motivo = z
  .string("Informe o motivo.")
  .trim()
  .min(1, "Informe o motivo.")
  .max(200, "O motivo passa de 200 caracteres.");
const descricao = z
  .string("Escreva a descrição.")
  .trim()
  .min(1, "Escreva a descrição.")
  .max(200, "A descrição passa de 200 caracteres.");
const nomeDoServico = z
  .string("Escreva o nome do serviço.")
  .trim()
  .min(1, "Escreva o nome do serviço.")
  .max(NOME_DO_ITEM_MAXIMO, `O nome do serviço passa de ${NOME_DO_ITEM_MAXIMO} caracteres.`);
/** A service value may be zero (only success is charged, or a courtesy inside a bigger treatment). */
const valorDoItem = z.int("Informe o valor.").min(0, "Valor inválido.").max(VALOR_MAXIMO, "Valor alto demais.");

export const corpoDaCobranca = z
  .strictObject({
    chave,
    /** The contact's WhatsApp (`dados_cliente.telefone`). Not needed with `agendamentoId`. */
    phone: z.string().trim().min(1).max(60).optional(),
    agendamentoId: id.optional(),
    itens: z
      .array(z.strictObject({ nome: nomeDoServico, valor: valorDoItem }), "Informe o serviço.")
      .min(1, "Informe o serviço.")
      .max(ITENS_MAXIMO, `No máximo ${ITENS_MAXIMO} serviços.`),
    /** On the whole, below the sum of the services. */
    desconto: z.int("Desconto inválido.").min(0, "Desconto inválido.").max(VALOR_MAXIMO, "Valor alto demais.").optional(),
    descontoMotivo: z.string().trim().max(200, "O motivo passa de 200 caracteres.").nullish(),
    referencia: z.string().trim().max(80, "A referência passa de 80 caracteres.").nullish(),
    /** Installments summing exactly the services minus the discount. */
    parcelas: z.array(z.strictObject({ vencimento: data, valor: centavos })).max(PARCELAS_MAXIMO, "Parcelas demais."),
    exitoPercentual: z
      .number("Percentual inválido.")
      .refine(percentualValido, "O percentual vai de 0,01 a 100, com até duas casas.")
      .nullish(),
  })
  .refine((c) => c.phone !== undefined || c.agendamentoId !== undefined, "Escolha o contato.")
  .refine((c) => (c.desconto ?? 0) <= totalDosItens(c.itens), "O desconto passa do valor dos serviços.")
  .refine((c) => totalDosItens(c.itens) - (c.desconto ?? 0) > 0 || !!c.exitoPercentual, "Informe o valor da cobrança.")
  .refine(
    (c) => diferencaDaSoma(totalDosItens(c.itens) - (c.desconto ?? 0), c.parcelas) === 0,
    "A soma das parcelas é diferente do total.",
  );

export const corpoDoRecebimento = z
  .strictObject({
    chave,
    valor: centavos,
    pagoEm: data.optional(),
    forma: z.enum(FORMAS, "Escolha como foi pago."),
    /** A card split in installments: still one payment. */
    vezes: z.int().min(1).max(VEZES_MAXIMO, `No máximo ${VEZES_MAXIMO} vezes.`).optional(),
    observacao: z.string().trim().max(200, "A observação passa de 200 caracteres.").nullish(),
    parcelaId: id.optional(),
  })
  .refine((c) => (c.vezes ?? 1) === 1 || c.forma === "cartao_credito", "Só o cartão de crédito é em vezes.");

export const corpoDoEstorno = z.strictObject({ chave, recebimentoId: z.uuid("Pagamento inválido."), motivo });

export const corpoDoDesconto = z.strictObject({ chave, valor: centavos, motivo });

export const corpoDoServico = z.strictObject({ chave, nome: nomeDoServico, preco: centavos.nullable() });

export const corpoDaRemocaoDoServico = z.strictObject({ chave });

export const corpoDaRenegociacao = z.strictObject({
  chave,
  parcelas: z
    .array(z.strictObject({ vencimento: data, valor: centavos }))
    .min(1, "Informe as novas parcelas.")
    .max(PARCELAS_MAXIMO, "Parcelas demais."),
});

export const corpoDoCancelamento = z.strictObject({ chave, motivo });

export const corpoDoExito = z
  .strictObject({ chave, base: centavos.nullable(), vencimento: data.optional() })
  .refine((c) => c.base === null || c.vencimento !== undefined, "Informe o vencimento.");

export const corpoDoHorario = z.strictObject({
  chave,
  situacao: z.enum(["faltou", "sem_cobranca"]).nullable(),
});

export const corpoDaDespesa = z.strictObject({ chave, descricao, valor: centavos, vencimento: data });

export const corpoDaMudancaDaDespesa = z.discriminatedUnion(
  "acao",
  [
    z.strictObject({ acao: z.literal("editar"), chave, descricao, valor: centavos, vencimento: data }),
    z.strictObject({ acao: z.literal("pagar"), chave, pagoEm: data.optional() }),
    z.strictObject({ acao: z.literal("desfazer"), chave }),
    z.strictObject({ acao: z.literal("cancelar"), chave }),
  ],
  "Ação inválida.",
);

export const corpoDoEnvioDoComprovante = z.strictObject({
  tipo: z.enum(Object.keys(EXTENSAO_DO_COMPROVANTE) as [TipoDeComprovante, ...TipoDeComprovante[]], "Envie JPG, PNG, WebP ou PDF."),
  tamanho: z.int().positive("Arquivo vazio.").max(COMPROVANTE_MAX_BYTES, "O arquivo passa de 10 MB."),
});

export const corpoDoAnexo = z.strictObject({ chave, caminho: z.string("Arquivo inválido.").max(200) });
