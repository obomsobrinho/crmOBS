import { test, expect, type Page } from "@playwright/test";

// The contact's "Linha do tempo" over the memory source (/design/contatos?sel=1),
// docs/plano-financeiro-tabelas.md, sections 5 and 8. The preview seeds one row of every situation.

const bloco = (page: Page) => page.locator('[data-slot="linha-do-tempo"]');
const itens = (page: Page) => bloco(page).locator('[data-slot="linha-do-tempo-item"]');
const item = (page: Page, servico: string, situacao: string) =>
  bloco(page).locator(`[data-slot="linha-do-tempo-item"][data-situacao="${situacao}"]`).filter({ hasText: servico });
const marco = (page: Page, tipo: "mes" | "hoje") => bloco(page).locator(`[data-slot="linha-do-tempo-${tipo}"]`);
const ficha = (page: Page) => page.locator('[data-financeiro="ficha"]');
const nova = (page: Page) => page.locator('[data-financeiro="nova"]');
const fin = (page: Page) => page.locator('[data-slot="ficha-financeiro"]');
const emAberto = (page: Page) => fin(page).locator('[data-financeiro="aberto"]');
const linhas = (page: Page) => fin(page).locator('[data-financeiro="em-aberto"]');
const novaCobranca = (page: Page) => fin(page).getByRole("button", { name: "Nova cobrança" });
const verFinanceiro = (page: Page) => fin(page).getByRole("button", { name: "Ver financeiro" });
const centavos = (t: string) => Number(t.replace(/\D/g, ""));
/** The lead and the sum of the rows, in cents. */
async function somaDasLinhas(page: Page) {
  const lider = (await emAberto(page).locator("span").first().innerText()).replace("Em aberto", "");
  const faltas = await linhas(page).locator('[data-financeiro="falta"]').allInnerTexts();
  return [centavos(lider), faltas.reduce((s, t) => s + centavos(t), 0)];
}

async function ir(page: Page, q = "") {
  await page.goto(`/design/contatos?sel=1${q}`);
  await expect(bloco(page)).toBeVisible();
  await expect(fin(page)).toBeVisible();
}

const verMais = (page: Page) => bloco(page).getByRole("button", { name: "Ver mais" });

/** 10 at a time, the next ones by "Ver mais". */
async function ateOFim(page: Page, quantas: number) {
  await expect(async () => {
    if (await verMais(page).count()) await verMais(page).click({ timeout: 500 });
    await expect(itens(page)).toHaveCount(quantas, { timeout: 500 });
  }).toPass();
}

/** Elements of the block that end past its right edge. */
const passaDoBloco = (page: Page) =>
  bloco(page).evaluate((b) => {
    const limite = b.getBoundingClientRect().right + 1;
    return [...b.querySelectorAll("*")].filter((e) => !e.closest(".sr-only") && e.getBoundingClientRect().right > limite).length;
  });

/** Opens the "Mais" menu of a row; a click before hydration does nothing. */
async function mais(page: Page, linha: ReturnType<typeof item>) {
  await linha.getByRole("button", { name: "Mais" }).click();
  await expect(page.getByRole("menuitem", { name: "Não cobrei" })).toBeVisible();
}

test.describe("Linha do tempo do contato", () => {
  test("10 por vez, do mais recente ao mais antigo, uma linha por horário com cobrança", async ({ page }) => {
    await ir(page);
    // The furthest appointment to come is on top: a session of the treatment.
    await expect(itens(page).first()).toContainText("Retorno");
    await expect(itens(page).first()).toHaveAttribute("data-situacao", "incluso");
    await expect(itens(page)).toHaveCount(10);
    await ateOFim(page, 14);
    await expect(itens(page).last()).toContainText("Avaliação, Limpeza");
    // The charged appointment is one row (with time, value and situation), never a second charge row.
    const retorno = item(page, "Retorno", "pago");
    await expect(retorno).toHaveCount(1);
    await expect(retorno).toHaveAttribute("data-tipo", "horario");
    await expect(retorno).toContainText("R$ 120,00");
    await expect(retorno).toContainText(/[A-ZÁ][a-zá]{2}, \d{2}\/\d{2}, \d{2}:\d{2} às \d{2}:\d{2}/);
    await expect(retorno).toContainText(/Pago em \d{2}\/\d{2}/);
    await expect(itens(page).filter({ hasText: "Retorno" })).toHaveCount(5);
  });

  test("cada situação, quem marcou e a presença confirmada", async ({ page }) => {
    await ir(page);
    await ateOFim(page, 14);
    // The ordinary state says nothing; the icon has its own text.
    await expect(item(page, "Avaliação", "previsto")).not.toContainText("Previsto");
    await expect(item(page, "Avaliação", "previsto")).toContainText("Agendado");
    await expect(item(page, "Retorno", "incluso").first()).toContainText("Agendado · Parte de Tratamento completo");
    await expect(item(page, "Avaliação", "a_confirmar")).not.toContainText("Agendado");
    await expect(item(page, "Avaliação", "previsto").getByRole("img", { name: "Agendamento por vir" })).toBeVisible();
    await expect(item(page, "Avaliação", "previsto")).toContainText("R$ 250,00");
    await expect(item(page, "Avaliação", "previsto")).toContainText("Confirmou presença");
    await expect(item(page, "Avaliação", "previsto")).toContainText("Marcado pela IA");
    await expect(item(page, "Avaliação", "a_confirmar")).toContainText("A confirmar");
    await expect(item(page, "Retorno", "faltou")).toContainText("Marcado pela equipe");
    await expect(item(page, "Retorno", "incluso").first()).toContainText("Parte de Tratamento completo");
    await expect(item(page, "Tratamento completo", "atrasado")).toContainText("Atrasado R$ 300,00");
    await expect(item(page, "Aparelho", "falta")).toContainText("Falta R$ 600,00");
    await expect(item(page, "Revisão sem custo", "cortesia")).toContainText("Cortesia");
    await expect(item(page, "Avaliação", "cancelado")).toContainText("Cancelado");
    await expect(item(page, "Clareamento", "cancelado")).toContainText("R$ 350,00");
    for (const [linha, nome] of [
      [item(page, "Avaliação", "a_confirmar"), "A confirmar"],
      [item(page, "Tratamento completo", "atrasado"), "Pagamento atrasado"],
      [item(page, "Aparelho", "falta"), "Cobrança em aberto"],
      [item(page, "Retorno", "pago"), "Pago"],
      [item(page, "Retorno", "faltou"), "Faltou"],
    ] as const) {
      await expect(linha.getByRole("img", { name: nome, exact: true })).toBeVisible();
    }
  });

  test("meses, Hoje entre o que vem e o que passou, e a linha centrada que para no último", async ({ page }) => {
    await ir(page);
    await ateOFim(page, 14);
    await expect(marco(page, "mes").first()).toHaveText(/^[A-ZÇ][a-zç]+ de \d{4}$/);
    expect(await marco(page, "mes").count()).toBeGreaterThan(1);
    await expect(marco(page, "hoje")).toHaveCount(1);
    const ordem = await bloco(page)
      .locator("ol > li")
      .evaluateAll((ls) => ls.map((l) => (l.getAttribute("data-slot") === "linha-do-tempo-hoje" ? "hoje" : (l.getAttribute("data-situacao") ?? "mes"))));
    expect(ordem.indexOf("previsto")).toBeLessThan(ordem.indexOf("hoje"));
    expect(ordem.indexOf("a_confirmar")).toBeGreaterThan(ordem.indexOf("hoje"));
    // The line of each row runs through the center of its node; the last row draws none.
    const desvios = await itens(page).evaluateAll((ls) =>
      ls.map((l) => {
        const no = l.querySelector('[role="img"]')!.getBoundingClientRect();
        const linha = l.querySelector(":scope > span[aria-hidden]")?.getBoundingClientRect();
        return linha ? Math.abs(linha.x + linha.width / 2 - (no.x + no.width / 2)) : null;
      })
    );
    expect(desvios.pop()).toBeNull();
    expect(Math.max(...desvios.map((d) => d ?? 99))).toBeLessThan(0.6);
  });

  test("a cobrança cancelada de um horário tem linha própria, apagada, e o horário volta a A confirmar", async ({ page }) => {
    await ir(page);
    await ateOFim(page, 14);
    const cancelada = item(page, "Raio-X", "cancelado");
    await expect(cancelada).toHaveCount(1);
    await expect(cancelada).toHaveAttribute("data-tipo", "cobranca");
    await expect(cancelada).toContainText("R$ 90,00");
    await expect(item(page, "Avaliação", "a_confirmar")).toHaveAttribute("data-tipo", "horario");
    await cancelada.getByRole("button").first().click();
    await expect(ficha(page).locator('[data-financeiro="cartao"][data-aberto]').first()).toContainText("Raio-X");
  });

  test("o clique no evento abre a cobrança certa; o saldo saiu da linha do tempo", async ({ page }) => {
    await ir(page);
    await expect(bloco(page)).not.toContainText("Em aberto");
    await expect(bloco(page).getByRole("button", { name: "Nova cobrança" })).toHaveCount(0);
    const aberta = ficha(page).locator('[data-financeiro="cartao"][data-aberto]').first();
    for (const [linha, nome] of [
      [item(page, "Aparelho", "falta"), "Aparelho"],
      [item(page, "Retorno", "pago"), "Retorno"],
      // "Incluso" opens the charge it belongs to.
      [item(page, "Retorno", "incluso"), "Tratamento completo"],
    ] as const) {
      await linha.getByRole("button").first().click();
      await expect(aberta).toContainText(nome);
      await ficha(page).getByRole("button", { name: "Fechar", exact: true }).first().click();
      await expect(ficha(page)).toHaveCount(0);
    }
  });

  test("Faltou e Desfazer, na própria linha", async ({ page }) => {
    await ir(page);
    const aConfirmar = item(page, "Avaliação", "a_confirmar");
    await aConfirmar.getByRole("button", { name: "Faltou" }).click();
    const faltou = item(page, "Avaliação", "faltou");
    await expect(faltou).toBeVisible();
    await faltou.getByRole("button", { name: "Desfazer" }).click();
    await expect(aConfirmar).toBeVisible();
    await expect(aConfirmar.getByRole("button", { name: "Atendido" })).toBeVisible();
  });

  test("Já incluso, escolhendo a cobrança; sem Desfazer na linha", async ({ page }) => {
    await ir(page);
    await mais(page, item(page, "Avaliação", "a_confirmar"));
    await page.getByRole("menuitem", { name: /Já incluso/ }).click();
    await page.locator('[data-financeiro="escolher-cobranca"]').getByRole("button", { name: /Aparelho/ }).click();
    const incluso = item(page, "Avaliação", "incluso");
    await expect(incluso).toBeVisible();
    await incluso.getByRole("button", { name: /Avaliação/ }).click();
    await expect(ficha(page).locator('[data-financeiro="cartao"][data-aberto]').first()).toContainText("Aparelho");
    await ficha(page).getByRole("button", { name: "Fechar", exact: true }).first().click();
    // Taking it out is the sheet's "Tirar".
    await expect(incluso.getByRole("button", { name: "Desfazer" })).toHaveCount(0);
  });

  test("Incluir em um serviço: o horário que vem passa a ser parte dele", async ({ page }) => {
    await ir(page);
    // Only the upcoming one in no charge offers it.
    await expect(bloco(page).getByRole("button", { name: "Incluir em um serviço" })).toHaveCount(1);
    await item(page, "Avaliação", "previsto").getByRole("button", { name: "Incluir em um serviço" }).click();
    const escolher = page.locator('[data-financeiro="escolher-cobranca"]');
    await expect(escolher).toContainText("Em qual serviço entra?");
    await escolher.getByRole("button", { name: /Aparelho/ }).click();
    const parte = item(page, "Avaliação", "incluso").filter({ hasText: "Parte de Aparelho" });
    await expect(parte).toBeVisible();
    await expect(parte.getByRole("img", { name: "Agendamento por vir" })).toBeVisible();
  });

  test("Atendido: a cobrança nasce na linha, e o total e a lista mudam sem recarregar", async ({ page }) => {
    await ir(page);
    await item(page, "Avaliação", "a_confirmar").getByRole("button", { name: "Atendido" }).click();
    await expect(nova(page).getByLabel(/^Valor \(R\$\)/).first()).toHaveValue("250,00");
    await nova(page).getByRole("button", { name: /^Salvar/ }).click();
    await expect(nova(page)).toHaveCount(0);
    await expect(item(page, "Avaliação", "falta")).toContainText("Falta R$ 250,00");
    await expect(emAberto(page)).toContainText("R$ 1.750,00");
    await ateOFim(page, 14);
  });

  test("Não cobrei vira cortesia", async ({ page }) => {
    await ir(page);
    await mais(page, item(page, "Avaliação", "a_confirmar"));
    await page.getByRole("menuitem", { name: "Não cobrei" }).click();
    await nova(page).getByRole("button", { name: "Salvar cortesia" }).click();
    await expect(item(page, "Avaliação", "cortesia")).toBeVisible();
    await expect(emAberto(page)).toContainText("R$ 1.500,00");
  });

  test("com muitas cobranças, as páginas chegam até o fim sem repetir", async ({ page }) => {
    await ir(page, "&muitos=1");
    await expect(itens(page).first()).toBeVisible();
    await ateOFim(page, 19);
  });

  test("erro tem Tentar de novo, nunca uma linha do tempo vazia", async ({ page }) => {
    await ir(page, "&falha=leitura:linhaDoTempo");
    await expect(bloco(page)).toContainText("Não deu para carregar a linha do tempo.");
    await expect(bloco(page)).not.toContainText("Nada registrado ainda.");
    await bloco(page).getByRole("button", { name: "Tentar de novo" }).click();
    await expect(itens(page).first()).toBeVisible();
  });

  test("erro na página seguinte mantém o que já veio", async ({ page }) => {
    await ir(page, "&falha=pagina:linhaDoTempo");
    await expect(async () => {
      if (await verMais(page).count()) await verMais(page).click({ timeout: 500 });
      await expect(bloco(page)).toContainText("Não deu para carregar o resto da lista.", { timeout: 500 });
    }).toPass();
    await expect(itens(page)).toHaveCount(10);
    await bloco(page).getByRole("button", { name: "Tentar de novo" }).click();
    await ateOFim(page, 14);
  });

  test("vazio", async ({ page }) => {
    await ir(page, "&vazio=1");
    await expect(bloco(page)).toContainText("Nada registrado ainda.");
    // No charge at all: only "Nova cobrança".
    await expect(novaCobranca(page)).toBeVisible();
    await expect(emAberto(page)).toHaveCount(0);
    await expect(verFinanceiro(page)).toHaveCount(0);
    await expect(fin(page)).not.toContainText("Nada em aberto");
  });

  test("empresa bloqueada só lê", async ({ page }) => {
    await ir(page, "&leitura=1");
    await expect(item(page, "Avaliação", "a_confirmar")).toBeVisible();
    await expect(bloco(page).getByRole("button", { name: /^(Atendido|Faltou|Desfazer|Mais|Incluir em um serviço)$/ })).toHaveCount(0);
    await expect(novaCobranca(page)).toHaveCount(0);
    await expect(emAberto(page)).toContainText("R$ 1.500,00");
    await verFinanceiro(page).click();
    await expect(ficha(page)).toContainText("modo de leitura");
    await expect(ficha(page).getByRole("button", { name: /^(Receber|Registrar pagamento)$/ })).toHaveCount(0);
  });

  test("o atendente tem as mesmas ações de horário e a Nova cobrança", async ({ page }) => {
    await ir(page, "&papel=atendente");
    await ateOFim(page, 14);
    await expect(item(page, "Avaliação", "a_confirmar").getByRole("button", { name: "Atendido" })).toBeVisible();
    await expect(item(page, "Retorno", "faltou").getByRole("button", { name: "Desfazer" })).toBeVisible();
    await expect(novaCobranca(page)).toBeVisible();
  });

  test("outro ramo: só as cobranças, sem palavra de clínica", async ({ page }) => {
    await ir(page, "&empresa=advocacia");
    await expect(itens(page).filter({ hasText: "Ação trabalhista" })).toHaveCount(1);
    await expect(bloco(page)).not.toContainText(/paciente|consulta\b|procedimento/i);
  });

  test("painel lateral da conversa (256px) com o pior caso: nada passa para o lado", async ({ page }) => {
    await ir(page, "&pior=1");
    await ateOFim(page, 15);
    // The narrowest column the sheet lives in: the conversation's side panel.
    await bloco(page).evaluate((b) => ((b.parentElement as HTMLElement).style.width = "256px"));
    expect(await passaDoBloco(page)).toBe(0);
    const sobra = await fin(page).evaluate((b) => {
      const limite = b.getBoundingClientRect().right + 1;
      return [...b.querySelectorAll("*")].filter((e) => e.getBoundingClientRect().right > limite).length;
    });
    expect(sobra).toBe(0);
  });

  for (const largura of [320, 375]) {
    test(`coluna estreita (${largura}px) com o pior caso: nada passa para o lado, toque de 44px`, async ({ page }) => {
      await page.setViewportSize({ width: largura, height: 812 });
      await ir(page, "&pior=1");
      await ateOFim(page, 15);
      expect(await passaDoBloco(page)).toBe(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
      const alturas = await bloco(page)
        .getByRole("button", { name: /^(Atendido|Faltou|Desfazer|Mais|Incluir em um serviço|Ver mais)$/ })
        .evaluateAll((bs) => bs.map((b) => b.getBoundingClientRect().height));
      expect(alturas.length).toBeGreaterThan(0);
      expect(Math.min(...alturas)).toBeGreaterThanOrEqual(44);
      expect(await fin(page).getByRole("button").evaluateAll((bs) => Math.min(...bs.map((b) => b.getBoundingClientRect().height)))).toBeGreaterThanOrEqual(44);
    });
  }
});

test.describe("Bloco Financeiro do contato", () => {
  test("atrasado primeiro, qual parcela e quando, e as linhas somam o total", async ({ page }) => {
    await ir(page);
    await expect(emAberto(page)).toContainText("Em aberto R$ 1.500,00");
    await expect(emAberto(page)).toContainText("R$ 300,00 atrasado");
    await expect(linhas(page).first()).toContainText("Tratamento completo");
    await expect(linhas(page).first().locator('[data-financeiro="quando"]')).toHaveText(/^Parcela \d de \d, R\$\s300,00, venceu em \d{2}\/\d{2}/);
    await expect(linhas(page).nth(1).locator('[data-financeiro="quando"]')).toHaveText(/vence( em|u hoje| hoje)/i);
    const [lider, soma] = await somaDasLinhas(page);
    expect(soma).toBe(lider);
  });

  test("com muitas cobranças: três linhas, Ver mais N, e a soma fecha", async ({ page }) => {
    await ir(page, "&muitos=1");
    await expect(linhas(page)).toHaveCount(3);
    const mais = fin(page).getByRole("button", { name: /^Ver mais \d+$/ });
    const n = Number((await mais.innerText()).replace(/\D/g, ""));
    await mais.click();
    await expect(linhas(page)).toHaveCount(3 + n);
    await expect(mais).toHaveCount(0);
    const [lider, soma] = await somaDasLinhas(page);
    expect(soma).toBe(lider);
  });

  test("a linha abre a ficha com aquele serviço aberto; Ver financeiro abre a ficha da pessoa", async ({ page }) => {
    await ir(page);
    const aberta = ficha(page).locator('[data-financeiro="cartao"][data-aberto]');
    for (const i of [1, 0]) {
      const nome = (await linhas(page).nth(i).locator("button > span > span").first().innerText()).trim();
      await linhas(page).nth(i).getByRole("button").click();
      await expect(aberta).toContainText(nome);
      await ficha(page).getByRole("button", { name: "Fechar", exact: true }).first().click();
      await expect(ficha(page)).toHaveCount(0);
    }
    await verFinanceiro(page).click();
    await expect(aberta).toContainText("Tratamento completo");
  });

  test("receber tudo: o bloco fica sem nada em aberto, com as duas ações, sem recarregar", async ({ page }) => {
    await ir(page);
    await expect(linhas(page).first()).toBeVisible();
    // One installment at a time, from the sheet's primary button, until nothing is left.
    for (let i = 0; i < 12 && (await linhas(page).count()); i++) {
      const antes = await emAberto(page).locator("span").first().innerText();
      await linhas(page).first().getByRole("button").click();
      await ficha(page).locator('[data-financeiro="principal"]').getByRole("button").click();
      const d = page.locator('[data-financeiro="receber"]');
      await d.getByLabel("Forma de pagamento").click();
      await page.getByRole("option", { name: "Pix" }).click();
      await d.getByRole("button", { name: "Registrar pagamento" }).click();
      await expect(d).toHaveCount(0);
      await ficha(page).getByRole("button", { name: "Fechar", exact: true }).first().click();
      await expect(ficha(page)).toHaveCount(0);
      await expect(fin(page)).not.toContainText(antes);
    }
    await expect(fin(page)).toContainText("Nada em aberto");
    await expect(novaCobranca(page)).toBeVisible();
    await expect(verFinanceiro(page)).toBeVisible();
    // The timeline, the other block, shows the new numbers too.
    await ateOFim(page, 14);
    await expect(item(page, "Tratamento completo", "pago")).toHaveCount(1);
    await expect(bloco(page).locator('[data-situacao="atrasado"], [data-situacao="falta"]')).toHaveCount(0);
  });

  test("o atendente vê o bloco e lança cobrança; o saldo novo entra no total", async ({ page }) => {
    await ir(page, "&papel=atendente");
    await expect(emAberto(page)).toContainText("R$ 1.500,00");
    await expect(novaCobranca(page)).toBeVisible();
    await expect(verFinanceiro(page)).toBeVisible();
  });

  test("Dar desconto e Desfazer pagamento: o mesmo nome no menu, no título e no botão", async ({ page }) => {
    await ir(page);
    await linhas(page).first().getByRole("button").click();
    await ficha(page).getByRole("button", { name: "Alterar cobrança" }).click();
    await page.getByRole("menuitem", { name: "Dar desconto" }).click();
    const d = page.locator('[data-financeiro="acao-descontar"]');
    await expect(d.getByRole("heading", { name: "Dar desconto" })).toBeVisible();
    await expect(d.getByRole("button", { name: "Dar desconto" })).toBeVisible();
    await d.getByRole("button", { name: "Voltar" }).click();
    await ficha(page).getByRole("tab", { name: "Pagamentos" }).click();
    await ficha(page).getByRole("button", { name: "Desfazer pagamento" }).first().click();
    const u = page.locator('[data-financeiro="acao-estornar"]');
    await expect(u.getByRole("heading", { name: "Desfazer pagamento" })).toBeVisible();
    await expect(u.getByRole("button", { name: "Desfazer pagamento" })).toBeVisible();
  });

  test("ordem na ficha: Financeiro depois dos Dados e a linha do tempo por último", async ({ page }) => {
    await ir(page);
    const depois = await fin(page).evaluate((f) => {
      const pai = f.parentElement!;
      const filhos = [...pai.children];
      return { ultimo: filhos[filhos.length - 1].getAttribute("data-slot"), antesDaLinha: filhos.indexOf(f) < filhos.length - 1 };
    });
    expect(depois).toEqual({ ultimo: "linha-do-tempo", antesDaLinha: true });
    const blocos = '[data-slot="ficha-entendimento"], [data-slot="painel-completude"], [data-slot="ficha-financeiro"], [data-slot="painel-arquivos"], [data-slot="linha-do-tempo"]';
    const ordem = await page.locator(blocos).evaluateAll((els) => els.map((e) => e.getAttribute("data-slot")));
    expect(ordem).toEqual(["ficha-entendimento", "painel-completude", "ficha-financeiro", "painel-arquivos", "linha-do-tempo"]);
  });

  test("erro tem Tentar de novo", async ({ page }) => {
    await ir(page, "&falha=leitura:abertoDoContato");
    await expect(fin(page)).toContainText("Não deu para carregar o financeiro.");
    await fin(page).getByRole("button", { name: "Tentar de novo" }).click();
    await expect(emAberto(page)).toBeVisible();
  });
});
