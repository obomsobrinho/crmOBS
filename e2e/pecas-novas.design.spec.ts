import { expect, test } from "@playwright/test";
import { semanasDoMes } from "@/lib/fuso";
import { transcricaoDoAudio } from "@/features/conversas/components/thread/bolhas";
import { BARRAS, picosDe } from "@/lib/onda-audio";

test.describe("Calendário e onda do áudio: as contas", () => {
  test("semanasDoMes cobre o mês inteiro, de segunda a domingo, na virada do ano também", () => {
    const dez = semanasDoMes("2026-12");
    expect(dez[0][0]).toBe("2026-11-30");
    expect(dez.at(-1)!.at(-1)).toBe("2027-01-03");
    // Fevereiro de 2027 começa numa segunda e tem 28 dias: quatro semanas certas.
    expect(semanasDoMes("2027-02")).toHaveLength(4);
  });

  test("picosDe mede cada faixa contra o mais alto; silêncio fica em zero", () => {
    const amostras = new Float32Array(BARRAS * 10);
    amostras[5] = 0.25;
    amostras[amostras.length - 1] = -0.5;
    const picos = picosDe(amostras);
    expect(picos).toHaveLength(BARRAS);
    expect([picos[0], picos[1], picos.at(-1)]).toEqual([0.5, 0, 1]);
    expect(picosDe(new Float32Array(100)).every((p) => p === 0)).toBe(true);
  });
});

test("o calendário respeita o mínimo, anda pelo teclado e fecha no Esc sem fechar a caixa", async ({ page }) => {
  await page.goto("/design/agenda");
  await page.getByRole("button", { name: "Marcar horário" }).click();
  const caixa = page.locator('[data-agenda="marcar"]');
  const campo = caixa.getByLabel("Dia");
  const antes = await campo.getAttribute("data-valor");
  await campo.click();
  const calendario = page.locator('[data-slot="calendario"]');
  await expect(calendario.locator(`[data-dia="${antes}"]`)).toBeFocused();
  // O dia mínimo é hoje: para trás não anda.
  await expect(calendario.locator("[data-dia]:disabled").first()).toBeVisible();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Escape");
  await expect(calendario).toHaveCount(0);
  await expect(caixa).toBeVisible();
  await expect(campo).toHaveAttribute("data-valor", antes!);
  await campo.click();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(campo).not.toHaveAttribute("data-valor", antes!);
});

test("a marca abre e fecha o menu, e Campanhas e Leads são abas no tamanho de título", async ({ page }) => {
  await page.goto("/design/campanhas");
  const fechar = page.getByRole("button", { name: "Recolher menu" });
  await expect(fechar).toContainText("Atenda");
  await fechar.click();
  const abrir = page.getByRole("button", { name: "Expandir menu" });
  await expect(abrir).toHaveAttribute("aria-expanded", "false");
  await abrir.click();
  await expect(fechar).toBeVisible();
  const leads = page.locator('[data-slot="campanhas-aba-leads"]');
  expect(await leads.evaluate((e) => parseFloat(getComputedStyle(e).fontSize))).toBe(17);
  await leads.click();
  await expect(leads).toHaveAttribute("data-state", "active");
});

test("só o texto de um áudio recebido é transcrição", () => {
  const balao = { side: "in", mediaType: "audio", content: "cadê o vídeo?" } as const;
  expect(transcricaoDoAudio(balao)).toEqual({ texto: "cadê o vídeo?" });
  expect(transcricaoDoAudio({ ...balao, content: "[Áudio enviado. Não foi possível transcrever.]" })).toEqual({ texto: null });
  expect(transcricaoDoAudio({ ...balao, content: "" })).toBeNull();
  expect(transcricaoDoAudio({ ...balao, mediaType: null })).toBeNull();
  expect(transcricaoDoAudio({ ...balao, side: "out" })).toBeNull();
});
