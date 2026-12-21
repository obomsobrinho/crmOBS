import { test, expect } from "@playwright/test";
import { spawnSync } from "node:child_process";
import { SAIDA_DA_AGENDA_VAZIA } from "../lib/agenda";
import { applyGuardrail } from "../lib/guardrail";
import { ETAPAS_DO_TURNO, MAXIMO_DE_FALHAS, TAMANHO_DO_ERRO, coletorDeFalhas, falhaDoTurno, mensagemDoErro, textoDoResumoDeFalhas } from "../lib/falhas-do-turno";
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
  robo?: string | null;
  midia?: string;
  avisos?: number;
  marcasDeAviso?: number;
  pedidoAtualizado?: boolean;
  chamadasAoModelo?: number;
  duracaoMs?: number;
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

  test("guardrail que quebra segura a resposta (pedido de ajuda) e devolve o erro", () => {
    const saida = { messages: ["Custa R$ 50 e o site é www.exemplo.com.br"], action: "none" as const, summary: "", preferencia_horario: "", pedido_novo: false, motivo: "", pedido_aberto: 0, informacao_nova: false, agenda: SAIDA_DA_AGENDA_VAZIA, midia: "" };
    const r = applyGuardrail(saida, { persona: undefined as unknown as string, knowledge: undefined as unknown as string[] });
    expect(r.guardrail.blocked).toBe(true);
    expect(r.output.action).toBe("pausar");
    expect(r.erro).toBeTruthy();
  });

  test("o resumo diário: nada em dia sem falha; com falha, a soma e o que o turno fez", () => {
    expect(textoDoResumoDeFalhas([], "30/11")).toBeNull();
    const t = textoDoResumoDeFalhas([{ empresa: "OBS", etapa: "origem", n: 12 }, { empresa: "OBS", etapa: "funil", n: 1 }], "30/11")!;
    expect(t).toContain("13 falhas no atendimento do agente em 30/11.");
    expect(t).toContain("- OBS: 12x, " + ETAPAS_DO_TURNO.origem);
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

test.describe("SAIR em silêncio e mídia pedida de novo (dono, 20/12/2026)", () => {
  const r = (nome: string) => resultados.find((x) => x.nome === nome)!;
  test("SAIR em resposta a campanha: nada sai, sem modelo e sem aviso", () => {
    const x = r("SAIR em campanha: silêncio sem modelo");
    expect(x.mensagens).toBe(0);
    expect(x.chamadasAoModelo).toBe(0);
    expect(x.silenced).toBe("pediu_sair");
    expect(x.robo).toBeNull();
    expect(x.avisos).toBe(0);
  });
  test("fora de campanha SAIR segue com a IA", () => {
    expect(r("SAIR fora de campanha: a IA responde").mensagens).toBe(1);
  });
  test("o vídeo já enviado vai de novo quando a pessoa pede", () => {
    expect(r("vídeo já enviado e pedido de novo: vai de novo").midia).toBe("video_planos");
  });
});

test.describe("Robô em campanha: pede uma pessoa uma vez, depois silêncio (dono, 01/12/2026)", () => {
  const r = (nome: string) => resultados.find((x) => x.nome === nome)!;
  test("primeira vez: sai a mensagem única pedindo uma pessoa, e o dono não é avisado", () => {
    const x = r("robô em campanha, primeira vez: pede uma pessoa");
    expect(x.mensagens).toBe(1);
    expect(x.robo).toBe("pediu_pessoa");
    expect(x.silenced).toBeNull();
    expect(x.avisos).toBe(0);
  });
  test("o robô responde de novo: silêncio", () => {
    const x = r("robô em campanha, já pediu: silêncio");
    expect(x.mensagens).toBe(0);
    expect(x.robo).toBe("silencio");
  });
  test("uma pessoa responde depois do pedido: atendimento normal e o aviso ao dono", () => {
    const x = r("pessoa em campanha depois do pedido: atende e avisa o dono");
    expect(x.mensagens).toBe(1);
    expect(x.robo).toBeNull();
    expect(x.avisos).toBe(1);
  });
  test("robô no meio da sequência (02/12/2026): silêncio na hora, sem espera e sem modelo", () => {
    const x = r("robô no meio da sequência: silêncio sem espera");
    expect(x.lancou).toBeUndefined();
    expect(x.mensagens).toBe(0);
    expect(x.chamadasAoModelo).toBe(0);
    expect(x.robo).toBe("silencio");
    expect(x.silenced).toBe("resposta_automatica");
    expect(x.avisos).toBe(0);
    expect(x.duracaoMs).toBeLessThan(3_000);
  });
  test("pessoa no meio da sequência: espera a sequência acabar e atende", () => {
    const x = r("pessoa no meio da sequência: espera e atende");
    expect(x.lancou).toBeUndefined();
    expect(x.mensagens).toBe(1);
    expect(x.chamadasAoModelo).toBe(1);
    expect(x.robo).toBeNull();
    expect(x.duracaoMs).toBeGreaterThanOrEqual(4_000);
  });
  test("áudio em campanha: a frase de não entendi sai (áudio é sempre pessoa)", () => {
    const x = r("frase fixa para áudio em campanha: sai");
    expect(x.mensagens).toBe(1);
    expect(x.silenced).toBeNull();
  });
});

test.describe("C: teto de respostas por hora (rede alta de 30, dono, 01/12/2026)", () => {
  test("30 por hora: gente de verdade (até 10) nunca chega", () => {
    expect(TETO_DE_RESPOSTAS_POR_HORA).toBe(30);
    expect(chegouAoTeto(10)).toBe(false);
    expect(chegouAoTeto(30)).toBe(true);
    expect(chegouAoTeto(1000, null)).toBe(false);
  });
  test("ligado: para no número escolhido, não antes", () => {
    expect(chegouAoTeto(14, 15)).toBe(false);
    expect(chegouAoTeto(15, 15)).toBe(true);
    expect(chegouAoTeto(3, 0)).toBe(false);
    expect(resumoDoTeto(15)).toContain("15 respostas na última hora");
  });
});

test.describe("Aviso de pedido de ajuda: tentativas, pendente e atualização (dono, 06/12/2026)", () => {
  const r = (nome: string) => resultados.find((x) => x.nome === nome)!;
  test("recusado pela Evolution: 3 tentativas, o motivo vai para falhas sem o telefone", () => {
    const x = r("aviso de pedido recusado (depois da resposta)");
    expect(x.avisos).toBe(3);
    const f = x.tardias?.find((t) => t.etapa === "aviso_pedido");
    expect(f?.erro).toContain("HTTP 400");
    expect(f?.erro).toContain("3 tentativas");
    expect(JSON.stringify(x.tardias)).not.toMatch(/5531999990000|@s\.whatsapp\.net/);
  });
  test("pedido aberto sem aviso: sai no próximo turno do contato e grava avisado_em", () => {
    const x = r("pedido aberto sem aviso: sai no próximo turno do contato");
    expect(x.avisos).toBe(1);
    expect(x.marcasDeAviso).toBe(1);
  });
  test("pendente recusado de novo: continua pendente (sem avisado_em)", () => {
    const x = r("pedido aberto sem aviso, recusado de novo: continua pendente");
    expect(x.avisos).toBe(3);
    expect(x.marcasDeAviso).toBe(0);
    expect(x.tardias?.some((t) => t.etapa === "aviso_pedido")).toBe(true);
  });
  test("pedido já avisado e o contato só agradece: nenhum aviso", () => {
    const x = r("pedido já avisado e o contato só agradece: nenhum aviso");
    expect(x.avisos).toBe(0);
  });
  test("atualização: dentro dos 30 minutos não avisa; depois avisa e grava avisado_em", () => {
    const dentro = r("pedido atualizado 10 min depois do aviso: sem aviso");
    expect(dentro.pedidoAtualizado).toBe(true);
    expect(dentro.avisos).toBe(0);
    expect(dentro.marcasDeAviso).toBe(0);
    const fora = r("pedido atualizado 40 min depois do aviso: avisa de novo");
    expect(fora.pedidoAtualizado).toBe(true);
    expect(fora.avisos).toBe(1);
    expect(fora.marcasDeAviso).toBe(1);
  });
});
