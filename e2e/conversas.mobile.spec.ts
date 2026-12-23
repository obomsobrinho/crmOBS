import { test, expect } from "@playwright/test";

// Conversas no CELULAR (plano do mobile, fase 1, 23/09/2026). Projeto `mobile`,
// telas /design sem login: `/design?lista=1` é o /inbox (só a lista) e
// `/design` é o /inbox/[id] (só a conversa).
//
// ⚠️ A navegação de verdade (tocar na lista abre a conversa) exige login, porque
// o link leva a /inbox/[id]. Aqui se prova o arranjo de cada tela e que os
// controles do cabeçalho chamam o que deviam.

test("em /inbox só a lista aparece, com a barra de abas", async ({ page }) => {
  await page.goto("/design?lista=1");
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("heading", { name: "Conversas" })).toBeVisible();
  await expect(page.locator("[data-inbox-vazio]")).toBeHidden();
  await expect(page.locator('[data-slot="barra-abas"]')).toBeVisible();
  // Os chips não reenvolvem: ficam numa faixa só, que rola para o lado.
  const tops = await page
    .locator('[data-slot="inbox-chip"]')
    .evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
  expect(new Set(tops).size).toBe(1);
});

test("com a conversa aberta a lista some e o voltar leva a /inbox", async ({ page }) => {
  await page.goto("/design");
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("heading", { name: "Conversas" })).toBeHidden();
  await expect(page.locator('[data-slot="barra-abas"]')).toHaveCount(0);
  await expect(page.locator('[data-slot="conversa-voltar"]')).toHaveAttribute("href", "/inbox");
  // A linha de estado substitui o telefone embaixo do nome.
  await expect(page.locator('[data-slot="conversa-estado"]')).toHaveText(/Você está atendendo/);
  await expect(page.locator('[data-slot="conversa-telefone"]')).toBeHidden();
  // A caixa de escrita cabe na tela, presa embaixo.
  const campo = page.getByRole("textbox", { name: "Escreva uma mensagem" });
  await expect(campo).toBeInViewport();
});

test("os três pontos trazem quem atende, a IA e os dados do contato", async ({ page }) => {
  await page.goto("/design");
  await page.waitForLoadState("networkidle");
  await page.locator('[data-slot="conversa-mais"]').click();
  // Desde 23/12/2026 é uma folha que sobe de baixo, e não um menu.
  const menu = page.locator('[data-slot="conversa-acoes"]');
  await expect(menu.getByRole("button", { name: /Passar para/ })).toBeVisible();
  await expect(menu.getByRole("button", { name: "Ligar a IA" })).toBeVisible();
  await menu.getByRole("button", { name: "Dados do contato" }).click();
  await expect(menu).toHaveCount(0);
  const folha = page.locator('[data-slot="sheet-content"]');
  await expect(folha).toBeVisible();
  await expect(folha.getByText(/68 mensagens/)).toBeVisible();
});

test("a aba do modo troca o destino e a frase de contexto", async ({ page }) => {
  await page.goto("/design");
  await page.waitForLoadState("networkidle");
  const contexto = page.locator('[data-slot="composer-contexto"]');
  await expect(contexto).toHaveText(/Vai para o WhatsApp do cliente/);
  await page.getByRole("tab", { name: "Nota interna" }).click();
  await expect(contexto).toHaveText("Só o time vê. O cliente não recebe.");
  await expect(page.getByRole("tab", { name: "Nota interna" })).toHaveAttribute("data-state", "active");
  // Alvo de toque: as três abas dividem a largura da caixa.
  for (const aba of await page.locator("main form").getByRole("tab").all())
    expect((await aba.boundingBox())!.height).toBeGreaterThanOrEqual(40);
});
