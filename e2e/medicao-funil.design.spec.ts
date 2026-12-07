import { test, expect } from "@playwright/test";

// Medição do funil (spec de 07/12/2026): a origem do cadastro (UTM, gclid, fbclid) sai da URL
// de /cadastro e vai no corpo do POST /api/signup. A rota é interceptada: nenhum e-mail sai e
// nenhuma conta nasce (a gravação no banco é provada em lib/origem-cadastro.test.ts).
test.describe("Origem do cadastro (/cadastro)", () => {
  test("a URL com UTM vai no corpo do cadastro", async ({ page }) => {
    const corpos: Record<string, unknown>[] = [];
    await page.route("**/api/signup", async (route) => {
      corpos.push(route.request().postDataJSON() as Record<string, unknown>);
      await route.fulfill({ json: { ok: true, email: "x@teste.dev", trialDays: 7 } });
    });

    await page.goto("/cadastro?utm_source=teste&utm_medium=cpc&utm_campaign=prova-funil&fbclid=abc");
    await page.getByLabel("Nome da empresa").fill("Empresa de prova do funil");
    await page.getByLabel("Seu e-mail").fill("prova@teste.dev");
    await page.getByLabel(/Li e aceito/).check();
    await page.getByRole("button", { name: "Criar conta" }).click();
    await expect(page.getByText("Confira seu e-mail")).toBeVisible();

    expect(corpos).toHaveLength(1);
    expect(corpos[0].origem).toMatchObject({
      utm_source: "teste",
      utm_medium: "cpc",
      utm_campaign: "prova-funil",
      fbclid: "abc",
    });
  });
});

// A PROVA REAL da medição, só quando o servidor sobe com os dois IDs (os públicos do contrato):
//   NEXT_PUBLIC_GA_ID=G-GN0ZYW5026 NEXT_PUBLIC_META_PIXEL_ID=699206977772869 E2E_MEDICAO=1 \
//   npx playwright test --project=sem-login e2e/medicao-funil.design
// Contexto novo e isolado; os scripts do Google e da Meta carregam de verdade, mas as chamadas de
// coleta (google-analytics.com/g/collect e facebook.com/tr) são registradas e ABORTADAS, para a
// prova não sujar os números da propriedade e do Pixel. O cadastro é interceptado (nenhuma conta
// nasce, nenhum e-mail sai). Sem os IDs no servidor este bloco pula: a CI não o roda.
const COM_IDS = process.env.E2E_MEDICAO === "1";

test.describe("Medição do funil (GA4 e Pixel) com os IDs no servidor", () => {
  test.skip(!COM_IDS, "só roda com E2E_MEDICAO=1 e os dois IDs no ambiente do servidor");

  test("sem aceite nada sai; com aceite saem sign_up e CompleteRegistration; fora das telas medidas nada sai", async ({ browser }) => {
    const contexto = await browser.newContext();
    const page = await contexto.newPage();
    const coletas: { onde: "ga" | "pixel"; url: string; corpo: string }[] = [];
    const terceiros: string[] = [];
    page.on("request", (r) => {
      if (/google-analytics\.com|googletagmanager\.com|facebook\.com|facebook\.net/.test(r.url())) terceiros.push(r.url());
    });
    await page.route(/google-analytics\.com\/(g|j)\/collect|facebook\.com\/tr/, async (route) => {
      const r = route.request();
      coletas.push({ onde: r.url().includes("facebook") ? "pixel" : "ga", url: r.url(), corpo: r.postData() ?? "" });
      await route.abort();
    });
    await page.route("**/api/signup", async (route) => {
      await route.fulfill({ json: { ok: true, email: "prova@teste.dev", trialDays: 7 } });
    });

    // 1. Antes do aceite: o aviso aparece e NENHUMA chamada vai ao Google ou à Meta.
    await page.goto("/cadastro?utm_source=teste&utm_medium=cpc&utm_campaign=prova-funil&fbclid=abc");
    await expect(page.getByRole("region", { name: "Aviso de cookies" })).toBeVisible();
    await page.waitForTimeout(2500);
    expect(terceiros, "antes do aceite").toEqual([]);
    expect(await page.evaluate(() => typeof window.gtag)).toBe("undefined");

    // 2. Aceitar: o cookie compartilhado nasce (host puro em localhost) e os dois carregam.
    await page.getByRole("button", { name: "Aceitar" }).click();
    await expect.poll(() => page.evaluate(() => typeof window.gtag === "function" && typeof window.fbq === "function")).toBe(true);
    const cookies = await contexto.cookies();
    expect(cookies.find((c) => c.name === "obs-consent")).toMatchObject({ value: "accepted", path: "/", sameSite: "Lax" });
    await expect.poll(() => coletas.some((c) => c.onde === "ga")).toBe(true);
    await expect.poll(() => coletas.some((c) => c.onde === "pixel" && /ev=PageView/.test(c.url))).toBe(true);

    // 3. O cadastro: sign_up (method email) e CompleteRegistration, sem dado pessoal.
    await page.getByLabel("Nome da empresa").fill("Empresa de prova do funil");
    await page.getByLabel("Seu e-mail").fill("prova@teste.dev");
    await page.getByLabel(/Li e aceito/).check();
    await page.getByRole("button", { name: "Criar conta" }).click();
    await expect(page.getByText("Confira seu e-mail")).toBeVisible();
    // O GA4 junta os eventos e manda a cada poucos segundos: espera mais que o padrão.
    await expect.poll(() => coletas.some((c) => c.onde === "ga" && /en=sign_up/.test(`${c.url}&${c.corpo}`)), { timeout: 20_000 }).toBe(true);
    await expect.poll(() => coletas.some((c) => c.onde === "pixel" && /ev=CompleteRegistration/.test(c.url))).toBe(true);
    const ga = coletas.find((c) => c.onde === "ga" && /en=sign_up/.test(`${c.url}&${c.corpo}`))!;
    const depois = decodeURIComponent(`${ga.url}&${ga.corpo}`);
    expect(depois).toMatch(/ep\.method=email/);
    // Nenhum dado pessoal, nem o e-mail em hash do "advanced matching" automático do Pixel (udff, ud, em).
    const dosEventos = decodeURIComponent(
      coletas
        .map((c) => `${c.url} ${c.corpo}`)
        .filter((t) => /sign_up|CompleteRegistration/.test(decodeURIComponent(t)))
        .join(" ")
    );
    for (const pessoal of ["prova@teste.dev", "Empresa de prova", "udff[", "[em]", "ud[em]"]) expect(dosEventos).not.toContain(pessoal);
    console.log("PROVA ga:", ga.url.replace(/&(cid|_p|gtm|jid|gjid)=[^&]*/g, ""), "|", ga.corpo);
    console.log("PROVA pixel:", coletas.find((c) => c.onde === "pixel" && /ev=CompleteRegistration/.test(c.url))!.url);

    // 4. Saiu para uma tela sem medição (conversa, contato, painel...): o que já carregou se desliga e nada mais sai.
    const antes = coletas.length;
    await page.evaluate(() => (window as unknown as { next: { router: { push(u: string): void } } }).next.router.push("/design/inbox"));
    await expect(page).toHaveURL(/\/design\/inbox/);
    await expect
      .poll(() => page.evaluate(() => (window as unknown as Record<string, unknown>)["ga-disable-G-GN0ZYW5026"]))
      .toBe(true);
    await page.waitForTimeout(2500);
    expect(coletas.length, "coletas depois de sair da tela medida").toBe(antes);

    // 5. Numa carga nova da tela de conversa, mesmo com o aceite no cookie: nenhum script, nenhuma chamada.
    const nova = await contexto.newPage();
    const novas: string[] = [];
    nova.on("request", (r) => {
      if (/google-analytics\.com|googletagmanager\.com|facebook\.com|facebook\.net/.test(r.url())) novas.push(r.url());
    });
    await nova.goto("/design/inbox");
    await nova.waitForTimeout(2500);
    expect(await nova.evaluate(() => typeof window.gtag)).toBe("undefined");
    expect(novas, "tela de conversa com aceite").toEqual([]);
    await expect(nova.getByRole("region", { name: "Aviso de cookies" })).toHaveCount(0);

    // 6. Recusar numa tela medida apaga os cookies de medição e o aviso some para sempre (180 dias).
    await contexto.close();
    const limpo = await browser.newContext();
    const p2 = await limpo.newPage();
    const quando: string[] = [];
    p2.on("request", (r) => {
      if (/google-analytics\.com|googletagmanager\.com|facebook\.com|facebook\.net/.test(r.url())) quando.push(r.url());
    });
    await p2.goto("/login");
    await p2.getByRole("button", { name: "Recusar" }).click();
    await p2.waitForTimeout(2000);
    expect((await limpo.cookies()).find((c) => c.name === "obs-consent")?.value).toBe("rejected");
    expect(quando, "depois de recusar").toEqual([]);
    await limpo.close();
  });
});
