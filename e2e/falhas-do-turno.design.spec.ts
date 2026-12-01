import { test, expect } from "@playwright/test";
import { spawnSync } from "node:child_process";
import { SAIDA_DA_AGENDA_VAZIA } from "../lib/agenda";
import { applyGuardrail } from "../lib/guardrail";
import { ETAPAS_DO_TURNO, MAXIMO_DE_FALHAS, TAMANHO_DO_ERRO, coletorDeFalhas, falhaDoTurno, mensagemDoErro } from "../lib/falhas-do-turno";
import { ehFraseDeNaoEntendi } from "../lib/resposta-automatica";
import { chegouAoTeto, resumoDoTeto, TETO_DE_RESPOSTAS_POR_HORA } from "../lib/teto-de-respostas";

// AGENTE SÓLIDO (01/12/2026): A, nenhuma falha do turno fica só no console; B, a frase
// fixa de não entendi nunca sai em campanha; C, o teto de respostas por hora (desligado).
// O turno de verdade (`processTurn`) roda contra banco, Evolution e modelo de mentira
// (`scripts/conferir-falhas.mjs`, nada sai da máquina): um cenário por etapa que pode falhar.
// (why: docs/adr/2026-12-01-no-silent-failure-in-the-agent-turn.md)

type Resultado = {
  nome: string;
  etapa: string | null;
  lancou?: string;
  falhas?: { etapa: string; erro: string }[];
  gravadas?: { etapa: string; erro: string }[] | null;
  tardias?: { etapa: string; erro: string }[] | null;
  silenced?: string | null;
  mensagens?: number;
  fraseFixaEmCampanha?: boolean;
};

let resultados: Resultado[] = [];
test.beforeAll(() => {
  const r = spawnSync(process.execPath, ["scripts/conferir-falhas.mjs"], { encoding: "utf8", timeout: 120_000 });
  expect(r.status, r.stderr).toBe(0);
  const linha = r.stdout.trim().split("\n").at(-1) ?? "[]";
  resultados = JSON.parse(linha) as Resultado[];
});

const DEPOIS_DA_RESPOSTA = new Set(["aviso_pedido", "aviso_lead", "aviso_consumo"]);

test.describe("A: cada falha do turno degrada de propósito e fica gravada", () => {
  test("o turno sem falha não grava nada", () => {
    const r = resultados.find((x) => x.nome === "nada falha")!;
    expect(r.lancou).toBeUndefined();
    expect(r.falhas).toEqual([]);
    expect(r.gravadas).toBeNull();
    expect(r.mensagens).toBe(1);
  });

  const ETAPAS_COM_CENARIO = [
    "origem",
    "primeira_mensagem",
    "conversa",
    "pedidos_resolvidos",
    "fila_de_pedidos",
    "persona",
    "agente_extra",
    "conhecimento",
    "midias",
    "midia_assinatura",
    "agenda_leitura",
    "orientacao",
    "qualificacao",
    "pedido_abrir",
    "handoff_at",
    "funil",
    "consumo_leitura",
    "consumo_soma",
    "registro",
    "aviso_pedido",
    "aviso_lead",
    "aviso_consumo",
  ];
  for (const etapa of ETAPAS_COM_CENARIO) {
    test(`${etapa}: o cliente ainda recebe a resposta e a falha fica registrada`, () => {
      const r = resultados.find((x) => x.etapa === etapa);
      expect(r, `cenário de ${etapa}`).toBeTruthy();
      expect(r!.lancou, "a falha nunca derruba o turno").toBeUndefined();
      expect(r!.mensagens).toBe(1);
      if (DEPOIS_DA_RESPOSTA.has(etapa)) {
        // Depois da resposta: a linha do turno (já gravada) recebe a falha.
        expect(r!.tardias?.map((f) => f.etapa)).toContain(etapa);
      } else if (etapa === "registro") {
        // A linha não existe: só o diagnóstico devolvido diz.
        expect(r!.falhas?.map((f) => f.etapa)).toContain("registro");
      } else {
        expect(r!.falhas?.map((f) => f.etapa)).toContain(etapa);
        expect(r!.gravadas?.map((f) => f.etapa)).toContain(etapa);
      }
    });
  }

  test("toda etapa com cenário existe na lista das degradações", () => {
    for (const e of ETAPAS_COM_CENARIO) expect(Object.keys(ETAPAS_DO_TURNO)).toContain(e);
  });

  test("guardrail que quebra deixa a resposta passar e devolve o erro", () => {
    const saida = { messages: ["Custa R$ 50 e o site é www.exemplo.com.br"], action: "none" as const, summary: "", preferencia_horario: "", pedido_novo: false, motivo: "", pedido_aberto: 0, informacao_nova: false, agenda: SAIDA_DA_AGENDA_VAZIA, midia: "" };
    const r = applyGuardrail(saida, { persona: undefined as unknown as string, knowledge: undefined as unknown as string[] });
    expect(r.guardrail.blocked).toBe(false);
    expect(r.erro).toBeTruthy();
  });

  test("o coletor corta a mensagem e o número de falhas", () => {
    const c = coletorDeFalhas();
    for (let i = 0; i < MAXIMO_DE_FALHAS + 5; i++) c.anotar("funil", "x".repeat(TAMANHO_DO_ERRO + 50));
    expect(c.lista()).toHaveLength(MAXIMO_DE_FALHAS);
    expect(c.lista()[0].erro).toHaveLength(TAMANHO_DO_ERRO);
    expect(falhaDoTurno("funil", "").erro).toBe("erro sem mensagem");
    expect(mensagemDoErro({ message: "do PostgREST" })).toBe("do PostgREST");
  });
});

test.describe("B: a frase fixa de não entendi nunca sai em campanha", () => {
  test("em conversa de campanha o turno fica em silêncio e diz por quê", () => {
    const r = resultados.find((x) => x.nome === "frase fixa em campanha: silêncio")!;
    expect(r.mensagens).toBe(0);
    expect(r.silenced).toBe("frase_fixa_campanha");
    expect(r.fraseFixaEmCampanha).toBe(true);
  });
  test("fora de campanha a frase continua saindo", () => {
    const r = resultados.find((x) => x.nome === "frase fixa fora de campanha: sai")!;
    expect(r.mensagens).toBe(1);
    expect(r.silenced).toBeNull();
  });
  test("a família da frase, sem acento e sem caixa", () => {
    expect(ehFraseDeNaoEntendi("Não consegui entender direito, pode repetir?")).toBe(true);
    expect(ehFraseDeNaoEntendi("NAO ENTENDI, pode me explicar?")).toBe(true);
    expect(ehFraseDeNaoEntendi("Desculpa, pode repetir?")).toBe(true);
    expect(ehFraseDeNaoEntendi("Entendi! Posso te mandar os planos?")).toBe(false);
  });
});

test.describe("C: teto de respostas por hora (desligado até o dono escolher)", () => {
  test("desligado: nunca chega ao teto", () => {
    expect(TETO_DE_RESPOSTAS_POR_HORA).toBeNull();
    expect(chegouAoTeto(1000)).toBe(false);
  });
  test("ligado: para no número escolhido, não antes", () => {
    expect(chegouAoTeto(14, 15)).toBe(false);
    expect(chegouAoTeto(15, 15)).toBe(true);
    expect(chegouAoTeto(3, 0)).toBe(false);
    expect(resumoDoTeto(15)).toContain("15 respostas na última hora");
  });
});
