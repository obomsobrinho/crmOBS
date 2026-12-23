import { test, expect } from "@playwright/test";

// ⚠️ A DICA E O RÓTULO TÊM QUE CAIR NA COLUNA (02/10/2026, achado do dono, quando o
// gráfico era uma linha e a bolinha escorregava para fora dela nas pontas). Desde
// 23/12/2026 são colunas: mede o centro de cada coluna contra o rótulo do eixo e contra
// a dica, em todos os dias. A dica só se afasta quando encosta na borda da janela.
test("no movimento, a dica e o rótulo do eixo ficam centrados na coluna em todos os dias", async ({ page }) => {
  await page.goto("/design/painel");
  const card = page.locator('[data-slot="painel-movimento"]').first();
  const dias = card.locator(".painel-dia");
  const n = await dias.count();
  expect(n).toBeGreaterThan(1);
  await expect(card.locator('[data-slot="painel-movimento-eixo"] > span')).toHaveCount(n);

  const centro = (c: { x: number; width: number }) => c.x + c.width / 2;
  const desvios: number[] = [];
  for (let i = 0; i < n; i++) {
    // Repete o gesto: antes de a página ligar os eventos o primeiro mouse se perde.
    await expect(async () => {
      await page.mouse.move(2, 2);
      await dias.nth(i).hover();
      await expect(page.locator('[data-slot="painel-dica"]')).toBeVisible({ timeout: 500 });
    }).toPass();
    const coluna = centro((await dias.nth(i).locator("[data-topo]").first().boundingBox())!);
    const rotulo = centro((await card.locator('[data-slot="painel-movimento-eixo"] > span').nth(i).boundingBox())!);
    const dica = centro((await page.locator('[data-slot="painel-dica"]').boundingBox())!);
    desvios.push(Math.abs(coluna - rotulo), Math.abs(coluna - dica));
  }
  expect(Math.max(...desvios)).toBeLessThan(2);
});
