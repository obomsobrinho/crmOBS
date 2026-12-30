import { test, expect, type Page } from "@playwright/test";

// The contact's "Linha do tempo" over the memory source (/design/contatos?sel=1),
// docs/plano-financeiro-servico-unico.md, section 5. The preview seeds one row of every situation.

const bloco = (page: Page) => page.locator('[data-slot="linha-do-tempo"]');
const itens = (page: Page) => bloco(page).locator('[data-slot="linha-do-tempo-item"]');
const item = (page: Page, servico: string, situacao: string) =>
  bloco(page).locator(`[data-slot="linha-do-tempo-item"][data-situacao="${situacao}"]`).filter({ hasText: servico });
const ficha = (page: Page) => page.locator('[data-financeiro="ficha"]');
const nova = (page: Page) => page.locator('[data-financeiro="nova"]');
const emAberto = (page: Page) => bloco(page).locator('[data-financeiro="aberto"]');
const novaCobranca = (page: Page) => bloco(page).getByRole("button", { name: "Nova cobrança" });

async function ir(page: Page, q = "") {
  await page.goto(`/design/contatos?sel=1${q}`);
  await expect(bloco(page)).toBeVisible();
}

/** The next pages come when the end of the list is in view. */
async function ateOFim(page: Page, quantas: number) {
  await expect(async () => {
    await novaCobranca(page).scrollIntoViewIfNeeded();
    await expect(itens(page)).toHaveCount(quantas, { timeout: 500 });
  }).toPass();
}

/** Elements of the block that end past its right edge. */
const passaDoBloco = (page: Page) =>
  bloco(page).evaluate((b) => {
    const limite = b.getBoundingClientRect().right + 1;
    return [...b.querySelectorAll("*")].filter((e) => !e.closest(".sr-only") && e.getBoundingClientRect().right > limite).length;
  });

/** Opens the "Mais" menu of a row; a click before hydration does nothing. */
async function mais(page: Page, linha: ReturnType<typeof item>) {
  await linha.getByRole("button", { name: "Mais" }).click();
  await expect(page.getByRole("menuitem", { name: "Não cobrei" })).toBeVisible();
}

test.describe("Linha do tempo do contato", () => {
  test("10 por vez, do mais recente ao mais antigo, uma linha por horário com cobrança", async ({ page }) => {
    await ir(page);
    await expect(itens(page).first()).toContainText("Avaliação");
    await expect(itens(page).first()).toHaveAttribute("data-situacao", "previsto");
    await ateOFim(page, 12);
    await expect(itens(page).last()).toContainText("Avaliação, Limpeza");
    // The charged appointment is one row (with time, value and situation), never a second charge row.
    const retorno = item(page, "Retorno", "pago");
    await expect(retorno).toHaveCount(1);
    await expect(retorno).toHaveAttribute("data-tipo", "horario");
    await expect(retorno).toContainText("R$ 120,00");
    await expect(retorno).toContainText(/\d{2}\/\d{2}\/\d{4}, \d{2}:\d{2} às \d{2}:\d{2}/);
    await expect(retorno).toContainText(/Pago em \d{2}\/\d{2}/);
    await expect(itens(page).filter({ hasText: "Retorno" })).toHaveCount(3);
  });

  test("cada situação, quem marcou e a presença confirmada", async ({ page }) => {
    await ir(page);
    await ateOFim(page, 12);
    await expect(item(page, "Avaliação", "previsto")).toContainText("Previsto");
    await expect(item(page, "Avaliação", "previsto")).toContainText("R$ 250,00");
    await expect(item(page, "Avaliação", "previsto")).toContainText("Confirmou presença");
    await expect(item(page, "Avaliação", "previsto")).toContainText("Marcado pela IA");
    await expect(item(page, "Avaliação", "a_confirmar")).toContainText("A confirmar");
    await expect(item(page, "Retorno", "faltou")).toContainText("Marcado pela equipe");
    await expect(item(page, "Retorno", "incluso")).toContainText("Incluso");
    await expect(item(page, "Tratamento completo", "atrasado")).toContainText("Atrasado R$ 300,00");
    await expect(item(page, "Aparelho", "falta")).toContainText("Falta R$ 600,00");
    await expect(item(page, "Revisão sem custo", "cortesia")).toContainText("Cortesia");
    await expect(item(page, "Avaliação", "cancelado")).toContainText("Cancelado");
    await expect(item(page, "Clareamento", "cancelado")).toContainText("R$ 350,00");
  });

  test("a cobrança cancelada de um horário tem linha própria, apagada, e o horário volta a A confirmar", async ({ page }) => {
    await ir(page);
    await ateOFim(page, 12);
    const cancelada = item(page, "Raio-X", "cancelado");
    await expect(cancelada).toHaveCount(1);
    await expect(cancelada).toHaveAttribute("data-tipo", "cobranca");
    await expect(cancelada).toContainText("R$ 90,00");
    await expect(item(page, "Avaliação", "a_confirmar")).toHaveAttribute("data-tipo", "horario");
    await cancelada.getByRole("button").first().click();
    await expect(ficha(page).locator('[data-financeiro="cartao"][data-aberto]').first()).toContainText("Raio-X");
  });

  test("no topo só o que é devido; o clique abre a cobrança certa", async ({ page }) => {
    await ir(page);
    await expect(emAberto(page)).toHaveText("Em aberto R$ 1.500,00, atrasado R$ 300,00");
    const aberta = ficha(page).locator('[data-financeiro="cartao"][data-aberto]').first();
    for (const [linha, nome] of [
      [item(page, "Aparelho", "falta"), "Aparelho"],
      [item(page, "Retorno", "pago"), "Retorno"],
      // "Incluso" opens the charge it belongs to.
      [item(page, "Retorno", "incluso"), "Tratamento completo"],
    ] as const) {
      await linha.getByRole("button").first().click();
      await expect(aberta).toContainText(nome);
      await ficha(page).getByRole("button", { name: "Fechar", exact: true }).first().click();
      await expect(ficha(page)).toHaveCount(0);
    }
  });

  test("Faltou e Desfazer, na própria linha", async ({ page }) => {
    await ir(page);
    const aConfirmar = item(page, "Avaliação", "a_confirmar");
    await aConfirmar.getByRole("button", { name: "Faltou" }).click();
    const faltou = item(page, "Avaliação", "faltou");
    await expect(faltou).toBeVisible();
    await faltou.getByRole("button", { name: "Desfazer" }).click();
    await expect(aConfirmar).toBeVisible();
    await expect(aConfirmar.getByRole("button", { name: "Atendido" })).toBeVisible();
  });

  test("Já incluso, escolhendo a cobrança, e Desfazer", async ({ page }) => {
    await ir(page);
    await mais(page, item(page, "Avaliação", "a_confirmar"));
    await page.getByRole("menuitem", { name: /Já incluso/ }).click();
    await page.locator('[data-financeiro="escolher-cobranca"]').getByRole("button", { name: /Aparelho/ }).click();
    const incluso = item(page, "Avaliação", "incluso");
    await expect(incluso).toBeVisible();
    await incluso.getByRole("button", { name: /Avaliação/ }).click();
    await expect(ficha(page).locator('[data-financeiro="cartao"][data-aberto]').first()).toContainText("Aparelho");
    await ficha(page).getByRole("button", { name: "Fechar", exact: true }).first().click();
    await incluso.getByRole("button", { name: "Desfazer" }).click();
    await expect(item(page, "Avaliação", "a_confirmar")).toBeVisible();
  });

  test("Atendido: a cobrança nasce na linha, e o total e a lista mudam sem recarregar", async ({ page }) => {
    await ir(page);
    await item(page, "Avaliação", "a_confirmar").getByRole("button", { name: "Atendido" }).click();
    await expect(nova(page).getByLabel(/^Valor \(R\$\)/).first()).toHaveValue("250,00");
    await nova(page).getByRole("button", { name: /^Salvar/ }).click();
    await expect(nova(page)).toHaveCount(0);
    await expect(item(page, "Avaliação", "falta")).toContainText("Falta R$ 250,00");
    await expect(emAberto(page)).toContainText("R$ 1.750,00");
    await ateOFim(page, 12);
  });

  test("Não cobrei vira cortesia", async ({ page }) => {
    await ir(page);
    await mais(page, item(page, "Avaliação", "a_confirmar"));
    await page.getByRole("menuitem", { name: "Não cobrei" }).click();
    await nova(page).getByRole("button", { name: "Salvar cortesia" }).click();
    await expect(item(page, "Avaliação", "cortesia")).toBeVisible();
    await expect(emAberto(page)).toContainText("R$ 1.500,00");
  });

  test("com muitas cobranças, as páginas chegam até o fim sem repetir", async ({ page }) => {
    await ir(page, "&muitos=1");
    await expect(itens(page).first()).toBeVisible();
    await ateOFim(page, 17);
  });

  test("erro tem Tentar de novo, nunca uma linha do tempo vazia", async ({ page }) => {
    await ir(page, "&falha=leitura:linhaDoTempo");
    await expect(bloco(page)).toContainText("Não deu para carregar a linha do tempo.");
    await expect(bloco(page)).not.toContainText("Nada registrado ainda.");
    await bloco(page).getByRole("button", { name: "Tentar de novo" }).click();
    await expect(itens(page).first()).toBeVisible();
  });

  test("erro na página seguinte mantém o que já veio", async ({ page }) => {
    await ir(page, "&falha=pagina:linhaDoTempo");
    await expect(async () => {
      await novaCobranca(page).scrollIntoViewIfNeeded();
      await expect(bloco(page)).toContainText("Não deu para carregar o resto da lista.", { timeout: 500 });
    }).toPass();
    await expect(itens(page)).toHaveCount(10);
    await bloco(page).getByRole("button", { name: "Tentar de novo" }).click();
    await ateOFim(page, 12);
  });

  test("vazio", async ({ page }) => {
    await ir(page, "&vazio=1");
    await expect(bloco(page)).toContainText("Nada registrado ainda.");
    await expect(emAberto(page)).toHaveCount(0);
    await expect(novaCobranca(page)).toBeVisible();
  });

  test("empresa bloqueada só lê", async ({ page }) => {
    await ir(page, "&leitura=1");
    await expect(item(page, "Avaliação", "a_confirmar")).toBeVisible();
    await expect(bloco(page).getByRole("button", { name: /^(Atendido|Faltou|Desfazer|Mais|Nova cobrança)$/ })).toHaveCount(0);
  });

  test("o atendente tem as mesmas ações de horário e a Nova cobrança", async ({ page }) => {
    await ir(page, "&papel=atendente");
    await expect(item(page, "Avaliação", "a_confirmar").getByRole("button", { name: "Atendido" })).toBeVisible();
    await expect(item(page, "Retorno", "faltou").getByRole("button", { name: "Desfazer" })).toBeVisible();
    await expect(novaCobranca(page)).toBeVisible();
  });

  test("outro ramo: só as cobranças, sem palavra de clínica", async ({ page }) => {
    await ir(page, "&empresa=advocacia");
    await expect(itens(page).filter({ hasText: "Ação trabalhista" })).toHaveCount(1);
    await expect(bloco(page)).not.toContainText(/paciente|consulta\b|procedimento/i);
  });

  test("painel lateral da conversa (256px) com o pior caso: nada passa para o lado", async ({ page }) => {
    await ir(page, "&pior=1");
    await ateOFim(page, 13);
    // The narrowest column the sheet lives in: the conversation's side panel.
    await bloco(page).evaluate((b) => ((b.parentElement as HTMLElement).style.width = "256px"));
    expect(await passaDoBloco(page)).toBe(0);
  });

  for (const largura of [320, 375]) {
    test(`coluna estreita (${largura}px) com o pior caso: nada passa para o lado, toque de 44px`, async ({ page }) => {
      await page.setViewportSize({ width: largura, height: 812 });
      await ir(page, "&pior=1");
      await ateOFim(page, 13);
      expect(await passaDoBloco(page)).toBe(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
      const alturas = await bloco(page)
        .getByRole("button", { name: /^(Atendido|Faltou|Desfazer|Mais|Nova cobrança)$/ })
        .evaluateAll((bs) => bs.map((b) => b.getBoundingClientRect().height));
      expect(alturas.length).toBeGreaterThan(0);
      expect(Math.min(...alturas)).toBeGreaterThanOrEqual(44);
    });
  }
});
