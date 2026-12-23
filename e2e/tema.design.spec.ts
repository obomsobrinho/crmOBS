import { expect, test } from "@playwright/test";

// O produto abre em Light e Dark é opção (decisão do dono, 05/11/2026). O tema
// vem do cookie no servidor, então o teste lê o HTML cru: é ele que evita piscar.
const temaDoHtml = (html: string) => html.match(/<html[^>]*data-theme="(\w+)"/)?.[1];

test("sem cookie o HTML já vem em Light, em tela pública e na casca", async ({ request }) => {
  for (const rota of ["/login", "/cadastro", "/recuperar-senha", "/design"]) {
    const html = await (await request.get(rota)).text();
    expect(temaDoHtml(html), rota).toBe("light");
  }
});

for (const [cookie, esperado] of [
  ["theme=dark", "dark"],
  ["theme=light", "light"],
  ["theme=azul", "light"],
]) {
  test(`com o cookie ${cookie} o HTML vem em ${esperado}`, async ({ request }) => {
    const resposta = await request.get("/login", { headers: { cookie } });
    expect(temaDoHtml(await resposta.text())).toBe(esperado);
  });
}

test("o botão troca nos dois sentidos e a escolha sobrevive à recarga", async ({ page }) => {
  const tema = () => page.evaluate(() => document.documentElement.dataset.theme);

  await page.goto("/design");
  await page.getByRole("button", { name: "Ativar tema escuro" }).click();
  expect(await tema()).toBe("dark");
  await page.reload();
  expect(await tema()).toBe("dark");

  await page.getByRole("button", { name: "Ativar tema claro" }).click();
  expect(await tema()).toBe("light");
  await page.reload();
  expect(await tema()).toBe("light");
});

test("a moldura do campo é a linha forte nos dois temas", async ({ page }) => {
  const token = (nome: string) =>
    page.evaluate(
      (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim(),
      nome,
    );

  await page.goto("/login");
  expect(await token("--input-line")).toBe(await token("--line-strong"));

  await page.context().addCookies([{ name: "theme", value: "dark", url: "http://localhost" }]);
  await page.reload();
  // Desde 23/12/2026 o campo escuro tem a cor do cartão, então a borda é o único sinal lá também.
  expect(await token("--input-line")).toBe(await token("--line-strong"));
  expect(await token("--input-line")).not.toBe(await token("--line"));
});

test("com o sistema em escuro e sem cookie, o app abre no claro (dono, 03/12/2026)", async ({ browser }) => {
  const contexto = await browser.newContext({ colorScheme: "dark" });
  const page = await contexto.newPage();
  for (const rota of ["/login", "/design", "/design/perfil"]) {
    await page.goto(rota);
    expect(await page.evaluate(() => document.documentElement.dataset.theme), rota).toBe("light");
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme), rota).toBe("light");
  }
  await contexto.close();
});
