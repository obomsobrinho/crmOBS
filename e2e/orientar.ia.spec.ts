import { test, expect, type APIRequestContext } from "@playwright/test";

// ORIENTAR A IA, com o cérebro real na bancada (as duas jornadas do dono de 26/09/2026,
// que moravam em `atendimento.serial.spec.ts` até o motor antigo sair, 23/12/2026).
// A bancada roda o núcleo inteiro e não grava nada. Paga: só com `npm run test:e2e:ia`.

test.setTimeout(240_000);

type Conversa = { pedidos: { id: number; fechado: boolean; fechadoEm: number | null }[] };
interface Resposta {
  output: { messages: string[] };
  diagnostics: { pedidoNaFila?: boolean };
  conversa: Conversa;
}
type Turno = { role: "user" | "assistant"; content: string };

async function turno(request: APIRequestContext, dados: Record<string, unknown>): Promise<Resposta> {
  const res = await request.post("/api/playground", { data: { semAgenda: true, ...dados }, timeout: 120_000 });
  expect(res.status(), await res.text()).toBe(200);
  return (await res.json()) as Resposta;
}
const texto = (r: Resposta) => r.output.messages.join(" ");

test("orientar um pedido responde na hora, e o pedido resolvido não volta", async ({ request }) => {
  const history: Turno[] = [];
  const fala = "Quero falar com uma pessoa sobre o valor do serviço, por favor.";
  const r1 = await turno(request, { history, message: fala });
  expect(r1.diagnostics.pedidoNaFila, texto(r1)).toBe(true);
  // Pedir ajuda não emudece a IA (regra de 20/08/2026).
  expect(texto(r1).trim().length).toBeGreaterThan(0);
  history.push({ role: "user", content: fala }, { role: "assistant", content: r1.output.messages.join("\n") });

  // O time orienta: o pedido fecha e a IA responde sem mensagem nova da pessoa.
  const pedido = r1.conversa.pedidos[0];
  const fechada = { ...r1.conversa, pedidos: [{ ...pedido, fechado: true, fechadoEm: Date.now() }] };
  const r2 = await turno(request, {
    history,
    message: "",
    conversa: fechada,
    pedidoId: pedido.id,
    retomada: { instruction: "O valor do serviço é R$ 497 por mês. Pode informar e dizer que o time liga se quiser detalhes." },
  });
  expect(texto(r2)).toMatch(/497/);
  expect(r2.diagnostics.pedidoNaFila, texto(r2)).toBeFalsy();
  history.push({ role: "assistant", content: r2.output.messages.join("\n") });

  // A pessoa só agradece: a IA não pede ajuda de novo pelo mesmo assunto.
  const r3 = await turno(request, { history, message: "Ok, obrigado. Fico no aguardo.", conversa: r2.conversa });
  expect(r3.diagnostics.pedidoNaFila, texto(r3)).toBeFalsy();
});

test("o time recomenda um desconto e a IA oferece na mensagem seguinte", async ({ request }) => {
  const r = await turno(request, {
    history: [],
    message: "Oi! Estou pensando em contratar, como funciona?",
    instruction: "Este cliente é indicação. Ofereça 10% de desconto no primeiro mês.",
  });
  // O desconto só existe na orientação: se aparece, a IA seguiu o time.
  expect(texto(r)).toMatch(/10\s?%/);
  expect(texto(r)).toMatch(/desconto/i);
  // E fala COM o cliente, não SOBRE ele (26/09/2026).
  expect(texto(r)).not.toMatch(/\b(esse|este|o) cliente\b/i);
});
