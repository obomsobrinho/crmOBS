import { expect, test, type Page } from "@playwright/test";

// THE CONTACT CARD IN TABS and the money in the contact list (docs/plano-financeiro-tabelas.md, 15).
// Fake data in memory, the same rules as the database (parity proven in ponta-a-ponta.sql.test.ts).

const linhas = (page: Page) => page.locator('[data-slot="clientes-item"]');
const aba = (page: Page, nome: string) => page.locator('[data-slot="ficha-abas"]').getByRole("tab", { name: nome });
const resolver = (page: Page, tipo: string) => page.locator(`[data-resolver="${tipo}"]`);
const financeiro = (page: Page) => page.locator('[data-slot="ficha-financeiro-aba"]');
const abrir = async (page: Page, resto = "") => {
  await page.goto(`/design/contatos?sel=1${resto}`);
  await expect(page.locator('[data-slot="ficha-abas"]')).toBeVisible();
};

test.describe("Contatos: o que cada pessoa tem em aberto", () => {
  test("a coluna mostra o saldo e o atraso, e os filtros recortam por eles", async ({ page }) => {
    await page.goto("/design/contatos");
    await expect(linhas(page).filter({ hasText: "Franck Antonny" })).toContainText(/R\$\s1\.500,00\s*R\$\s300,00 atrasado/);
    await expect(linhas(page).filter({ hasText: "Rafael Nogueira" })).toContainText("Sem cobrança");
    const chips = page.locator('[data-slot="clientes-dinheiro"]');
    await chips.getByText("Com atraso").click();
    await expect(page).toHaveURL(/filtro=atrasado/);
    await expect(linhas(page).filter({ hasText: "Sem cobrança" })).toHaveCount(0);
    for (const l of await linhas(page).all()) await expect(l).toContainText("atrasado");
    await chips.getByText("Em aberto").click();
    await expect(page).toHaveURL(/filtro=aberto/);
    await chips.getByText("Todos").click();
    await expect(page).not.toHaveURL(/filtro=/);
    await expect(linhas(page)).toHaveCount(10);
  });
});

test.describe("Ficha em abas", () => {
  test("Resumo: o que espera uma pessoa vem com a ação ao lado", async ({ page }) => {
    await abrir(page);
    await expect(aba(page, "Resumo")).toHaveAttribute("aria-selected", "true");
    await expect(resolver(page, "atraso")).toContainText(/R\$\s300,00 atrasado há \d+ dias/);
    await expect(resolver(page, "pendencia")).toContainText("Receber a proposta por escrito");
    await expect(page.locator('[data-slot="ficha-financeiro"]')).toContainText(/R\$\s1\.500,00/);
    await expect(page.locator('[data-slot="ficha-proximo"]')).toContainText("Avaliação");
    const horario = resolver(page, "horario");
    await expect(horario).toContainText("a pessoa veio?");
    await horario.getByRole("button", { name: "Faltou" }).click();
    await expect(horario).toHaveCount(0);
  });

  test("quem está em dia não tem Para resolver", async ({ page }) => {
    await page.goto("/design/contatos?sel=3");
    await expect(page.locator('[data-slot="ficha-abas"]')).toBeVisible();
    await expect(page.locator('[data-slot="ficha-resolver"]')).toHaveCount(0);
  });

  test("cada aba tem endereço, e o voltar do navegador volta de aba", async ({ page }) => {
    await abrir(page);
    await aba(page, "Financeiro").click();
    await expect(page).toHaveURL(/aba=financeiro/);
    await page.getByRole("tab", { name: "Por serviço" }).click();
    await expect(page).toHaveURL(/ver=servicos/);
    await page.goBack();
    await expect(page.getByRole("tab", { name: "A receber" })).toHaveAttribute("aria-selected", "true");
    await page.goBack();
    await expect(aba(page, "Resumo")).toHaveAttribute("aria-selected", "true");
    await abrir(page, "&aba=memoria");
    await expect(aba(page, "Memória")).toHaveAttribute("aria-selected", "true");
  });

  test("o que se digitava em Dados continua lá depois de passar por outra aba", async ({ page }) => {
    await abrir(page, "&aba=dados");
    await page.getByLabel("Nascimento").fill("31021990");
    await aba(page, "Resumo").click();
    await aba(page, "Dados").click();
    await expect(page.getByLabel("Nascimento")).toHaveValue("31/02/1990");
  });

  test("receber do Resumo: o formulário abre no lugar e o saldo cai", async ({ page }) => {
    await abrir(page);
    await resolver(page, "atraso").getByRole("button", { name: "Receber" }).click();
    const aqui = financeiro(page);
    await expect(aqui.getByRole("heading", { name: "Registrar pagamento" })).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(aqui.getByLabel("Valor (R$)")).toHaveValue("300,00");
    await aqui.getByLabel("Forma de pagamento").click();
    await page.getByRole("option", { name: "Dinheiro" }).click();
    await aqui.getByRole("button", { name: "Registrar pagamento" }).click();
    await expect(aqui.locator('[data-financeiro="falta"]')).toContainText("1.200,00");
    await expect(aqui.locator('[data-financeiro="atrasado"]')).toHaveCount(0);
    await aba(page, "Resumo").click();
    await expect(resolver(page, "atraso")).toHaveCount(0);
  });

  test("nova cobrança abre no lugar, e Voltar devolve o financeiro", async ({ page }) => {
    await abrir(page, "&aba=financeiro");
    await financeiro(page).getByRole("button", { name: "Nova cobrança" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(financeiro(page).getByRole("button", { name: "Salvar", exact: true })).toBeVisible();
    await financeiro(page).getByRole("button", { name: "Voltar", exact: true }).click();
    await expect(financeiro(page).locator('[data-financeiro="falta"]')).toContainText("1.500,00");
  });

  test("cada cobrança aberta é uma nova: o horário nunca herda o que se digitava em outra", async ({ page }) => {
    await abrir(page, "&aba=financeiro");
    await financeiro(page).getByRole("button", { name: "Nova cobrança" }).click();
    const servico = financeiro(page).getByRole("combobox", { name: "Serviço" }).first();
    await servico.fill("Texto de antes");
    await aba(page, "Resumo").click();
    const atendido = resolver(page, "horario").getByRole("button", { name: "Atendido" });
    const pergunta = page.locator('[data-financeiro="descartar"]');
    await atendido.click();
    await pergunta.getByRole("button", { name: "Continuar editando" }).click();
    // Who stays is taken back to what was being typed.
    await expect(servico).toHaveValue("Texto de antes");
    await aba(page, "Resumo").click();
    await atendido.click();
    await pergunta.getByRole("button", { name: "Descartar" }).click();
    await expect(servico).toHaveValue("Avaliação");
  });

  test("pagamento digitado: outra parcela, outra parte ou outro contato perguntam antes", async ({ page }) => {
    await abrir(page, "&aba=financeiro");
    const aqui = financeiro(page);
    await aqui.locator('[data-financeiro="atrasado"]').getByRole("button", { name: /^Receber/ }).click();
    const valor = aqui.getByLabel("Valor (R$)");
    await valor.fill("12345");
    const pergunta = page.locator('[data-financeiro="descartar"]');
    const fica = async () => {
      await pergunta.getByRole("button", { name: "Continuar editando" }).click();
      await expect(valor).toHaveValue("123,45");
    };
    await aqui.locator('[data-financeiro="a-receber"]').last().getByRole("button", { name: "Receber" }).click();
    await fica();
    await page.getByRole("tab", { name: "Pagamentos" }).click();
    await fica();
    await linhas(page).filter({ hasText: "Marina Souza" }).getByRole("link").click();
    await fica();
    await linhas(page).filter({ hasText: "Marina Souza" }).getByRole("link").click();
    await pergunta.getByRole("button", { name: "Descartar" }).click();
    await expect(page.locator('[data-slot="painel-nome"]')).toHaveText("Marina Souza");
  });

  test("em Por serviço, passar por outra aba guarda o pagamento, e a lista segue viva", async ({ page }) => {
    await abrir(page, "&aba=financeiro&ver=servicos");
    const aqui = financeiro(page);
    await aqui.getByRole("button", { name: "Receber", exact: true }).first().click();
    const obs = aqui.getByLabel("Observação (opcional)");
    await obs.fill("pagou a metade");
    await aba(page, "Resumo").click();
    await aba(page, "Financeiro").click();
    await expect(obs).toHaveValue("pagou a metade");
    // A write in the same list shows at once, with the form still open.
    const cartao = aqui.locator('[data-financeiro="cartao"]').filter({ has: page.getByLabel("Observação (opcional)") });
    const resumo = cartao.getByRole("button", { expanded: true }).first();
    const antes = await resumo.innerText();
    await cartao.getByRole("button", { name: "Alterar cobrança" }).click();
    await page.getByRole("menuitem", { name: "Dar desconto" }).click();
    const d = page.getByRole("dialog").last();
    await d.getByLabel(/Desconto|Valor/).first().fill("1000");
    await d.getByLabel(/Motivo/).fill("teste");
    await d.getByRole("button", { name: /desconto/i }).last().click();
    await expect(page.getByRole("dialog").filter({ hasText: "Motivo" })).toHaveCount(0);
    await expect(resumo).not.toHaveText(antes, { useInnerText: true });
    await expect(obs).toHaveValue("pagou a metade");
  });

  test("em Por serviço, o segundo Receber abre no serviço dele", async ({ page }) => {
    await abrir(page, "&aba=financeiro&ver=servicos");
    const cartoes = financeiro(page).locator('[data-financeiro="cartao"]');
    const comForm = cartoes.filter({ has: page.locator('[data-financeiro="receber"]') });
    await cartoes.nth(0).getByRole("button", { name: "Receber", exact: true }).first().click();
    await expect(comForm).toHaveCount(1);
    if ((await cartoes.nth(1).getAttribute("data-aberto")) !== "sim") await cartoes.nth(1).getByRole("button").first().click();
    const outro = await cartoes.nth(1).locator(".text-cartao").first().innerText();
    await cartoes.nth(1).getByRole("button", { name: "Receber", exact: true }).first().click();
    await expect(comForm).toHaveCount(1);
    await expect(comForm.locator(".text-cartao").first()).toHaveText(outro);
    // Under the installment itself, not at the end of the card.
    await expect(comForm.locator('[data-financeiro="parcela"]').filter({ has: page.locator('[data-financeiro="receber"]') })).toHaveCount(1);
  });

  test("a parcela paga em outro lugar não leva junto o formulário aberto", async ({ page }) => {
    await abrir(page, "&aba=financeiro&falha=perdida:receber");
    const aqui = financeiro(page);
    await aqui.locator('[data-financeiro="atrasado"]').getByRole("button", { name: /^Receber/ }).click();
    await aqui.getByLabel("Forma de pagamento").click();
    await page.getByRole("option", { name: "Dinheiro" }).click();
    const registrar = aqui.getByRole("button", { name: "Registrar pagamento" });
    await registrar.click();
    await expect(aqui.getByRole("alert").first()).toBeVisible();
    await aqui.getByLabel("Valor (R$)").fill("10000");
    await registrar.click();
    await expect(aqui.locator('[data-financeiro="ja-registrado"]')).toContainText("já tinha sido registrado");
  });

  test("no celular os botões da ficha dão para o dedo", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    for (const resto of ["", "&aba=financeiro", "&aba=financeiro&ver=servicos"]) {
      await abrir(page, resto);
      await page.waitForTimeout(600);
      // "+ etiqueta" keeps the size of the chip: its hit area grows around it.
      const baixos = await page.locator('[data-slot="ficha-abas"] button:visible').evaluateAll((els) =>
        els.filter((e) => e.getBoundingClientRect().height < 43.5 && e.textContent !== "+ etiqueta").map((e) => e.textContent)
      );
      expect(baixos, resto || "resumo").toEqual([]);
    }
  });
});
