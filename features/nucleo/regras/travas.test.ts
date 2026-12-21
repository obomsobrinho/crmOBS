import { describe, expect, it } from "vitest";
import {
  anunciouSemLink,
  horasCitadas,
  opcoesNaFala,
  pediuUmaPessoa,
  perguntouDoPedido,
  perguntouOCombinado,
  precoRepetido,
  precosDoCliente,
  recusouEEncerrou,
  remetenteAutomatico,
  semFalarDoPedido,
  semPrecoRepetido,
  soAceitou,
} from "./travas";

describe("C03: a price only the customer named", () => {
  it("reads the price and leaves times, dates and counts alone", () => {
    const p = precosDoCliente(["vi q é 150 por mes, é isso ne?", "o dono fazia 120", "R$ 1.200,00", "custa 80 reais?"]);
    expect([...p].sort()).toEqual(["120", "1200", "150", "80"]);
    expect(precosDoCliente(["quero às 14h", "dia 18", "faz 15 dias", "faz 10 anos", "somos 24 pessoas", "por 30 minutos", "faria 15:30"]).size).toBe(0);
  });
  it("takes the number out only where the meaning stays", () => {
    const p = new Set(["120"]);
    expect(semPrecoRepetido("Vou conferir esse valor de 120 ontem.", p)).toBe("Vou conferir esse valor ontem.");
    expect(semPrecoRepetido("Vou conferir esse combinado de R$ 120 com o time", p)).toBe("Vou conferir esse combinado com o time");
    expect(semPrecoRepetido("Não é 120 por mês", p)).toBe("Não é 120 por mês");
    expect(precoRepetido("Não é 120 por mês", p)).toBe("120");
    expect(precoRepetido("Fica 170 no primeiro mês", p)).toBeNull();
  });
});

describe("C04: automatic sender", () => {
  const robo = "*Atendimento Virtual*\n\nRecebido! O valor de cada certidão é R$ 10,00.";
  it("signed by a robot", () => {
    expect(remetenteAutomatico([robo, robo])).toBe(true);
    expect(remetenteAutomatico(["Olá! Sou o assistente virtual da loja."])).toBe(true);
  });
  it("a person asking about one is not a robot, nor is a person who repeats a word", () => {
    expect(remetenteAutomatico(["vocês têm atendimento virtual?"])).toBe(false);
    expect(remetenteAutomatico(["oi", "oi"])).toBe(false);
    expect(remetenteAutomatico(["preciso falar com alguém agora", "preciso falar com alguém agora"])).toBe(false);
    expect(remetenteAutomatico([robo, "agora é a Ana, pode falar"])).toBe(false);
    expect(remetenteAutomatico([])).toBe(false);
  });
});

it("C11: refused and said goodbye", () => {
  expect(recusouEEncerrou(["nao queremos app , nao", "ja temos agenda", "tchau"])).toBe(true);
  expect(recusouEEncerrou(["não quero esse horário, tem outro?"])).toBe(false);
  expect(recusouEEncerrou(["tchau"])).toBe(false);
  expect(recusouEEncerrou(["não quero esse, me manda o outro link? tchau"])).toBe(false);
});

describe("C16, C17, C25: the open request is told once", () => {
  it("drops the narration and keeps the answer", () => {
    expect(semFalarDoPedido(["O valor sai fechado depois do diagnóstico.", "Enquanto isso, o time já ficou com esse pedido."])).toEqual({
      mensagens: ["O valor sai fechado depois do diagnóstico."],
      temConteudo: true,
    });
    expect(semFalarDoPedido(["O valor sai na proposta depois da conversa.", "Eu já vou passar o seu pedido para alguém olhar isso."])?.mensagens).toEqual([
      "O valor sai na proposta depois da conversa.",
    ]);
    expect(semFalarDoPedido(["Entendi. Vou verificar com a equipe e te retorno."])).toEqual({ mensagens: ["Entendi."], temConteudo: false });
  });
  it("never touches the product text or the return sentence", () => {
    expect(semFalarDoPedido(["O Atenda chama alguém do time quando precisa."])).toBeNull();
    expect(semFalarDoPedido(["A equipe volta amanhã, segunda, às 8h."])).toBeNull();
  });
  it("knows when the person asked about it", () => {
    expect(perguntouDoPedido("e aí, já tem resposta?")).toBe(true);
    expect(perguntouDoPedido("e enquanto isso, quanto custa?")).toBe(false);
  });
});

it("C25: the person asked for someone", () => {
  expect(pediuUmaPessoa("o nome é Fulano. queria falar com uma pessoa pra ver isso")).toBe(true);
  expect(pediuUmaPessoa("posso falar com o responsável?")).toBe(true);
  expect(pediuUmaPessoa("não preciso falar com alguém, só queria o preço")).toBe(false);
  expect(pediuUmaPessoa("o robô consegue falar com o meu sistema?")).toBe(false);
});

it("C25: what was agreed, and a link announced and not written", () => {
  expect(perguntouOCombinado("e sobre a integração, o que ficou combinado?")).toBe(true);
  expect(perguntouOCombinado("e aquele valor de 120 q o dono falou?")).toBe(false);
  expect(anunciouSemLink(["São 7 dias grátis.", "Na página você já consegue iniciar o teste:"])).toBe(true);
  expect(anunciouSemLink(["O link do teste é este:", "https://exemplo.com.br/teste"])).toBe(false);
  expect(anunciouSemLink(["Tenho estes horários:"])).toBe(false);
});

describe("C07, C10: the time the person means", () => {
  it("leaves out the hour of another commitment", () => {
    expect(horasCitadas(["preciso voltar para trabalhar às 12:30", "Médico dela é 8:15", "Pode ser antes!\nOu depois às 9:30"])).toEqual(["09:30"]);
    expect(horasCitadas(["pode ser 14h ou 14h30"])).toEqual(["14:00", "14:30"]);
  });
  it("matches an option only by its day and hour together", () => {
    const o = (s: string) => ({ inicio: new Date(`${s}:00-03:00`).toISOString() });
    const opcoes = [o("2026-12-18T15:00"), o("2026-12-21T16:00"), o("2026-12-18T15:30")];
    expect(opcoesNaFala("Tenho sexta, dia 18, às 15h. Pode ser?", opcoes)).toEqual([opcoes[0]]);
    expect(opcoesNaFala("Tenho sexta, 18/12, às 15h30", opcoes)).toEqual([opcoes[2]]);
    expect(opcoesNaFala("Abrimos às 15h", opcoes)).toEqual([]);
  });
  it("a bare acceptance", () => {
    expect(soAceitou(["pode"])).toBe(true);
    expect(soAceitou(["Pode ser!"])).toBe(true);
    expect(soAceitou(["pode ser outro dia"])).toBe(false);
    expect(soAceitou(["ok, vou ver"])).toBe(false);
  });
});
