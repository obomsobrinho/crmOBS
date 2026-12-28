import { test, expect, type Locator, type Page } from "@playwright/test";

// The Financeiro screens over the memory source (/design/financeiro), docs/plano-financeiro.md
// sections 3 and 8. The instant is fixed: 28/12/2026, 12h in São Paulo.

const AGORA = "agora=2026-12-28T15:00:00Z";
const ir = async (page: Page, q = "") => {
  await page.goto(`/design/financeiro?${AGORA}${q}`);
  await expect(page.locator('[data-financeiro="tela"]')).toBeVisible();
};

/** Counts the clicks of a path. The menu click to open the screen is the first one. */
function contador() {
  let n = 1;
  return {
    async click(alvo: Locator) {
      n++;
      await alvo.click();
    },
    get total() {
      return n;
    },
  };
}

const linha = (page: Page, nome: string) => page.locator('[data-financeiro="linha"]').filter({ hasText: nome }).first();
const dialogoNova = (page: Page) => page.locator('[data-financeiro="nova"]');
const dialogoReceber = (page: Page) => page.locator('[data-financeiro="receber"]');
const valorRecebido = (page: Page) => dialogoReceber(page).getByLabel("Valor recebido (R$)");

async function novaCobranca(page: Page, contato: string, valor: string) {
  await page.getByRole("button", { name: "Nova cobrança" }).click();
  const d = dialogoNova(page);
  await d.getByLabel("Buscar contato").fill(contato);
  await d.getByRole("button", { name: new RegExp(contato) }).click();
  await d.getByLabel("O que foi feito ou combinado").fill("Serviço combinado");
  await d.getByLabel(/^Valor( total)? \(R\$\)/).fill(valor);
  return d;
}

test.describe("Financeiro: os caminhos contados", () => {
  test("lançar e receber um horário pendente: 6 cliques", async ({ page }) => {
    await ir(page);
    const c = contador();
    await c.click(page.getByRole("tab", { name: /Falta lançar/ }));
    const pendente = page.locator('[data-financeiro="horario"]').filter({ hasText: "Beatriz Lima" });
    await c.click(pendente.getByRole("button", { name: "Lançar valor" }));
    // Description and price come from the service.
    await expect(dialogoNova(page).getByLabel("O que foi feito ou combinado")).toHaveValue("Retorno");
    await expect(dialogoNova(page).getByLabel("Valor (R$)")).toHaveValue("120,00");
    await c.click(dialogoNova(page).getByRole("button", { name: "Salvar e receber" }));
    await expect(valorRecebido(page)).toHaveValue("120,00");
    await c.click(dialogoReceber(page).getByRole("button", { name: "Pix" }));
    await c.click(dialogoReceber(page).getByRole("button", { name: "Confirmar" }));
    expect(c.total).toBe(6);
    await expect(dialogoReceber(page)).toHaveCount(0);
    await expect(pendente).toHaveCount(0);
  });

  test("R$ 1.200 com 300 de entrada e 3 parcelas: 7 cliques, recebe a entrada", async ({ page }) => {
    await ir(page);
    const c = contador();
    await c.click(page.getByRole("tab", { name: /Falta lançar/ }));
    await c.click(page.locator('[data-financeiro="horario"]').filter({ hasText: "Beatriz Lima" }).getByRole("button", { name: "Lançar valor" }));
    const d = dialogoNova(page);
    await c.click(d.getByRole("button", { name: "Parcelado" }));
    await d.getByLabel("Valor total (R$)").fill("1.200");
    await d.getByLabel("Entrada (R$)").fill("300");
    await d.getByLabel("Quantas parcelas").fill("3");
    await expect(d.locator('[data-financeiro="previa"] li')).toHaveCount(4);
    for (const i of [0, 1, 2, 3]) {
      await expect(d.locator('[data-financeiro="previa"] li').nth(i).getByRole("textbox")).toHaveValue("300,00");
    }
    await c.click(d.getByRole("button", { name: "Salvar e receber" }));
    await expect(valorRecebido(page)).toHaveValue("300,00");
    await c.click(dialogoReceber(page).getByRole("button", { name: "Pix" }));
    await c.click(dialogoReceber(page).getByRole("button", { name: "Confirmar" }));
    expect(c.total).toBe(7);
  });

  test("receber a parcela da lista: 4 cliques", async ({ page }) => {
    await ir(page);
    const c = contador();
    await c.click(linha(page, "Beatriz Lima").getByRole("button", { name: "Receber" }));
    await expect(valorRecebido(page)).toHaveValue("250,00");
    await c.click(dialogoReceber(page).getByRole("button", { name: "Pix" }));
    await c.click(dialogoReceber(page).getByRole("button", { name: "Confirmar" }));
    expect(c.total).toBe(4);
    await expect(linha(page, "Beatriz Lima")).toHaveCount(0);
  });

  test("Faltou é um clique, com Desfazer na linha", async ({ page }) => {
    await ir(page, "&aba=falta");
    const pendente = page.locator('[data-financeiro="horario"]').filter({ hasText: "Rafael Nogueira" });
    await pendente.getByRole("button", { name: "Faltou" }).click();
    await expect(pendente).toContainText("Faltou");
    await pendente.getByRole("button", { name: "Desfazer" }).click();
    await expect(pendente.getByRole("button", { name: "Lançar valor" })).toBeVisible();
  });

  test("advocacia: mensal e êxito, depois definir o êxito", async ({ page }) => {
    await ir(page, "&empresa=advocacia");
    const d = await novaCobranca(page, "Helena", "");
    await d.getByRole("button", { name: "Percentual no êxito" }).click();
    await d.getByLabel("Percentual no êxito (%)").fill("30");
    await d.getByRole("button", { name: "Salvar", exact: true }).click();
    await expect(dialogoNova(page)).toHaveCount(0);

    await linha(page, "João Batista").getByRole("button").first().click();
    const ficha = page.locator('[data-financeiro="ficha"]');
    await expect(ficha).toContainText("Êxito: 30%, a definir");
    await ficha.getByRole("button", { name: "Definir êxito" }).click();
    const exito = page.locator('[data-financeiro="acao-exito"]');
    await exito.getByLabel("Valor obtido (R$)").fill("10.000");
    await expect(exito.locator('[data-financeiro="exito-calculado"]')).toContainText("R$ 3.000,00");
    await exito.getByRole("button", { name: "Salvar" }).click();
    await expect(ficha.locator('[data-financeiro="parcela"]').filter({ hasText: "Êxito" })).toContainText("R$ 3.000,00");
  });
});

test.describe("Financeiro: regras na tela", () => {
  test("pagar 100 de 300 deixa a parcela com Falta R$ 200", async ({ page }) => {
    await ir(page);
    await linha(page, "Marina Souza").getByRole("button", { name: "Receber" }).click();
    await valorRecebido(page).fill("100");
    await dialogoReceber(page).getByRole("button", { name: "Dinheiro" }).click();
    await dialogoReceber(page).getByRole("button", { name: "Confirmar" }).click();
    await expect(linha(page, "Marina Souza")).toContainText("R$ 200,00");
    await expect(linha(page, "Marina Souza")).toContainText("Falta");
  });

  test("o que passa vai para a próxima, mostrado antes; acima do total é recusado", async ({ page }) => {
    await ir(page);
    await linha(page, "Marina Souza").getByRole("button", { name: "Receber" }).click();
    await valorRecebido(page).fill("400");
    const destino = dialogoReceber(page).locator('[data-financeiro="destino"] li');
    await expect(destino).toHaveCount(2);
    await expect(destino.nth(1)).toContainText("fica faltando R$ 200,00");
    await valorRecebido(page).fill("5.000");
    await expect(dialogoReceber(page).getByRole("alert")).toContainText("R$ 900,00");
    await dialogoReceber(page).getByRole("button", { name: "Pix" }).click();
    await expect(dialogoReceber(page).getByRole("button", { name: "Confirmar" })).toBeDisabled();
  });

  test("prévia editada que não fecha não salva e mostra a diferença", async ({ page }) => {
    await ir(page);
    const d = await novaCobranca(page, "Carlos", "900");
    await d.getByRole("button", { name: "Parcelado" }).click();
    await d.getByLabel("Quantas parcelas").fill("3");
    await d.locator('[data-financeiro="previa"] li').first().getByRole("textbox").fill("200");
    await expect(d.locator('[data-financeiro="soma"]')).toContainText("faltam R$ 100,00");
    await d.getByRole("button", { name: "Salvar", exact: true }).click();
    await expect(d).toBeVisible();
  });

  test("o dono desfaz um pagamento, com motivo", async ({ page }) => {
    await ir(page);
    await linha(page, "Marina Souza").getByRole("button").first().click();
    const ficha = page.locator('[data-financeiro="ficha"]');
    await ficha.getByRole("button", { name: "Desfazer pagamento" }).click();
    const d = page.locator('[data-financeiro="acao-estornar"]');
    const confirmar = d.getByRole("button", { name: "Desfazer pagamento" });
    await expect(confirmar).toBeDisabled();
    await d.getByLabel("Motivo").fill("Lançado errado");
    await confirmar.click();
    await expect(ficha.locator('[data-financeiro="pagamento"]')).toContainText("Desfeito. Motivo: Lançado errado");
    await expect(ficha.locator('[data-financeiro="saldo"]')).toContainText("R$ 1.200,00");
  });

  test("totais do dono e contas atrasadas no topo de A pagar", async ({ page }) => {
    await ir(page, "&aba=pagar");
    await expect(page.locator('[data-financeiro="total"]')).toHaveCount(5);
    const contas = page.locator('[data-financeiro="conta"]');
    await expect(contas.first()).toContainText("Aluguel");
    await expect(contas.first()).toContainText("Atrasada há 4 dias");
    await contas.first().getByRole("button", { name: "Paguei" }).click();
    await expect(contas.filter({ hasText: "Aluguel" })).toHaveCount(0);
  });

  test("desconto baixa o saldo e renegociar troca o que falta por parcelas novas", async ({ page }) => {
    await ir(page);
    await linha(page, "Marina Souza").getByRole("button").first().click();
    const ficha = page.locator('[data-financeiro="ficha"]');
    await ficha.getByRole("button", { name: "Desconto" }).first().click();
    const desconto = page.locator('[data-financeiro="acao-descontar"]');
    await desconto.getByLabel("Desconto (R$)").fill("301");
    await desconto.getByLabel("Motivo").fill("Combinado");
    await expect(desconto.getByRole("button", { name: "Dar desconto" })).toBeDisabled();
    await desconto.getByLabel("Desconto (R$)").fill("100");
    await desconto.getByRole("button", { name: "Dar desconto" }).click();
    await expect(ficha.locator('[data-financeiro="saldo"]')).toContainText("R$ 800,00");

    await ficha.getByRole("button", { name: "Renegociar" }).click();
    const d = page.locator('[data-financeiro="acao-renegociar"]');
    await d.getByLabel("Quantas parcelas").fill("3");
    await expect(d.getByLabel("Valor 1", { exact: true })).toHaveValue("266,68");
    await d.getByRole("button", { name: "Renegociar" }).click();
    await expect(d).toHaveCount(0);
    await expect(ficha.locator('[data-financeiro="saldo"]')).toContainText("R$ 800,00");
    await expect(ficha.locator('[data-estado="renegociada"]')).toHaveCount(3);
    await expect(ficha.locator('[data-estado="paga"]')).toHaveCount(1);
  });

  test("cobrança sem pagamento é cancelada com motivo e sai da lista", async ({ page }) => {
    await ir(page);
    await linha(page, "Beatriz Lima").getByRole("button").first().click();
    const ficha = page.locator('[data-financeiro="ficha"]');
    await ficha.getByRole("button", { name: "Cancelar cobrança" }).click();
    const d = page.locator('[data-financeiro="acao-cancelar"]');
    await d.getByLabel("Motivo").fill("Lançada em dobro");
    await d.getByRole("button", { name: "Cancelar cobrança" }).click();
    await expect(ficha).toContainText("Cobrança cancelada. Motivo: Lançada em dobro");
    await ficha.getByRole("button", { name: "Fechar", exact: true }).first().click();
    await expect(page.locator('[data-financeiro="linha"]').filter({ hasText: "Beatriz Lima" })).toHaveCount(0);
  });

  test("encerrar a mensalidade cancela só o que vence depois", async ({ page }) => {
    await ir(page);
    await linha(page, "Carlos Mendes").getByRole("button").first().click();
    const ficha = page.locator('[data-financeiro="ficha"]');
    await expect(ficha.getByRole("button", { name: "Renegociar" })).toHaveCount(0);
    await ficha.getByRole("button", { name: "Encerrar mensalidade" }).click();
    const d = page.locator('[data-financeiro="acao-encerrar"]');
    await d.getByRole("button", { name: "Encerrar mensalidade" }).click();
    await expect(ficha).toContainText("encerrada em 28/12/2026");
    await expect(ficha.locator('[data-financeiro="saldo"]')).toContainText("R$ 0,00");
  });

  test("conta a pagar: criar, editar, pagar, desfazer e cancelar", async ({ page }) => {
    await ir(page, "&aba=pagar");
    const conta = page.locator('[data-financeiro="conta"]').filter({ hasText: "Internet nova" });
    const d = page.locator('[data-financeiro="conta-dialogo"]');
    await page.getByRole("button", { name: "Nova conta" }).click();
    await d.getByLabel("Conta", { exact: true }).fill("Internet nova");
    await d.getByLabel("Valor (R$)").fill("120");
    await d.getByRole("button", { name: "Salvar" }).click();
    await expect(conta).toContainText("R$ 120,00");
    await conta.getByRole("button", { name: "Editar" }).click();
    await d.getByLabel("Valor (R$)").fill("130");
    await d.getByRole("button", { name: "Salvar" }).click();
    await expect(conta).toContainText("R$ 130,00");
    const sobra = page.locator('[data-financeiro="total"]').filter({ hasText: "Sobra" });
    await conta.getByRole("button", { name: "Paguei" }).click();
    await expect(sobra).toContainText("R$ 65,00");
    await page.getByRole("button", { name: "Pagas", exact: true }).click();
    await conta.getByRole("button", { name: "Desfazer pagamento" }).click();
    await expect(sobra).toContainText("R$ 195,00");
    await page.getByRole("button", { name: "A pagar", exact: true }).click();
    await conta.getByRole("button", { name: "Editar" }).click();
    await d.getByRole("button", { name: "Cancelar conta" }).click();
    await expect(conta).toHaveCount(0);
  });

  test("comprovante: arquivo de outro tipo é recusado, PDF entra", async ({ page }) => {
    await ir(page);
    await linha(page, "Marina Souza").getByRole("button").first().click();
    const ficha = page.locator('[data-financeiro="ficha"]');
    const arquivo = ficha.locator('input[type="file"]');
    await arquivo.setInputFiles({ name: "a.txt", mimeType: "text/plain", buffer: Buffer.from("x") });
    await expect(ficha).toContainText("Use uma imagem (JPG, PNG, WebP) ou um PDF de até 10 MB.");
    await arquivo.setInputFiles({ name: "a.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4") });
    await expect(ficha.getByRole("button", { name: "Abrir comprovante" })).toBeVisible();
  });

  test("páginas de 10 com rolagem infinita", async ({ page }) => {
    await ir(page, "&muitos=1&filtro=a_vencer");
    const linhas = page.locator('[data-financeiro="linha"]');
    await expect(linhas).toHaveCount(10);
    await linhas.last().scrollIntoViewIfNeeded();
    await expect.poll(() => linhas.count()).toBeGreaterThan(10);
  });
});

test.describe("Financeiro: papel, vazio, bloqueio e celular", () => {
  test("atendente não vê totais, A pagar nem ações do dono", async ({ page }) => {
    await ir(page, "&papel=atendente&aba=pagar");
    await expect(page.locator('[data-financeiro="totais"]')).toHaveCount(0);
    await expect(page.getByRole("tab", { name: "A pagar" })).toHaveCount(0);
    await linha(page, "Marina Souza").getByRole("button").first().click();
    const ficha = page.locator('[data-financeiro="ficha"]');
    await expect(ficha.locator('[data-financeiro="parcela"]')).toHaveCount(4);
    for (const nome of ["Desfazer pagamento", "Desconto", "Renegociar", "Cancelar cobrança"]) {
      await expect(ficha.getByRole("button", { name: nome })).toHaveCount(0);
    }
    await expect(ficha.locator('[data-financeiro="historia"]')).toHaveCount(0);
    await expect(ficha.getByRole("button", { name: "Anexar comprovante" })).toBeVisible();
  });

  test("conta bloqueada lê e não age", async ({ page }) => {
    await ir(page, "&leitura=1");
    await expect(page.getByRole("button", { name: "Nova cobrança" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Receber" })).toHaveCount(0);
    await linha(page, "Marina Souza").getByRole("button").first().click();
    await expect(page.locator('[data-financeiro="ficha"]').getByRole("button", { name: /Receber|Anexar|Desfazer/ })).toHaveCount(0);
  });

  test("estados vazios de cada aba", async ({ page }) => {
    await ir(page, "&vazio=1");
    await expect(page.getByText("Nada a receber por enquanto.")).toBeVisible();
    await page.getByRole("tab", { name: /Falta lançar/ }).click();
    await expect(page.getByText("Nenhum horário esperando lançamento.")).toBeVisible();
    await page.getByRole("tab", { name: "A pagar" }).click();
    await expect(page.getByText("Nenhuma conta em aberto.")).toBeVisible();
    await ir(page, "&vazio=1&semagenda=1");
    await expect(page.getByRole("tab", { name: /Falta lançar/ })).toHaveCount(0);
  });

  for (const tema of ["light", "dark"]) {
    test(`375px sem rolagem horizontal (${tema})`, async ({ page, context, baseURL }) => {
      await context.addCookies([{ name: "theme", value: tema, url: baseURL! }]);
      await page.setViewportSize({ width: 375, height: 812 });
      const semSobra = async (onde: string) => {
        // Sheets and dialogs slide in: measure after they stop.
        await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"));
        const fora = await page.evaluate(() =>
          [...document.querySelectorAll('[data-financeiro]')].filter((e) => {
            const r = e.getBoundingClientRect();
            return r.width > 0 && (r.right > window.innerWidth + 1 || e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== "hidden");
          }).length
        );
        expect(fora, onde).toBe(0);
      };
      await ir(page);
      await semSobra("a receber");
      await ir(page, "&aba=falta");
      await semSobra("falta lançar");
      await ir(page, "&aba=pagar");
      await semSobra("a pagar");
      await ir(page);
      await linha(page, "Marina Souza").getByRole("button").first().click();
      await expect(page.locator('[data-financeiro="saldo"]')).toBeVisible();
      await semSobra("ficha");
      await page.keyboard.press("Escape");
      const d = await novaCobranca(page, "Carlos", "1.200");
      await d.getByRole("button", { name: "Parcelado" }).click();
      await d.getByLabel("Quantas parcelas").fill("3");
      await semSobra("nova cobrança");
      await d.getByRole("button", { name: "Salvar e receber" }).click();
      await expect(valorRecebido(page)).toBeVisible();
      await semSobra("receber");
    });
  }

  test("textos neutros de ramo e sem travessão", async ({ page }) => {
    for (const q of ["", "&aba=falta", "&aba=pagar", "&empresa=advocacia", "&papel=atendente"]) {
      await ir(page, q);
      const texto = await page.locator('[data-financeiro="tela"]').innerText();
      expect(texto, q).not.toMatch(/paciente|consulta|honor[aá]rio|processo|[\u2013\u2014]/i);
    }
  });
});

test.describe("Financeiro nas outras telas", () => {
  test("ficha do contato: bloco com o saldo e Nova cobrança", async ({ page }) => {
    await page.goto("/design/contatos?sel=1");
    const bloco = page.locator('[data-slot="painel-financeiro"]');
    await expect(bloco).toContainText("Em aberto: R$ 900,00");
    await bloco.getByRole("button", { name: "Nova cobrança" }).click();
    await expect(dialogoNova(page).locator('[data-financeiro="contato"]')).toBeVisible();
  });

  test("agenda: um horário que passou pode ser lançado, faltar ou ficar sem cobrança", async ({ page }) => {
    await page.goto("/design/agenda?agora=2026-12-30T21:00:00Z");
    // A click before hydration does nothing: repeat until the detail opens.
    await expect(async () => {
      await page.getByText("Ana Paula").first().click();
      await expect(page.locator('[data-agenda="detalhe"]')).toBeVisible({ timeout: 1000 });
    }).toPass();
    const acoes = page.locator('[data-financeiro="horario-acoes"]');
    await acoes.getByRole("button", { name: "Sem cobrança" }).click();
    await expect(acoes).toContainText("Sem cobrança");
    await acoes.getByRole("button", { name: "Desfazer" }).click();
    await acoes.getByRole("button", { name: "Lançar valor" }).click();
    await expect(dialogoNova(page).getByLabel("Valor (R$)")).toHaveValue("250,00");
    await dialogoNova(page).getByRole("button", { name: "Salvar", exact: true }).click();
    await expect(acoes).toContainText("Cobrança lançada.");
  });

  test("configurações da agenda pedem o preço de cada serviço", async ({ page }) => {
    await page.goto("/design/agenda/configuracoes");
    await expect(page.getByLabel("Preço do serviço 1")).toHaveValue("250,00");
    await expect(page.getByLabel("Preço do serviço 3")).toHaveValue("");
  });
});
