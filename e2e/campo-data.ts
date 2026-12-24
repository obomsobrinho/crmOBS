import { expect, type Locator } from "@playwright/test";

/** Escolhe um dia civil (`AAAA-MM-DD`) no campo de data da casa, andando de mês como a pessoa anda. */
export async function escolherDia(campo: Locator, dia: string) {
  const page = campo.page();
  await campo.click();
  const calendario = page.locator('[data-slot="calendario"]');
  await expect(calendario).toBeVisible();
  const alvo = calendario.locator(`[data-dia="${dia}"]`);
  for (let i = 0; i < 24 && (await alvo.count()) === 0; i++) {
    const primeiro = await calendario.locator("[data-dia]").first().getAttribute("data-dia");
    await calendario.getByRole("button", { name: dia < primeiro! ? "Mês anterior" : "Próximo mês" }).click();
  }
  await alvo.click();
  await expect(calendario).toHaveCount(0);
  await expect(campo).toHaveAttribute("data-valor", dia);
}
