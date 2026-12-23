import { expect, test } from "@playwright/test";

// Ajustes das telas de entrada (23/12/2026). Nenhum teste aqui chega ao Supabase: toda chamada
// de autenticação é cortada ou respondida dentro do navegador.

const SEM_CONEXAO = "Sem conexão. Confira a internet e tente de novo.";

async function responder(page: import("@playwright/test").Page, status: number, corpo: object) {
  await page.route("**/auth/v1/**", (r) =>
    r.fulfill({
      status,
      contentType: "application/json",
      headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*" },
      body: JSON.stringify(corpo),
    }),
  );
}

async function entrar(page: import("@playwright/test").Page) {
  // Antes de o React assumir o formulário, o clique recarregaria a página sem chamar nada.
  await page.waitForLoadState("networkidle");
  await page.getByLabel("E-mail").fill("teste@exemplo.com");
  await page.getByLabel("Senha").fill("qualquer-coisa");
  await page.getByRole("button", { name: "Entrar" }).click();
}

test("login sem internet diz que não há conexão, e não que a senha está errada", async ({ page }) => {
  await page.route("**/auth/v1/**", (r) => r.abort("internetdisconnected"));
  await page.goto("/login");
  await entrar(page);
  await expect(page.locator("form").getByRole("alert")).toHaveText(SEM_CONEXAO);
});

test("login com a senha errada continua dizendo que a senha está errada", async ({ page }) => {
  await responder(page, 400, { code: "invalid_credentials", message: "Invalid login credentials" });
  await page.goto("/login");
  await entrar(page);
  await expect(page.locator("form").getByRole("alert")).toHaveText("E-mail ou senha inválidos.");
});

test("recuperar senha sem internet não diz que o e-mail foi enviado", async ({ page }) => {
  await page.route("**/auth/v1/**", (r) => r.abort("internetdisconnected"));
  await page.goto("/recuperar-senha");
  await page.getByLabel("E-mail").fill("teste@exemplo.com");
  await page.locator('form button[type="submit"]').click();
  await expect(page.locator("form").getByRole("alert")).toHaveText(SEM_CONEXAO);
  await expect(page.getByText("Confira seu e-mail")).toHaveCount(0);
});

test("recuperar senha não revela quem tem conta: o limite por e-mail responde como sucesso", async ({ page }) => {
  await responder(page, 429, { code: "over_email_send_rate_limit", message: "only request this after 60 seconds" });
  await page.goto("/recuperar-senha");
  await page.getByLabel("E-mail").fill("teste@exemplo.com");
  await page.locator('form button[type="submit"]').click();
  await expect(page.getByText("Se existir uma conta com esse e-mail")).toBeVisible();
});

test("o Tab vai do e-mail para a senha, e o e-mail digitado segue para recuperar senha", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("E-mail").fill("teste@exemplo.com");
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("Senha")).toBeFocused();
  await page.getByRole("link", { name: "Esqueci minha senha" }).click();
  await expect(page.getByRole("heading", { name: "Recuperar senha" })).toBeVisible();
  await expect(page.getByLabel("E-mail")).toHaveValue("teste@exemplo.com");
  expect(page.url()).not.toContain("teste");
});

test("a dica do computador só aparece no celular, e o link tem 44px de toque", async ({ page }) => {
  await page.goto("/cadastro");
  await expect(page.locator('[data-slot="cadastro-dica-computador"]')).toBeHidden();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('[data-slot="cadastro-dica-computador"]')).toBeVisible();
  await page.goto("/login");
  const area = await page.getByRole("link", { name: "Esqueci minha senha" }).evaluate((el) => {
    const d = getComputedStyle(el, "::after");
    return d.content === "none" ? el.getBoundingClientRect().height : parseFloat(d.height);
  });
  expect(area).toBeGreaterThanOrEqual(44);
});
