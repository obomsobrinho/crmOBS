import { test, expect } from "@playwright/test";
import {
  FONE_TESTE,
  NOME_TESTE,
  abrirHandoff,
  estadoDaConversa,
  semearConversa,
  servico,
  tenantDeTeste,
} from "./semente";

// HANDOFF E ORIENTAÇÃO, ponta a ponta, contra o banco de verdade (26/09/2026).
//
// Até aqui só o CONTRATO da rota de resolver tinha teste: abrir um handoff
// exige escrita que o browser não pode fazer, e a suíte não gravava conversa.
// Com a autorização do dono para semear dado de teste (ver `e2e/semente.ts`),
// a jornada inteira passou a ser provada, com o banco conferido a cada passo.
//
// ⚠️ SERIAL porque os quatro testes mexem na MESMA conversa, e rodam depois do
// `logado` inteiro para não brigar com quem escreve em `conversations`.
//
// As duas jornadas com o cérebro real (orientar um pedido, orientar sem pedido) rodam na
// bancada desde 23/12/2026: `e2e/orientar.ia.spec.ts`. A jornada inteira pelo WhatsApp é
// a de `npm run test:e2e:n8n`.

let clientId = "";
let donoId = "";

test.beforeAll(async () => {
  const t = await tenantDeTeste(servico());
  clientId = t.clientId;
  donoId = t.userId;
});

test.beforeEach(async () => {
  await semearConversa(servico(), clientId);
});

async function abrirConversa(page: import("@playwright/test").Page) {
  await page.goto(`/inbox/${encodeURIComponent(FONE_TESTE)}`);
  await page.waitForLoadState("networkidle");
}

test("handoff: entra em Esperando, a caixa vira a fila, e Resolvido fecha um de cada vez", async ({
  page,
}) => {
  const svc = servico();
  // O maior id ANTES de semear: é o que separa os pedidos deste teste dos que
  // outros testes (e rodadas anteriores) deixaram na mesma conversa.
  const { data: ultimo } = await svc
    .from("handoffs")
    .select("id")
    .order("id", { ascending: false })
    .limit(1)
    .maybeSingle();
  const idAntes = (ultimo?.id as number | undefined) ?? 0;
  await abrirHandoff(svc, clientId, "Quer saber o valor da revisão do carro");
  // Um segundo pedido, mais novo: a FILA (27/09/2026). Resolve do mais antigo.
  const { error: e2 } = await svc.from("handoffs").insert({
    client_id: clientId,
    phone: FONE_TESTE,
    opened_at: new Date(Date.now() - 60_000).toISOString(),
    summary: "Quer saber se dá para parcelar",
  });
  if (e2) throw e2;

  // Na LISTA: o recorte "Esperando" traz a conversa. Handoff aberto nunca some
  // pelo filtro de tempo, então nem precisa escolher "Tudo".
  await page.goto("/inbox");
  await page.waitForLoadState("networkidle");
  await page.locator('[data-slot="inbox-chip"]', { hasText: "Esperando" }).click();
  const item = page.locator('[data-slot="inbox-item"]', { hasText: NOME_TESTE });
  await expect(item).toBeVisible();
  await item.click();
  // No dev a conversa compila na primeira visita: esperar a navegação acabar.
  // O link leva o recorte da lista junto (`?filtro=needs`, passo 4 do plano de dados).
  await page.waitForURL(`**/inbox/${FONE_TESTE}?*`);
  await page.waitForLoadState("networkidle");

  // Na CONVERSA (27/09/2026): o pedido é a CAIXA DE ESCRITA, o mais antigo
  // primeiro, com a posição na fila e a espera.
  const caixa = page.locator('[data-slot="pedido-caixa"]');
  await expect(caixa).toContainText("Quer saber o valor da revisão do carro", {
    timeout: 15_000,
  });
  await expect(caixa.locator('[data-slot="pedido-posicao"]')).toContainText("1 de 2 · há 6h");

  const resolver = () =>
    page.waitForResponse(
      (r) => r.url().includes("/api/conversations/resolve") && r.request().method() === "POST"
    );
  let resposta = resolver();
  await caixa.getByRole("button", { name: "Resolvido" }).click();
  expect((await resposta).status()).toBe(200);
  // Vem o próximo da fila, e a espera passa a contar dele.
  await expect(caixa).toContainText("Quer saber se dá para parcelar", { timeout: 15_000 });
  await expect(page.locator('[data-slot="handoff-cartao"][data-estado="fechado"]').last()).toContainText(
    "Time resolveu"
  );
  const meio = await estadoDaConversa(svc, clientId);
  expect(meio.handoffAt).not.toBeNull();
  expect(Date.now() - Date.parse(meio.handoffAt!)).toBeLessThan(2 * 3600_000);

  resposta = resolver();
  await caixa.getByRole("button", { name: "Resolvido" }).click();
  expect((await resposta).status()).toBe(200);
  // Fila vazia: a caixa volta ao normal.
  await expect(caixa).toHaveCount(0, { timeout: 15_000 });
  await expect(page.getByRole("textbox", { name: "Escreva uma mensagem" })).toBeVisible();

  // No BANCO: nada esperando, IA de volta, ninguém segurando a conversa.
  await expect
    .poll(() => estadoDaConversa(svc, clientId))
    .toMatchObject({ handoffAt: null, responsavel: null, ia: "ativa" });
  // E os DOIS pedidos deste teste fechados como "Time resolveu" (`time_resolveu`). ⚠️ Pelo id, e não
  // pelo "último pedido da conversa" (28/09/2026): a jornada 1 da rodada
  // anterior abre um pedido de verdade um minuto antes, e ele às vezes era o mais
  // novo, então o teste lia o pedido de outro teste e falhava sem defeito.
  const { data: meus } = await svc
    .from("handoffs")
    .select("summary, solucao")
    .eq("client_id", clientId)
    .eq("phone", FONE_TESTE)
    .gt("id", idAntes)
    .order("id");
  expect(meus?.map((p) => p.solucao)).toEqual(["time_resolveu", "time_resolveu"]);
});

test("orientar a IA: grava, religa a IA, larga o responsável e dá para cancelar", async ({
  page,
}) => {
  const svc = servico();
  // Um humano tinha assumido: IA pausada e a conversa com o dono.
  await svc
    .from("dados_cliente")
    .update({ atendimento_ia: "pause" })
    .eq("client_id", clientId)
    .eq("telefone", FONE_TESTE);
  await svc
    .from("conversations")
    .update({ assigned_user_id: donoId })
    .eq("client_id", clientId)
    .eq("phone", FONE_TESTE);

  await abrirConversa(page);
  await page.locator('[data-slot="composer-modo"]').click();
  await page.getByRole("menuitem", { name: /Orientar a IA/ }).click();
  const orientacao = "Pode dizer que a revisão custa R$ 150 e oferecer um horário.";
  await page.getByRole("textbox", { name: /IA/ }).fill(orientacao);
  await page.keyboard.press("Enter");

  await expect(page.getByText("Orientação pendente")).toBeVisible();
  await expect(page.locator("span").filter({ hasText: orientacao }).first()).toBeVisible();
  // Terminada a gravação (são três escritas: orientação, IA e responsável), a
  // caixa esvazia e o modo VOLTA para Responder, os dois no mesmo passo. Até lá
  // o modo segue "Orientar a IA", então um Enter no meio nunca manda a
  // orientação para o cliente.
  await expect(page.getByRole("textbox", { name: "Escreva uma mensagem" })).toHaveValue("", {
    timeout: 15_000,
  });
  await expect
    .poll(() => estadoDaConversa(svc, clientId))
    .toMatchObject({ orientacao, ia: "reativada", responsavel: null });

  await page.getByRole("button", { name: "Cancelar orientação" }).click();
  await expect(page.getByText("Orientação pendente")).toHaveCount(0);
  await expect.poll(() => estadoDaConversa(svc, clientId)).toMatchObject({ orientacao: null });
});
