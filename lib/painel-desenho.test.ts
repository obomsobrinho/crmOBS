import { describe, expect, it } from "vitest";
import { DEFAULT_HOURS } from "@/lib/agent-prompt";
import { dataComDiaSP, saudacaoSP } from "@/lib/fuso";
import { contagemPorMotivo, fatiasDeMotivo, MOTIVOS } from "@/lib/motivos";
import { baloesDaAutonomia, horarioDoGrafico, marcasDoMovimento } from "@/lib/painel";

// As contas do DESENHO do painel (23/12/2026). As regras de número (manchete, janelas,
// mediana) têm os próprios testes e não passam por aqui.

describe("saudação", () => {
  it("vira às 5h, 12h e 18h de São Paulo", () => {
    const as = (hora: string) => saudacaoSP(Date.parse(`2026-12-23T${hora}:00-03:00`));
    expect([as("04:59"), as("05:00"), as("11:59"), as("12:00"), as("17:59"), as("18:00"), as("00:00")]).toEqual([
      "Boa noite", "Bom dia", "Bom dia", "Boa tarde", "Boa tarde", "Boa noite", "Boa noite",
    ]);
  });
  it("a data é a de São Paulo, não a UTC", () => {
    expect(dataComDiaSP(Date.parse("2026-12-24T01:00:00Z"))).toBe("Quarta-feira, 23 de dezembro de 2026");
  });
});

describe("horário no gráfico de hora", () => {
  it("dias iguais: faixa e nota", () => {
    expect(horarioDoGrafico(DEFAULT_HOURS)).toEqual({
      faixa: { de: 8, ate: 18, rotulo: "Aberta, 8h às 18h" },
      nota: "Aberta de segunda a sexta. Fim de semana conta como fechada.",
    });
  });
  it("sábado com outro horário: sem faixa, a nota escreve por dia", () => {
    const h = horarioDoGrafico({ ...DEFAULT_HOURS, sab: { open: true, from: "08:00", to: "12:00" } })!;
    expect(h.faixa).toBeNull();
    expect(h.nota).toMatch(/sábado: 08:00 às 12:00\. Domingo conta como fechada\.$/);
  });
  it("quem vira a meia-noite não ganha faixa, e sem horário não há nada a dizer", () => {
    const noite = Object.fromEntries(Object.keys(DEFAULT_HOURS).map((d) => [d, { open: true, from: "18:00", to: "02:00" }]));
    expect(horarioDoGrafico(noite as typeof DEFAULT_HOURS)!.faixa).toBeNull();
    expect(horarioDoGrafico(null)).toBeNull();
  });
});

describe("marcas do movimento", () => {
  it("até três, inteiras, dentro do maior dia", () => {
    expect(marcasDoMovimento(10)).toEqual([5, 10]);
    expect(marcasDoMovimento(0)).toEqual([]);
    for (let maior = 1; maior <= 3000; maior++) {
      const m = marcasDoMovimento(maior);
      expect(m.length).toBeGreaterThanOrEqual(1);
      expect(m.length).toBeLessThanOrEqual(3);
      expect(m.at(-1)!).toBeLessThanOrEqual(maior);
      expect(m.every(Number.isInteger)).toBe(true);
    }
  });
});

describe("balões", () => {
  it("um por conversa até 60, e nenhum lado some acima disso", () => {
    expect(baloesDaAutonomia(31, 42)).toEqual({ ia: 31, time: 11, proporcional: false });
    expect(baloesDaAutonomia(60, 60)).toEqual({ ia: 60, time: 0, proporcional: false });
    expect(baloesDaAutonomia(150, 151)).toEqual({ ia: 39, time: 1, proporcional: true });
    expect(baloesDaAutonomia(1, 500)).toEqual({ ia: 1, time: 39, proporcional: true });
    expect(baloesDaAutonomia(80, 80)).toEqual({ ia: 40, time: 0, proporcional: true });
    expect(baloesDaAutonomia(0, 80)).toEqual({ ia: 0, time: 40, proporcional: true });
  });
});

describe("fatias da rosca", () => {
  const de = (n: number, sem = 0) =>
    contagemPorMotivo([...MOTIVOS.slice(0, n).map((m, i) => ({ motivo: m.chave, n: 20 - i })), { motivo: null, n: sem }]);
  it("no máximo cinco, a soma é o total, e 'Sem motivo' é sempre cinza e o último", () => {
    for (let n = 1; n <= MOTIVOS.length; n++)
      for (const sem of [0, 4]) {
        const c = de(n, sem);
        const f = fatiasDeMotivo(c.itens);
        expect(f.length).toBeLessThanOrEqual(5);
        expect(f.reduce((s, x) => s + x.n, 0)).toBe(c.total);
        expect(new Set(f.map((x) => x.tom)).size).toBe(f.length);
        if (sem) expect(f.at(-1)).toMatchObject({ chave: "sem", n: 4, tom: 0 });
      }
    expect(fatiasDeMotivo([])).toEqual([]);
  });
});
