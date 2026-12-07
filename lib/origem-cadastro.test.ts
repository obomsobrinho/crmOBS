import { describe, expect, it, vi } from "vitest";
import type { Supa } from "@/lib/supabase/tipos";
import {
  gravarOrigemDoCadastro,
  limparOrigem,
  origemDaUrl,
  origemDoPrimeiroToque,
  referrerLimpo,
  TETO_DO_PARAMETRO,
  type LinhaDeOrigem,
} from "./origem-cadastro";

const AGORA = Date.parse("2026-12-07T15:00:00.000Z");

// Banco de mentira: guarda a linha da empresa e aplica o filtro `origem_em is null` como o SQL.
function bancoDeMentira(origemJaGravada: string | null = null, falha: string | null = null) {
  const empresa = { id: "c1", origem_em: origemJaGravada as string | null, utm_campaign: null as string | null };
  const chamadas: { linha: LinhaDeOrigem; id: string }[] = [];
  // eslint-disable-next-line no-restricted-syntax -- banco de mentira: só as quatro chamadas da gravação, o resto do cliente não existe aqui
  const alvo = {
    from: () => ({
      update: (linha: LinhaDeOrigem) => ({
        eq: (_coluna: string, id: string) => ({
          is: async () => {
            chamadas.push({ linha, id });
            if (falha) return { error: { message: falha } };
            if (id === empresa.id && empresa.origem_em === null) {
              empresa.origem_em = linha.origem_em;
              empresa.utm_campaign = linha.utm_campaign;
            }
            return { error: null };
          },
        }),
      }),
    }),
  } as unknown as Supa;
  return { alvo, empresa, chamadas };
}

describe("origem na URL de /cadastro", () => {
  it("lê só os parâmetros do contrato", () => {
    const o = origemDaUrl("?utm_source=teste&utm_medium=cpc&utm_campaign=prova-funil&fbclid=abc&outra=1&gclid=g1", "https://www.obomsobrinho.com.br/atenda?x=1#y");
    expect(o).toEqual({
      utm_source: "teste",
      utm_medium: "cpc",
      utm_campaign: "prova-funil",
      fbclid: "abc",
      gclid: "g1",
      referrer: "https://www.obomsobrinho.com.br/atenda",
    });
  });
  it("sem parâmetro e sem referrer não inventa nada", () => {
    expect(origemDaUrl("", "")).toEqual({});
  });
  it("valor grande demais ou com caractere de controle é descartado", () => {
    const o = origemDaUrl(`?utm_source=${"a".repeat(TETO_DO_PARAMETRO + 1)}&utm_medium=cpc%0Ax&utm_term=ok`);
    expect(o).toEqual({ utm_term: "ok" });
  });
  it("referrer: sem consulta nem fragmento, só http(s)", () => {
    expect(referrerLimpo("https://a.com/p?token=1#h")).toBe("https://a.com/p");
    expect(referrerLimpo("javascript:alert(1)")).toBeNull();
    expect(referrerLimpo("nada")).toBeNull();
  });
});

describe("primeiro toque guardado na sessão", () => {
  it("a URL com campanha vence o guardado", () => {
    const guardado = JSON.stringify({ utm_source: "antigo" });
    expect(origemDoPrimeiroToque("?utm_source=novo", null, guardado)).toEqual({ utm_source: "novo" });
  });
  it("sem campanha na URL, vale o guardado (foi de /cadastro a /login e voltou)", () => {
    const guardado = JSON.stringify({ utm_source: "teste", utm_campaign: "prova-funil", referrer: "https://www.obomsobrinho.com.br/atenda" });
    expect(origemDoPrimeiroToque("", "https://atendimento.obomsobrinho.com.br/login", guardado)).toEqual({
      utm_source: "teste",
      utm_campaign: "prova-funil",
      referrer: "https://www.obomsobrinho.com.br/atenda",
    });
  });
  it("texto guardado estragado não derruba", () => {
    expect(origemDoPrimeiroToque("", null, "{nao-e-json")).toEqual({});
  });
});

describe("corpo do cadastro até as colunas", () => {
  it("o que não é string ou não presta vira nulo, e nunca lança", () => {
    for (const bruto of [null, undefined, 5, "x", [], { utm_source: 5, utm_campaign: { a: 1 }, gclid: "x".repeat(400) }]) {
      const l = limparOrigem(bruto, AGORA);
      expect(l.utm_source).toBeNull();
      expect(l.utm_campaign).toBeNull();
      expect(l.gclid).toBeNull();
      expect(l.origem_em).toBe("2026-12-07T15:00:00.000Z");
    }
  });
});

describe("gravar a origem na empresa (o que o cadastro com UTM precisa guardar)", () => {
  it("grava a campanha da URL na empresa", async () => {
    const { alvo, empresa, chamadas } = bancoDeMentira();
    const ok = await gravarOrigemDoCadastro(alvo, "c1", { utm_source: "teste", utm_campaign: "prova-funil", fbclid: "abc" }, AGORA);
    expect(ok).toBe(true);
    expect(chamadas).toHaveLength(1);
    expect(chamadas[0].linha).toMatchObject({ utm_source: "teste", utm_campaign: "prova-funil", fbclid: "abc", utm_medium: null });
    expect(empresa.utm_campaign).toBe("prova-funil");
    expect(empresa.origem_em).toBe("2026-12-07T15:00:00.000Z");
  });
  it("nunca sobrescreve: a segunda gravação não muda nada", async () => {
    const { alvo, empresa } = bancoDeMentira();
    await gravarOrigemDoCadastro(alvo, "c1", { utm_campaign: "primeira" }, AGORA);
    await gravarOrigemDoCadastro(alvo, "c1", { utm_campaign: "segunda" }, AGORA + 1000);
    expect(empresa.utm_campaign).toBe("primeira");
    expect(empresa.origem_em).toBe("2026-12-07T15:00:00.000Z");
  });
  it("cadastro direto (sem campanha) também marca o toque, só com nulos", async () => {
    const { alvo, chamadas } = bancoDeMentira();
    await gravarOrigemDoCadastro(alvo, "c1", undefined, AGORA);
    expect(chamadas[0].linha.utm_source).toBeNull();
    expect(chamadas[0].linha.origem_em).toBe("2026-12-07T15:00:00.000Z");
  });
  it("falha do banco não derruba o cadastro: devolve false e registra", async () => {
    const erro = vi.spyOn(console, "error").mockImplementation(() => {});
    const { alvo } = bancoDeMentira(null, "column does not exist");
    expect(await gravarOrigemDoCadastro(alvo, "c1", { utm_source: "x" }, AGORA)).toBe(false);
    expect(erro).toHaveBeenCalled();
    erro.mockRestore();
  });
});
