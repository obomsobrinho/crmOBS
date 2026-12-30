// C06: the named time books by code (plan: owner decision of 2026-12-16). No database: fake tools and model.
import { describe, expect, test, vi } from "vitest";
import type { AgentRun } from "@/lib/agent";
import { normalizeOutput } from "@/lib/agent";
import { AGENDA_PADRAO, type Intervalo } from "@/lib/agenda";
import type { BusinessHours } from "@/lib/agent-prompt";
import type { ContextoDoModelo } from "@/lib/turno-do-nucleo";
import { textoDoHorarioAgendado } from "../regras/textos";
import type { Dados } from "../server/dados";
import { criarExecutar } from "../server/ferramentas";
import { pensar, type Modelo } from "../server/pensar";
import { prepararReserva } from "../server/reserva-por-codigo";

vi.mock("server-only", () => ({}));

const em = (s: string) => Date.parse(`${s}-03:00`);
const HORAS = Object.fromEntries(
  ["seg", "ter", "qua", "qui", "sex", "sab", "dom"].map((d) => [d, { open: d !== "sab" && d !== "dom", from: "13:00", to: "18:00" }]),
) as BusinessHours;
const SERVICO = { id: 1, nome: "Reunião com cliente", duracaoMin: 30 };
const AGORA = em("2026-12-18T00:31:00"); // Friday, processed after midnight

function contexto(extra: { servicos?: typeof SERVICO[]; daPessoa?: ContextoDoModelo["agenda"] extends infer A ? (A extends { daPessoa: infer D } ? D : never) : never } = {}): ContextoDoModelo {
  return {
    agenda: {
      config: { ...AGENDA_PADRAO, ativa: true, antecedenciaMin: 120, intervaloMin: 15, horario: HORAS },
      servicos: extra.servicos ?? [SERVICO],
      daPessoa: extra.daPessoa ?? [],
      hours: HORAS,
      atendimento: HORAS,
    },
    pedidos: [],
    midias: [],
    agoraMs: AGORA,
    agenteId: null,
  };
}
const escrita = em("2026-12-17T23:52:00");
const pedir = (texto: string, ocupados: Intervalo[] = [], c = contexto(), mais: Partial<Parameters<typeof prepararReserva>[0]> = {}) =>
  prepararReserva({
    mensagens: [{ texto: "boa noite", em: escrita }, { texto, em: escrita }],
    agora: AGORA,
    contexto: c,
    temMensagem: true,
    ordem: null,
    ocupados: async () => ocupados,
    ...mais,
  });

describe("prepararReserva", () => {
  test("named day and time, free slot: books it with the exact start", async () => {
    const r = await pedir("amanha umas 14h vc consegue me mostrar?");
    expect(r?.chamada).toEqual({
      nome: "marcar",
      args: { opcao: null, servico: "Reunião com cliente", inicio: new Date(em("2026-12-18T14:00:00")).toISOString() },
    });
    expect(r?.sistema).toContain("Não ofereça outros horários");
  });

  test("slot taken: says so and reads the ones near it, never books another (attendance sheet, 4)", async () => {
    const r = await pedir("amanha 14h", [{ inicio: em("2026-12-18T14:00:00"), fim: em("2026-12-18T14:30:00") }]);
    expect(r?.chamada).toEqual({ nome: "ver_horarios", args: { servico: "Reunião com cliente", dia: "2026-12-18", periodo: "tarde", hora: "14:00" } });
    expect(r?.sistema).toContain("não está livre");
    expect(r?.naoMarcar).toBeTruthy();
  });

  test("inside the minimum notice: the team is called and the slot held (attendance sheet, 7)", async () => {
    // 13:00 is 60 min after 12:00 (minimum 120 min).
    const meioDia = em("2026-12-18T12:00:00");
    const perto = await pedir("hoje 13h", [], contexto(), { agora: meioDia, mensagens: [{ texto: "hoje 13h", em: meioDia }] });
    expect(perto?.chamada).toMatchObject({ nome: "chamar_pessoa", args: { cliente_pediu: false, horario: { inicio: new Date(em("2026-12-18T13:00:00")).toISOString() } } });
    const c17 = { ...contexto(), pedidos: [{ id: 1, summary: "x", motivo: null, avisado_em: null }] };
    expect(await pedir("hoje 13h", [], c17, { agora: meioDia, mensagens: [{ texto: "hoje 13h", em: meioDia }] })).toBeNull();
    expect((await pedir("hoje 15h", [], contexto(), { agora: meioDia, mensagens: [{ texto: "hoje 15h", em: meioDia }] }))?.chamada?.nome).toBe("marcar");
  });

  test("outside the hours: says the hours and offers inside them", async () => {
    const r = await pedir("amanha 20h");
    expect(r?.chamada).toMatchObject({ nome: "ver_horarios", args: { periodo: "tarde", hora: "20:00" } });
    expect(r?.sistema).toContain("atende das 13h às 18h");
  });

  test("two services and none named: today's flow; one named books", async () => {
    const dois = contexto({ servicos: [SERVICO, { id: 2, nome: "Visita técnica", duracaoMin: 60 }] });
    expect(await pedir("amanha 14h", [], dois)).toBeNull();
    const r = await pedir("quero a visita tecnica amanha 14h", [], dois);
    expect(r?.chamada?.args).toMatchObject({ servico: "Visita técnica" });
  });

  test("a future booking exists: never books another", async () => {
    const c = contexto({
      daPessoa: [{ codigo: "A1", id: 9, servicoId: 1, servicoNome: SERVICO.nome, inicio: em("2026-12-21T14:00:00"), fim: em("2026-12-21T14:30:00") }],
    });
    expect(await pedir("amanha 14h", [], c)).toBeNull();
    // C09: a cancel request that names a day is not a request for that day's periods.
    expect(await pedir("vou precisar cancelar a reuniao de sexta", [], c)).toBeNull();
  });

  test("a move of an appointment whose service left the agenda is not prepared on the remaining one", async () => {
    const marcado = (servicoId: number | null) =>
      contexto({
        daPessoa: [{ codigo: "A1", id: 9, servicoId, servicoNome: "Antigo", inicio: em("2026-12-21T14:00:00"), fim: em("2026-12-21T14:30:00") }],
      });
    const trocar = (c: ContextoDoModelo) => pedir("preciso remarcar para terça 15h", [], c, { todas: async () => [] });
    // Present, or a legacy row with no service: today's path moves on the only service.
    for (const id of [1, null]) expect((await trocar(marcado(id)))?.chamada?.nome, String(id)).toBe("remarcar");
    expect(await trocar(marcado(7))).toBeNull();
  });

  test("cancelling or moving with no booking on file: says there is none (attendance sheet, 73, 74)", async () => {
    expect(await pedir("preciso remarcar para sexta 14h")).toBeNull();
    for (const t of ["quero cancelar sexta", "preciso trocar meu horário", "que horas é minha reunião?"]) {
      const r = await pedir(t);
      expect(r?.sistema, t).toContain("não encontrou horário marcado");
      expect(r?.chamada).toBeUndefined();
      expect(r?.naoMarcar).toBeTruthy();
    }
    // A time that is gone goes to a person, not to this answer (81).
    expect(await pedir("não consegui ir na minha reunião de ontem, quero remarcar")).toBeNull();
  });

  test("a range or a time with no day: today's flow", async () => {
    expect(await pedir("amanha depois das 14h")).toBeNull();
    expect(await pedir("pode ser 14h")).toBeNull();
  });

  test("no customer message, a team order or no agenda: today's flow", async () => {
    expect(await pedir("amanha 14h", [], contexto(), { temMensagem: false })).toBeNull();
    expect(await pedir("amanha 14h", [], contexto(), { ordem: { handoffId: 1, segurado: null } })).toBeNull();
    expect(await pedir("amanha 14h", [], { ...contexto(), agenda: null })).toBeNull();
  });

  test("a read that fails: today's flow", async () => {
    const r = await prepararReserva({
      mensagens: [{ texto: "amanha 14h", em: escrita }],
      agora: AGORA,
      contexto: contexto(),
      temMensagem: true,
      ordem: null,
      ocupados: async () => {
        throw new Error("fora do ar");
      },
    });
    expect(r).toBeNull();
  });

  test("day only: the periods with free slots (here only the afternoon)", async () => {
    const r = await pedir("pode ser segunda?");
    expect(r?.chamada).toBeUndefined();
    expect(r?.sistema).toContain("segunda");
    expect(r?.sistema).toContain("à tarde");
    expect(r?.sistema).not.toContain("de manhã");
  });

  test("day only and the day is full: the next day with a free slot", async () => {
    const cheio: Intervalo[] = [{ inicio: em("2026-12-21T00:00:00"), fim: em("2026-12-21T23:59:00") }];
    const r = await prepararReserva({
      mensagens: [{ texto: "segunda", em: escrita }],
      agora: AGORA,
      contexto: contexto(),
      temMensagem: true,
      ordem: null,
      ocupados: async (dia) => (dia === "2026-12-21" ? cheio : []),
    });
    expect(r?.sistema).toContain("não tem horário livre");
    expect(r?.sistema).toContain("terça");
  });

  test("day only and a day the agenda is closed: the next open day", async () => {
    const r = await pedir("sabado");
    expect(r?.sistema).toContain("segunda");
  });
});

describe("pensar com preparo", () => {
  const uso = { inputTokens: 100, outputTokens: 10, cachedInputTokens: 0 };
  const fala = (messages: string[]): AgentRun => ({ output: normalizeOutput({ messages }), usage: uso, model: "gpt-5.4-mini" });

  async function executarObserva() {
    const c = contexto();
    return criarExecutar({
      d: {} as Dados,
      e: { clientId: "c", phone: "p" },
      modo: "observa",
      rodadaId: "r",
      versao: 1,
      temMensagem: true,
      ordem: null,
      contexto: c,
      voltaDoTime: null,
      aviso: () => null,
      buscar: async () => [],
      ocupados: async () => [],
      agora: AGORA,
    });
  }

  test("the model reads the booking result and the D19 sentence is added by code", async () => {
    const preparo = await pedir("amanha umas 14h");
    const vistas: Parameters<Modelo>[0][] = [];
    const modelo: Modelo = async (p) => {
      vistas.push(p);
      return fala(["Claro, te mostro sim!"]);
    };
    const r = await pensar({
      chamada: { persona: "P", history: [], message: "oi", apiKey: "k" },
      regras: "R",
      nomes: ["ver_horarios", "marcar", "chamar_pessoa"],
      executar: await executarObserva(),
      conferir: () => null,
      preparo,
      modelo,
      agora: () => AGORA,
    });
    expect(r.feitas).toEqual(["marcar"]);
    expect(r.chamadasAoModelo).toBe(1);
    const extras = vistas[0].extras ?? [];
    expect(extras.map((e) => e.role)).toEqual(["assistant", "tool", "system"]);
    expect(r.output.messages).toEqual(["Claro, te mostro sim!", textoDoHorarioAgendado(em("2026-12-18T14:00:00"))]);
    expect(r.output.messages[1]).toContain("sexta, dia 18, às 14h");
    expect(r.output.action).toBe("agendar");
  });

  test("the sentence is not doubled when the model wrote it", async () => {
    const preparo = await pedir("amanha 14h");
    const frase = textoDoHorarioAgendado(em("2026-12-18T14:00:00"));
    const r = await pensar({
      chamada: { persona: "P", history: [], message: "oi", apiKey: "k" },
      regras: "R",
      nomes: ["marcar"],
      executar: await executarObserva(),
      conferir: () => null,
      preparo,
      modelo: async () => fala([frase]),
      agora: () => AGORA,
    });
    expect(r.output.messages).toEqual([frase]);
  });

  test("a booking the tool refuses: the model sees the refusal, no sentence, no system note", async () => {
    const preparo = await pedir("amanha 14h");
    const vistas: Parameters<Modelo>[0][] = [];
    const r = await pensar({
      chamada: { persona: "P", history: [], message: "oi", apiKey: "k" },
      regras: "R",
      nomes: ["marcar"],
      executar: async () => ({ estado: "recusada", texto: "Esse horário não está livre. Ofereça outro com ver_horarios." }),
      conferir: () => null,
      preparo,
      modelo: async (p) => {
        vistas.push(p);
        return fala(["Esse horário não deu, posso outro?"]);
      },
      agora: () => AGORA,
    });
    expect(vistas[0].extras?.map((e) => e.role)).toEqual(["assistant", "tool"]);
    expect(r.output.messages).toEqual(["Esse horário não deu, posso outro?"]);
    expect(r.feitas).toEqual([]);
  });

  test("day only: only the instruction goes to the model, nothing is booked", async () => {
    const preparo = await pedir("segunda");
    const vistas: Parameters<Modelo>[0][] = [];
    const r = await pensar({
      chamada: { persona: "P", history: [], message: "oi", apiKey: "k" },
      regras: "R",
      nomes: ["ver_horarios", "marcar"],
      executar: await executarObserva(),
      conferir: () => null,
      preparo,
      modelo: async (p) => {
        vistas.push(p);
        return fala(["Segunda à tarde?"]);
      },
      agora: () => AGORA,
    });
    expect(vistas[0].extras?.map((e) => e.role)).toEqual(["system"]);
    expect(r.feitas).toEqual([]);
  });

  test("no preparo: the loop is exactly as before", async () => {
    const vistas: Parameters<Modelo>[0][] = [];
    await pensar({
      chamada: { persona: "P", history: [], message: "oi", apiKey: "k" },
      regras: "R",
      nomes: ["marcar"],
      executar: await executarObserva(),
      conferir: () => null,
      preparo: null,
      modelo: async (p) => {
        vistas.push(p);
        return fala(["oi"]);
      },
    });
    expect(vistas[0].extras).toEqual([]);
  });
});
