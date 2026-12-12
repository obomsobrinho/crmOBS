import { describe, expect, it } from "vitest";
import { prontaEm } from "./agrupamento";
import { chaveDoEvento } from "./chave-do-evento";
import { abreTurno, limparTexto, paraOModelo, textoDeMidiaNaoAberta } from "./entrada";
import { abandonada, atrasoDaParte, ehNossoEco, esperaAposRecusa } from "./envio";
import { aposFalha, cabeNaChamada } from "./falhas";
import { juntarLote } from "./lote";
import { mascarar } from "./mascarar";
import { podeFalar } from "./pode-falar";
import { decidirRodada, respostaAtrasada } from "./reinicios";
import type { Parte } from "./tipos";

const parte = (p: Partial<Parte>): Parte => ({
  id: 1, parte: 0, estado: "aceita", whatsappId: null, conteudo: "Oi!", enviandoEm: 0, ...p,
});

describe("grouping (6.3)", () => {
  it("waits 15 s, then 5 s of silence, at most 47 s", () => {
    expect(prontaEm(0, 0)).toBe(15_000);
    expect(prontaEm(0, 14_000)).toBe(19_000);
    expect(prontaEm(0, 46_000)).toBe(47_000);
  });
});

describe("input (6.2, F10, F11, F16)", () => {
  it("removes invisible characters and keeps the emoji joiner, \\n and \\t", () => {
    const invisiveis = [0x200b, 0x2060, 0xfeff, 0x202a, 0x2069, 7].map((c) => String.fromCharCode(c)).join("");
    const juntor = String.fromCharCode(0x200d);
    expect(limparTexto(`a${invisiveis}b\n\tc${juntor}d`)).toBe(`ab\n\tc${juntor}d`);
  });
  it("cuts at 4000 only for the model", () => {
    expect(paraOModelo("x".repeat(5000))).toHaveLength(4000);
  });
  it("sticker, location, contact and reaction open no turn", () => {
    expect(["sticker", "location", "contact", "reaction", "other"].some((t) => abreTurno(t as never))).toBe(false);
    expect(abreTurno("audio")).toBe(true);
  });
  it("video and document are told as not opened", () => {
    expect(textoDeMidiaNaoAberta("document", "olha", "a.pdf")).toBe(
      "olha\n\n[Documento enviado: a.pdf. O conteúdo não pôde ser lido.]",
    );
  });
  it("F10: the WhatsApp id is the key; without it, instance, number, time and content", () => {
    const base = { instancia: "i", numero: "n", horaDaMensagem: "1", conteudo: "oi" };
    expect(chaveDoEvento({ ...base, whatsappId: "ABC" })).toBe("ABC");
    expect(chaveDoEvento({ ...base, whatsappId: "" })).toBe(chaveDoEvento({ ...base, whatsappId: null }));
    expect(chaveDoEvento({ ...base, whatsappId: null })).not.toBe(chaveDoEvento({ ...base, whatsappId: null, conteudo: "ola" }));
  });
  it("F16: the same text twice stays twice in the batch", () => {
    expect(juntarLote(["oi", "oi", " ", "tudo bem?"])).toBe("oi \n oi \n tudo bem?");
  });
});

describe("masking (F13)", () => {
  it("masks a card that passes Luhn, spaced or not", () => {
    expect(mascarar("cartão 4111 1111 1111 1111 ok")).toBe("cartão **** 1111 ok");
    expect(mascarar("4111111111111112")).toBe("4111111111111112");
  });
  it("masks passwords and keeps CPF and plain talk", () => {
    expect(mascarar("minha senha é abc")).toBe("minha senha é [senha]");
    expect(mascarar("senha do wifi: casa")).toBe("senha do wifi: [senha]");
    expect(mascarar("PIN 4321")).toBe("PIN [senha]");
    expect(mascarar("esqueci a senha, me ajuda")).toBe("esqueci a senha, me ajuda");
    expect(mascarar("cpf 123.456.789-09")).toBe("cpf 123.456.789-09");
  });
});

describe("can the AI speak? (7.1)", () => {
  it("answers in the order of the spec", () => {
    expect(podeFalar({})).toEqual({ pode: true });
    expect(podeFalar({ pessoaAtendendo: true, bloqueada: true })).toEqual({ pode: false, motivo: "assinatura" });
    expect(podeFalar({ pessoaAtendendo: true, noTetoPorHora: true })).toEqual({ pode: false, motivo: "pessoa_atendendo" });
  });
});

describe("restarts and lateness", () => {
  const r = { versaoLida: 1, versaoAtual: 2, reinicios: 0, pessoaAssumiu: false };
  it("D29 thinks again up to 3 times, then sends", () => {
    expect(decidirRodada(r)).toBe("repensar");
    expect(decidirRodada({ ...r, reinicios: 2 })).toBe("repensar");
    expect(decidirRodada({ ...r, reinicios: 3 })).toBe("enviar");
  });
  it("D30 a person taking over discards", () => {
    expect(decidirRodada({ ...r, pessoaAssumiu: true })).toBe("descartar");
  });
  it("D21 and D26: a late message is answered and may get an apology", () => {
    expect(respostaAtrasada(0, 31 * 60_000)).toBe(true);
    expect(respostaAtrasada(0, 29 * 60_000)).toBe(false);
  });
});

describe("failures (6.5, F5, F3)", () => {
  const fora = { classe: "fora" as const, ordemDoTime: false, desdeAPrimeiraMs: 0 };
  it("outside: growing waits up to 5 min, request once at the 3rd, stops at 30 min", () => {
    expect(aposFalha({ ...fora, falhas: 1 })).toEqual({ acao: "tentar", esperaMs: 10_000, abrirPedido: false });
    expect(aposFalha({ ...fora, falhas: 3 }).abrirPedido).toBe(true);
    expect(aposFalha({ ...fora, falhas: 4 }).abrirPedido).toBe(false);
    expect(aposFalha({ ...fora, falhas: 9 }).esperaMs).toBe(300_000);
    expect(aposFalha({ ...fora, falhas: 9, desdeAPrimeiraMs: 1_800_000 })).toEqual({ acao: "desistir", esperaMs: 0, abrirPedido: false });
    expect(aposFalha({ ...fora, falhas: 2, desdeAPrimeiraMs: 1_800_000 }).abrirPedido).toBe(true);
  });
  it("a team order never expires", () => {
    expect(aposFalha({ ...fora, falhas: 20, ordemDoTime: true, desdeAPrimeiraMs: 9_000_000 }).acao).toBe("tentar");
  });
  it("ours: 4 attempts", () => {
    expect(aposFalha({ ...fora, classe: "nossa", falhas: 3 }).esperaMs).toBe(120_000);
    expect(aposFalha({ ...fora, classe: "nossa", falhas: 4 })).toEqual({ acao: "desistir", esperaMs: 0, abrirPedido: true });
  });
  it("a stage only starts when it fits", () => {
    expect(cabeNaChamada("cerebro", 210_000)).toBe(true);
    expect(cabeNaChamada("cerebro", 210_001)).toBe(false);
  });
});

describe("sender (10.3)", () => {
  it("D25: 10 s, 1 min, 5 min, then tell the company", () => {
    expect([1, 2, 3, 4].map(esperaAposRecusa)).toEqual([10_000, 60_000, 300_000, null]);
  });
  it("D24/F2: enviando for more than 60 s is abandoned", () => {
    expect(abandonada(parte({ estado: "enviando" }), 60_001)).toBe(true);
    expect(abandonada(parte({ estado: "enviando" }), 60_000)).toBe(false);
  });
  it("our echo, by id or by exact text in the last 2 minutes", () => {
    expect(ehNossoEco({ whatsappId: "A", texto: "x" }, [parte({ whatsappId: "A" })], 500_000)).toBe(true);
    expect(ehNossoEco({ whatsappId: "B", texto: "Oi!" }, [parte({ whatsappId: "A" })], 0)).toBe(false);
    expect(ehNossoEco({ whatsappId: "B", texto: "Oi!" }, [parte({ estado: "enviando" })], 1_000)).toBe(true);
    expect(ehNossoEco({ whatsappId: null, texto: "Oi!" }, [parte({})], 121_000)).toBe(false);
    expect(ehNossoEco({ whatsappId: null, texto: "Oi!" }, [parte({ estado: "pendente" })], 0)).toBe(false);
  });
  it("keeps the delays of today", () => {
    expect(atrasoDaParte({ indice: 1, tipo: "texto", deOrientacao: false })).toEqual({ antesMs: 1000, digitandoMs: 2500 });
    expect(atrasoDaParte({ indice: 0, tipo: "midia", deOrientacao: false })).toEqual({ antesMs: 0, digitandoMs: 1500 });
    expect(atrasoDaParte({ indice: 1, tipo: "texto", deOrientacao: true })).toEqual({ antesMs: 0, digitandoMs: 0 });
  });
});
