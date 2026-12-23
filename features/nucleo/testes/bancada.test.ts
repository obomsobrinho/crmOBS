// The owner's test screen runs the production core over a conversation in memory (server/bancada.ts):
// what a turn opened, offered or booked comes back in the next one. Fake model, no database.
import { describe, expect, test, vi } from "vitest";
import { normalizeOutput } from "@/lib/agent";
import { conversaDeTesteSchema, lerConversaDeTeste, type ConversaDeTeste } from "../regras/conversa-de-teste";
import type { ContextoDoModelo } from "@/lib/turno-do-nucleo";
import type { Modelo } from "../server/pensar";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/agenda-servidor", () => ({ ocupadosDoDia: async () => [] }));

type Passo = { messages: string[]; action?: "none" | "pausar" } | { nome: string; argumentos: unknown };

async function turno(conversa: ConversaDeTeste, passos: Passo[], o: { mensagem: string | null; pedidoId?: number }) {
  const { nucleoDaBancada } = await import("../server/bancada");
  const recebido: Parameters<Modelo>[0][] = [];
  let i = 0;
  const modelo: Modelo = async (p) => {
    recebido.push(p);
    const passo = passos[Math.min(i++, passos.length - 1)];
    const base = { usage: { inputTokens: 1, outputTokens: 1, cachedInputTokens: 0 }, model: "gpt-6-luna" };
    if ("nome" in passo)
      return { ...base, output: normalizeOutput({ messages: [] }), chamadas: [{ id: `c${i}`, nome: passo.nome, argumentos: JSON.stringify(passo.argumentos) }] };
    return { ...base, output: normalizeOutput({ action: "none", ...passo }) };
  };
  const b = nucleoDaBancada({
    svc: {} as never,
    rpc: async () => null,
    apiKey: "",
    clientId: "c",
    phone: "playground:x",
    conversa,
    retomada: o.mensagem === null ? { pedidoId: o.pedidoId ?? null } : null,
    mensagem: o.mensagem,
    modelo,
  });
  const contexto: ContextoDoModelo = { agenda: null, pedidos: [], midias: [], agoraMs: Date.now(), agenteId: null, conhecimento: null };
  const chamada = { apiKey: "", persona: "### IDENTIDADE\nVocê é a Bia.", knowledge: [], history: [], message: o.mensagem, pedidosAbertos: [], pedidosResolvidos: [] } as never;
  const r = await b.nucleo.modelo(chamada, contexto);
  const fim = await r.fechar(r.output, false);
  return { r, fim, recebido, conversa: b.conversa() };
}
const pedir = { messages: ["Vou chamar alguém do time."], action: "pausar" as const };

describe("the test conversation goes back and forth", () => {
  test("a request opened in one turn is open in the next, and never opened twice", async () => {
    const t1 = await turno(lerConversaDeTeste(null), [pedir], { mensagem: "quero falar com uma pessoa" });
    expect(t1.fim.pedidoNaFila).toBe(true);
    expect(t1.conversa.pedidos).toHaveLength(1);
    // What the browser sends back is accepted as it was.
    const volta = lerConversaDeTeste(JSON.parse(JSON.stringify(t1.conversa)));
    expect(volta).toEqual(t1.conversa);
    const t2 = await turno(volta, [{ messages: ["Tudo certo, já avisei."] }], { mensagem: "ok, obrigado" });
    expect(t2.recebido[0].pedidosAbertos).toEqual([t1.conversa.pedidos[0].resumo]);
    expect(t2.fim.pedidoNaFila).toBe(false);
    expect(t2.conversa.versao).toBe(2);
  });

  test("the team answers: the request stays closed, and the next turn sees it as resolved", async () => {
    const t1 = await turno(lerConversaDeTeste(null), [pedir], { mensagem: "quero falar com uma pessoa" });
    const p = t1.conversa.pedidos[0];
    const fechada = { ...t1.conversa, pedidos: [{ ...p, fechado: true, fechadoEm: Date.now() }] };
    const t2 = await turno(fechada, [{ messages: ["O time disse que sim."] }], { mensagem: null, pedidoId: p.id });
    expect(t2.fim.pedidoNaFila).toBe(false);
    expect(t2.conversa.pedidos).toMatchObject([{ id: p.id, fechado: true }]);
    const t3 = await turno(t2.conversa, [{ messages: ["De nada!"] }], { mensagem: "obrigado" });
    expect(t3.recebido[0].pedidosAbertos).toEqual([]);
    expect(t3.recebido[0].pedidosResolvidos?.[0]).toContain("já respondido pelo time");
  });

  test("a held slot is let go when its request closes without the team's answer", async () => {
    const inicio = Date.now() + 86_400_000;
    const mundo: ConversaDeTeste = {
      versao: 1,
      seq: { pedido: 1, agendamento: 1, proposta: 0 },
      pedidos: [{ id: 1, resumo: "Encaixe amanhã", origem: "ia", fechado: true, fechadoEm: Date.now(), segurado: { agendamentoId: 1, inicio } }],
      agendamentos: [{ id: 1, servicoId: 7, servicoNome: "Avaliação", inicio, fim: inicio + 1, status: "segurado" }],
      proposta: null,
    };
    const t = await turno(mundo, [{ messages: ["Oi!"] }], { mensagem: "oi" });
    expect(t.conversa.agendamentos[0].status).toBe("cancelado");
  });
});

describe("what the browser sends is checked", () => {
  test("out of shape starts a new conversation; the summaries of the paid suites become requests", () => {
    for (const lixo of [null, "x", { versao: -1 }, { pedidos: [] }]) expect(lerConversaDeTeste(lixo)).toMatchObject({ versao: 0, pedidos: [] });
    expect(lerConversaDeTeste(undefined, ["Quer o preço", " "]).pedidos).toMatchObject([{ id: 1, resumo: "Quer o preço", fechado: false }]);
    const enorme = { ...lerConversaDeTeste(null), pedidos: Array.from({ length: 51 }, (_, i) => ({ id: i, resumo: "x", origem: "ia", fechado: false, fechadoEm: null, segurado: null })) };
    expect(conversaDeTesteSchema.safeParse(enorme).success).toBe(false);
  });
});
