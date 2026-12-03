import { test, expect } from "@playwright/test";

// Painel, Equipe e Assinatura no CELULAR (plano do mobile, fase 2, 23/09/2026).
// Projeto `mobile`, telas /design sem login. Perfil exige login e fica de fora.

test("painel em uma coluna: 'precisa de você' logo depois da manchete", async ({ page }) => {
  await page.goto("/design/painel");
  await page.waitForLoadState("networkidle");
  const manchete = await page.getByText("O que a IA fez por você", { exact: false }).first().boundingBox();
  const fila = await page.getByText("Precisa de você", { exact: false }).first().boundingBox();
  const operacao = await page.getByRole("heading", { name: "A operação" }).boundingBox();
  expect(fila!.y).toBeGreaterThan(manchete!.y);
  expect(fila!.y).toBeLessThan(operacao!.y);
  // Os cartões da operação ficam em 2x2 e nada vaza pela borda.
  const cartoes = page.locator('[data-slot="stat"].painel-cartao');
  const xs = await cartoes.evaluateAll((els) =>
    els.map((e) => Math.round(e.getBoundingClientRect().right)),
  );
  for (const x of xs) expect(x).toBeLessThanOrEqual(375);
});

test("equipe: remover mora no menu da linha e abre a confirmação", async ({ page }) => {
  await page.goto("/design/equipe");
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("button", { name: /^Remover / })).toHaveCount(0);
  await page.getByRole("button", { name: /Ações para/ }).first().click();
  await page.getByRole("menuitem", { name: "Remover do time" }).click();
  await expect(page.getByRole("heading", { name: "Remover do time?" })).toBeVisible();
});

test("perfil: a aba de cobrança vira \"Plano\" e o modal de cobrança cabe na tela", async ({ page }) => {
  await page.goto("/design/perfil?aba=plano&estado=atraso");
  await expect(page.getByRole("tab", { name: "Plano", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Pagar R$ 347,00 agora" })).toBeVisible();
  await page.goto("/design/regularizar?estado=atraso");
  const modal = page.locator('[data-slot="modal-cobranca"]');
  await expect(modal.getByRole("button", { name: "Pagar R$ 347,00 agora" })).toBeInViewport();
  const caixa = await modal.boundingBox();
  expect(caixa!.width).toBeLessThanOrEqual(375);
});

test("cobrança: a tabela de preços empilha os planos e não vaza para o lado", async ({ page }) => {
  await page.goto("/design/regularizar?estado=encerrado");
  const cartoes = page.locator('[data-slot="cartao-plano"]');
  await expect(cartoes).toHaveCount(3);
  const [a, b] = [await cartoes.nth(0).boundingBox(), await cartoes.nth(1).boundingBox()];
  expect(b!.y).toBeGreaterThan(a!.y + a!.height - 1);
  expect(a!.x + a!.width).toBeLessThanOrEqual(375);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});
