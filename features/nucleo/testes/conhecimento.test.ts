// R4 of docs/plano-nucleo-restante.md: how the base enters the prompt and which tool goes with it.
import { afterEach, describe, expect, test, vi } from "vitest";
import { normalizeOutput, runAgent, type AgentRun } from "@/lib/agent";
import type { ContextoDoModelo } from "@/lib/turno-do-nucleo";
import { baseInteira, daBusca, type Conhecimento } from "../regras/conhecimento";
import type { Dados, Rpc } from "../server/dados";
import { lerConhecimento } from "../server/conhecimento";
import { criarModeloDoNucleo } from "../server/modelo-do-nucleo";
import type { Modelo, ParametrosDoModelo } from "../server/pensar";

vi.mock("server-only", () => ({}));
afterEach(() => vi.unstubAllGlobals());

const INTEIRA = baseInteira({ caracteres: 50, documentos: [{ titulo: "loja.md", trechos: ["Documento: loja. Assunto: Entrega\nTaxa de R$ 8."] }] })!;

describe("the block", () => {
  test("whole base: every document by name, and what to do when two disagree", () => {
    expect(INTEIRA.modo).toBe("inteiro");
    expect(INTEIRA.bloco).toMatch(/--- documento: loja\.md ---[\s\S]*Taxa de R\$ 8\./);
    expect(INTEIRA.bloco).toContain("nem escolha um deles: responda o resto e use chamar_pessoa");
  });

  test("big base is not read whole; empty base says nothing", () => {
    expect(baseInteira({ caracteres: 99_999, documentos: null })).toBeNull();
    expect(baseInteira({ caracteres: 0, documentos: [] })).toMatchObject({ textos: [], bloco: null });
  });

  test("a chunk made before the change gets the name of its document; a new one already has it", () => {
    const r = daBusca([
      { titulo: "a.md", trecho: "velho", similaridade: 0.5 },
      { titulo: "b.md", trecho: "Documento: b. Assunto: X\nnovo", similaridade: null },
    ]);
    expect(r.textos).toEqual(["Documento: a.md\nvelho", "Documento: b. Assunto: X\nnovo"]);
    expect(r.similaridades).toEqual([0.5, 0]);
  });
});

test("a small base costs no embedding", async () => {
  const embutir = vi.fn(async () => "[1]");
  const rpc = vi.fn(async () => ({ caracteres: 5, documentos: [{ titulo: "a", trechos: ["oi"] }] }));
  await lerConhecimento(rpc as Rpc, embutir, { clientId: "c", agenteId: null, pergunta: "oi" });
  expect(embutir).not.toHaveBeenCalled();
  expect(rpc).toHaveBeenCalledTimes(1);
});

test("the block sits in the fixed prefix, right after the core rules, in place of today's", async () => {
  let system = "";
  vi.stubGlobal("fetch", async (_u: string, init: { body: string }) => {
    system = JSON.parse(init.body).messages[0].content;
    return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ messages: ["ok"] }) } }] }), { status: 200 });
  });
  const base = { persona: "PERSONA", history: [], message: "oi", apiKey: "chave-de-teste", nucleo: { regras: "REGRAS" }, knowledge: INTEIRA.textos };
  await runAgent({ ...base, blocoDoConhecimento: INTEIRA.bloco });
  expect(system.startsWith(`PERSONA\n\nREGRAS\n\n${INTEIRA.bloco}\n\n`)).toBe(true);
  expect(system).not.toContain("trechos recuperados");
  await runAgent(base);
  expect(system).toContain("### BASE DE CONHECIMENTO (trechos recuperados)");
});

describe("the core's turn", () => {
  const rodar = async (conhecimento: Conhecimento | null, respostas: Partial<AgentRun>[]) => {
    const pedidos: ParametrosDoModelo[] = [];
    const buscar = vi.fn(async () => ["Taxa de R$ 8."]);
    const modelo: Modelo = async (p) => {
      pedidos.push(p);
      return { output: normalizeOutput({ messages: ["ok"] }), usage: null, model: "m", ...respostas[pedidos.length - 1] } as AgentRun;
    };
    const nucleo = criarModeloDoNucleo({
      d: {} as Dados, e: { clientId: "c", phone: "p" }, modo: "observa", rodadaId: "r", versao: 1, temMensagem: true, ordem: null,
      aviso: () => null, buscar, ocupados: async () => [], aceitos: [], modelo, agora: () => Date.parse("2026-12-14T10:00:00-03:00"), colher: () => {}, contextoMemoria: null,
    });
    const contexto: ContextoDoModelo = { agenda: null, pedidos: [], midias: [], agoraMs: 0, agenteId: null, conhecimento };
    const r = await nucleo({ persona: "P", history: [], message: "qual a taxa de entrega?", apiKey: "k", knowledge: conhecimento?.textos ?? [] }, contexto);
    const nomes = (pedidos[0].ferramentas!.definicoes as { function: { name: string } }[]).map((d) => d.function.name);
    return { r, nomes, buscar, chamadas: pedidos.length };
  };

  test("whole base: no search tool, and its values may be quoted", async () => {
    const { r, nomes, chamadas } = await rodar(INTEIRA, [{ output: normalizeOutput({ messages: ["A taxa é R$ 8."] }) }]);
    expect(nomes).not.toContain("buscar_conhecimento");
    expect(r.output.messages).toEqual(["A taxa é R$ 8."]);
    // A refused reply would have cost a second call.
    expect(chamadas).toBe(1);
  });

  test("searched base: the tool searches the new way; with the switch off, today's way", async () => {
    const chamada: Partial<AgentRun> = { chamadas: [{ id: "1", nome: "buscar_conhecimento", argumentos: '{"pergunta":"taxa"}' }] };
    const nova = await rodar(daBusca([]), [chamada]);
    expect(nova.nomes).toContain("buscar_conhecimento");
    expect(nova.buscar).toHaveBeenCalledWith("taxa", null, true);
    const antiga = await rodar(null, [chamada]);
    expect(antiga.buscar).toHaveBeenCalledWith("taxa", null, false);
  });
});
