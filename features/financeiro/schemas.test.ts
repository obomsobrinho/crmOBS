import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { recusa, RECUSAS } from "./erros";
import {
  corpoDaCobranca,
  corpoDaCorrecao,
  corpoDaMudancaDaDespesa,
  corpoDoEnvioDoComprovante,
  corpoDoExito,
  corpoDoHorario,
  corpoDoRecebimento,
} from "./schemas";

const chave = "6f1c2a9e-1111-4222-8333-444455556666";
const motivo = (r: { success: boolean; error?: { issues: { message: string }[] } }) => (r.success ? null : r.error?.issues[0]?.message);

describe("charge body", () => {
  const base = { chave, phone: "5500911110000@s.whatsapp.net", itens: [{ nome: "Serviço", valor: 1000 }] };
  const parcelas = [{ vencimento: "2027-01-10", valor: 1000 }];
  it("accepts services, discount, parts and success at once", () => {
    const r = corpoDaCobranca.safeParse({
      ...base,
      itens: [...base.itens, { nome: "Outro", valor: 0 }],
      desconto: 200,
      descontoMotivo: "cortesia",
      parcelas: [{ vencimento: "2027-01-10", valor: 800 }],
      exitoPercentual: 30,
    });
    expect(r.success).toBe(true);
  });
  it("says why it refuses", () => {
    expect(motivo(corpoDaCobranca.safeParse({ ...base, parcelas: [] }))).toBe("A soma das parcelas é diferente do total.");
    expect(motivo(corpoDaCobranca.safeParse({ ...base, chave, phone: undefined, parcelas }))).toBe("Escolha o contato.");
    expect(motivo(corpoDaCobranca.safeParse({ ...base, itens: [], parcelas }))).toBe("Informe o serviço.");
    expect(motivo(corpoDaCobranca.safeParse({ ...base, desconto: 1001, parcelas }))).toBe("O desconto passa do valor dos serviços.");
    // Worth zero (all courtesy) is a record with no parts.
    expect(corpoDaCobranca.safeParse({ ...base, itens: [{ nome: "x", valor: 0 }], parcelas: [] }).success).toBe(true);
    expect(corpoDaCobranca.safeParse({ ...base, desconto: 1000, parcelas: [] }).success).toBe(true);
    // "Corrigir" never takes a contact nor an appointment.
    const correcao = { chave, itens: base.itens, parcelas };
    expect(corpoDaCorrecao.safeParse(correcao).success).toBe(true);
    expect(corpoDaCorrecao.safeParse({ ...correcao, phone: base.phone }).success).toBe(false);
    expect(corpoDaCobranca.safeParse({ ...base, parcelas, client_id: "x" }).success).toBe(false);
  });
  it("refuses a down payment equal to or above the total", () => {
    const com = (...valores: number[]) =>
      corpoDaCobranca.safeParse({ ...base, parcelas: valores.map((valor) => ({ vencimento: "2027-01-10", valor })) });
    expect(motivo(com(1000, 0))).toBe("O valor precisa ser maior que zero.");
    expect(motivo(com(1500, 500))).toBe("A soma das parcelas é diferente do total.");
    expect(com(1500, -500).success).toBe(false);
  });
});

describe("other bodies", () => {
  it("payment needs a method and a real amount", () => {
    expect(motivo(corpoDoRecebimento.safeParse({ chave, valor: 1 }))).toBe("Escolha como foi pago.");
    expect(motivo(corpoDoRecebimento.safeParse({ chave, valor: 1.5, forma: "pix" }))).toBe("Informe o valor.");
    expect(corpoDoRecebimento.safeParse({ chave, valor: 1, forma: "pix", pagoEm: "2027-02-30" }).success).toBe(false);
    expect(corpoDoRecebimento.safeParse({ chave, valor: 1, forma: "cartao_credito", vezes: 3 }).success).toBe(true);
    expect(motivo(corpoDoRecebimento.safeParse({ chave, valor: 1, forma: "pix", vezes: 3 }))).toBe("Só o cartão de crédito é em vezes.");
  });
  it("success needs a date with a base; absence of answer is null", () => {
    expect(motivo(corpoDoExito.safeParse({ chave, base: 100 }))).toBe("Informe o vencimento.");
    expect(corpoDoExito.safeParse({ chave, base: null }).success).toBe(true);
    expect(corpoDoHorario.safeParse({ chave, situacao: null }).success).toBe(true);
    expect(corpoDoHorario.safeParse({ chave, situacao: "outra" }).success).toBe(false);
  });
  it("payable actions and receipt files", () => {
    expect(corpoDaMudancaDaDespesa.safeParse({ acao: "pagar", chave }).success).toBe(true);
    expect(motivo(corpoDaMudancaDaDespesa.safeParse({ acao: "apagar", chave }))).toBe("Ação inválida.");
    expect(corpoDoEnvioDoComprovante.safeParse({ chave, tipo: "application/pdf", tamanho: 10 }).success).toBe(true);
    expect(motivo(corpoDoEnvioDoComprovante.safeParse({ chave, tipo: "text/html", tamanho: 10 }))).toBe("Envie JPG, PNG, WebP ou PDF.");
    expect(motivo(corpoDoEnvioDoComprovante.safeParse({ chave, tipo: "image/png", tamanho: 11 * 1024 * 1024 }))).toBe("O arquivo passa de 10 MB.");
  });
});

describe("error map", () => {
  it("every code raised by the SQL has a status and a sentence", () => {
    const pasta = "supabase/migrations";
    const codigos = readdirSync(pasta)
      .filter((n) => n.includes("_financeiro_"))
      .flatMap((n) => [...readFileSync(`${pasta}/${n}`, "utf8").matchAll(/raise exception '([a-z_]+)'/g)].map((m) => m[1]));
    expect(codigos.length).toBeGreaterThan(20);
    expect(codigos.filter((c) => !(c in RECUSAS))).toEqual([]);
  });
  it("fills the amount in the sentence", () => {
    expect(recusa("valor_acima", "1050")).toEqual({ status: 422, frase: "O valor passa do que falta: R$ 10,50." });
    expect(recusa("soma_diferente", "-100").frase).toBe("A soma não fecha: sobram R$ 1,00.");
  });
});
