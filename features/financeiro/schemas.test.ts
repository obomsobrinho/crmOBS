import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { recusa, RECUSAS } from "./erros";
import {
  corpoDaCobranca,
  corpoDaMudancaDaDespesa,
  corpoDoEnvioDoComprovante,
  corpoDoExito,
  corpoDoHorario,
  corpoDoRecebimento,
} from "./schemas";

const chave = "6f1c2a9e-1111-4222-8333-444455556666";
const motivo = (r: { success: boolean; error?: { issues: { message: string }[] } }) => (r.success ? null : r.error?.issues[0]?.message);

describe("charge body", () => {
  const base = { chave, phone: "5500911110000@s.whatsapp.net", descricao: "Serviço" };
  const parcelas = [{ tipo: "unica", vencimento: "2027-01-10", valor: 100 }];
  it("accepts every deal of O4 at once", () => {
    const r = corpoDaCobranca.safeParse({
      ...base,
      total: 100,
      parcelas,
      mensal: { valor: 500, primeiroVencimento: "2027-02-01", meses: null },
      exitoPercentual: 30,
    });
    expect(r.success).toBe(true);
  });
  it("says why it refuses", () => {
    expect(motivo(corpoDaCobranca.safeParse(base))).toBe("Informe o valor da cobrança.");
    expect(motivo(corpoDaCobranca.safeParse({ chave, descricao: "x", parcelas }))).toBe("Escolha o contato.");
    expect(motivo(corpoDaCobranca.safeParse({ ...base, total: 200, parcelas }))).toBe("A soma das parcelas é diferente do total.");
    expect(motivo(corpoDaCobranca.safeParse({ ...base, parcelas: [{ ...parcelas[0], valor: 0 }] }))).toBe("O valor precisa ser maior que zero.");
    expect(corpoDaCobranca.safeParse({ ...base, parcelas, client_id: "x" }).success).toBe(false);
  });
});

describe("other bodies", () => {
  it("payment needs a method and a real amount", () => {
    expect(motivo(corpoDoRecebimento.safeParse({ chave, valor: 1 }))).toBe("Escolha como foi pago.");
    expect(motivo(corpoDoRecebimento.safeParse({ chave, valor: 1.5, forma: "pix" }))).toBe("Informe o valor.");
    expect(corpoDoRecebimento.safeParse({ chave, valor: 1, forma: "pix", pagoEm: "2027-02-30" }).success).toBe(false);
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
    expect(corpoDoEnvioDoComprovante.safeParse({ tipo: "application/pdf", tamanho: 10 }).success).toBe(true);
    expect(motivo(corpoDoEnvioDoComprovante.safeParse({ tipo: "text/html", tamanho: 10 }))).toBe("Envie JPG, PNG, WebP ou PDF.");
    expect(motivo(corpoDoEnvioDoComprovante.safeParse({ tipo: "image/png", tamanho: 11 * 1024 * 1024 }))).toBe("O arquivo passa de 10 MB.");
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
