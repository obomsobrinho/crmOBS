import { test, expect, type Page } from "@playwright/test";

// The "Serviços" page over the memory source, /design/servicos (docs/plano-financeiro-tabelas.md,
// sections 6 and 8). The example company starts with the services of the agenda and of the charges.

const ir = async (page: Page, q = "") => {
  await page.goto(`/design/servicos${q ? `?${q}` : ""}`);
  await expect(page.locator('[data-servicos="tela"]')).toBeVisible();
};

const linhas = (page: Page) => page.locator('[data-servicos="linha"]');
const linha = (page: Page, nome: string) => linhas(page).filter({ has: page.getByText(nome, { exact: true }) });
const dialogo = (page: Page) => page.locator('[data-financeiro="servico-edicao"]');
const chave = (page: Page, nome: string) => page.getByRole("switch", { name: `${nome} na agenda`, exact: true });
const oferece = (page: Page) => dialogo(page).getByRole("switch", { name: "A agenda oferece este serviço" });
const salvar = (page: Page) => dialogo(page).getByRole("button", { name: "Salvar" });
const rodape = (page: Page) => page.locator('[data-slot="paginacao-texto"]');

/** A click before hydration does nothing: repeat until what it opens is there. */
async function abrirNovo(page: Page) {
  await expect(async () => {
    await page.getByRole("button", { name: "Novo serviço" }).click();
    await expect(dialogo(page)).toBeVisible({ timeout: 1000 });
  }).toPass();
}
async function abrirLinha(page: Page, nome: string) {
  await expect(async () => {
    await linha(page, nome).getByRole("button", { name: nome, exact: true }).click();
    await expect(dialogo(page)).toBeVisible({ timeout: 1000 });
  }).toPass();
}
async function escolherNoMenu(page: Page, nome: string, item: "Editar" | "Remover") {
  await expect(async () => {
    await page.getByRole("button", { name: `Ações de ${nome}`, exact: true }).click();
    await expect(page.getByRole("menuitem", { name: item })).toBeVisible({ timeout: 1000 });
  }).toPass();
  await page.getByRole("menuitem", { name: item }).click();
}

test.describe("Serviços", () => {
  test("tabela com valor e agenda, item no menu e um só botão principal", async ({ page }) => {
    await ir(page);
    await expect(page.getByRole("columnheader")).toHaveText(["Serviço", "Valor", "Na agenda", "Ações"]);
    await expect(linha(page, "Avaliação")).toContainText("30 min");
    await expect(chave(page, "Avaliação")).toBeChecked();
    await expect(chave(page, "Ajuste")).not.toBeChecked();
    const grupo = page.locator('[data-slot="rail-grupo"][data-grupo="configuracao"]').getByRole("link");
    await expect(grupo).toHaveText(["Agente", "Serviços", "Equipe"]);
    await expect(rodape(page)).toContainText(/Mostrando 1 a \d+ de \d+/);
    expect(await page.locator("body").innerText()).not.toMatch(/[—–]/);
  });

  test("o dono renomeia, dá valor e remove um serviço, com confirmação", async ({ page }) => {
    await ir(page);
    await abrirLinha(page, "Ajuste");
    await dialogo(page).getByLabel("Nome").fill("retorno");
    await salvar(page).click();
    await expect(dialogo(page).getByRole("alert")).toContainText("Já existe um serviço com este nome.");
    await expect(dialogo(page).getByLabel("Nome")).toHaveValue("retorno");
    await dialogo(page).getByLabel("Nome").fill("Ajuste fino");
    await dialogo(page).getByLabel("Valor (R$)").fill("9000");
    await salvar(page).click();
    await expect(dialogo(page)).toHaveCount(0);
    await expect(linha(page, "Ajuste fino")).toContainText("R$ 90,00");

    const confirmacao = page.locator('[data-financeiro="confirmar-remocao"]');
    await escolherNoMenu(page, "Ajuste fino", "Remover");
    await confirmacao.getByRole("button", { name: "Cancelar" }).click();
    await expect(linha(page, "Ajuste fino")).toHaveCount(1);
    await escolherNoMenu(page, "Ajuste fino", "Remover");
    await confirmacao.getByRole("button", { name: "Remover", exact: true }).click();
    await expect(confirmacao).toHaveCount(0);
    await expect(linha(page, "Ajuste fino")).toHaveCount(0);
  });

  test("novo serviço fora e dentro da agenda; a duração é exigida e fica guardada ao sair", async ({ page }) => {
    await ir(page);
    await abrirNovo(page);
    await expect(salvar(page)).toBeDisabled();
    await dialogo(page).getByLabel("Nome").fill("Banho");
    await expect(dialogo(page).getByLabel("Duração (minutos)")).toHaveCount(0);
    await salvar(page).click();
    await expect(linha(page, "Banho")).toContainText("Sem valor");
    await expect(chave(page, "Banho")).not.toBeChecked();

    // The switch of a service with no duration opens the dialog asking for it.
    await chave(page, "Banho").click();
    await expect(oferece(page)).toBeChecked();
    await expect(dialogo(page).getByLabel("Duração (minutos)")).toBeFocused();
    await salvar(page).click();
    await expect(dialogo(page).getByRole("alert")).toContainText("Informe uma duração de 5 a 480 minutos.");
    await dialogo(page).getByLabel("Duração (minutos)").fill("45");
    await salvar(page).click();
    await expect(linha(page, "Banho")).toContainText("45 min");
    await expect(chave(page, "Banho")).toBeChecked();

    // With a duration stored the switch saves at once, both ways.
    await chave(page, "Banho").click();
    await expect(chave(page, "Banho")).not.toBeChecked();
    await expect(linha(page, "Banho")).not.toContainText("45 min");
    await chave(page, "Banho").click();
    await expect(chave(page, "Banho")).toBeChecked();
    await expect(linha(page, "Banho")).toContainText("45 min");
    await expect(dialogo(page)).toHaveCount(0);
    await abrirLinha(page, "Banho");
    await expect(dialogo(page).getByLabel("Duração (minutos)")).toHaveValue("45");
  });

  test("o último serviço da agenda, com a agenda ligada, não sai", async ({ page }) => {
    await ir(page);
    await expect(async () => {
      await chave(page, "Avaliação").click();
      await expect(chave(page, "Avaliação")).not.toBeChecked({ timeout: 1000 });
    }).toPass();
    await chave(page, "Retorno").click();
    await expect(chave(page, "Retorno")).not.toBeChecked();
    await chave(page, "Limpeza").click();
    await expect(page.locator('[data-financeiro="erro"]')).toContainText("Cadastre pelo menos um serviço para ligar a agenda.");
    await expect(chave(page, "Limpeza")).toBeChecked();
    // By the dialog too.
    await abrirLinha(page, "Limpeza");
    await oferece(page).click();
    await salvar(page).click();
    await expect(dialogo(page).getByRole("alert")).toContainText("Cadastre pelo menos um serviço para ligar a agenda.");
  });

  test("fechar com algo digitado pergunta antes", async ({ page }) => {
    await ir(page);
    await abrirNovo(page);
    await dialogo(page).getByLabel("Nome").fill("Rascunho");
    await dialogo(page).getByRole("button", { name: "Voltar" }).click();
    await expect(page.locator('[data-financeiro="descartar"]')).toBeVisible();
  });

  test("páginas de 10 na URL; a busca volta para a primeira", async ({ page }) => {
    await ir(page, "muitos=1");
    await expect(linhas(page)).toHaveCount(10);
    await expect(rodape(page)).toContainText("Mostrando 1 a 10 de");
    await expect(async () => {
      await page.getByRole("button", { name: "Página 2" }).click();
      await expect(rodape(page)).toContainText("Mostrando 11 a 20 de", { timeout: 1000 });
    }).toPass();
    await expect(page).toHaveURL(/pagina=2/);
    await page.getByLabel("Buscar serviço").fill("aval");
    await expect(page).not.toHaveURL(/pagina=/);
    await expect(linhas(page)).toHaveCount(3);
    await expect(rodape(page)).toContainText("Mostrando 1 a 3 de 3");
  });

  test("busca sem resultado, lista vazia e falha de leitura", async ({ page }) => {
    await ir(page, "q=xyzabc");
    await expect(page.locator('[data-servicos="sem-resultado"]')).toContainText("Nenhum serviço para “xyzabc”");
    await expect(async () => {
      await page.locator('[data-servicos="sem-resultado"]').getByRole("button", { name: "Limpar busca" }).click();
      await expect(linhas(page).first()).toBeVisible({ timeout: 1000 });
    }).toPass();

    await ir(page, "vazio=1&semagenda=1");
    await expect(page.locator('[data-servicos="vazio"]')).toContainText("Nenhum serviço ainda");
    await expect(rodape(page)).toHaveCount(0);
    await abrirNovo(page);
    await dialogo(page).getByLabel("Nome").fill("Consulta");
    await salvar(page).click();
    // Agenda off and nothing in it: no column for it.
    await expect(page.getByRole("columnheader")).toHaveText(["Serviço", "Valor", "Ações"]);
    await expect(page.getByRole("switch")).toHaveCount(0);

    await ir(page, "falha=leitura:servicos");
    await expect(page.getByText("Não deu para carregar os serviços.")).toBeVisible();
    await page.getByRole("button", { name: /Tentar de novo/ }).click();
    await expect(linhas(page).first()).toBeVisible();
  });

  test("modo de leitura: nenhuma ação", async ({ page }) => {
    await ir(page, "leitura=1");
    await expect(linhas(page).first()).toBeVisible();
    await expect(page.locator('[data-servicos="tela"]')).toContainText("Conta em modo de leitura");
    await expect(page.getByRole("button", { name: "Novo serviço" })).toHaveCount(0);
    await expect(page.getByRole("switch")).toHaveCount(0);
    await expect(linhas(page).getByRole("button")).toHaveCount(0);
  });

  for (const [tema, largura] of [["light", 360], ["dark", 360], ["light", 768]] as const) {
    test(`${largura}px: linhas empilhadas sem rolagem horizontal, com alvos de toque (${tema})`, async ({ page, context, baseURL }) => {
      await context.addCookies([{ name: "theme", value: tema, url: baseURL! }]);
      await page.setViewportSize({ width: largura, height: 800 });
      await ir(page, "pior=1");
      await expect(linhas(page).first()).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(largura);
      // Each row holds what it draws: nothing spills onto the next one.
      const sobra = await linhas(page).evaluateAll((trs) => trs.filter((t) => t.scrollHeight > t.clientHeight + 1).length);
      expect(sobra).toBe(0);
      if (largura < 768) {
        const primeira = linhas(page).first();
        for (const alvo of [primeira.getByRole("switch"), primeira.getByRole("button", { name: /^Ações de/ })]) {
          expect((await alvo.boundingBox())!.height).toBeGreaterThanOrEqual(44);
        }
      }
    });
  }
});
