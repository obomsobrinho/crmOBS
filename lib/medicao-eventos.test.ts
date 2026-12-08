import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { definirMedicaoAtiva, esvaziarFila, registrarEvento, registrarPrimeiraConexao } from "./medicao-eventos";

// O navegador de mentira: só o que o módulo toca (window.gtag, window.fbq, localStorage).
type Chamada = unknown[];
function navegador() {
  const gtag: Chamada[] = [];
  const fbq: Chamada[] = [];
  const guardado = new Map<string, string>();
  const janela: Record<string, unknown> = {};
  vi.stubGlobal("window", janela);
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => guardado.get(k) ?? null,
    setItem: (k: string, v: string) => void guardado.set(k, v),
  });
  return {
    gtag,
    fbq,
    guardado,
    carregarGa: () => (janela.gtag = (...a: unknown[]) => void gtag.push(a)),
    carregarPixel: () => (janela.fbq = (...a: unknown[]) => void fbq.push(a)),
  };
}

beforeEach(() => definirMedicaoAtiva(null));
afterEach(() => {
  definirMedicaoAtiva(null);
  vi.unstubAllGlobals();
});

describe("registrar evento do funil", () => {
  it("medição desligada (sem aceite, tela não medida ou sem IDs): nada sai e devolve false", () => {
    const n = navegador();
    n.carregarGa();
    n.carregarPixel();
    expect(registrarEvento({ tipo: "cadastro" })).toBe(false);
    expect(n.gtag).toEqual([]);
    expect(n.fbq).toEqual([]);
  });

  it("ativa e com os dois carregados: sign_up no GA4 e CompleteRegistration no Pixel", () => {
    const n = navegador();
    n.carregarGa();
    n.carregarPixel();
    definirMedicaoAtiva({ ga: true, pixel: true });
    expect(registrarEvento({ tipo: "cadastro" })).toBe(true);
    expect(n.gtag).toEqual([["event", "sign_up", { method: "email" }]]);
    expect(n.fbq).toEqual([["track", "CompleteRegistration"]]);
  });

  it("o passo da montagem vai só ao GA4, com número e nome", () => {
    const n = navegador();
    n.carregarGa();
    n.carregarPixel();
    definirMedicaoAtiva({ ga: true, pixel: true });
    registrarEvento({ tipo: "passo_da_montagem", passo: 1, nome: "quem" });
    expect(n.gtag).toEqual([["event", "montagem_passo", { passo: 1, nome: "quem" }]]);
    expect(n.fbq).toEqual([]);
  });

  it("o passo 1 nasce antes dos scripts: espera na fila e sai quando os dois carregam", () => {
    const n = navegador();
    definirMedicaoAtiva({ ga: true, pixel: true });
    expect(registrarEvento({ tipo: "passo_da_montagem", passo: 1, nome: "quem" })).toBe(true);
    expect(n.gtag).toEqual([]);
    n.carregarGa();
    expect(esvaziarFila()).toBe(false); // falta o Pixel
    n.carregarPixel();
    expect(esvaziarFila()).toBe(true);
    expect(n.gtag).toEqual([["event", "montagem_passo", { passo: 1, nome: "quem" }]]);
    expect(esvaziarFila()).toBe(true);
    expect(n.gtag).toHaveLength(1); // não repete
  });

  it("a medição ficou desligada (recusou, ou a tela não mede): o que esperava na fila cai", () => {
    const n = navegador();
    definirMedicaoAtiva({ ga: true, pixel: false });
    registrarEvento({ tipo: "cadastro" });
    definirMedicaoAtiva(null);
    n.carregarGa();
    definirMedicaoAtiva({ ga: true, pixel: false });
    esvaziarFila();
    expect(n.gtag).toEqual([]);
  });

  it("só o GA4 configurado: o Pixel não é esperado nem chamado", () => {
    const n = navegador();
    n.carregarGa();
    definirMedicaoAtiva({ ga: true, pixel: false });
    registrarEvento({ tipo: "whatsapp_conectado" });
    expect(n.gtag).toEqual([["event", "whatsapp_conectado", {}]]);
    expect(n.fbq).toEqual([]);
  });
});

describe("WhatsApp conectado, só na primeira vez da empresa", () => {
  it("manda WhatsAppConectado (custom) uma vez e lembra", () => {
    const n = navegador();
    n.carregarGa();
    n.carregarPixel();
    definirMedicaoAtiva({ ga: true, pixel: true });
    expect(registrarPrimeiraConexao("c1", "pedida_nesta_tela")).toBe(true);
    expect(registrarPrimeiraConexao("c1", "pedida_nesta_tela")).toBe(false);
    expect(n.gtag).toEqual([["event", "whatsapp_conectado", {}]]);
    expect(n.fbq).toEqual([["trackCustom", "WhatsAppConectado"]]);
    // outra empresa no mesmo navegador conta como a primeira dela
    expect(registrarPrimeiraConexao("c2", "pedida_nesta_tela")).toBe(true);
  });
  it("WhatsApp que já estava aberto (a checagem periódica achou, ninguém pediu o QR nesta tela) não conta nem marca", () => {
    const n = navegador();
    n.carregarGa();
    n.carregarPixel();
    definirMedicaoAtiva({ ga: true, pixel: true });
    expect(registrarPrimeiraConexao("c1", "ja_estava_aberta")).toBe(false);
    expect(n.gtag).toEqual([]);
    expect(n.fbq).toEqual([]);
    expect(n.guardado.size).toBe(0);
    // a conexão de verdade, depois de pedir o QR nesta tela, ainda conta
    expect(registrarPrimeiraConexao("c1", "pedida_nesta_tela")).toBe(true);
    expect(n.gtag).toEqual([["event", "whatsapp_conectado", {}]]);
  });
  it("sem aceite não manda e não marca: uma visita futura com aceite ainda conta", () => {
    const n = navegador();
    expect(registrarPrimeiraConexao("c1", "pedida_nesta_tela")).toBe(false);
    expect(n.guardado.size).toBe(0);
    n.carregarGa();
    definirMedicaoAtiva({ ga: true, pixel: false });
    expect(registrarPrimeiraConexao("c1", "pedida_nesta_tela")).toBe(true);
  });
});
