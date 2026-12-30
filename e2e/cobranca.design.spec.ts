import { expect, test } from "@playwright/test";

// Cobrança no Perfil e no modal (decisão do dono, 02/12/2026). Prévias com dados
// FICTÍCIOS (`app/design/perfil/ficticio.ts`): a fonte falsa nunca chama rota nem
// gateway. Prova texto e regra de escrita, não o Asaas.

test.describe("Perfil, Plano e pagamento (/design/perfil)", () => {
  test("mostra só o plano atual, sem a lista do que ele inclui (ela mora em Trocar de plano)", async ({ page }) => {
    await page.goto("/design/perfil?aba=plano");
    const atual = page.locator('[data-slot="plano-situacao"]');
    await expect(atual.getByText("Plano Profissional")).toBeVisible();
    await expect(atual.getByText("Próxima cobrança")).toBeVisible();
    await expect(atual.locator("li")).toHaveCount(0);
    await expect(atual.getByText(/Em todos os planos/)).toHaveCount(0);
    // Os outros planos só quando pedidos (mostrar sempre incentiva a troca).
    await expect(page.locator('[data-slot="cartao-plano"]')).toHaveCount(0);
    await expect(page.getByText("Essencial", { exact: true })).toHaveCount(0);
  });

  test("a tabela de preços segue o site: vidro, selos, destaque no meio e as mesmas linhas nos três", async ({ page }) => {
    await page.goto("/design/perfil?aba=plano");
    // O botão do site marca a decisão grande (docs/adr/2026-12-23-premium-button-marks-big-decisions.md).
    await expect(page.getByRole("button", { name: "Trocar de plano" })).toHaveAttribute("data-variant", "premium");
    await page.getByRole("button", { name: "Trocar de plano" }).click();
    const planos = page.locator('[data-slot="tabela-de-planos"]');
    const cartao = (k: string) => planos.locator(`[data-plano="${k}"]`);
    await expect(planos.locator('[data-slot="cartao-plano"]')).toHaveCount(3);
    // Selos exatos do dono e o "Mais vendido" no meio, com o botão premium; os outros contornados.
    await expect(cartao("essencial").locator('[data-slot="selo-do-plano"]')).toHaveText("Para começar");
    await expect(cartao("profissional").locator('[data-slot="selo-do-plano"]')).toHaveText("Mais vendido");
    await expect(cartao("avancado").locator('[data-slot="selo-do-plano"]')).toHaveText("Mais completo");
    await expect(planos.locator("[data-destaque]")).toHaveAttribute("data-plano", "profissional");
    await expect(planos.locator(".cartao-vidro")).toHaveCount(3);
    await expect(cartao("profissional").getByRole("button")).toHaveAttribute("data-variant", "premium");
    await expect(cartao("essencial").getByRole("button")).toHaveAttribute("data-variant", "outline");
    // As mesmas linhas nos três, na mesma ordem; cada um com o seu número; o que falta vem com X.
    const textos = async (k: string) =>
      (await cartao(k).locator('[data-slot="linhas-do-plano"] li').allInnerTexts()).map((t) => t.replace(/\s*\(não incluso\)/, ""));
    const [e, p, a] = [await textos("essencial"), await textos("profissional"), await textos("avancado")];
    expect(p.length).toBe(e.length);
    expect(e.length).toBeLessThanOrEqual(7);
    expect(a.slice(2)).toEqual(e.slice(2));
    expect(e.at(-1)).toBe("Funil e painel do atendimento");
    // O cabeçalho do site, centralizado, com o contato no WhatsApp.
    const cabeca = page.locator('[data-slot="cabeca-dos-planos"]');
    await expect(cabeca.getByRole("heading", { name: "Confira o plano que melhor se encaixa na sua operação." })).toBeVisible();
    await expect(cabeca.getByRole("link", { name: "entre em contato" })).toHaveAttribute("href", /^https:\/\/wa\.me\//);
    await expect(cabeca).toContainText("levar seu atendimento ao próximo nível");
    expect(a[0]).toBe("Até 3.000 clientes atendidos por mês");
    expect(e[0]).toBe("Até 400 clientes atendidos por mês");
    await expect(cartao("essencial").locator('li[data-tem="nao"]')).toHaveCount(2);
    await expect(cartao("profissional").locator('li[data-tem="nao"]', { hasText: "Suporte prioritário" })).toHaveCount(1);
    await expect(cartao("avancado").locator('li[data-tem="nao"]')).toHaveCount(0);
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

  test("histórico em 360px: data e valor na primeira linha, o link à direita, fatura baixa", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto("/design/perfil?aba=plano");
    const linha = page.locator('[data-slot="historico-linha"]').first();
    const caixa = async (l: import("@playwright/test").Locator) => (await l.boundingBox())!;
    const data = await caixa(linha.getByText("25/11/2026"));
    const valor = await caixa(linha.getByText("347,00"));
    const link = await caixa(linha.getByRole("link", { name: "Ver recibo" }));
    const toda = await caixa(linha);
    expect(Math.abs(data.y - valor.y)).toBeLessThan(6);
    expect(valor.x).toBeGreaterThan(data.x + data.width);
    expect(link.x + link.width).toBeGreaterThan(toda.x + toda.width - 12);
    expect(link.height).toBeGreaterThanOrEqual(44);
    expect(toda.height).toBeLessThan(100);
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

  test("o cartão Seu plano é compacto: nome, selo e preço numa linha, a cobrança na outra, o botão à direita", async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto("/design/perfil?aba=plano");
    const cartao = page.locator('[data-slot="plano-situacao"]');
    const titulo = cartao.locator('[data-slot="plano-situacao-titulo"]');
    const cobranca = cartao.locator('[data-slot="plano-situacao-cobranca"]');
    const botao = cartao.getByRole("button", { name: "Trocar de plano" });
    await expect(botao).toBeEnabled();
    await expect(cobranca).toContainText("Próxima cobrança");
    await expect(cobranca).toContainText("Pix");
    const [c, t, b] = [await cartao.boundingBox(), await titulo.boundingBox(), await botao.boundingBox()];
    expect(c!.height).toBeLessThanOrEqual(80);
    // O preço na mesma linha do nome.
    const preco = await cartao.getByText("R$ 347", { exact: true }).boundingBox();
    expect(Math.abs(preco!.y + preco!.height / 2 - (t!.y + t!.height / 2))).toBeLessThan(6);
    // O botão encostado à direita do bloco, não solto embaixo.
    expect(c!.x + c!.width - (b!.x + b!.width)).toBeLessThan(24);
    expect(b!.y).toBeLessThan(t!.y + 30);
  });

  test("Você mostra a data de cadastro e, só para o dono, o WhatsApp dos avisos", async ({ page }) => {
    await page.goto("/design/perfil?aba=voce");
    await expect(page.locator('[data-slot="perfil-cadastro"]')).toContainText("18 de setembro de 2026");
    await expect(page.locator('[data-slot="perfil-whatsapp-avisos"]')).toContainText("+55 11 98765-4321");
    // Endereço, idade e sexo dependem de decisão (dado pessoal novo): não aparecem.
    await expect(page.getByText(/Endereço|Idade|Sexo/)).toHaveCount(0);
    await page.goto("/design/perfil?aba=voce&papel=atendente");
    await expect(page.locator('[data-slot="perfil-cadastro"]')).toContainText("2 de outubro de 2026");
    await expect(page.locator('[data-slot="perfil-whatsapp-avisos"]')).toHaveCount(0);
  });

  test("Empresa mostra o atendimento automático, e a conta em modo leitura vem antes do agente", async ({ page }) => {
    await page.goto("/design/perfil?aba=empresa");
    const ia = page.locator('[data-slot="perfil-estado-ia"]');
    await expect(ia).toContainText("Agente ativo");
    await expect(ia.getByRole("link", { name: "Abrir o agente" })).toHaveAttribute("href", "/agente");
    await expect(ia).not.toContainText(/pausad/i);
    await page.goto("/design/perfil?aba=empresa&estado=atraso");
    await expect(ia).toContainText("Parado: conta em modo leitura");
    await page.goto("/design/perfil?aba=empresa&papel=atendente");
    await expect(ia).toContainText("Agente ativo");
    await expect(ia.getByRole("link")).toHaveCount(0);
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
    await expect(modal.getByRole("button", { name: "Pagar R$ 347,00 agora" })).toHaveAttribute("data-variant", "premium");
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
    await expect(modal.getByRole("heading", { name: "Confira o plano que melhor se encaixa na sua operação." })).toBeVisible();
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

test.describe("A escolha de planos cabe sem rolar no computador", () => {
  for (const [w, h] of [[1280, 720], [1366, 768], [1440, 900]] as const) {
    test(`${w}x${h}: Perfil e /regularizar sem rolagem no modal`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      const semRolar = async (modal: string) => {
        const area = page.locator(`${modal} [data-slot="area-rolavel"]`).first();
        await expect(page.locator(`${modal} [data-slot="cartao-plano"]`)).toHaveCount(3);
        const [sh, ch] = await area.evaluate((e) => [e.scrollHeight, e.clientHeight]);
        expect(sh).toBeLessThanOrEqual(ch + 1);
      };
      await page.goto("/design/perfil?aba=plano");
      await page.getByRole("button", { name: "Trocar de plano" }).click();
      await semRolar('[data-slot="escolher-plano"]');
      await page.goto("/design/regularizar?estado=encerrado");
      await semRolar('[data-slot="modal-cobranca"]');
    });
  }
});
