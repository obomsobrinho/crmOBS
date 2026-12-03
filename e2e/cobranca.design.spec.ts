import { expect, test } from "@playwright/test";

// Cobrança no Perfil e no modal (decisão do dono, 02/12/2026). Prévias com dados
// FICTÍCIOS (`app/design/perfil/ficticio.ts`): a fonte falsa nunca chama rota nem
// gateway. Prova texto e regra de escrita, não o Asaas.

test.describe("Perfil, Plano e pagamento (/design/perfil)", () => {
  test("mostra só o plano atual, com o que vem em todos os planos dentro do cartão", async ({ page }) => {
    await page.goto("/design/perfil?aba=plano");
    const atual = page.locator('[data-slot="plano-situacao"]');
    await expect(atual.getByText("Plano Profissional")).toBeVisible();
    await expect(atual.getByText("IA com fôlego para cerca de 1.000 conversas por mês")).toBeVisible();
    await expect(atual.locator('[data-slot="em-todos-os-planos"]')).toContainText("Agente que responde sozinho");
    await expect(atual.getByText("Próxima cobrança")).toBeVisible();
    // Os outros planos só quando pedidos (mostrar sempre incentiva a troca).
    await expect(page.locator('[data-slot="cartao-plano"]')).toHaveCount(0);
    await expect(page.getByText("Essencial", { exact: true })).toHaveCount(0);
  });

  test("a tabela de preços segue o site: selos, destaque no meio e lista acumulada", async ({ page }) => {
    await page.goto("/design/perfil?aba=plano");
    await page.getByRole("button", { name: "Trocar de plano" }).click();
    const planos = page.locator('[data-slot="tabela-de-planos"]');
    const cartao = (k: string) => planos.locator(`[data-plano="${k}"]`);
    await expect(planos.locator('[data-slot="cartao-plano"]')).toHaveCount(3);
    // Selos exatos do dono e o "Mais vendido" no meio, com o único botão cheio.
    await expect(cartao("essencial").locator('[data-slot="selo-do-plano"]')).toHaveText("Para começar");
    await expect(cartao("profissional").locator('[data-slot="selo-do-plano"]')).toHaveText("Mais vendido");
    await expect(cartao("avancado").locator('[data-slot="selo-do-plano"]')).toHaveText("Mais completo");
    await expect(planos.locator("[data-destaque]")).toHaveAttribute("data-plano", "profissional");
    // Plano maior nunca tem menos linhas; começa pelo que cresce, e o novo vem em destaque.
    const linhas = async (k: string) => cartao(k).locator('[data-slot="linhas-do-plano"] li').count();
    expect(await linhas("profissional")).toBeGreaterThan(await linhas("essencial"));
    expect(await linhas("avancado")).toBeGreaterThan(await linhas("profissional"));
    await expect(cartao("avancado").locator("li").first()).toHaveText("Até 3.000 clientes atendidos por mês");
    await expect(cartao("avancado").locator("li[data-novo]", { hasText: "Suporte prioritário" })).toHaveCount(1);
    // Com assinatura, o plano atual é marcado no cartão dele.
    await expect(cartao("profissional").locator('[data-slot="plano-atual"]')).toHaveText("Seu plano");
    await expect(cartao("profissional").getByRole("button", { name: "Seu plano atual" })).toBeDisabled();
    const texto = (await page.locator("body").innerText()).toLowerCase();
    for (const proibido of ["boleto", "funis", "relatório por atendente", "anual", "desconto", "economize", "tudo do essencial", "—", "–"]) {
      expect(texto).not.toContain(proibido);
    }
  });

  test("trocar de plano diz que o valor novo vale só na próxima cobrança", async ({ page }) => {
    await page.goto("/design/perfil?aba=plano");
    await page.getByRole("button", { name: "Trocar de plano" }).click();
    await page.getByRole("button", { name: "Mudar para Avançado" }).click();
    const dialogo = page.getByRole("dialog");
    await expect(dialogo.getByText(/Na próxima cobrança: R\$ 597 por mês, sem diferença proporcional/)).toBeVisible();
    await expect(dialogo.getByText(/A cobrança deste mês não muda/)).toBeVisible();
    await expect(dialogo.getByRole("button", { name: "Confirmar a troca" })).toBeVisible();
  });

  test("no teste, assinar escolhe Pix ou cartão e a primeira cobrança vence no fim do teste", async ({ page }) => {
    await page.goto("/design/perfil?aba=plano&estado=teste");
    await page.getByRole("button", { name: "Escolher plano" }).click();
    await page.getByRole("button", { name: "Assinar Profissional" }).click();
    const dialogo = page.getByRole("dialog");
    await expect(dialogo.getByText(/vence no dia em que o teste acaba/)).toBeVisible();
    await expect(dialogo.getByRole("button", { name: /Pix/ })).toHaveAttribute("aria-pressed", "true");
    await dialogo.getByRole("button", { name: /Cartão de crédito/ }).click();
    await expect(dialogo.getByRole("button", { name: /Cartão de crédito/ })).toHaveAttribute("aria-pressed", "true");
    const doc = dialogo.getByLabel("CPF ou CNPJ de quem paga");
    await doc.pressSequentially("12345678901");
    await expect(doc).toHaveValue("123.456.789-01");
    await doc.fill("");
    await doc.pressSequentially("12345678000195");
    await expect(doc).toHaveValue("12.345.678/0001-95");
    await expect(dialogo.getByRole("button", { name: "Assinar o Profissional, R$ 347 por mês" })).toBeVisible();
  });

  test("dados de pagamento começam recolhidos e abrem ao clicar", async ({ page }) => {
    await page.goto("/design/perfil?aba=plano");
    const dados = page.locator('[data-slot="dados-pagamento"]');
    await expect(dados).toContainText("Pix, financeiro@oticavision.com");
    await expect(dados.getByLabel("E-mail de cobrança")).toHaveCount(0);
    await dados.getByRole("button", { name: /Alterar/ }).click();
    await expect(dados.getByLabel("E-mail de cobrança")).toBeVisible();
    await expect(dados.getByRole("button", { name: "Cartão de crédito" })).toBeVisible();
  });

  test("em atraso, a aba leva à fatura em aberto", async ({ page }) => {
    await page.goto("/design/perfil?aba=plano&estado=atraso");
    await page.getByRole("button", { name: "Pagar R$ 347,00 agora" }).click();
    await page.waitForURL(/pago=1/);
  });

  test("cancelar mostra o acumulado e avisa que o acesso vai até o fim do período pago", async ({ page }) => {
    await page.goto("/design/perfil?aba=plano");
    await expect(page.getByText(/Você continua usando até .* o fim do período pago\. Nada é apagado\./)).toBeVisible();
    await page.getByRole("button", { name: "Cancelar assinatura" }).click();
    const dialogo = page.getByRole("dialog");
    await expect(dialogo.getByText("O que a IA já fez nesta conta")).toBeVisible();
    await expect(dialogo.getByText("1876", { exact: true })).toBeVisible();
    // Motivo opcional: segurar quem já decidiu sair só gera reclamação.
    await expect(dialogo.getByRole("button", { name: "Cancelar no fim do período" })).toBeEnabled();
    await expect(dialogo.getByRole("button", { name: "Manter a assinatura" })).toBeVisible();
  });

  test("atendente não tem a aba de cobrança, nem chegando pelo link", async ({ page }) => {
    await page.goto("/design/perfil?aba=plano&papel=atendente");
    await expect(page.getByRole("tab", { name: /Plano/ })).toHaveCount(0);
    await expect(page.getByRole("tab", { name: "Você" })).toHaveAttribute("aria-selected", "true");
  });
});

test.describe("Modal de cobrança (/design/regularizar)", () => {
  test("numa tela travada não fecha, mas tem saída para Conversas e leva ao pagamento", async ({ page }) => {
    await page.goto("/design/regularizar?estado=atraso");
    const modal = page.locator('[data-slot="modal-cobranca"]');
    await expect(modal.getByRole("heading", { name: "Seu atendimento está pausado" })).toBeVisible();
    await expect(modal.getByRole("button", { name: "Fechar" })).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(modal).toBeVisible();
    await expect(modal.getByRole("link", { name: "Ir para Conversas, só leitura" })).toHaveAttribute("href", "/inbox");
    await expect(modal.getByRole("link", { name: "Ver plano e pagamento" })).toHaveAttribute("href", "/perfil?aba=plano");
    await modal.getByRole("button", { name: "Pagar R$ 347,00 agora" }).click();
    await page.waitForURL(/pago=1/);
  });

  test("em Conversas o modal fecha", async ({ page }) => {
    await page.goto("/design/regularizar?estado=atraso&onde=conversas");
    const modal = page.locator('[data-slot="modal-cobranca"]');
    await expect(modal).toBeVisible();
    await modal.getByRole("button", { name: "Fechar" }).click();
    await expect(modal).toHaveCount(0);
  });

  test("teste encerrado: plano no passo 1, forma de pagamento no passo 2", async ({ page }) => {
    await page.goto("/design/regularizar?estado=encerrado");
    const modal = page.locator('[data-slot="modal-cobranca"]');
    await expect(modal.getByText("Passo 1 de 2")).toBeVisible();
    await expect(modal.locator('[data-slot="cartao-plano"]')).toHaveCount(3);
    await modal.getByRole("button", { name: "Escolher o Avançado" }).click();
    await expect(modal.getByText("Passo 2 de 2")).toBeVisible();
    await expect(modal.getByRole("heading", { name: "Plano Avançado" })).toBeVisible();
    await expect(modal.getByRole("button", { name: /Pix/ })).toBeVisible();
    await expect(modal.getByRole("button", { name: /Cartão de crédito/ })).toBeVisible();
    expect((await modal.innerText()).toLowerCase()).not.toContain("boleto");
  });

  test("atendente não vê botão de pagar; bloqueio manual leva a falar com a equipe", async ({ page }) => {
    await page.goto("/design/regularizar?estado=atraso&papel=atendente");
    const modal = page.locator('[data-slot="modal-cobranca"]');
    await expect(modal.getByText(/Quem é dono da conta regulariza no Perfil/)).toBeVisible();
    await expect(modal.getByRole("button", { name: /Pagar/ })).toHaveCount(0);
    await page.goto("/design/regularizar?estado=bloqueado");
    await expect(modal.getByRole("heading", { name: "Sua conta está em modo leitura" })).toBeVisible();
    await expect(modal.getByRole("link", { name: "Falar com a gente" })).toBeVisible();
  });
});
