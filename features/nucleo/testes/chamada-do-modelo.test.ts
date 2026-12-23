// T2-01: the model call takes tools only when the core asks. Without them the request is today's.
import { afterEach, describe, expect, test, vi } from "vitest";
import { runAgent } from "@/lib/agent";

vi.mock("server-only", () => ({}));

const corpos: Record<string, unknown>[] = [];

function modelo(mensagem: Record<string, unknown>) {
  corpos.length = 0;
  vi.stubGlobal("fetch", async (_url: string, init: { body: string }) => {
    corpos.push(JSON.parse(init.body));
    return new Response(JSON.stringify({ choices: [{ message: mensagem }] }), { status: 200 });
  });
}

const BASE = { persona: "PERSONA", history: [], message: "oi", apiKey: "chave-de-teste", now: new Date("2026-12-12T12:00:00Z") };
const esquema = () => (corpos[0].response_format as { json_schema: { schema: { required: string[] } } }).json_schema.schema;

afterEach(() => vi.unstubAllGlobals());

describe("runAgent with tools", () => {
  test("today's request has no tools and no core field", async () => {
    modelo({ content: JSON.stringify({ messages: ["Oi"] }) });
    const r = await runAgent(BASE);
    expect(Object.keys(corpos[0]).sort()).toEqual(["messages", "model", "reasoning_effort", "response_format"]);
    expect(esquema().required).not.toContain("parou_de_puxar");
    expect(r.chamadas).toBeUndefined();
    expect(r.output.parou_de_puxar).toBeUndefined();
  });

  test("tools go in the request and a tool call comes back parsed", async () => {
    modelo({ content: null, tool_calls: [{ id: "c1", type: "function", function: { name: "ver_horarios", arguments: "{}" } }] });
    const r = await runAgent({ ...BASE, nucleo: { regras: "REGRAS" }, ferramentas: { definicoes: [{ type: "function" }] } });
    expect(corpos[0]).toMatchObject({ tool_choice: "auto", parallel_tool_calls: false, tools: [{ type: "function" }] });
    expect(esquema().required).toContain("parou_de_puxar");
    expect(r.chamadas).toEqual([{ id: "c1", nome: "ver_horarios", argumentos: "{}" }]);
  });

  test("the core rules sit right after the persona and extras after the customer's message", async () => {
    modelo({ content: JSON.stringify({ messages: ["ok"], parou_de_puxar: true }) });
    const r = await runAgent({ ...BASE, nucleo: { regras: "REGRAS" }, extras: [{ role: "system", content: "EXTRA" }] });
    const mensagens = corpos[0].messages as { role: string; content: string }[];
    expect(mensagens[0].content.startsWith("PERSONA\n\nREGRAS\n\n")).toBe(true);
    expect(mensagens.slice(-2)).toEqual([{ role: "user", content: "oi" }, { role: "system", content: "EXTRA" }]);
    expect(r.output.parou_de_puxar).toBe(true);
  });
});
