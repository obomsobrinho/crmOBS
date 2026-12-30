import { test, expect, type Page } from "@playwright/test";

// The "Serviços" page over the memory source, /design/servicos (docs/plano-financeiro-tabelas.md,
// sections 6, 8 and 15): the list and, beside it, the open service. The example company starts with the services of the agenda and of the charges.

const ir = async (page: Page, q = "") => {
  await page.goto(`/design/servicos${q ? `?${q}` : ""}`);
  await expect(page.locator('[data-servicos="tela"]')).toBeVisible();
};

const linhas = (page: Page) => page.locator('[data-servicos="linha"]');
const linha = (page: Page, nome: string) => linhas(page).filter({ has: page.getByText(nome, { exact: true }) });
const dialogo = (page: Page) => page.locator('[data-financeiro="servico-edicao"]');
const detalhe = (page: Page) => page.locator('[data-servicos="detalhe"]');
const chave = (page: Page) => detalhe(page).getByRole("switch", { name: "A agenda oferece este serviço" });
const oferece = (page: Page) => dialogo(page).getByRole("switch", { name: "A agenda oferece este serviço" });
const salvar = (page: Page) => dialogo(page).getByRole("button", { name: "Salvar serviço" });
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
    await expect(detalhe(page).getByRole("heading", { name: nome, exact: true })).toBeVisible({ timeout: 1000 });
  }).toPass();
}
const editar = (page: Page) => detalhe(page).getByRole("button", { name: "Editar serviço" }).click();

test.describe("Serviços", () => {
  test("lista com descrição, valor e agenda, item no menu e um só botão principal", async ({ page }) => {
    await ir(page);
    await expect(linha(page, "Avaliação")).toContainText("Na agenda, 30 min");
    await expect(linha(page, "Avaliação")).toContainText("Primeira conversa com exame completo.");
    await expect(linha(page, "Ajuste")).toContainText("Fora da agenda");
    await expect(linha(page, "Ajuste")).toContainText("Sem descrição. Escrever o que é");
    // Nothing open: the list takes the whole width.
    await expect(page.locator('[data-servicos="painel"]')).toHaveCount(0);
    const grupo = page.locator('[data-slot="rail-grupo"][data-grupo="configuracao"]').getByRole("link");
    await expect(grupo).toHaveText(["Agente", "Serviços", "Equipe"]);
    await expect(rodape(page)).toContainText(/Mostrando 1 a \d+ de \d+/);
    expect(await page.locator("body").innerText()).not.toMatch(/[—–]/);
  });

  test("o serviço abre ao lado, com endereço, e o voltar do navegador fecha", async ({ page }) => {
    await ir(page);
    await abrirLinha(page, "Avaliação");
    await expect(page).toHaveURL(/servico=\d+/);
    await expect(detalhe(page).locator('[data-servicos="valor"]')).toContainText(/R\$\s250,00/);
    await expect(detalhe(page).getByRole("listitem")).toHaveText(["Exame completo", "Fotos", "Plano por escrito"]);
    await expect(detalhe(page)).toContainText("Trazer os exames que já tiver.");
    await abrirLinha(page, "Ajuste");
    await expect(detalhe(page)).toContainText("Ninguém escreveu o que é este serviço.");
    await page.goBack();
    await expect(detalhe(page).getByRole("heading", { name: "Avaliação" })).toBeVisible();
    await page.reload();
    await expect(detalhe(page).getByRole("heading", { name: "Avaliação" })).toBeVisible();
    await detalhe(page).getByRole("button", { name: "Fechar serviço" }).click();
    await expect(page).not.toHaveURL(/servico=/);
    await expect(page.locator('[data-servicos="painel"]')).toHaveCount(0);
  });

  test("escrever o que é, o que inclui e o que combinar antes; apagar o texto limpa", async ({ page }) => {
    await ir(page);
    await abrirLinha(page, "Ajuste");
    await detalhe(page).getByRole("button", { name: "Escrever descrição" }).click();
    await expect(dialogo(page).getByLabel("Descrição")).toBeFocused();
    await dialogo(page).getByLabel("Descrição").fill("Ajuste rápido.");
    await expect(dialogo(page).locator('[data-servicos="contador"]')).toHaveText("14 de 300");
    await dialogo(page).getByLabel("O que inclui, um por linha").fill("Troca\n\nLimpeza rápida");
    await dialogo(page).getByLabel("Combinar antes").fill("Chegar 10 minutos antes");
    await salvar(page).click();
    await expect(detalhe(page)).toContainText("Ajuste rápido.");
    await expect(detalhe(page).getByRole("listitem")).toHaveText(["Troca", "Limpeza rápida"]);
    await expect(detalhe(page)).toContainText("Chegar 10 minutos antes");
    await expect(linha(page, "Ajuste")).toContainText("Ajuste rápido.");
    await editar(page);
    await dialogo(page).getByLabel("Descrição").fill("");
    await dialogo(page).getByLabel("Combinar antes").fill("");
    await salvar(page).click();
    await expect(detalhe(page)).toContainText("Ninguém escreveu o que é este serviço.");
    await expect(detalhe(page)).toContainText("Nenhum aviso para dar antes.");
    await expect(detalhe(page).getByRole("listitem")).toHaveCount(2);
  });

  test("o dono renomeia, dá valor e remove um serviço, com confirmação", async ({ page }) => {
    await ir(page);
    await abrirLinha(page, "Ajuste");
    await editar(page);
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
    const remover = detalhe(page).getByRole("button", { name: "Remover" });
    await remover.click();
    await confirmacao.getByRole("button", { name: "Cancelar" }).click();
    await expect(linha(page, "Ajuste fino")).toHaveCount(1);
    await remover.click();
    await confirmacao.getByRole("button", { name: "Remover", exact: true }).click();
    await expect(confirmacao).toHaveCount(0);
    await expect(linha(page, "Ajuste fino")).toHaveCount(0);
    await expect(page.locator('[data-servicos="painel"]')).toHaveCount(0);
  });

  test("novo serviço fora e dentro da agenda; a duração é exigida e fica guardada ao sair", async ({ page }) => {
    await ir(page);
    await abrirNovo(page);
    await expect(salvar(page)).toBeDisabled();
    await dialogo(page).getByLabel("Nome").fill("Banho");
    await expect(dialogo(page).getByLabel("Duração (minutos)")).toHaveCount(0);
    await salvar(page).click();
    // Saved, it is the open one.
    await expect(detalhe(page).getByRole("heading", { name: "Banho" })).toBeVisible();
    await expect(linha(page, "Banho")).toContainText("Sem valor");
    await expect(chave(page)).not.toBeChecked();

    // The switch of a service with no duration opens the form asking for it.
    await chave(page).click();
    await expect(oferece(page)).toBeChecked();
    await expect(dialogo(page).getByLabel("Duração (minutos)")).toBeFocused();
    await salvar(page).click();
    await expect(dialogo(page).getByRole("alert")).toContainText("Informe uma duração de 5 a 480 minutos.");
    await dialogo(page).getByLabel("Duração (minutos)").fill("45");
    await salvar(page).click();
    await expect(linha(page, "Banho")).toContainText("45 min");
    await expect(chave(page)).toBeChecked();

    // With a duration stored the switch saves at once, both ways.
    await chave(page).click();
    await expect(linha(page, "Banho")).toContainText("Fora da agenda");
    await expect(detalhe(page).locator('[data-servicos="agenda"]')).toContainText("Não oferece");
    await expect(detalhe(page).locator('[aria-busy="true"]')).toHaveCount(0);
    await chave(page).click();
    await expect(linha(page, "Banho")).toContainText("45 min");
    await expect(dialogo(page)).toHaveCount(0);
    await editar(page);
    await expect(dialogo(page).getByLabel("Duração (minutos)")).toHaveValue("45");
  });

  test("o último serviço da agenda, com a agenda ligada, não sai", async ({ page }) => {
    await ir(page);
    for (const nome of ["Avaliação", "Retorno"]) {
      await abrirLinha(page, nome);
      await chave(page).click();
      await expect(linha(page, nome)).toContainText("Fora da agenda");
    }
    await abrirLinha(page, "Limpeza");
    await chave(page).click();
    await expect(page.locator('[data-financeiro="erro"]')).toContainText("Cadastre pelo menos um serviço para ligar a agenda.");
    await expect(chave(page)).toBeChecked();
    // By the form too.
    await editar(page);
    await oferece(page).click();
    await salvar(page).click();
    await expect(dialogo(page).getByRole("alert")).toContainText("Cadastre pelo menos um serviço para ligar a agenda.");
  });

  test("sair com algo digitado pergunta antes, pelo Voltar e por outro serviço", async ({ page }) => {
    await ir(page);
    await abrirNovo(page);
    await dialogo(page).getByLabel("Nome").fill("Rascunho");
    const pergunta = page.locator('[data-financeiro="descartar"]');
    await dialogo(page).getByRole("button", { name: "Voltar sem salvar" }).click();
    await pergunta.getByRole("button", { name: "Continuar editando" }).click();
    await expect(dialogo(page).getByLabel("Nome")).toHaveValue("Rascunho");
    await linha(page, "Limpeza").getByRole("button", { name: "Limpeza", exact: true }).click();
    await pergunta.getByRole("button", { name: "Descartar" }).click();
    await expect(detalhe(page).getByRole("heading", { name: "Limpeza" })).toBeVisible();

    // "Novo serviço" over a filled one starts clean; a link of the page asks too.
    await abrirNovo(page);
    await dialogo(page).getByLabel("Nome").fill("Outro rascunho");
    await page.getByRole("button", { name: "Novo serviço" }).click();
    await pergunta.getByRole("button", { name: "Descartar" }).click();
    await expect(dialogo(page).getByLabel("Nome")).toHaveValue("");
    await dialogo(page).getByLabel("Nome").fill("Mais um");
    await page.locator('[data-slot="rail-grupo"][data-grupo="configuracao"]').getByRole("link", { name: "Equipe" }).click();
    await pergunta.getByRole("button", { name: "Continuar editando" }).click();
    await expect(dialogo(page).getByLabel("Nome")).toHaveValue("Mais um");
  });

  test("fora da página da lista, a chave da agenda do serviço aberto fica onde foi posta", async ({ page }) => {
    await ir(page);
    await abrirLinha(page, "Avaliação");
    await page.getByLabel("Buscar serviço").fill("ajuste");
    await expect(linhas(page)).toHaveCount(1);
    await chave(page).click();
    await expect(detalhe(page).locator('[aria-busy="true"]')).toHaveCount(0);
    await expect(chave(page)).not.toBeChecked();
    await expect(detalhe(page).locator('[data-servicos="agenda"]')).toContainText("Não oferece");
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
    // Agenda off and nothing in it: nothing about it.
    await expect(detalhe(page)).toBeVisible();
    await expect(page.locator('[data-servicos="agenda"]')).toHaveCount(0);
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
    await expect(linhas(page).first()).not.toContainText("Escrever o que é");
    // Reading is allowed: the service opens, with nothing to change in it.
    await abrirLinha(page, "Avaliação");
    await expect(page.getByRole("switch")).toHaveCount(0);
    await expect(detalhe(page).getByRole("button")).toHaveCount(1);
  });

  for (const [tema, largura] of [["light", 360], ["dark", 360], ["light", 768]] as const) {
    test(`${largura}px: uma tela por vez, sem rolagem horizontal, com alvos de toque (${tema})`, async ({ page, context, baseURL }) => {
      await context.addCookies([{ name: "theme", value: tema, url: baseURL! }]);
      await page.setViewportSize({ width: largura, height: 800 });
      await ir(page, "pior=1");
      await expect(linhas(page).first()).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(largura);
      // Each row holds what it draws: nothing spills onto the next one.
      const sobra = await linhas(page).evaluateAll((trs) => trs.filter((t) => t.scrollHeight > t.clientHeight + 1).length);
      expect(sobra).toBe(0);
      await linhas(page).first().getByRole("button").click();
      await expect(detalhe(page)).toBeVisible();
      await expect(page.locator('[data-servicos="tela"]')).toBeHidden();
      const cabe = () => page.evaluate(() => document.documentElement.scrollWidth);
      expect(await cabe()).toBeLessThanOrEqual(largura);
      const baixos = (raiz: ReturnType<typeof detalhe>) =>
        raiz.locator("button:visible").evaluateAll((els) => els.filter((e) => e.getBoundingClientRect().height < 43.5).map((e) => e.textContent));
      if (largura < 768) expect(await baixos(detalhe(page))).toEqual([]);
      await editar(page);
      expect(await cabe()).toBeLessThanOrEqual(largura);
      if (largura < 768) expect(await baixos(dialogo(page))).toEqual([]);
    });
  }
});
