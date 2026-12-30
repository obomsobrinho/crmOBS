import { test, expect, type Locator, type Page } from "@playwright/test";

// The "Formas de pagamento" of the Financeiro over the memory source (the services have their own
// page, e2e/servicos.design.spec.ts), docs/plano-financeiro-servico-unico.md. Fixed instant: 28/12/2026, 12h in São Paulo.

const AGORA = "agora=2026-12-28T15:00:00Z&simples=1";
const ir = async (page: Page, q = "") => {
  await page.goto(`/design/financeiro?${AGORA}${q}`);
  await expect(page.locator('[data-financeiro="tela"]')).toBeVisible();
};

const dialogo = (page: Page) => page.locator('[data-financeiro="configuracoes"]');
const dialogoNova = (page: Page) => page.locator('[data-financeiro="nova"]');
const chave = (page: Page, nome: string) => dialogo(page).getByRole("switch", { name: nome, exact: true });
const botao = (page: Page) => page.getByRole("button", { name: "Formas de pagamento", exact: true });

async function abrir(page: Page) {
  // A click before hydration does nothing: repeat until the dialog opens.
  await expect(async () => {
    await botao(page).click();
    await expect(dialogo(page)).toBeVisible({ timeout: 1000 });
  }).toPass();
  await expect(chave(page, "Pix")).toBeVisible();
}
const fechar = async (page: Page) => {
  await dialogo(page).getByRole("button", { name: "Voltar" }).click();
  await expect(dialogo(page)).toHaveCount(0);
};

/** A new charge already received, up to choosing the method. */
async function novaRecebida(page: Page, contato = "Carlos") {
  await page.getByRole("button", { name: "Nova cobrança" }).click();
  const d = dialogoNova(page);
  await d.getByLabel("Buscar contato").fill(contato);
  await d.getByRole("button", { name: new RegExp(contato) }).click();
  await d.getByLabel(/^Serviço/).first().fill("Retorno");
  await d.getByLabel(/^Valor \(R\$\)/).first().fill("30000");
  await d.getByRole("button", { name: "Já recebido" }).click();
  return d;
}
async function opcoesDeForma(page: Page, d: Locator) {
  await d.getByRole("combobox", { name: "Forma de pagamento", exact: true }).click();
  await expect(page.getByRole("option").first()).toBeVisible();
  const nomes = await page.getByRole("option").allInnerTexts();
  await page.keyboard.press("Escape");
  return nomes;
}
async function descartarCobranca(page: Page) {
  await dialogoNova(page).getByRole("button", { name: "Voltar" }).click();
  await page.locator('[data-financeiro="descartar"]').getByRole("button", { name: "Descartar" }).click();
  await expect(dialogoNova(page)).toHaveCount(0);
}

test.describe("Configurações do Financeiro: formas de pagamento", () => {
  test("só o dono vê o botão; sem abas, as quatro prontas ligadas e as próprias com o seu estado", async ({ page }) => {
    await ir(page, "&papel=atendente");
    await expect(page.getByRole("button", { name: "Nova cobrança" })).toBeVisible();
    await expect(botao(page)).toHaveCount(0);
    await ir(page, "&leitura=1");
    await expect(botao(page)).toHaveCount(0);
    await ir(page);
    await abrir(page);
    await expect(dialogo(page).getByRole("tab")).toHaveCount(0);
    await expect(dialogo(page)).not.toContainText("Serviço");
    for (const nome of ["Pix", "Cartão de crédito", "Cartão de débito", "Dinheiro", "Convênio"]) await expect(chave(page, nome)).toBeChecked();
    await expect(chave(page, "Cheque")).not.toBeChecked();
  });

  test("a última forma ligada não desliga: frase e a chave volta", async ({ page }) => {
    await ir(page, "&formas=pix");
    await abrir(page);
    // `?formas=` leaves only these ready methods on, and no custom one.
    await expect(chave(page, "Convênio")).not.toBeChecked();
    await chave(page, "Pix").click();
    await expect(dialogo(page).getByRole("alert")).toContainText("Deixe pelo menos uma forma de pagamento ligada.");
    await expect(chave(page, "Pix")).toBeChecked();
  });

  test("dois cliques seguidos em chaves diferentes: nenhum se perde", async ({ page }) => {
    await ir(page, "&demora=600");
    await abrir(page);
    await chave(page, "Pix").click();
    await chave(page, "Dinheiro").click();
    await chave(page, "Convênio").click();
    await expect(chave(page, "Pix")).not.toBeChecked();
    await expect(chave(page, "Dinheiro")).not.toBeChecked();
    // Nothing closes while a write is on its way.
    await page.keyboard.press("Escape");
    await expect(dialogo(page)).toBeVisible();
    await expect(page.locator('[data-financeiro="confirmacao"]')).toBeVisible();
    await page.waitForTimeout(2500);
    await fechar(page);
    await abrir(page);
    for (const nome of ["Pix", "Dinheiro", "Convênio"]) await expect(chave(page, nome)).not.toBeChecked();
    await expect(chave(page, "Cartão de crédito")).toBeChecked();
  });

  test("salvar que falha devolve a chave e diz por quê", async ({ page }) => {
    await ir(page, "&falha=offline:salvarFormas");
    await abrir(page);
    await chave(page, "Pix").click();
    await expect(dialogo(page).getByRole("alert")).toBeVisible();
    await expect(chave(page, "Pix")).toBeChecked();
  });

  test("adicionar e renomear: nome reservado ou repetido é recusado sem perder o digitado", async ({ page }) => {
    await ir(page);
    await abrir(page);
    await dialogo(page).getByRole("button", { name: "Adicionar forma" }).click();
    const nome = dialogo(page).getByLabel("Nome da forma de pagamento");
    for (const ruim of ["PIX", "convenio"]) {
      await nome.fill(ruim);
      await dialogo(page).getByRole("button", { name: "Salvar" }).click();
      await expect(dialogo(page).getByRole("alert")).toContainText("Já existe uma forma de pagamento com este nome.");
      await expect(nome).toHaveValue(ruim);
    }
    await nome.fill("Vale presente");
    await dialogo(page).getByRole("button", { name: "Salvar" }).click();
    await expect(chave(page, "Vale presente")).toBeChecked();
    await dialogo(page).getByRole("button", { name: "Renomear Vale presente" }).click();
    await nome.fill("Vale");
    await dialogo(page).getByRole("button", { name: "Salvar" }).click();
    await expect(chave(page, "Vale")).toBeChecked();
    await expect(chave(page, "Vale presente")).toHaveCount(0);
  });

  test("forma própria desligada some da cobrança nova e fica no histórico", async ({ page }) => {
    await ir(page);
    let d = await novaRecebida(page);
    await d.getByRole("combobox", { name: "Forma de pagamento", exact: true }).click();
    await page.getByRole("option", { name: "Convênio", exact: true }).click();
    await d.getByRole("button", { name: "Salvar", exact: true }).click();
    await expect(d).toHaveCount(0);
    await abrir(page);
    await chave(page, "Convênio").click();
    await expect(page.locator('[data-financeiro="confirmacao"]')).toContainText("Formas de pagamento salvas");
    await fechar(page);
    d = await novaRecebida(page);
    const opcoes = await opcoesDeForma(page, d);
    expect(opcoes).not.toContain("Convênio");
    expect(opcoes).toContain("Pix");
    await descartarCobranca(page);
    await page.getByRole("combobox", { name: "Mostrar" }).click();
    await page.getByRole("option", { name: /^Recebidos/ }).click();
    await expect(page.locator('[data-tabela="lista"]')).toContainText("Convênio");
  });

  test("o máximo de parcelas limita a cobrança; 1x esconde o campo; some com o crédito desligado", async ({ page }) => {
    await ir(page);
    await abrir(page);
    const limite = dialogo(page).getByRole("combobox", { name: "Máximo de parcelas no cartão" });
    const escolher = async (n: string) => {
      await limite.click();
      await page.getByRole("option", { name: n, exact: true }).click();
      await expect(limite).toHaveText(n);
      await expect(page.locator('[data-financeiro="confirmacao"]')).toBeVisible();
    };
    await escolher("2x");
    await fechar(page);
    let d = await novaRecebida(page);
    await d.getByRole("combobox", { name: "Forma de pagamento", exact: true }).click();
    await page.getByRole("option", { name: "Cartão de crédito", exact: true }).click();
    await d.getByRole("combobox", { name: "Parcelas no cartão", exact: true }).click();
    await expect(page.getByRole("option")).toHaveCount(2);
    await page.keyboard.press("Escape");
    await descartarCobranca(page);
    await abrir(page);
    await escolher("1x");
    await fechar(page);
    d = await novaRecebida(page);
    await d.getByRole("combobox", { name: "Forma de pagamento", exact: true }).click();
    await page.getByRole("option", { name: "Cartão de crédito", exact: true }).click();
    await expect(d.getByRole("combobox", { name: "Parcelas no cartão", exact: true })).toHaveCount(0);
    await descartarCobranca(page);
    await abrir(page);
    await chave(page, "Cartão de crédito").click();
    await expect(limite).toHaveCount(0);
  });
});

test.describe("Configurações do Financeiro: no celular", () => {
  test("fechar com o nome de uma forma digitado pergunta antes", async ({ page }) => {
    await ir(page);
    await abrir(page);
    await dialogo(page).getByRole("button", { name: "Adicionar forma" }).click();
    await dialogo(page).getByLabel("Nome da forma de pagamento").fill("Rascunho");
    await dialogo(page).getByRole("button", { name: "Voltar" }).click();
    await expect(page.locator('[data-financeiro="descartar"]')).toBeVisible();
  });

  for (const [tema, q] of [["light", ""], ["dark", "&pior=1&empresa=advocacia"]]) {
    test(`375px sem rolagem horizontal, com alvos de toque (${tema})`, async ({ page, context, baseURL }) => {
      await context.addCookies([{ name: "theme", value: tema, url: baseURL! }]);
      await page.setViewportSize({ width: 375, height: 812 });
      const semSobra = async (onde: string) => {
        await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"));
        const fora = await dialogo(page).evaluate((d) =>
          [d, ...d.querySelectorAll("*")].filter((e) => {
            const r = e.getBoundingClientRect();
            return r.width > 0 && r.right > window.innerWidth + 1;
          }).length
        );
        expect(fora, onde).toBe(0);
      };
      await ir(page, q);
      // Rounded: a sub-pixel position can measure a 44px box as 43.9999.
      expect(Math.round((await botao(page).boundingBox())!.height)).toBeGreaterThanOrEqual(44);
      await abrir(page);
      expect(Math.round((await chave(page, "Pix").boundingBox())!.height)).toBeGreaterThanOrEqual(44);
      await semSobra("formas");
      await dialogo(page).getByRole("button", { name: "Adicionar forma" }).click();
      await semSobra("nova forma");
      expect(await dialogo(page).innerText()).not.toMatch(/[—–]/);
    });
  }
});
