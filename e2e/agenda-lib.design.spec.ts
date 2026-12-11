import fs from "node:fs";
import { test, expect } from "@playwright/test";
import {
  AGENDA_PADRAO,
  acoesDoTurno,
  diaDaSaida,
  pedidoDeHorario,
  consultaDeSeguranca,
  consultaBarradaNaAbertura,
  falaEmMarcar,
  saidaComODiaDaPessoa,
  textoPedeDia,
  travaSemAgenda,
  blocoDaAgenda,
  consultarPeriodo,
  decidirAgenda,
  hhmm,
  horariosDoTime,
  iniciosDoDia,
  diaDoLembrete,
  execucaoDoDia,
  janelaDoLembrete,
  lembreteDoHorario,
  normalizarConfigDaAgenda,
  feriadoQueFecha,
  horarioDaAgenda,
  periodosDoDia,
  resumoDosPeriodos,
  quandoFalado,
  textoDaConsulta,
  textoDoLembrete,
  validarHorario,
  minutoParaCentralizar,
  trechosAbertosDoDia,
  trechosFechadosDoDia,
  type AgendaConfig,
  type SaidaDaAgenda,
} from "../lib/agenda";
import { EMPTY_CONFIG, GOALS, compilePersona, validateConfig, type BusinessHours } from "../lib/agent-prompt";
import { inicioDoDiaSP } from "../lib/fuso";
import { feriadoDoDia, feriadosDoAno, pascoa } from "../lib/feriados";
import { ehLembrete, respostaDaIa, respostaHumana } from "../lib/mensagem";
import { rowsToBubbles } from "../features/conversas/components/thread/bolhas";

// AGENDA PRÓPRIA (docs/plano-agenda.md): as regras do dono de 28/10/2026, puras
// e com relógio FIXO. Quarta, 28/10/2026, 08:00 em São Paulo.

const MIN = 60_000;
const em = (dia: string, hm: string) => {
  const [h, m] = hm.split(":").map(Number);
  return inicioDoDiaSP(dia) + (h * 60 + m) * MIN;
};
const AGORA = em("2026-10-28", "08:00");
const aberto = { open: true, from: "08:00", to: "18:00" };
const HORAS: BusinessHours = {
  seg: aberto, ter: aberto, qua: aberto, qui: aberto, sex: aberto,
  sab: { open: true, from: "08:00", to: "12:00" },
  dom: { open: false, from: "08:00", to: "12:00" },
};
const CFG: AgendaConfig = { ...AGENDA_PADRAO, ativa: true, antecedenciaMin: 120, intervaloMin: 0, inicio: "meia" };
const lista = (ts: number[]) => ts.map(hhmm);
const VAZIA: SaidaDaAgenda = { acao: "", servico: "", dia: "", periodo: "", hora: "", agendamento: "" };

test.describe("lib/agenda: como os horários começam", () => {
  const base = { dia: "2026-10-29", hours: HORAS, duracaoMin: 30 };
  test("na hora cheia ou na meia hora (padrão)", () => {
    expect(lista(iniciosDoDia({ ...base, ocupados: [], config: CFG })).slice(0, 4)).toEqual(["08:00", "08:30", "09:00", "09:30"]);
  });
  test("na hora cheia", () => {
    expect(lista(iniciosDoDia({ ...base, ocupados: [], config: { ...CFG, inicio: "hora" } })).slice(0, 3)).toEqual(["08:00", "09:00", "10:00"]);
  });
  test("logo após o anterior, com intervalo de 10 min: 8h, 8h40, 9h20", () => {
    expect(lista(iniciosDoDia({ ...base, ocupados: [], config: { ...CFG, inicio: "seguido", intervaloMin: 10 } })).slice(0, 3)).toEqual(["08:00", "08:40", "09:20"]);
  });
  test("o intervalo entra na conta: fim + intervalo, arredondado para a próxima marca", () => {
    const ocupado = [{ inicio: em("2026-10-29", "08:00"), fim: em("2026-10-29", "08:40") }];
    expect(lista(iniciosDoDia({ ...base, ocupados: ocupado, config: { ...CFG, intervaloMin: 10 } }))[0]).toBe("09:00");
    expect(lista(iniciosDoDia({ ...base, ocupados: ocupado, config: { ...CFG, inicio: "seguido", intervaloMin: 10 } }))[0]).toBe("08:50");
  });
});

test.describe("lib/agenda: oferta por dia e período", () => {
  const base = { agora: AGORA, hours: HORAS, ocupados: [], config: CFG, duracaoMin: 30 };
  test("no máximo 3, os mais próximos do período", () => {
    const r = consultarPeriodo({ ...base, dia: "2026-10-29", periodo: "tarde" });
    expect(r.tipo === "ofertas" && lista(r.inicios)).toEqual(["12:00", "12:30", "13:00"]);
  });
  test("sem limite de dias à frente", () => {
    const r = consultarPeriodo({ ...base, dia: "2027-03-10", periodo: "manha" });
    expect(r.tipo).toBe("ofertas");
  });
  test("só livre dentro da antecedência: escala, não esconde", () => {
    const r = consultarPeriodo({ ...base, agora: em("2026-10-28", "16:30"), dia: "2026-10-28", periodo: "tarde" });
    expect(r.tipo).toBe("antecedencia");
  });
  test("dia fechado: diz que não tem horário naquele dia e pergunta outro dia", () => {
    const r = consultarPeriodo({ ...base, dia: "2026-11-01", periodo: "manha" });
    expect(r.tipo).toBe("fechado");
    expect(textoDaConsulta({ dia: "2026-11-01", periodo: "manha", resultado: r, agora: AGORA, antecedenciaMin: 120 })).toContain("não temos horário. Prefere outro dia?");
  });
  test("o texto da oferta diz o dia, o período e até 3 horas", () => {
    const r = consultarPeriodo({ ...base, dia: "2026-10-29", periodo: "tarde" });
    expect(textoDaConsulta({ dia: "2026-10-29", periodo: "tarde", resultado: r, agora: AGORA, antecedenciaMin: 120 })).toBe(
      "Amanhã, quinta, 29/10, à tarde, tenho 12h, 12h30 ou 13h. Qual fica melhor?"
    );
  });
});

test.describe("lib/agenda: validar e decidir", () => {
  const ctx = { agora: AGORA, hours: HORAS, ocupados: [{ inicio: em("2026-10-29", "10:00"), fim: em("2026-10-29", "10:30") }], config: CFG };
  const servicos = [{ id: 7, nome: "Avaliação", duracaoMin: 30 }];
  test("validarHorario", () => {
    expect(validarHorario({ ...ctx, inicio: em("2026-10-29", "11:00"), duracaoMin: 30 })).toBe("ok");
    expect(validarHorario({ ...ctx, inicio: em("2026-10-29", "10:00"), duracaoMin: 30 })).toBe("ocupado");
    expect(validarHorario({ ...ctx, inicio: em("2026-10-29", "11:10"), duracaoMin: 30 })).toBe("fora");
    expect(validarHorario({ ...ctx, inicio: em("2026-10-28", "09:00"), duracaoMin: 30 })).toBe("antecedencia");
    expect(validarHorario({ ...ctx, inicio: em("2026-10-28", "07:00"), duracaoMin: 30 })).toBe("passou");
  });
  test("decidirAgenda: consultar, marcar, escalar, indisponível, inválido, cancelar", () => {
    const d = (action: string, saida: Partial<SaidaDaAgenda>, daPessoa = [] as never[]) =>
      decidirAgenda({ ...ctx, action, saida: { ...VAZIA, ...saida }, servicos, daPessoa });
    expect(d("none", {}).tipo).toBe("nada");
    expect(d("none", { acao: "consultar", dia: "2026-10-29", periodo: "manha" }).tipo).toBe("consultar");
    // Sem período e o dia tem manhã e tarde: pergunta entre os dois (nunca "inválido").
    expect(d("none", { acao: "consultar", dia: "2026-10-29" })).toEqual({ tipo: "pedePeriodo", dia: "2026-10-29", periodos: ["manha", "tarde"] });
    expect(d("none", { acao: "consultar" }).tipo).toBe("pedeDia");
    expect(d("agendar", { acao: "marcar", dia: "2026-10-29", hora: "11:00" }).tipo).toBe("marcar");
    expect(d("agendar", { acao: "marcar", dia: "2026-10-28", hora: "09:00" }).tipo).toBe("escalar");
    // Caso das 13h (11/12/2026): na retomada o time já autorizou, então marca
    // dentro da antecedência; ocupado, fora da grade e a consulta não mudam.
    const t = (action: string, saida: Partial<SaidaDaAgenda>) =>
      decidirAgenda({ ...ctx, action, saida: { ...VAZIA, ...saida }, servicos, daPessoa: [], liberadoPeloTime: true });
    expect(t("agendar", { acao: "marcar", dia: "2026-10-28", hora: "09:00" })).toEqual({
      tipo: "marcar", servico: servicos[0], inicio: em("2026-10-28", "09:00"), fim: em("2026-10-28", "09:30"),
    });
    expect(t("agendar", { acao: "marcar", dia: "2026-10-29", hora: "10:00" }).tipo).toBe("indisponivel");
    expect(t("agendar", { acao: "marcar", dia: "2026-10-29", hora: "11:10" }).tipo).toBe("indisponivel");
    expect(t("agendar", { acao: "marcar", dia: "2026-10-28", hora: "07:00" }).tipo).toBe("indisponivel");
    const consulta = { acao: "consultar", dia: "2026-10-28", periodo: "manha" } as const;
    expect(t("none", consulta)).toEqual(d("none", consulta));
    expect(d("agendar", { acao: "marcar", dia: "2026-10-29", hora: "10:00" }).tipo).toBe("indisponivel");
    expect(d("agendar", {}).tipo).toBe("pedeDia");
    // Quis marcar com o dia e sem hora: vira consulta do dia.
    expect(d("agendar", { acao: "marcar", dia: "2026-10-29", periodo: "tarde" }).tipo).toBe("consultar");
    const g = { codigo: "A1", id: 9, servicoId: 7, servicoNome: "Avaliação", inicio: em("2026-10-30", "09:00"), fim: em("2026-10-30", "09:30") };
    expect(decidirAgenda({ ...ctx, action: "none", saida: { ...VAZIA, acao: "cancelar", agendamento: "A1" }, servicos, daPessoa: [g] }).tipo).toBe("cancelar");
    const rem = decidirAgenda({ ...ctx, action: "agendar", saida: { ...VAZIA, acao: "remarcar", dia: "2026-10-30", hora: "14:00", agendamento: "a1" }, servicos, daPessoa: [g] });
    expect(rem.tipo === "remarcar" && rem.agendamento.id).toBe(9);
  });
  test("o caso da OBS (29/10): agenda só à tarde, \"amanhã\" sem período já oferece a tarde", () => {
    const tarde = { open: true, from: "13:00", to: "18:00" };
    const obs: BusinessHours = { seg: tarde, ter: tarde, qua: tarde, qui: tarde, sex: tarde, sab: { ...tarde, open: false }, dom: { ...tarde, open: false } };
    const agora = em("2026-10-29", "11:15");
    const cfg = { ...CFG, inicio: "hora" as const, intervaloMin: 15 };
    const r = decidirAgenda({ agora, hours: obs, ocupados: [], config: cfg, action: "none", saida: { ...VAZIA, acao: "consultar", dia: "amanhã" }, servicos, daPessoa: [] });
    expect(r.tipo).toBe("consultar");
    if (r.tipo !== "consultar") return;
    expect(r.dia).toBe("2026-10-30");
    expect(r.periodo).toBe("tarde");
    expect(textoDaConsulta({ dia: r.dia, periodo: r.periodo, resultado: r.resultado, agora, antecedenciaMin: 120 })).toBe(
      "Amanhã, sexta, 30/10, à tarde, tenho 13h, 14h ou 15h. Qual fica melhor?"
    );
    // A lista do prompt traz a data completa e o período do dia; nada de "manhã".
    const b = blocoDaAgenda({ agora, daPessoa: [], servicos, config: cfg, hours: obs });
    expect(b).toContain("- amanhã, sexta, 30/10 = 2026-10-30: tarde (13h às 18h)");
    expect(b).toContain("- sábado, 31/10 = 2026-10-31: sem horário");
    expect(b).toContain("Períodos em que a agenda atende: segunda a sexta: tarde");
    // Falta o dia: pergunta só o dia, dizendo o período que existe.
    expect(textoPedeDia(obs)).toBe("Qual dia fica melhor pra você? A agenda atende segunda a sexta: tarde.");
  });
  test("o dia como a pessoa fala: amanhã, segunda, dia 05, 5 de novembro, 30/10", () => {
    const agora = em("2026-10-29", "11:15"); // quinta
    const casos: [string, string | null][] = [
      ["2026-11-03", "2026-11-03"],
      ["hoje", "2026-10-29"],
      ["amanhã", "2026-10-30"],
      ["Amanha", "2026-10-30"],
      ["depois de amanhã", "2026-10-31"],
      ["segunda", "2026-11-02"],
      ["segunda-feira", "2026-11-02"],
      ["terça", "2026-11-03"],
      ["quinta", "2026-11-05"],
      ["sábado", "2026-10-31"],
      ["dia 05", "2026-11-05"],
      ["05", "2026-11-05"],
      ["30", "2026-10-30"],
      ["5 de novembro", "2026-11-05"],
      ["05 de outubro", "2027-10-05"],
      ["30/10", "2026-10-30"],
      ["5/11", "2026-11-05"],
      ["10/01", "2027-01-10"],
      ["30/10/2026", "2026-10-30"],
      ["semana que vem", null],
      ["", null],
      ["32", null],
    ];
    for (const [dito, esperado] of casos) expect(diaDaSaida(dito, agora), dito).toBe(esperado);
  });
  test("a rede do código: a pessoa disse o dia e o modelo não consultou", () => {
    const agora = em("2026-10-29", "11:15"); // quinta
    expect(pedidoDeHorario("sim, vamos marcar para amanhã", agora)).toEqual({ dia: "2026-10-30", periodo: "" });
    expect(pedidoDeHorario("pode marcar 30/10 de manhã", agora)).toEqual({ dia: "2026-10-30", periodo: "manha" });
    expect(pedidoDeHorario("terça que vem, à tarde", agora)).toEqual({ dia: "2026-11-03", periodo: "tarde" });
    expect(pedidoDeHorario("dia 05 de manhã", agora)).toEqual({ dia: "2026-11-05", periodo: "manha" });
    expect(pedidoDeHorario("5 de novembro à noite", agora)).toEqual({ dia: "2026-11-05", periodo: "noite" });
    expect(pedidoDeHorario("Boa tarde, pode ser segunda-feira?", agora)).toEqual({ dia: "2026-11-02", periodo: "" });
    expect(pedidoDeHorario("amanhã", agora)?.periodo).toBe("");
    expect(pedidoDeHorario("quero melhorar meu atendimento", agora)).toBeNull();
    const base = { agora, motivo: "", acao: "" };
    // Perguntou "manhã ou tarde?" sem consultar: o código consulta.
    expect(consultaDeSeguranca({ ...base, mensagem: "sim, vamos marcar para amanhã", resposta: "Prefere manhã ou tarde?", action: "none" })).toEqual({ dia: "2026-10-30", periodo: "" });
    // Passou para o time "para ver os horários": o código consulta.
    expect(consultaDeSeguranca({ ...base, mensagem: "terça que vem, à tarde", resposta: "Vou ver os horários disponíveis e já te confirmo.", action: "pausar", motivo: "fechar" })).toEqual({ dia: "2026-11-03", periodo: "tarde" });
    // Pedido de ajuda de outro motivo, ou o modelo já consultou: não mexe.
    expect(consultaDeSeguranca({ ...base, mensagem: "quero falar com alguém amanhã sobre o horário", resposta: "Vou chamar alguém.", action: "pausar", motivo: "pessoa" })).toBeNull();
    expect(consultaDeSeguranca({ ...base, mensagem: "amanhã à tarde", resposta: "", action: "none", acao: "consultar" })).toBeNull();
    // Dia sem conversa de horário: não mexe ("chego amanhã na loja").
    expect(consultaDeSeguranca({ ...base, mensagem: "chego amanhã na loja", resposta: "Combinado, te espero!", action: "none" })).toBeNull();
    // Retomada (sem mensagem nova): não mexe.
    expect(consultaDeSeguranca({ ...base, mensagem: null, resposta: "horário", action: "none" })).toBeNull();
    // Passou para o time marcando "falta de informação" para ver horário: o código consulta.
    expect(consultaDeSeguranca({ ...base, mensagem: "dia 05 de manhã", resposta: "Vou ver os horários e te passo.", action: "pausar", motivo: "falta_info" })).toEqual({ dia: "2026-11-05", periodo: "manha" });
    // Consultou E pediu ajuda junto: a consulta vale (com o dia da conversa, se a mensagem não traz).
    expect(consultaDeSeguranca({ ...base, mensagem: "pode ser à tarde", resposta: "Vou verificar os horários.", action: "pausar", motivo: "falta_info", acao: "consultar", dia: "2026-11-04", periodo: "tarde" })).toEqual({ dia: "2026-11-04", periodo: "tarde" });
    expect(consultaDeSeguranca({ ...base, mensagem: "quero cancelar amanhã", resposta: "Vou ver o horário.", action: "pausar", motivo: "fechar", acao: "cancelar" })).toBeNull();
    // Dois dias na mesma frase: ambíguo, o código não escolhe.
    expect(pedidoDeHorario("não posso amanhã, pode ser segunda?", agora)).toBeNull();
    expect(pedidoDeHorario("depois de amanhã à tarde", agora)).toEqual({ dia: "2026-10-31", periodo: "tarde" });
    // O dia dito pela pessoa vale mais que a conta do modelo ("segunda" é Finados; o modelo pôs terça).
    const s = saidaComODiaDaPessoa({ ...VAZIA, acao: "consultar", dia: "2026-11-03", periodo: "tarde" }, "pode ser segunda-feira à tarde", agora);
    expect(s.dia).toBe("2026-11-02");
    expect(saidaComODiaDaPessoa({ ...VAZIA, acao: "marcar", dia: "2026-11-03", hora: "14:00" }, "pode ser às 14h", agora).dia).toBe("2026-11-03");
  });
  test("com mais de um serviço, sem código válido é inválido", () => {
    const dois = [...servicos, { id: 8, nome: "Retorno", duracaoMin: 15 }];
    expect(decidirAgenda({ ...ctx, action: "agendar", saida: { ...VAZIA, acao: "marcar", dia: "2026-10-29", hora: "11:00" }, servicos: dois, daPessoa: [] }).tipo).toBe("invalido");
    expect(decidirAgenda({ ...ctx, action: "agendar", saida: { ...VAZIA, acao: "marcar", servico: "V2", dia: "2026-10-29", hora: "11:00" }, servicos: dois, daPessoa: [] }).tipo).toBe("marcar");
  });
  test("o time marca fora do expediente", () => {
    const dentro = horariosDoTime({ ...ctx, dia: "2026-11-01", duracaoMin: 30 });
    const fora = horariosDoTime({ ...ctx, dia: "2026-11-01", duracaoMin: 30, foraDoExpediente: true });
    expect(dentro).toEqual([]);
    expect(fora.length).toBeGreaterThan(40);
  });
  test("bloco do prompt: sem horários, com o contrato e sem travessão", () => {
    const b = blocoDaAgenda({ agora: AGORA, daPessoa: [], servicos, config: CFG, hours: HORAS });
    expect(b).toContain("### AGENDA");
    expect(b).toContain("Só há um serviço");
    expect(b).not.toMatch(/\d{1,2}h\d{0,2}, /);
    expect(b).not.toMatch(/[–—]/);
  });
});

test.describe("lib/agenda: config", () => {
  test("valores fora da lista viram o padrão; antecedência é livre", () => {
    expect(normalizarConfigDaAgenda(null)).toEqual(AGENDA_PADRAO);
    expect(normalizarConfigDaAgenda({ ativa: true, antecedenciaMin: 45, intervaloMin: 7, inicio: "seguido" })).toEqual({
      ...AGENDA_PADRAO, ativa: true, antecedenciaMin: 45, inicio: "seguido",
    });
    expect(quandoFalado(em("2026-10-29", "10:30"), AGORA)).toBe("amanhã, quinta, 29/10, às 10h30");
  });
});

test.describe("lib/agenda: horário próprio", () => {
  test("o próprio vale; sem ele, a cópia do de atendimento; o banco guarda normalizado", () => {
    const proprio: BusinessHours = { ...HORAS, sab: { open: false, from: "08:00", to: "12:00" } };
    expect(horarioDaAgenda({ ...CFG, horario: proprio }, HORAS)).toBe(proprio);
    expect(horarioDaAgenda({ ...CFG, horario: null }, HORAS)).toBe(HORAS);
    expect(horarioDaAgenda({ ...CFG, horario: null }, null)).toBeNull();
    expect(normalizarConfigDaAgenda({ horario: { seg: { open: true, from: "10:00", to: "12:00" } } }).horario?.seg).toEqual({
      open: true, from: "10:00", to: "12:00",
    });
  });
});

test.describe("lib/agenda: lembrete às 9h do dia anterior aberto", () => {
  // HORAS: segunda a sexta abertas, sábado só manhã, domingo fechado.
  const semSabado: BusinessHours = { ...HORAS, sab: { open: false, from: "08:00", to: "12:00" } };
  test("dia comum: a execução cobre só amanhã", () => {
    expect(janelaDoLembrete("2026-10-28", HORAS)).toEqual({ de: "2026-10-29", ate: "2026-10-29" });
  });
  test("sexta com sábado e domingo fechados: saem os de sábado, domingo e segunda", () => {
    expect(janelaDoLembrete("2026-10-30", semSabado)).toEqual({ de: "2026-10-31", ate: "2026-11-02" });
  });
  test("empresa fechada no dia: não roda", () => {
    expect(janelaDoLembrete("2026-11-01", HORAS)).toBeNull();
    expect(janelaDoLembrete("2026-10-31", semSabado)).toBeNull();
  });
  test("feriado não entra: vale só o horário semanal", () => {
    // 02/11 (Finados) é segunda: para o produto, um dia aberto como outro qualquer.
    expect(janelaDoLembrete("2026-11-02", HORAS)).toEqual({ de: "2026-11-03", ate: "2026-11-03" });
    expect(diaDoLembrete("2026-11-03", HORAS)).toBe("2026-11-02");
  });
  test("o dia do lembrete de um horário e quem fica sem", () => {
    expect(diaDoLembrete("2026-11-02", semSabado)).toBe("2026-10-30");
    const inicio = em("2026-11-02", "10:00");
    expect(lembreteDoHorario({ inicio, marcadoEm: em("2026-10-30", "08:59"), hours: semSabado, ligado: true })).toEqual({ dia: "2026-10-30" });
    // Marcado depois da execução que o cobriria: sem lembrete.
    expect(lembreteDoHorario({ inicio, marcadoEm: em("2026-10-30", "09:00"), hours: semSabado, ligado: true })).toBeNull();
    expect(lembreteDoHorario({ inicio, marcadoEm: AGORA, hours: semSabado, ligado: false })).toBeNull();
    expect(execucaoDoDia("2026-10-30")).toBe(em("2026-10-30", "09:00"));
  });
});

test.describe("lib/feriados e lib/agenda: feriados nacionais", () => {
  test("Páscoa e móveis calculados; fixos do ano", () => {
    expect(pascoa(2026)).toBe("2026-04-05");
    expect(pascoa(2027)).toBe("2027-03-28");
    expect(feriadoDoDia("2026-04-03")).toEqual({ dia: "2026-04-03", nome: "Sexta-feira Santa", tipo: "nacional" });
    expect(feriadoDoDia("2026-02-17")?.tipo).toBe("facultativo"); // Carnaval
    expect(feriadoDoDia("2026-11-20")?.nome).toBe("Dia da Consciência Negra");
    expect(feriadoDoDia("2026-10-28")).toBeNull();
    expect(feriadosDoAno(2026).filter((x) => x.tipo === "nacional")).toHaveLength(10);
  });
  test("feriado nacional vem bloqueado para a IA; o dono libera um específico", () => {
    const base = { agora: AGORA, hours: HORAS, ocupados: [], duracaoMin: 30, periodo: "manha" as const };
    // 02/11/2026 é segunda (Finados).
    const r = consultarPeriodo({ ...base, config: CFG, dia: "2026-11-02" });
    expect(r).toEqual({ tipo: "fechado", feriado: "Finados" });
    expect(textoDaConsulta({ dia: "2026-11-02", periodo: "manha", resultado: r, agora: AGORA, antecedenciaMin: 120 })).toContain("é feriado (Finados)");
    expect(consultarPeriodo({ ...base, config: { ...CFG, feriadosLiberados: ["2026-11-02"] }, dia: "2026-11-02" }).tipo).toBe("ofertas");
    expect(validarHorario({ ...base, config: CFG, inicio: em("2026-11-02", "09:00") })).toBe("fora");
    // Ponto facultativo só aparece marcado: não bloqueia.
    expect(feriadoQueFecha("2027-02-08", CFG)).toBeNull();
  });
});

test.describe("lib/agenda: períodos pelo horário da agenda", () => {
  const tarde: BusinessHours = { ...HORAS, qui: { open: true, from: "13:00", to: "17:00" } };
  test("das 13h às 17h é só à tarde; pedir manhã diz o que existe", () => {
    expect(periodosDoDia("2026-10-29", tarde)).toEqual(["tarde"]);
    expect(periodosDoDia("2026-10-28", HORAS)).toEqual(["manha", "tarde"]);
    const r = consultarPeriodo({ agora: AGORA, hours: tarde, ocupados: [], config: CFG, duracaoMin: 30, dia: "2026-10-29", periodo: "manha" });
    expect(r).toEqual({ tipo: "semPeriodo", periodos: ["tarde"] });
    expect(textoDaConsulta({ dia: "2026-10-29", periodo: "manha", resultado: r, agora: AGORA, antecedenciaMin: 120 })).toBe(
      "Amanhã, quinta, 29/10 só temos horário à tarde. Pode ser?"
    );
  });
  test("o bloco do prompt resume os períodos da semana", () => {
    expect(resumoDosPeriodos(HORAS)).toBe("segunda a sexta: manhã e tarde; sábado: manhã");
  });
});

test.describe("Prompt do agente: a agenda ligada substitui o objetivo Agendar", () => {
  const cfg = { ...EMPTY_CONFIG, companyName: "Loja", companyWhat: "vende coisas.", agentName: "Ana", goals: ["duvidas", "agendar"] };
  test("sem agenda ninguém marca, nem o avançado", () => {
    const g = compilePersona({ mode: "guiado", config: cfg });
    expect(g.ok && g.persona).toContain('NUNCA use "agendar"');
    expect(g.ok && g.persona).toContain("Você não marca horários nem conversas");
    const a = compilePersona({ mode: "avancado", persona: "### IDENTIDADE\nVocê é a Ana. Confirmou dia e período: use agendar." });
    expect(a.ok && a.persona).toContain('NUNCA use "agendar"');
    // A IA dizia "deixei reservado pra amanhã às 18h" sem agenda (bateria ia, 29/10).
    for (const r of [g, a]) expect(r.ok && r.persona).toContain("Nunca diga que um horário ficou reservado, marcado, combinado ou confirmado");
    // ... e na PRECEDÊNCIA, acima do texto do cliente (o avançado da OBS manda confirmar).
    for (const r of [g, a]) expect(r.ok && r.persona).toContain("Esta conta não tem agenda ligada: você NUNCA confirma, reserva nem marca horário");
    const comAgenda = compilePersona({ mode: "guiado", config: cfg, agendaAtiva: true });
    expect(comAgenda.ok && comAgenda.persona).not.toContain("Esta conta não tem agenda ligada");
  });
  test("o prompt real da OBS continua cabendo no limite com a base nova", () => {
    const obs = compilePersona({ mode: "avancado", persona: fs.readFileSync("e2e/fixtures/persona-obs.txt", "utf8") });
    expect(obs.ok, obs.ok ? "" : obs.motivo).toBe(true);
  });
  test("sem agenda o esquema não tem agendar, e a trava converte o que escapar em pedido de ajuda", () => {
    expect(acoesDoTurno(false)).toEqual(["none", "pausar"]);
    expect(acoesDoTurno(true)).toEqual(["none", "agendar", "pausar"]);
    const escapou = { action: "agendar", pedido_novo: false, summary: "quer amanhã às 18h" };
    expect(travaSemAgenda(escapou, false)).toEqual({ action: "pausar", pedido_novo: true, summary: "quer amanhã às 18h" });
    // Com a agenda ligada a trava não mexe (quem decide é decidirAgenda).
    expect(travaSemAgenda(escapou, true)).toBe(escapou);
    const nada = { action: "none", pedido_novo: false };
    expect(travaSemAgenda(nada, false)).toBe(nada);
  });
  test("com agenda, o prompt manda seguir a seção AGENDA e o sistema oferece os horários", () => {
    const g = compilePersona({ mode: "guiado", config: cfg, agendaAtiva: true });
    expect(g.ok && g.persona).toContain("siga a seção AGENDA");
    expect(g.ok && g.persona).toContain("um dos horários que o sistema ofereceu");
    expect(g.ok && g.persona).not.toMatch(/[\u2013\u2014]/);
  });
  test("o objetivo Agendar sumiu da lista e da config", () => {
    expect(GOALS.map((g) => g.value)).toEqual(["duvidas", "qualificar"]);
    const v = validateConfig(cfg);
    expect(v.ok && v.value.goals).toEqual(["duvidas"]);
  });
});

test.describe("lib/agenda: confirmação de presença depois do lembrete", () => {
  const servicos = [{ id: 7, nome: "Avaliação", duracaoMin: 30 }];
  const base = { codigo: "A1", id: 9, servicoId: 7, servicoNome: "Avaliação", inicio: em("2026-10-29", "10:30"), fim: em("2026-10-29", "11:00") };
  test("o bloco diz o estado de cada horário e só pede confirmação quando há lembrete aguardando", () => {
    const aguardando = blocoDaAgenda({ agora: AGORA, servicos, config: CFG, hours: HORAS, daPessoa: [{ ...base, lembreteEnviadoEm: AGORA - 1, confirmadoEm: null }] });
    expect(aguardando).toContain("[A1] Avaliação, amanhã, quinta, 29/10, às 10h30 (lembrete enviado, aguardando confirmação)");
    expect(aguardando).toContain('agenda.acao "confirmar"');
    const confirmado = blocoDaAgenda({ agora: AGORA, servicos, config: CFG, hours: HORAS, daPessoa: [{ ...base, lembreteEnviadoEm: AGORA - 2, confirmadoEm: AGORA - 1 }] });
    expect(confirmado).toContain("(confirmado pelo contato)");
    expect(confirmado).not.toContain('agenda.acao "confirmar"');
    const semLembrete = blocoDaAgenda({ agora: AGORA, servicos, config: CFG, hours: HORAS, daPessoa: [base] });
    expect(semLembrete).not.toContain("aguardando confirmação");
  });
  test("decidirAgenda: confirmar com código válido grava; sem código, nada", () => {
    const ctx = { agora: AGORA, hours: HORAS, ocupados: [], config: CFG, servicos, daPessoa: [base] };
    const ok = decidirAgenda({ ...ctx, action: "none", saida: { ...VAZIA, acao: "confirmar", agendamento: "a1" } });
    expect(ok.tipo === "confirmar" && ok.agendamento.id).toBe(9);
    expect(decidirAgenda({ ...ctx, action: "none", saida: { ...VAZIA, acao: "confirmar", agendamento: "A7" } }).tipo).toBe("nada");
  });
});

test("texto do lembrete (versão 1 do dono): primeiro nome, serviço, empresa, quando, pede o SIM e oferece remarcar", () => {
  const t = textoDoLembrete({ nome: "Ana Paula", empresa: "Ótica Vision", servico: "Exame de vista", inicio: em("2026-10-29", "10:30"), agora: AGORA });
  expect(t).toBe(
    "Oi, Ana! Seu horário de Exame de vista na Ótica Vision está reservado para você amanhã, quinta, 29/10, às 10h30. Pode confirmar respondendo SIM? Se precisar mudar, é só me dizer um novo dia que eu remarco por aqui."
  );
  expect(textoDoLembrete({ nome: null, empresa: "Loja", servico: "Corte", inicio: em("2026-10-29", "10:30"), agora: AGORA })).toMatch(/^Oi! Seu horário de Corte/);
  expect(t).not.toMatch(/[\u2013\u2014]|SAIR/);
});

test("o lembrete gravado na conversa não é resposta da IA nem do time, e vira balão com rótulo próprio", () => {
  const lembrete = { bot_message: "Oi, Ana! Seu horário...", message_type: "lembrete" };
  expect(ehLembrete("lembrete")).toBe(true);
  expect(respostaDaIa(lembrete)).toBe(false);
  expect(respostaHumana(lembrete)).toBe(false);
  expect(respostaDaIa({ bot_message: "oi", message_type: null })).toBe(true);
  const bolhas = rowsToBubbles([
    { id: 1, phone: "5511900000000", nomewpp: null, user_message: null, active: null, created_at: "2026-10-28T12:00:00Z", ...lembrete },
  ]);
  expect(bolhas).toHaveLength(1);
  expect(bolhas[0]).toMatchObject({ side: "out", lembrete: true, content: "Oi, Ana! Seu horário..." });
});

test.describe("Grade semanal: trechos abertos e fechados do dia (redesenho de 31/10/2026)", () => {
  const h = (dias: Partial<Record<string, [string, string] | null>>): BusinessHours => {
    const base = { open: false, from: "09:00", to: "18:00" };
    const chaves = ["seg", "ter", "qua", "qui", "sex", "sab", "dom"] as const;
    return Object.fromEntries(
      chaves.map((k) => [k, dias[k] ? { open: true, from: dias[k]![0], to: dias[k]![1] } : base]),
    ) as BusinessHours;
  };
  const obs = h({ seg: ["13:00", "18:00"], ter: ["13:00", "18:00"], qua: ["13:00", "18:00"], qui: ["13:00", "18:00"], sex: ["13:00", "18:00"] });
  // 26/10/2026 é segunda; 30/10 sexta; 31/10 sábado.

  test("dia aberto: um trecho aberto e o resto fechado; dia fechado: o dia inteiro", () => {
    expect(trechosAbertosDoDia("2026-10-30", obs)).toEqual([[780, 1080]]);
    expect(trechosFechadosDoDia("2026-10-30", obs)).toEqual([
      [0, 780],
      [1080, 1440],
    ]);
    expect(trechosAbertosDoDia("2026-10-31", obs)).toEqual([]);
    expect(trechosFechadosDoDia("2026-10-31", obs)).toEqual([[0, 1440]]);
    expect(trechosFechadosDoDia("2026-10-30", null)).toEqual([[0, 1440]]);
  });

  test("expediente que vira a noite: o resto vai para a madrugada do dia seguinte", () => {
    const noite = h({ sex: ["18:00", "02:00"] });
    expect(trechosAbertosDoDia("2026-10-30", noite)).toEqual([[1080, 1440]]);
    expect(trechosAbertosDoDia("2026-10-31", noite)).toEqual([[0, 120]]);
    expect(trechosFechadosDoDia("2026-10-31", noite)).toEqual([[120, 1440]]);
    // A grade abre no meio do expediente da noite (21h), não ao meio-dia entre a madrugada e a noite.
    const semana = ["2026-10-26", "2026-10-27", "2026-10-28", "2026-10-29", "2026-10-30", "2026-10-31", "2026-11-01"];
    expect(minutoParaCentralizar(semana, noite, inicioDoDiaSP("2026-11-05"))).toBe(21 * 60);
  });

  test("horário de uma hora: dois trechos fechados em volta; um dia fechado no meio da semana", () => {
    const curto = h({ seg: ["13:00", "14:00"], ter: ["13:00", "14:00"], qui: ["13:00", "14:00"], sex: ["13:00", "14:00"] });
    expect(trechosFechadosDoDia("2026-10-26", curto)).toEqual([
      [0, 780],
      [840, 1440],
    ]);
    expect(trechosFechadosDoDia("2026-10-28", curto)).toEqual([[0, 1440]]);
  });

  test("onde a grade abre: o agora dentro do horário; senão o meio do horário da semana", () => {
    const semana = ["2026-10-26", "2026-10-27", "2026-10-28", "2026-10-29", "2026-10-30", "2026-10-31", "2026-11-01"];
    // Quinta 16h10 (dentro): o próprio agora.
    expect(minutoParaCentralizar(semana, obs, inicioDoDiaSP("2026-10-29") + (16 * 60 + 10) * 60_000)).toBe(16 * 60 + 10);
    // Sexta 20h05 (fora): o meio de 13h às 18h.
    expect(minutoParaCentralizar(semana, obs, inicioDoDiaSP("2026-10-30") + (20 * 60 + 5) * 60_000)).toBe(15 * 60 + 30);
    // Outra semana (o agora não está nela): o meio do horário.
    expect(minutoParaCentralizar(semana, obs, inicioDoDiaSP("2026-11-05") + 15 * 60 * 60_000)).toBe(15 * 60 + 30);
    // Sem horário nenhum: o meio do dia comercial.
    expect(minutoParaCentralizar(semana, null, inicioDoDiaSP("2026-10-29"))).toBe(13 * 60);
  });

  test("feriado que a agenda guarda fechado: o dia todo fechado, e a grade não centraliza no agora dele", () => {
    // 02/11/2026 (segunda) é Finados, nacional.
    expect(trechosAbertosDoDia("2026-11-02", obs, CFG)).toEqual([]);
    expect(trechosFechadosDoDia("2026-11-02", obs, CFG)).toEqual([[0, 1440]]);
    // Liberado pelo dono, volta a atender; sem a config, o feriado não conta.
    expect(trechosAbertosDoDia("2026-11-02", obs, { ...CFG, feriadosLiberados: ["2026-11-02"] })).toEqual([[780, 1080]]);
    expect(trechosAbertosDoDia("2026-11-02", obs)).toEqual([[780, 1080]]);
    const semana = ["2026-11-02", "2026-11-03", "2026-11-04", "2026-11-05", "2026-11-06", "2026-11-07", "2026-11-08"];
    const quatorzeDoFeriado = inicioDoDiaSP("2026-11-02") + 14 * 60 * 60_000;
    expect(minutoParaCentralizar(semana, obs, quatorzeDoFeriado, CFG)).toBe(15 * 60 + 30);
    expect(minutoParaCentralizar(semana, obs, quatorzeDoFeriado)).toBe(14 * 60);
  });
});

test.describe("lib/agenda: ensaio com lead simulado (04/11/2026)", () => {
  const agora = em("2026-11-05", "10:30"); // quinta
  const base = { agora, motivo: "", acao: "" };

  test("a resposta do próprio modelo não basta para a rede consultar", () => {
    // Antes: "posso agendar" na resposta + "hoje" na mensagem = lista de horários.
    expect(consultaDeSeguranca({ ...base, mensagem: "hoje to sem tempo, me explica", resposta: "Posso agendar uma demonstração rápida.", action: "none" })).toBeNull();
    expect(consultaDeSeguranca({ ...base, mensagem: "amanhã eu vejo", resposta: "Quer agendar um horário?", action: "none" })).toBeNull();
    // A mensagem da pessoa continua valendo sozinha.
    expect(consultaDeSeguranca({ ...base, mensagem: "quero marcar uma consulta amanhã", resposta: "Claro!", action: "none" })).toEqual({ dia: "2026-11-06", periodo: "" });
    // Pedido de ajuda para ver horário (o caso de 29/10): a resposta ainda conta.
    expect(consultaDeSeguranca({ ...base, mensagem: "terça que vem, à tarde", resposta: "Vou ver os horários e já te confirmo.", action: "pausar", motivo: "fechar" })).toEqual({ dia: "2026-11-10", periodo: "tarde" });
  });

  test("primeira resposta a lead de campanha: sem consulta, a menos que ele fale em marcar ou num dia", () => {
    const abertura = { agora, daCampanha: true, respostasAntes: 0 };
    expect(consultaBarradaNaAbertura({ ...abertura, mensagem: "Bom dia. Pode me explicar por aqui mesmo? nao tenho tempo pra ligação." })).toBe(true);
    expect(consultaBarradaNaAbertura({ ...abertura, mensagem: "quero entender melhor" })).toBe(true);
    expect(consultaBarradaNaAbertura({ ...abertura, mensagem: "quanto custa?" })).toBe(true);
    // Pediu para marcar, falou em horário ou trouxe um dia: a consulta segue.
    expect(consultaBarradaNaAbertura({ ...abertura, mensagem: "quero marcar uma consulta amanhã" })).toBe(false);
    expect(consultaBarradaNaAbertura({ ...abertura, mensagem: "tem horário essa semana?" })).toBe(false);
    expect(consultaBarradaNaAbertura({ ...abertura, mensagem: "pode ser segunda à tarde" })).toBe(false);
    // Fora da abertura de campanha a trava não existe.
    expect(consultaBarradaNaAbertura({ ...abertura, daCampanha: false, mensagem: "Bom dia, me explica por aqui" })).toBe(false);
    expect(consultaBarradaNaAbertura({ ...abertura, respostasAntes: 1, mensagem: "Bom dia, me explica por aqui" })).toBe(false);
    expect(consultaBarradaNaAbertura({ ...abertura, mensagem: null })).toBe(false);
    // Dia com hora, em qualquer grafia (a regra é `horariosCitados`), libera; número que não é hora, não.
    expect(consultaBarradaNaAbertura({ ...abertura, mensagem: "pode ser amanhã às 16h30" })).toBe(false);
    expect(consultaBarradaNaAbertura({ ...abertura, mensagem: "amanhã 10hrs" })).toBe(false);
    expect(consultaBarradaNaAbertura({ ...abertura, mensagem: "hoje às 5 reais de diferença" })).toBe(true);
  });
  test("o modelo perguntou manhã ou tarde depois de a pessoa dizer o dia: consulta (29/10)", () => {
    expect(consultaDeSeguranca({ ...base, mensagem: "segunda", resposta: "Prefere manhã ou tarde?", action: "none" })).toEqual({ dia: "2026-11-09", periodo: "" });
    // Só a resposta oferecendo agendar continua não contando.
    expect(consultaDeSeguranca({ ...base, mensagem: "segunda", resposta: "Posso agendar uma demonstração?", action: "none" })).toBeNull();
    expect(falaEmMarcar("acha horário bom pra isso")).toBe(false);
  });
  test("saudação e palavra de tempo no meio do assunto não são pedido de horário", () => {
    const abertura = { agora, daCampanha: true, respostasAntes: 0 };
    const semCampanha = { ...abertura, daCampanha: false };
    // "Bom dia" sozinho: nem dia, nem consulta, com ou sem campanha.
    expect(pedidoDeHorario("Bom dia", agora)).toBeNull();
    expect(pedidoDeHorario("boa noite!", agora)).toBeNull();
    expect(consultaBarradaNaAbertura({ ...abertura, mensagem: "Bom dia" })).toBe(true);
    expect(consultaDeSeguranca({ ...base, mensagem: "Bom dia", resposta: "", action: "none" })).toBeNull();
    expect(consultaDeSeguranca({ ...base, mensagem: "Bom dia", resposta: "Posso agendar?", action: "none" })).toBeNull();
    // A resposta natural à pergunta da campanha (round 4 do ensaio).
    const resposta = "Bom dia\n\nhoje depende da recepção mesmo\n\nfora do horario normalmente fica pra responder depois";
    expect(consultaBarradaNaAbertura({ ...abertura, mensagem: resposta })).toBe(true);
    expect(consultaBarradaNaAbertura({ ...abertura, mensagem: "Pode me explicar por aqui mesmo? Hoje às vezes demora sim, depende do horário" })).toBe(true);
    expect(consultaDeSeguranca({ ...base, mensagem: resposta, resposta: "", action: "none" })).toBeNull();
    // Pergunta do horário de funcionamento não é lista de horários (vale sem campanha, em produção).
    expect(falaEmMarcar("vocês abrem hoje? qual o horário?")).toBe(false);
    expect(consultaDeSeguranca({ ...base, mensagem: "vocês abrem hoje? qual o horário?", resposta: "", action: "none" })).toBeNull();
    // Saudação junto de um pedido de verdade: consulta.
    expect(consultaBarradaNaAbertura({ ...abertura, mensagem: "Bom dia, quero marcar amanhã" })).toBe(false);
    expect(consultaDeSeguranca({ ...base, mensagem: "Bom dia, quero marcar amanhã", resposta: "", action: "none" })).toEqual({ dia: "2026-11-06", periodo: "" });
    expect(consultaBarradaNaAbertura({ ...abertura, mensagem: "boa tarde, tem horário hoje?" })).toBe(false);
    expect(consultaDeSeguranca({ ...base, mensagem: "boa tarde, tem horário hoje?", resposta: "", action: "none" })).toEqual({ dia: "2026-11-05", periodo: "" });
    expect(consultaBarradaNaAbertura({ ...semCampanha, mensagem: "Bom dia" })).toBe(false);
    // Dia com hora ou período na abertura ainda consulta ("posso te mostrar?" "pode ser amanhã às 10").
    expect(consultaBarradaNaAbertura({ ...abertura, mensagem: "pode ser amanhã às 10" })).toBe(false);
  });

  test("agendamento como assunto do produto não é pedido de horário (rodada 6 do ensaio)", () => {
    const p14 = "Hoje ele faz mais menu mesmo\n\nOrçamento e agendamento nao faz redondo nao\n\nMas sinceramente eu nao quero trocar agora nao";
    const p02 = "Entendi. Na prática ele marca sozinho mesmo ou precisa aprovar antes?\n\nHoje aqui chega mais pedido de agendamento.";
    expect(falaEmMarcar(p14)).toBe(false);
    expect(falaEmMarcar(p02)).toBe(false);
    expect(consultaDeSeguranca({ ...base, mensagem: p14, resposta: "", action: "none" })).toBeNull();
    expect(consultaDeSeguranca({ ...base, mensagem: p02, resposta: "", action: "none" })).toBeNull();
    // O verbo continua valendo.
    expect(falaEmMarcar("quero agendar pra amanhã")).toBe(true);
    expect(falaEmMarcar("agenda pra mim segunda")).toBe(true);
    expect(falaEmMarcar("pode agendar?")).toBe(true);
    expect(consultaDeSeguranca({ ...base, mensagem: "quero agendar pra amanhã", resposta: "", action: "none" })).toEqual({ dia: "2026-11-06", periodo: "" });
  });
});
