import { describe, expect, it } from "vitest";
import { chaveDaChamada, FERRAMENTAS, ferramentasDaChamada, lerArgumentos, type NomeDaFerramenta } from "./ferramentas";

const nomes = Object.keys(FERRAMENTAS) as NomeDaFerramenta[];

describe("tool registry (T2-04)", () => {
  it("no schema names a company, a phone or a conversation", () => {
    const texto = JSON.stringify(ferramentasDaChamada(nomes).map((f) => f.function.parameters));
    expect(texto).not.toMatch(/client_id|clientId|phone|telefone|empresa|conversa/i);
    for (const f of ferramentasDaChamada(nomes)) expect(f.function.parameters).toMatchObject({ additionalProperties: false });
  });
  it("an argument cannot override the injected scope", () => {
    const r = lerArgumentos("cancelar", JSON.stringify({ agendamento: "A1", client_id: "x" }));
    expect(r).toMatchObject({ ok: false, erro: "argumentos_invalidos" });
  });
  it.each([
    ["buscar_conhecimento", { pergunta: "preço?" }],
    ["ver_horarios", { servico: "Corte", dia: null, periodo: "tarde" }],
    ["marcar", { opcao: 2, servico: null, inicio: null }],
    ["remarcar", { agendamento: "A1", opcao: 2 }],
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

describe("dedupe (T2-11)", () => {
  it("key order and time zone spelling do not make a new call, also for a write tool", () => {
    const a = chaveDaChamada("marcar", { servico: "Corte", inicio: "2026-12-18T10:00:00-03:00", opcao: null });
    const b = chaveDaChamada("marcar", { inicio: "2026-12-18T13:00:00Z", servico: "Corte " });
    expect(a).toBe(b);
    expect(chaveDaChamada("cancelar", { agendamento: "A1" })).not.toBe(chaveDaChamada("confirmar_presenca", { agendamento: "A1" }));
  });
});
