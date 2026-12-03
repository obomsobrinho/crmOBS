import { test, expect, type Page } from "@playwright/test";

// Termos de Uso e Política de Privacidade (02/12/2026): as duas páginas públicas, o
// aceite obrigatório no cadastro e os links do rodapé das telas de entrada. Sem login
// (projeto `sem-login`): nenhum teste cria conta, o POST /api/signup é interceptado.

const PAGINAS = [
  { rota: "/termos", titulo: "Termos de Uso do Atenda", aba: "Termos de Uso | Atenda" },
  { rota: "/privacidade", titulo: "Política de Privacidade do Atenda", aba: "Política de Privacidade | Atenda" },
];

/** Largura do documento maior que a janela = rolagem de lado. */
const rolaDeLado = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);

for (const { rota, titulo, aba } of PAGINAS) {
  test.describe(`${rota}`, () => {
    test("abre sem sessão, sem mandar para o login, com o texto e sem o aviso de rascunho", async ({ page }) => {
      const resposta = await page.goto(rota);
      expect(resposta?.status()).toBe(200);
      await expect(page).toHaveURL(new RegExp(`${rota}$`));
      await expect(page).toHaveTitle(aba);
      await expect(page.getByRole("heading", { level: 1, name: titulo })).toBeVisible();
      const doc = page.locator('[data-slot="documento-legal"]');
      await expect(doc).not.toContainText("RASCUNHO");
      // A data de atualização vem de TERMOS_VERSAO: a marca nunca sobra na tela.
      await expect(page.locator('[data-slot="legal-atualizacao"]')).toContainText(/^Última atualização: \d{2} de \p{L}+ de \d{4}$/u);
      await expect(page.locator("body")).not.toContainText("{{");
      // Nenhuma marca de markdown sobra na tela, e nenhum travessão.
      await expect(doc).not.toContainText("**");
      expect(await doc.innerText()).not.toMatch(/[–—]/);
      await expect(page.locator('[data-slot="links-legais"]')).toBeVisible();
    });

    for (const tema of ["light", "dark"]) {
      test(`legível no celular e no computador, tema ${tema}`, async ({ page }) => {
        await page.context().addCookies([{ name: "theme", value: tema, url: "http://localhost" }]);
        for (const [width, height] of [[375, 812], [1440, 900]]) {
          await page.setViewportSize({ width, height });
          await page.goto(rota);
          expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe(tema);
          expect(await rolaDeLado(page), `${width}`).toBe(false);
          // O texto não é pálido demais sobre o cartão: cor do corpo diferente do fundo.
          const cores = await page.evaluate(() => {
            const p = document.querySelector('[data-slot="documento-legal"] p')!;
            const card = p.closest("article")!;
            return { texto: getComputedStyle(p).color, fundo: getComputedStyle(card).backgroundColor };
          });
          expect(cores.texto).not.toBe(cores.fundo);
        }
      });
    }
  });
}

test("a tabela vira um bloco por linha no celular e tabela no computador", async ({ page }) => {
  await page.goto("/privacidade");
  await expect(page.locator('[data-slot="documento-tabela"]').first()).toBeVisible();
  await expect(page.locator('[data-slot="documento-tabela-celular"]').first()).toBeHidden();
  await page.setViewportSize({ width: 375, height: 812 });
  await expect(page.locator('[data-slot="documento-tabela"]').first()).toBeHidden();
  await expect(page.locator('[data-slot="documento-tabela-celular"]').first()).toBeVisible();
  await expect(page.locator('[data-slot="documento-tabela-celular"]').last()).toContainText("Entrega das mensagens");
});

test("layout de leitura: folha larga e sumário ao lado no computador, sumário recolhido no celular", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/termos");
  const folha = page.locator("article#documento");
  expect((await folha.boundingBox())!.width).toBeGreaterThan(700);
  const sumario = page.locator('[data-slot="legal-sumario"]');
  await expect(sumario.getByRole("link")).toHaveCount(17);
  await expect(sumario.locator('[aria-current="true"]')).toHaveText("1. O que é o Atenda");
  // Rolando até uma seção, o sumário marca a seção que está sendo lida.
  await page.evaluate(() => document.getElementById("secao-6")!.scrollIntoView());
  await expect(sumario.locator('[aria-current="true"]')).toHaveText("6. Seus dados e os dados dos seus clientes");
  // A troca entre os documentos marca o atual.
  await expect(page.locator('[data-slot="legal-troca"] [aria-current="page"]')).toHaveText("Termos de Uso");
  // Nenhum resumo "Em poucas palavras" (texto legal que o dono ainda não revisou).
  await expect(page.getByText("Em poucas palavras")).toHaveCount(0);

  await page.setViewportSize({ width: 375, height: 812 });
  await expect(sumario).toBeHidden();
  const celular = page.locator('[data-slot="legal-sumario-celular"]');
  await expect(celular).toBeVisible();
  await celular.getByText("Neste documento").click();
  await celular.getByRole("link", { name: "16. Lei e foro" }).click();
  await expect(celular).not.toHaveAttribute("open", "");
  await expect(page.locator("#secao-16")).toBeInViewport();
});

test("Voltar volta para a página anterior e, sem histórico, vai para o login", async ({ page }) => {
  await page.goto("/cadastro");
  await page.goto("/privacidade");
  await expect(page.getByRole("link", { name: "Entrar" })).toHaveCount(0);
  await page.getByRole("button", { name: "Voltar" }).click();
  await expect(page).toHaveURL(/\/cadastro$/);

  // The checkbox link opens the Terms in a NEW tab: no history there.
  const [aba] = await Promise.all([
    page.waitForEvent("popup"),
    page.locator('label[for="aceite"]').getByRole("link", { name: "Termos de Uso" }).click(),
  ]);
  await aba.waitForLoadState();
  await aba.getByRole("button", { name: "Voltar" }).click();
  await expect(aba).toHaveURL(/\/login$/);
});

test("os Termos levam à Política", async ({ page }) => {
  await page.goto("/termos");
  await page.locator('[data-slot="documento-legal"]').getByRole("link", { name: "Política de Privacidade" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Política de Privacidade do Atenda" })).toBeVisible();
});

test.describe("aceite no cadastro", () => {
  test("a caixa traz os dois links em nova aba", async ({ page }) => {
    await page.goto("/cadastro");
    const caixa = page.getByRole("checkbox", { name: "Li e aceito os Termos de Uso e a Política de Privacidade" });
    await expect(caixa).not.toBeChecked();
    const rotulo = page.locator('label[for="aceite"]');
    for (const [nome, href] of [["Termos de Uso", "/termos"], ["Política de Privacidade", "/privacidade"]]) {
      const link = rotulo.getByRole("link", { name: nome });
      await expect(link).toHaveAttribute("href", href);
      await expect(link).toHaveAttribute("target", "_blank");
    }
  });

  test("sem marcar não envia; marcada, envia o aceite", async ({ page }) => {
    const corpos: unknown[] = [];
    await page.route("**/api/signup", async (rota) => {
      corpos.push(rota.request().postDataJSON());
      await rota.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true }) });
    });
    await page.goto("/cadastro");
    await page.waitForLoadState("networkidle");
    await page.getByLabel("Nome da empresa").fill("Empresa e2e");
    await page.getByLabel("Seu e-mail").fill("ninguem-aqui-e2e@deskcrm-teste.local");
    await page.getByRole("button", { name: "Criar conta" }).click();
    await expect(page.getByText("marque que você leu e aceita os Termos de Uso e a Política de Privacidade.")).toBeVisible();
    expect(corpos).toHaveLength(0);

    await page.getByRole("checkbox", { name: /Li e aceito/ }).click();
    await expect(page.getByText("marque que você leu e aceita")).toHaveCount(0);
    await page.getByRole("button", { name: "Criar conta" }).click();
    await expect(page.getByRole("heading", { name: "Confira seu e-mail" })).toBeVisible();
    expect(corpos).toEqual([
      { companyName: "Empresa e2e", email: "ninguem-aqui-e2e@deskcrm-teste.local", aceitouTermos: true },
    ]);
  });
});

for (const rota of ["/login", "/cadastro"]) {
  test(`${rota} tem os links discretos para os dois documentos`, async ({ page }) => {
    await page.goto(rota);
    const rodape = page.locator('[data-slot="links-legais"]');
    await expect(rodape.getByRole("link", { name: "Termos de Uso" })).toHaveAttribute("href", "/termos");
    await expect(rodape.getByRole("link", { name: "Política de Privacidade" })).toHaveAttribute("href", "/privacidade");
  });
}
