import { describe, expect, it } from "vitest";
import { inicioDoDiaSP } from "../../../lib/fuso";
import {
  chaveDaChamada,
  FERRAMENTAS,
  ferramentasDaChamada,
  lerArgumentos,
  pertoDaHora,
  type NomeDaFerramenta,
} from "./ferramentas";

const nomes = Object.keys(FERRAMENTAS) as NomeDaFerramenta[];

describe("tool registry (T2-04)", () => {
  it("no schema names a company, a phone or a conversation", () => {
    const texto = JSON.stringify(ferramentasDaChamada(nomes).map((f) => f.function.parameters));
    expect(texto).not.toMatch(/client_id|clientId|phone|telefone|empresa|conversa/i);
    for (const f of ferramentasDaChamada(nomes)) expect(f.function.parameters).toMatchObject({ additionalProperties: false });
  });
  it("T3-06 buscar_conversa_antiga has only texto and refuses an extra scope field", () => {
    expect(lerArgumentos("buscar_conversa_antiga", JSON.stringify({ texto: "tarde", phone: "5511" }))).toMatchObject({
      ok: false,
      erro: "argumentos_invalidos",
    });
    expect(FERRAMENTAS.buscar_conversa_antiga.efeito).toBe("le");
  });
  it("an argument cannot override the injected scope", () => {
    const r = lerArgumentos("cancelar", JSON.stringify({ agendamento: "A1", client_id: "x" }));
    expect(r).toMatchObject({ ok: false, erro: "argumentos_invalidos" });
  });
  it.each([
    ["buscar_conversa_antiga", { texto: "prefiro à tarde" }],
    ["buscar_conhecimento", { pergunta: "preço?" }],
    ["ver_horarios", { servico: "Corte", dia: null, periodo: "tarde", hora: null }],
    ["ver_horarios", { servico: "Corte", dia: "2026-12-18", periodo: "manha", hora: "09:30" }],
    ["marcar", { opcao: 2, servico: null, inicio: null }],
    ["remarcar", { agendamento: "A1", opcao: 2, inicio: null }],
    ["cancelar", { agendamento: "A1" }],
    ["confirmar_presenca", { agendamento: "A1" }],
    ["chamar_pessoa", { resumo: "desconto", cliente_pediu: false, horario: null }],
    ["enviar_midia", { chave: "tabela" }],
    ["responder_horario_segurado", { decisao: "pode" }],
  ])("accepts the arguments of %s", (nome, args) => {
    expect(lerArgumentos(nome, JSON.stringify(args))).toMatchObject({ ok: true });
  });
  it("refuses a booking with neither an option nor service and start, and unknown tools", () => {
    expect(lerArgumentos("marcar", JSON.stringify({ opcao: null, servico: "Corte", inicio: null }))).toMatchObject({ ok: false });
    expect(lerArgumentos("apagar_tudo", "{}")).toMatchObject({ ok: false, erro: "ferramenta_desconhecida" });
    expect(lerArgumentos("cancelar", "{")).toMatchObject({ ok: false });
  });
});

describe("ver_horarios hora", () => {
  it("the description tells the model to fill hora with a time the person named", () => {
    const f = ferramentasDaChamada(["ver_horarios"])[0];
    expect(f.function.description).toContain("Preencha `hora` quando a pessoa disse um horário, para as opções ficarem perto dele.");
    expect(f.function.parameters).toMatchObject({ required: expect.arrayContaining(["hora"]) });
  });
  it("a named time becomes that instant of the day in Sao Paulo, an invalid one is ignored", () => {
    expect(pertoDaHora("2026-12-18", "09:30")).toBe(inicioDoDiaSP("2026-12-18") + (9 * 60 + 30) * 60_000);
    expect(pertoDaHora("2026-12-18", "00:00")).toBe(inicioDoDiaSP("2026-12-18"));
    expect(pertoDaHora("2026-12-18", "23:59")).toBe(inicioDoDiaSP("2026-12-18") + (23 * 60 + 59) * 60_000);
    expect(pertoDaHora("2026-12-18", "25:00")).toBeUndefined();
    expect(pertoDaHora("2026-12-18", "9:30")).toBeUndefined();
    expect(pertoDaHora("2026-12-18", "09:60")).toBeUndefined();
    expect(pertoDaHora("2026-12-18", null)).toBeUndefined();
    expect(pertoDaHora("2026-12-18", undefined as never)).toBeUndefined();
  });
  it("hora null names the same call as a missing hora", () => {
    const a = chaveDaChamada("ver_horarios", { servico: "Corte", dia: "2026-12-18", periodo: "manha", hora: null });
    const b = chaveDaChamada("ver_horarios", { servico: "Corte", dia: "2026-12-18", periodo: "manha" });
    expect(a).toBe(b);
  });
});

describe("dedupe (T2-11)", () => {
  it("key order and time zone spelling do not make a new call, also for a write tool", () => {
    const a = chaveDaChamada("marcar", { servico: "Corte", inicio: "2026-12-18T10:00:00-03:00", opcao: null });
    const b = chaveDaChamada("marcar", { inicio: "2026-12-18T13:00:00Z", servico: "Corte " });
    expect(a).toBe(b);
    expect(chaveDaChamada("cancelar", { agendamento: "A1" })).not.toBe(chaveDaChamada("confirmar_presenca", { agendamento: "A1" }));
  });
});
