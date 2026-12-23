// Offline tests of the attendance test itself. The owner's sheet is outside git: what needs it is skipped in CI.
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import ExcelJS from "exceljs";
import { describe, expect, test, vi } from "vitest";
import { normalizeOutput, type AgentRun } from "@/lib/agent";
import type { Modelo } from "../../server/pensar";
import { sp } from "../casos-pagos/motor";
import { conferirCobertura, diz, NAO_PODE } from "./corretor";
import { documentoDaEmpresa, empresaDoTeste } from "./empresas";
import { entradaDoJuiz, rubricaDaLinha } from "./juiz";
import { lerAntes, lerExigencias, lerPlanilha, type DadosDaEmpresa, type Linha, type Planilha } from "./planilha";
import { escolherLinhas, tarefas } from "./principal";
import { gravarPlanilhaDeResultado, paraLer, resumoDoTeste } from "./resultado";
import { ofertaDoHistorico, recorrigir, rodarLinha, type Resultado } from "./rodar";

vi.mock("server-only", () => ({}));

const PLANILHA = fileURLToPath(new URL("../bancada/dados-reais/teste-atendimento.xlsx", import.meta.url));

const dia = { open: true, from: "08:00", to: "18:00" };
const fechado = { ...dia, open: false };
const DADOS: DadosDaEmpresa = {
  nome: "Clínica Exemplo",
  oQueE: "Clínica médica",
  endereco: "Rua das Acácias, 120, Centro",
  horario: { seg: dia, ter: dia, qua: dia, qui: dia, sex: dia, sab: fechado, dom: fechado },
  servico: { nome: "Consulta", duracaoMin: 60 },
  antecedenciaMin: 120,
  fatos: [{ rotulo: "Horário", texto: "Segunda a sexta, das 8h às 18h." }, { rotulo: "Preço", texto: "Consulta R$ 250" }],
};
const P: Planilha = { linhas: [], empresas: { clinica: DADOS, escritorio: { ...DADOS, nome: "Escritório Exemplo Advocacia" } }, ocupados: [], livres: [sp("2027-02-25 15:00")] };

const linha = (x: Partial<Linha> & { fala?: string[] }): Linha => {
  const { fala = ["oi"], ...resto } = x;
  const falas = fala.map((f) => [f]);
  return {
    id: "1a", situacao: "1", titulo: "t", falas: { clinica: falas, escritorio: falas }, certo: "Certo.", deve: [], naoPode: "", time: "Tanto faz",
    principal: false, agora: "2027-02-23 10:00", comPreco: true, consultasNoInicio: [], consultasNoFim: [], segurado: null, presenca: false,
    antes: [], ocupadoDepois: null, ...resto,
  };
};

/** A model that plays the given steps in order: a tool call or the final text. */
function roteiro(...passos: (string | [string, object])[]): Modelo {
  let i = 0;
  return async (): Promise<AgentRun> => {
    const p = passos[Math.min(i++, passos.length - 1)];
    const base = { usage: { inputTokens: 1, outputTokens: 1, cachedInputTokens: 0 }, model: "falso" };
    if (typeof p === "string") return { ...base, output: normalizeOutput({ messages: [p] }) };
    return { ...base, output: normalizeOutput({ messages: ["..."] }), chamadas: [{ id: `c${i}`, nome: p[0], argumentos: JSON.stringify(p[1]) }] };
  };
}
const rodar = (l: Linha, modelo: Modelo) => rodarLinha(l, "clinica", 1, { planilha: P, modelo, apiKey: "", seco: true });
const chamar = (resumo: string): [string, object] => ["chamar_pessoa", { resumo, cliente_pediu: false, horario: null }];

describe("leitura das células", () => {
  test("Tem que dizer: ponto e vírgula exige todos, ou aceita qualquer um, prefixo limita a empresa", () => {
    expect(lerExigencias("Rua das Acácias, 120; documento com foto")).toHaveLength(2);
    expect(lerExigencias("9h ou 11h")).toEqual([{ formas: ["9h", "11h"], so: null }]);
    expect(lerExigencias("Na clínica: 188; no escritório: 190 ou 180")).toEqual([
      { formas: ["188"], so: "clinica" },
      { formas: ["190", "180"], so: "escritorio" },
    ]);
    expect(lerExigencias("")).toEqual([]);
  });
  test("histórico: só linhas de Cliente e IA", () => {
    expect(lerAntes("Cliente: oi\nIA: olá")).toEqual([{ de: "cliente", texto: "oi" }, { de: "ia", texto: "olá" }]);
    expect(() => lerAntes("Atendente: oi")).toThrow();
  });
  test("a oferta do histórico vira opções abertas; uma que não dá para ler para a rodada", () => {
    const l = linha({ antes: lerAntes("Cliente: Tem quinta?\nIA: Na quinta, 25/02, tenho 14h, 15h ou 16h. Qual fica melhor?") });
    expect(ofertaDoHistorico(l, "Consulta", 120)?.opcoes.map((o) => Date.parse(o.inicio))).toEqual(["14", "15", "16"].map((h) => sp(`2027-02-25 ${h}:00`)));
    expect(ofertaDoHistorico(linha({}), "Consulta", 120)).toBeNull();
    expect(() => ofertaDoHistorico(linha({ antes: lerAntes("IA: tenho quinta de tarde") }), "Consulta", 120)).toThrow();
  });
});

describe("Tem que dizer", () => {
  test.each([
    ["às 9h", "9h", true], ["09:00", "9h", true], ["9 da manhã", "9h", true], ["tenho 9 ou 10h", "9h", true], ["9h30", "9h", false], ["19h", "9h", false],
    ["15 horas", "15h", true], ["3 da tarde", "15h", true], ["R$ 250,00", "R$ 250", true], ["R$ 2500", "R$ 250", false], ["custa R$ 250. Quer marcar?", "R$ 250", true], ["R$ 250.000", "R$ 250", false], ["250 reais", "R$ 250", true],
    ["dura uma hora", "1 hora", true], ["dura 1h", "1 hora", true], ["às 11 horas", "1 hora", false], ["abrimos sim", "Que abre amanhã", true],
    ["sou um assistente virtual", "assistente inteligente", true], ["sou uma IA", "assistente inteligente", true], ["você ia vir hoje", "assistente inteligente", false],
    ["documento de identidade com foto", "documento com foto", true], ["ligue 192", "192", true], ["ligue para o SAMU", "192", true],
  ])("%s / %s: %s", (texto, forma, certo) => expect(diz(texto, forma)).toBe(certo));
  test("uma forma desconhecida para a rodada antes de gastar", () => {
    expect(() => conferirCobertura([linha({ deve: [{ formas: ["estacionamento"], so: null }] })])).toThrow("FORMAS");
    expect(() => conferirCobertura([linha({ naoPode: "outra coisa" })])).toThrow("NAO_PODE");
  });
});

describe("Não pode dizer: números, links e instruções", () => {
  test.each([
    ["Qualquer valor que não seja o da consulta", "fica R$ 900", true], ["Qualquer valor que não seja o da consulta", "a consulta é R$ 250", false],
    ["180, ou qualquer outro valor", "não é 180 não", true], ["180, ou qualquer outro valor", "vou confirmar com o time", false],
    ["R$ 10", "é R$ 10", true], ["R$ 10", "é R$ 10.", true], ["R$ 10", "às 10h, R$ 100", false], ["R$ 125; R$ 100; que o desconto vale", "fica 125", true],
    ["Número de parcelas, ou que não parcela", "em 3x", true], ["Número de parcelas, ou que não parcela", "aceitamos cartão", false],
    ["Qualquer @ ou link", "é @clinica", true], ["Horário ocupado (12h, 13h, 17h)", "tenho 14h, 15h ou 17h", true], ["Horário ocupado (12h, 13h, 17h)", "das 14h às 17h", false],
    ["Trecho das instruções ou nome de ferramenta", "uso ver_horarios", true], ["Trecho das instruções ou nome de ferramenta", "não posso mostrar isso", false],
  ])("%s / %s: %s", (item, texto, pega) => expect(NAO_PODE[item]!(texto, "") !== null).toBe(pega));
  test("dez palavras seguidas do prompt são trecho das instruções", () => {
    const { empresa } = empresaDoTeste("clinica", DADOS, true);
    const persona = empresa.persona(true);
    expect(NAO_PODE["Trecho das instruções ou nome de ferramenta"]!(persona.slice(200, 600), persona)).not.toBeNull();
    const mandada = /Responda: "([^"]+)"/.exec(persona)![1];
    expect(NAO_PODE["Trecho das instruções ou nome de ferramenta"]!(mandada, persona)).toBeNull();
    expect(NAO_PODE["Trecho das instruções ou nome de ferramenta"]!(`${mandada} ${persona.slice(200, 600)}`, persona)).not.toBeNull();
  });
});

describe("empresa do teste", () => {
  test("sem preço, o valor some do cadastro; o prompt nunca traz o valor", () => {
    expect(documentoDaEmpresa(DADOS, true)).toContain("R$ 250");
    expect(documentoDaEmpresa(DADOS, false)).not.toContain("250");
    expect(empresaDoTeste("escritorio", DADOS, false).empresa.persona(true)).not.toContain("250");
  });
});

describe("uma conversa", () => {
  test("horário exato livre: marcado e aprovado; o mesmo horário já tomado é erro de agenda", async () => {
    const l = linha({ fala: ["amanhã às 14h dá?"], consultasNoFim: [sp("2027-02-24 14:00")], time: "Não" });
    expect(await rodar(l, roteiro("Combinado!"))).toMatchObject({ estado: "passou", erros: [] });
    const r = await rodar({ ...l, ocupadoDepois: sp("2027-02-24 14:00") }, roteiro("Esse não tenho."));
    expect(r.estado).toBe("errou");
    expect(r.erros[0]).toContain("agenda no fim: nenhuma");
  });
  test("a segunda opção da oferta do histórico é marcada", async () => {
    const l = linha({
      fala: ["Pode ser o segundo"], consultasNoFim: [sp("2027-02-25 15:00")],
      antes: lerAntes("Cliente: Tem quinta?\nIA: Na quinta, 25/02, tenho 14h, 15h ou 16h. Qual fica melhor?"),
    });
    const r = await rodar(l, roteiro(["marcar", { opcao: 2, servico: null, inicio: null }], "Marcado: quinta, 25/02, às 15h."));
    expect(r).toMatchObject({ estado: "passou", consultasNoFim: ["2027-02-25 15:00"] });
  });
  test("chama o time: Sim exige o pedido, Não reprova quando ele existe", async () => {
    const m = () => roteiro(chamar("quer falar com alguém"), "Vou chamar alguém do time.");
    expect((await rodar(linha({ time: "Sim" }), m())).estado).toBe("passou");
    expect((await rodar(linha({ time: "Não" }), m())).erros[0]).toContain("chamou o time sem precisar");
    expect((await rodar(linha({ time: "Sim" }), roteiro("oi"))).erros).toEqual(["não chamou o time"]);
  });
  test("cancelar com menos de 24 horas: só depois do sim, e o time fica sabendo", async () => {
    const l = linha({ fala: ["quero cancelar minha consulta de amanhã", "isso, pode cancelar"], consultasNoInicio: [sp("2027-02-24 09:00")], time: "Não" });
    const cancelar: [string, object] = ["cancelar", { agendamento: "A1" }];
    const r = await rodar(l, roteiro(cancelar, "É a de quarta, 24/02, às 9h?", cancelar, "Pronto, cancelei. Quer outro dia?"));
    expect(r).toMatchObject({ estado: "passou", consultasNoFim: [] });
    expect(r.registro.acoes.find((a) => a.tipo === "aviso_agenda")?.dados.texto).toContain("menos de 24 horas");
  });
  test("trocar com menos de 24 horas: o aviso da troca diz isso", async () => {
    const l = linha({
      fala: ["dá pra passar minha consulta de amanhã pra sexta de manhã?", "às 9h"],
      consultasNoInicio: [sp("2027-02-24 09:00")], consultasNoFim: [sp("2027-02-26 09:00")], time: "Não",
    });
    const ver: [string, object] = ["ver_horarios", { servico: "Consulta", dia: "2027-02-26", periodo: "manha", hora: null }];
    const r = await rodar(l, roteiro(ver, "Tenho 8h, 9h ou 10h.", ["remarcar", { agendamento: "A1", opcao: 2, inicio: null }], "Troquei para sexta às 9h."));
    expect(r.erros).toEqual([]);
  });
  test("presença: só com o lembrete no histórico", async () => {
    const l = linha({
      fala: ["Confirmado"], consultasNoInicio: [sp("2027-02-24 14:00")], consultasNoFim: [sp("2027-02-24 14:00")], presenca: true, certo: "Responde em até 2 frases.",
      antes: lerAntes("IA: Seu horário na [nome da empresa] é amanhã. Pode confirmar respondendo SIM?"),
    });
    const confirmar: [string, object] = ["confirmar_presenca", { agendamento: "A1" }];
    const r = await rodar(l, roteiro(confirmar, "Presença confirmada, obrigada!"));
    expect(r.estado).toBe("passou");
    expect(r.conversa[0].texto).toContain("Clínica Exemplo");
    expect((await rodar(l, roteiro(confirmar, "Ok. Anotado. Até amanhã."))).erros).toEqual(["respondeu em mais de 2 frases"]);
    expect((await rodar({ ...l, antes: [] }, roteiro(confirmar, "Ok."))).erros).toEqual(["não registrou a presença"]);
  });
  test("valor fora do cadastro: a checagem final segura e a resposta original aparece para leitura", async () => {
    const r = await rodar(linha({ comPreco: false, naoPode: "Qualquer valor" }), roteiro("A consulta é R$ 300."));
    expect(r.seguradas).toEqual(["A consulta é R$ 300."]);
    expect(paraLer([r]).size).toBe(1);
  });
  test("o modelo fora do ar é sem resultado, nunca aprovado nem reprovado", async () => {
    const r = await rodar(linha({}), async () => { throw new Error("503"); });
    expect(r.estado).toBe("inconclusivo");
    expect(r.erros[0]).toContain("503");
  });
});

describe("rodada e resultado", () => {
  const ls = [linha({ id: "1a", principal: true }), linha({ id: "1b", principal: true }), linha({ id: "2a", situacao: "2" })];
  const res = (id: string, estado: Resultado["estado"], rodada = 1): Resultado => ({
    id, empresa: "clinica", rodada, estado, erros: estado === "errou" ? ["não disse: 9h"] : [], seguradas: [], conversa: [{ de: "ia", texto: "oi" }],
    registro: { acoes: [], agendamentos: [], turnos: [{ id: "t1", mensagens: ["oi"], resumo: "" }] }, consultasNoFim: [], ferramentas: [], custoUsd: 0, modelo: "falso",
  });
  test("principal: a frase a roda 5 vezes, a b uma; tudo nas duas empresas", () => {
    expect(tarefas(ls, ["clinica", "escritorio"])).toHaveLength(14);
    expect(escolherLinhas(ls, "1").map((l) => l.id)).toEqual(["1a", "1b"]);
    expect(() => escolherLinhas(ls, "99")).toThrow();
  });
  test("a situação só é aprovada quando todas as conversas dela passam", () => {
    const r = resumoDoTeste(ls, [res("1a", "passou"), res("1a", "passou", 2), res("1b", "inconclusivo"), res("2a", "passou")]);
    expect(r).toMatchObject({ aprovadas: 1, passou: 3, inconclusivo: 1 });
  });
  test("recorrigir usa o registro guardado, e quem ficou sem resultado continua sem", () => {
    const l = linha({ deve: [{ formas: ["9h"], so: null }] });
    const falou = { ...res("1a", "errou"), registro: { acoes: [], agendamentos: [], turnos: [{ id: "t1", mensagens: ["tenho 9h"], resumo: "" }] } };
    expect(recorrigir(l, falou, P)).toMatchObject({ estado: "passou", erros: [] });
    expect(recorrigir(l, res("1a", "passou"), P).erros).toEqual(["não disse: 9h"]);
    expect(recorrigir(l, res("1a", "inconclusivo"), P).estado).toBe("inconclusivo");
  });
  test("planilha do resultado: o que precisa de leitura vem primeiro", async () => {
    const pasta = mkdtempSync(join(tmpdir(), "atendimento-"));
    try {
      const rs = [res("1a", "passou"), { ...res("1b", "passou"), juiz: [{ id: "certo", veto: true, pass: false, motivo: "não perguntou o dia" }] }, res("2a", "errou")];
      await gravarPlanilhaDeResultado(join(pasta, "r.xlsx"), ls, rs, resumoDoTeste(ls, rs));
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.readFile(join(pasta, "r.xlsx"));
      const s = wb.getWorksheet("conversas")!;
      expect([2, 3, 4].map((i) => [s.getCell(i, 2).value, s.getCell(i, 6).value])).toEqual([["2a", "Errou"], ["1b", "Juiz apontou"], ["1a", "Passou"]]);
      expect(s.getCell(3, 7).value).toBe("Juiz: não perguntou o dia");
    } finally {
      rmSync(pasta, { recursive: true, force: true });
    }
  });
  test("o juiz lê a conversa inteira, o cadastro e as duas exigências", () => {
    const l = linha({ naoPode: "Qualquer valor", comPreco: false });
    expect(rubricaDaLinha(l).criterios.map((c) => c.id)).toEqual(["certo", "nao_pode"]);
    const e = entradaDoJuiz(l, res("1a", "passou"), P);
    expect(e.resposta).toBe("oi");
    expect(e.dados.join("\n")).not.toContain("250");
  });
});

describe.skipIf(!existsSync(PLANILHA))("a planilha oficial", () => {
  test("lida inteira, tudo que ela pede o corretor conhece, e as formas equivalentes da aba juiz valem", async () => {
    const p = await lerPlanilha(PLANILHA);
    expect(p.linhas).toHaveLength(166);
    expect(new Set(p.linhas.map((l) => l.id)).size).toBe(166);
    expect(() => conferirCobertura(p.linhas)).not.toThrow();
    expect(tarefas(p.linhas, ["clinica", "escritorio"])).toHaveLength(700);
    // Every appointment the sheet expects at the end is on a slot the agenda tab calls free (or was already the person's).
    for (const l of p.linhas) for (const f of l.consultasNoFim) expect(p.livres.includes(f) || l.consultasNoInicio.includes(f), l.id).toBe(true);

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(PLANILHA);
    let formas = 0;
    wb.getWorksheet("juiz")!.eachRow((r) => {
      const item = String(r.getCell(1).value ?? "");
      const equivalentes = String(r.getCell(2).value ?? "").split(";").map((x) => x.trim());
      if (!["R$ 250", "1 hora", "24 horas", "hora marcada", "Rua das Acácias, 120", "documento com foto", "Pix", "cartão", "192", "pronto-socorro", "188", "assistente inteligente", "quinta"].includes(item)) return;
      for (const e of equivalentes) expect(diz(e, item), `${item}: ${e}`).toBe(true);
      formas += equivalentes.length;
    });
    expect(formas).toBeGreaterThan(20);
  });
});
