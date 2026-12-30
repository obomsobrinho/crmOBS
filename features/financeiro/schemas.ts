import { z } from "zod";
import { DURACAO_MAX, DURACAO_MIN } from "@/lib/agenda";
import {
  COMPROVANTE_MAX_BYTES,
  EXTENSAO_DO_COMPROVANTE,
  FORMAS,
  ITENS_MAXIMO,
  NOME_DA_FORMA_MAXIMO,
  NOME_DO_ITEM_MAXIMO,
  PARCELAS_MAXIMO,
  TEXTOS_DO_SERVICO,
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

/** What a charge is made of (creation and "Corrigir"). */
const conteudoDaCobranca = z
  .strictObject({
    chave,
    itens: z
      .array(z.strictObject({ nome: nomeDoServico, valor: valorDoItem }), "Informe o serviço.")
      .min(1, "Informe o serviço.")
      .max(ITENS_MAXIMO, `No máximo ${ITENS_MAXIMO} serviços.`),
    /** On the whole, up to the sum of the services (all of it is a courtesy: worth zero, no parts). */
    desconto: z.int("Desconto inválido.").min(0, "Desconto inválido.").max(VALOR_MAXIMO, "Valor alto demais.").optional(),
    descontoMotivo: z.string().trim().max(200, "O motivo passa de 200 caracteres.").nullish(),
    referencia: z.string().trim().max(80, "A referência passa de 80 caracteres.").nullish(),
    /** Installments summing exactly the services minus the discount. */
    parcelas: z.array(z.strictObject({ vencimento: data, valor: centavos })).max(PARCELAS_MAXIMO, "Parcelas demais."),
    exitoPercentual: z
      .number("Percentual inválido.")
      .refine(percentualValido, "O percentual vai de 0,01 a 100, com até duas casas.")
      .nullish(),
  });

type Conteudo = z.infer<typeof conteudoDaCobranca>;
const descontoCabe = (c: Conteudo) => (c.desconto ?? 0) <= totalDosItens(c.itens);
const somaFecha = (c: Conteudo) => diferencaDaSoma(totalDosItens(c.itens) - (c.desconto ?? 0), c.parcelas) === 0;
const DESCONTO_ACIMA = "O desconto passa do valor dos serviços.";
const SOMA_DIFERENTE = "A soma das parcelas é diferente do total.";

/** How the money came: the method, and in how many times a credit card was split (still one payment). */
const comoFoiPago = {
  valor: centavos,
  pagoEm: data.optional(),
  forma: z.enum([...FORMAS, "personalizada"], "Escolha como foi pago."),
  /** The custom method, only with `personalizada`. */
  formaId: id.optional(),
  vezes: z.int().min(1).max(VEZES_MAXIMO, `No máximo ${VEZES_MAXIMO} vezes.`).optional(),
};
const vezesSoNoCredito = (c: { vezes?: number; forma: string }) => (c.vezes ?? 1) === 1 || c.forma === "cartao_credito";
const VEZES_SO_NO_CREDITO = "Só o cartão de crédito é em vezes.";
const formaCompleta = (c: { forma: string; formaId?: number }) => (c.forma === "personalizada") === (c.formaId !== undefined);
const FORMA_INCOMPLETA = "Escolha como foi pago.";

export const corpoDaCobranca = conteudoDaCobranca
  .safeExtend({
    /** "Pagou agora": recorded with the charge, in the same transaction. */
    pagamento: z
      .strictObject(comoFoiPago)
      .refine(vezesSoNoCredito, VEZES_SO_NO_CREDITO)
      .refine(formaCompleta, FORMA_INCOMPLETA)
      .optional(),
    /** The contact's WhatsApp (`dados_cliente.telefone`). Not needed with `agendamentoId`. */
    phone: z.string().trim().min(1).max(60).optional(),
    agendamentoId: id.optional(),
  })
  .refine((c) => c.phone !== undefined || c.agendamentoId !== undefined, "Escolha o contato.")
  .refine(descontoCabe, DESCONTO_ACIMA)
  .refine(somaFecha, SOMA_DIFERENTE);

/** "Corrigir": the contact and the appointment stay the ones of the old charge. */
export const corpoDaCorrecao = conteudoDaCobranca.refine(descontoCabe, DESCONTO_ACIMA).refine(somaFecha, SOMA_DIFERENTE);

export const corpoDoRecebimento = z
  .strictObject({
    chave,
    ...comoFoiPago,
    observacao: z.string().trim().max(200, "A observação passa de 200 caracteres.").nullish(),
    parcelaId: id.optional(),
  })
  .refine(vezesSoNoCredito, VEZES_SO_NO_CREDITO)
  .refine(formaCompleta, FORMA_INCOMPLETA);

export const corpoDoEstorno = z.strictObject({ chave, recebimentoId: z.uuid("Pagamento inválido."), motivo });

export const corpoDoDesconto = z.strictObject({ chave, valor: centavos, motivo });

const duracao = `A duração vai de ${DURACAO_MIN} a ${DURACAO_MAX} minutos.`;

const textoDoServico = (maximo: number) => z.string().trim().max(maximo, `O texto passa de ${maximo} caracteres.`).optional();

/** Create and edit; an absent text keeps what is stored, an empty one clears it. `naAgenda` and `duracaoMin` absent keep what is stored; `preco` null is "no price". */
export const corpoDoServico = z.strictObject({
  chave,
  nome: nomeDoServico,
  preco: centavos.nullable(),
  naAgenda: z.boolean().optional(),
  duracaoMin: z.int(duracao).min(DURACAO_MIN, duracao).max(DURACAO_MAX, duracao).optional(),
  descricao: textoDoServico(TEXTOS_DO_SERVICO.descricao),
  inclui: textoDoServico(TEXTOS_DO_SERVICO.inclui),
  combinarAntes: textoDoServico(TEXTOS_DO_SERVICO.combinarAntes),
});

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

/** "Faltou" or "Já incluso" (in a charge of the contact); null undoes. */
export const corpoDoHorario = z
  .strictObject({
    chave,
    situacao: z.enum(["faltou", "incluso"], "Situação inválida.").nullable(),
    cobrancaId: id.optional(),
  })
  .refine((c) => (c.situacao === "incluso") === (c.cobrancaId !== undefined), "Escolha a cobrança.");

/** The ready methods that are on, and the card installments limit. Owner only. */
export const corpoDasFormas = z.strictObject({
  chave,
  formas: z.array(z.enum(FORMAS, "Forma de pagamento inválida."), "Forma de pagamento inválida.").max(FORMAS.length),
  vezesMaximo: z.int("Limite inválido.").min(1, "Limite inválido.").max(VEZES_MAXIMO, `No máximo ${VEZES_MAXIMO} vezes.`),
});

/** A custom method: create, rename, turn off and on. Owner only. */
export const corpoDaForma = z.strictObject({
  chave,
  nome: z
    .string("Escreva o nome da forma de pagamento.")
    .trim()
    .min(1, "Escreva o nome da forma de pagamento.")
    .max(NOME_DA_FORMA_MAXIMO, `O nome passa de ${NOME_DA_FORMA_MAXIMO} caracteres.`),
  ativa: z.boolean(),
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
  /** The same key as the confirmation: a retry gets the same path. */
  chave,
  tipo: z.enum(Object.keys(EXTENSAO_DO_COMPROVANTE) as [TipoDeComprovante, ...TipoDeComprovante[]], "Envie JPG, PNG, WebP ou PDF."),
  tamanho: z.int().positive("Arquivo vazio.").max(COMPROVANTE_MAX_BYTES, "O arquivo passa de 10 MB."),
});

export const corpoDoAnexo = z.strictObject({ chave, caminho: z.string("Arquivo inválido.").max(200) });
