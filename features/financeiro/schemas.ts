import { z } from "zod";
import {
  COMPROVANTE_MAX_BYTES,
  EXTENSAO_DO_COMPROVANTE,
  FORMAS,
  MESES_MAXIMO,
  PARCELAS_MAXIMO,
  VALOR_MAXIMO,
  diferencaDaSoma,
  percentualValido,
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
  .string("Escreva o que foi feito ou combinado.")
  .trim()
  .min(1, "Escreva o que foi feito ou combinado.")
  .max(200, "A descrição passa de 200 caracteres.");

export const corpoDaCobranca = z
  .strictObject({
    chave,
    /** The contact's WhatsApp (`dados_cliente.telefone`). Not needed with `agendamentoId`. */
    phone: z.string().trim().min(1).max(60).optional(),
    agendamentoId: id.optional(),
    descricao,
    referencia: z.string().trim().max(80, "A referência passa de 80 caracteres.").nullish(),
    total: centavos.optional(),
    parcelas: z
      .array(z.strictObject({ tipo: z.enum(["unica", "entrada", "parcela"]), vencimento: data, valor: centavos }))
      .max(PARCELAS_MAXIMO + 1, "Parcelas demais.")
      .optional(),
    mensal: z
      .strictObject({
        valor: centavos,
        primeiroVencimento: data,
        meses: z.int().min(1).max(MESES_MAXIMO, `No máximo ${MESES_MAXIMO} meses.`).nullable(),
      })
      .nullish(),
    exitoPercentual: z
      .number("Percentual inválido.")
      .refine(percentualValido, "O percentual vai de 0,01 a 100, com até duas casas.")
      .nullish(),
  })
  .refine((c) => c.phone !== undefined || c.agendamentoId !== undefined, "Escolha o contato.")
  .refine((c) => (c.parcelas?.length ?? 0) > 0 || !!c.mensal || !!c.exitoPercentual, "Informe o valor da cobrança.")
  .refine(
    (c) => c.total === undefined || diferencaDaSoma(c.total, c.parcelas ?? []) === 0,
    "A soma das parcelas é diferente do total.",
  );

export const corpoDoRecebimento = z.strictObject({
  chave,
  valor: centavos,
  pagoEm: data.optional(),
  forma: z.enum(FORMAS, "Escolha como foi pago."),
  observacao: z.string().trim().max(200, "A observação passa de 200 caracteres.").nullish(),
  parcelaId: id.optional(),
});

export const corpoDoEstorno = z.strictObject({ chave, recebimentoId: z.uuid("Pagamento inválido."), motivo });

export const corpoDoDesconto = z.strictObject({ chave, parcelaId: id, valor: centavos, motivo });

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

export const corpoDoEncerramento = z.strictObject({ chave, aPartir: data });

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
