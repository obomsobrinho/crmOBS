import { test, expect, type Locator, type Page } from "@playwright/test";

// The Financeiro screens over the memory source (/design/financeiro), docs/plano-financeiro.md
// sections 0, 3 and 8. Money fields fill from the cents, so `fill("12000")` types 120,00. The instant is fixed: 28/12/2026, 12h in São Paulo.

const AGORA = "agora=2026-12-28T15:00:00Z&simples=1";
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
const valorRecebido = (page: Page) => dialogoReceber(page).getByLabel(/^Valor \(R\$\)/);
const confirmarPagamento = (page: Page) => dialogoReceber(page).getByRole("button", { name: "Registrar pagamento" });
const ficha = (page: Page) => page.locator('[data-financeiro="ficha"]');
const cartaoAberto = (page: Page) => ficha(page).locator('[data-financeiro="cartao"][data-aberto]').first();
const valorDo = (d: Locator, i = 0) => d.getByLabel(/^Valor \(R\$\)/).nth(i);
const jaRecebido = (d: Locator) => d.getByRole("button", { name: "Já recebido" });
const total = (page: Page, rotulo: string | RegExp) => page.locator('[data-financeiro="total"]').filter({ hasText: rotulo });
/** The small numbers under each card. */
const parte = (page: Page, cartao: "A receber" | "A pagar", rotulo: string) =>
  page.getByRole("region", { name: cartao, exact: true }).locator('[data-financeiro="parte"]').filter({ hasText: rotulo });
/** Picks an option of a select of the dialog: two clicks. */
async function escolher(d: Locator, campo: "Forma de pagamento" | "Parcelas" | "Parcelas no cartão", opcao: string, clicar = (l: Locator) => l.click()) {
  await clicar(d.getByRole("combobox", { name: campo, exact: true }));
  await clicar(d.page().getByRole("option", { name: opcao, exact: true }));
}
const servico = (d: Locator, i = 0) => d.getByLabel(/^Serviço/).nth(i);
const previa = (d: Locator) => d.locator('[data-financeiro="previa"] li');
/** "Receber" on a row, "Registrar pagamento" on the sheet: the same dialog. */
const registrar = (l: Locator) => l.getByRole("button", { name: /^(Receber|Registrar pagamento)$/ });
const mostrar = (page: Page) => page.getByRole("combobox", { name: "Mostrar" });
const opcao = (page: Page, nome: string) => page.getByRole("option", { name: new RegExp(`^${nome}`) });
async function filtrar(page: Page, nome: string) {
  await mostrar(page).click();
  await opcao(page, nome).click();
}
const confirmacao = (page: Page) => page.locator('[data-financeiro="confirmacao"]');
const descartar = (page: Page) => page.locator('[data-financeiro="descartar"]');

/** "Paguei" asks the date (today by default). */
async function pagueiAConta(page: Page, conta: Locator) {
  await conta.getByRole("button", { name: "Paguei" }).click();
  await page.locator('[data-financeiro="conta-paga"]').getByRole("button", { name: "Confirmar" }).click();
}

async function pagarCom(page: Page, forma = "Pix") {
  await escolher(dialogoReceber(page), "Forma de pagamento", forma);
  await confirmarPagamento(page).click();
}

async function abrirFicha(page: Page, nome: string) {
  await linha(page, nome).getByRole("button").first().click();
  await expect(ficha(page).locator('[data-financeiro="numeros"]')).toBeVisible();
}

async function acaoDoCartao(page: Page, nome: string) {
  await cartaoAberto(page).getByRole("button", { name: "Alterar cobrança" }).click();
  await page.getByRole("menuitem", { name: nome }).click();
}

/** Total, paid and missing on the sheet, in cents. */
async function numeros(page: Page) {
  const texto = await ficha(page).locator('[data-financeiro="numeros"]').innerText();
  const cents = (v: string) => Number(v.replace(/\D/g, ""));
  const primeiro = cents(texto.match(/R\$\s*([\d.,]+)/)![1]);
  if (/Tudo pago/.test(texto)) return [primeiro, primeiro, 0];
  const [, pago, total] = texto.match(/R\$\s*([\d.,]+) pagos de R\$\s*([\d.,]+)/)!;
  return [cents(total), cents(pago), primeiro];
}

async function novaCobranca(page: Page, contato: string, valor: string) {
  await page.getByRole("button", { name: "Nova cobrança" }).click();
  const d = dialogoNova(page);
  await d.getByLabel("Buscar contato").fill(contato);
  await d.getByRole("button", { name: new RegExp(contato) }).click();
  await servico(d).fill("Serviço combinado");
  await valorDo(d).fill(valor);
  return d;
}

test.describe("Financeiro: os caminhos contados", () => {
  test("do horário a confirmar até pago: 8 cliques, numa janela só", async ({ page }) => {
    await ir(page);
    const c = contador();
    await c.click(mostrar(page));
    await c.click(opcao(page, "A confirmar"));
    const pendente = page.locator('[data-financeiro="horario"]').filter({ hasText: "Beatriz Lima" });
    await c.click(pendente.getByRole("button", { name: "Atendido" }));
    // Description and price come from the service.
    const d = dialogoNova(page);
    await expect(servico(d)).toHaveValue("Retorno");
    await expect(valorDo(d)).toHaveValue("120,00");
    await c.click(jaRecebido(d));
    await expect(d.getByLabel("Valor recebido (R$)")).toHaveValue("120,00");
    await escolher(d, "Forma de pagamento", "Pix", c.click);
    await c.click(d.getByRole("button", { name: "Salvar", exact: true }));
    expect(c.total).toBe(8);
    await expect(confirmacao(page)).toContainText("Cobrança salva e pagamento de R$ 120,00 registrado");
    await expect(dialogoReceber(page)).toHaveCount(0);
    await expect(pendente).toHaveCount(0);
  });

  test("Já recebido: sem escolher a forma não salva; pago a menos deixa o resto em aberto", async ({ page }) => {
    await ir(page);
    const d = await novaCobranca(page, "Pedro", "20000");
    await jaRecebido(d).click();
    const pago = d.getByLabel("Valor recebido (R$)");
    await expect(pago).toHaveValue("200,00");
    // It follows the total until someone types it.
    await valorDo(d).fill("30000");
    await expect(pago).toHaveValue("300,00");
    await d.getByRole("button", { name: "Salvar", exact: true }).click();
    await expect(d.getByRole("alert")).toContainText("Escolha a forma de pagamento.");
    await pago.fill("30001");
    await expect(d.getByRole("alert").first()).toContainText("Passa do total.");
    await pago.fill("10000");
    await expect(d.locator('[data-financeiro="resto"]')).toHaveText("Falta receber R$ 200,00");
    await escolher(d, "Forma de pagamento", "Cartão de crédito");
    await escolher(d, "Parcelas no cartão", "2x");
    await d.getByRole("button", { name: "Salvar", exact: true }).click();
    await expect(d).toHaveCount(0);
    await expect(linha(page, "Pedro Alves")).toContainText("R$ 200,00");
    await expect(linha(page, "Pedro Alves")).toContainText("de R$ 300,00");
    await abrirFicha(page, "Pedro Alves");
    expect(await numeros(page)).toEqual([30000, 10000, 20000]);
    await ficha(page).getByRole("tab", { name: "Pagamentos" }).click();
    await expect(ficha(page).locator('[data-financeiro="pagamento"]')).toContainText("Cartão de crédito, 2x");
  });

  test("Já recebido com resposta perdida: tentar de novo não duplica cobrança nem pagamento", async ({ page }) => {
    await ir(page, "&falha=perdida:criar");
    const d = await novaCobranca(page, "Pedro", "20000");
    await jaRecebido(d).click();
    await escolher(d, "Forma de pagamento", "Pix");
    const salvar = d.getByRole("button", { name: "Salvar", exact: true });
    await salvar.click();
    await expect(d.getByRole("alert")).toContainText("Não foi possível falar com o servidor");
    await salvar.click();
    await expect(d).toHaveCount(0);
    await filtrar(page, "Recebidos");
    await expect(page.locator('[data-financeiro="recebido"]').filter({ hasText: "Pedro Alves" })).toHaveCount(1);
  });

  test("R$ 1.200 com 300 recebidos na hora e o resto em 3x: 10 cliques, de 1 de 4 a 4 de 4", async ({ page }) => {
    await ir(page);
    const c = contador();
    await c.click(mostrar(page));
    await c.click(opcao(page, "A confirmar"));
    await c.click(page.locator('[data-financeiro="horario"]').filter({ hasText: "Beatriz Lima" }).getByRole("button", { name: "Atendido" }));
    const d = dialogoNova(page);
    await valorDo(d).fill("120000");
    await c.click(jaRecebido(d));
    await d.getByLabel("Valor recebido (R$)").fill("30000");
    await escolher(d, "Forma de pagamento", "Pix", c.click);
    await escolher(d, "Parcelas", "3x", c.click);
    await expect(previa(d)).toHaveCount(3);
    for (const i of [0, 1, 2]) {
      await expect(previa(d).nth(i)).toContainText(`${i + 2} de 4`);
      await expect(previa(d).nth(i).getByRole("textbox")).toHaveValue("300,00");
    }
    await c.click(d.getByRole("button", { name: "Salvar", exact: true }));
    expect(c.total).toBe(10);
    await expect(confirmacao(page)).toContainText("pagamento de R$ 300,00 registrado");
    await filtrar(page, "Em aberto");
    const proxima = linha(page, "Retorno");
    await expect(proxima).toContainText("2 de 4");
    await expect(proxima).toContainText("R$ 300,00");
  });

  test("pagar a partir da lista: 5 cliques", async ({ page }) => {
    await ir(page);
    const c = contador();
    await c.click(registrar(linha(page, "Beatriz Lima")));
    await expect(valorRecebido(page)).toHaveValue("250,00");
    await escolher(dialogoReceber(page), "Forma de pagamento", "Pix", c.click);
    await c.click(confirmarPagamento(page));
    expect(c.total).toBe(5);
    await expect(linha(page, "Beatriz Lima")).toHaveCount(0);
  });

  test("Faltou é um clique, com Desfazer na linha", async ({ page }) => {
    await ir(page, "&filtro=a_confirmar");
    const pendente = page.locator('[data-financeiro="horario"]').filter({ hasText: "Rafael Nogueira" });
    await pendente.getByRole("button", { name: "Faltou" }).click();
    await expect(pendente).toContainText("Faltou");
    await pendente.getByRole("button", { name: "Desfazer" }).click();
    await expect(pendente.getByRole("button", { name: "Atendido" })).toBeVisible();
  });

  test("advocacia: só êxito, depois definir o êxito", async ({ page }) => {
    await ir(page, "&empresa=advocacia");
    const d = await novaCobranca(page, "Helena", "");
    await d.getByRole("button", { name: "Mais opções" }).click();
    await expect(d).toContainText("Com percentual, o valor fixo pode ficar vazio.");
    // Success only: the value stays empty, and it is never offered as a courtesy.
    await d.getByLabel("Percentual no êxito (%)").fill("30");
    await expect(d.getByRole("button", { name: "Salvar cortesia" })).toHaveCount(0);
    await d.getByRole("button", { name: "Salvar", exact: true }).click();
    await expect(dialogoNova(page)).toHaveCount(0);

    await abrirFicha(page, "João Batista");
    await expect(ficha(page)).toContainText("Êxito: 30%, a definir");
    await ficha(page).getByRole("button", { name: "Definir êxito" }).click();
    const exito = page.locator('[data-financeiro="acao-exito"]');
    await exito.getByLabel("Valor obtido (R$)").fill("1000000");
    await expect(exito.locator('[data-financeiro="exito-calculado"]')).toContainText("R$ 3.000,00");
    await exito.getByRole("button", { name: "Definir êxito" }).click();
    await expect(ficha(page).locator('[data-financeiro="parcela"]').filter({ hasText: "Êxito" })).toContainText("R$ 3.000,00");
  });
});

test.describe("Financeiro: regras na tela", () => {
  test("o campo de dinheiro formata enquanto digita e entende o que é colado", async ({ page }) => {
    await ir(page);
    await page.getByRole("button", { name: "Nova cobrança" }).click();
    const campo = valorDo(dialogoNova(page));
    await campo.click();
    for (const [tecla, visto] of [["1", "0,01"], ["0", "0,10"], ["0", "1,00"], ["0", "10,00"], ["0", "100,00"]]) {
      await page.keyboard.press(tecla);
      await expect(campo).toHaveValue(visto);
    }
    // A click in the middle does not move the caret: typing still goes to the end.
    await campo.click({ position: { x: 4, y: 8 } });
    await page.keyboard.press("5");
    await expect(campo).toHaveValue("1.000,05");
    await page.keyboard.press("Backspace");
    await expect(campo).toHaveValue("100,00");
    for (const colado of ["1.234,56", "1234.56"]) {
      await campo.evaluate((el, texto) => {
        const dados = new DataTransfer();
        dados.setData("text/plain", texto);
        el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dados, bubbles: true, cancelable: true }));
      }, colado);
      await expect(campo).toHaveValue("1.234,56");
    }
    await expect(campo).toHaveAttribute("inputmode", "numeric");
  });

  test("as parcelas editadas precisam fechar com o total; valor pequeno demais não divide", async ({ page }) => {
    await ir(page);
    const d = await novaCobranca(page, "Carlos", "90000");
    await escolher(d, "Parcelas", "3x");
    await d.getByLabel("Valor, 1 de 3").fill("10000");
    await expect(d.locator('[data-financeiro="soma"]')).toContainText("faltam R$ 200,00");
    await d.getByRole("button", { name: "Salvar", exact: true }).click();
    await expect(d).toContainText("A soma das parcelas precisa ser igual ao total.");
    await valorDo(d).fill("2");
    await expect(d).toContainText("O valor é pequeno para dividir em 3 vezes.");
    await expect(previa(d)).toHaveCount(0);
  });

  test("desconto na criação, com centavos: o total e as partes fecham", async ({ page }) => {
    await ir(page);
    const d = await novaCobranca(page, "Carlos", "10001");
    await d.getByLabel(/^Desconto/).fill("1");
    await expect(d.locator('[data-financeiro="total-final"]')).toContainText("R$ 100,00");
    await escolher(d, "Parcelas", "3x");
    for (const [i, v] of ["33,34", "33,33", "33,33"].entries()) await expect(previa(d).nth(i).getByRole("textbox")).toHaveValue(v);
  });

  test("dois serviços numa cobrança; o nome novo aparece na próxima busca, sem acento e em maiúsculas", async ({ page }) => {
    await ir(page);
    const d = await novaCobranca(page, "Carlos", "10000");
    await servico(d).fill("Restauração Estética");
    await d.getByRole("button", { name: "Adicionar outro" }).click();
    await servico(d, 1).fill("Raio X");
    await valorDo(d, 1).fill("5000");
    await expect(d.locator('[data-financeiro="total-final"]')).toContainText("R$ 150,00");
    await d.getByRole("button", { name: "Salvar", exact: true }).click();
    await expect(dialogoNova(page)).toHaveCount(0);
    await expect(linha(page, "Carlos Mendes").or(page.locator('[data-financeiro="linha"]').filter({ hasText: "Raio X" })).first()).toBeVisible();

    await page.getByRole("button", { name: "Nova cobrança" }).click();
    await servico(dialogoNova(page)).fill("ESTETICA");
    await dialogoNova(page).locator('[data-financeiro="sugestoes"]').getByRole("option", { name: /Restauração Estética/ }).click();
    await expect(servico(dialogoNova(page))).toHaveValue("Restauração Estética");
    // Picking closes the list.
    await expect(dialogoNova(page).locator('[data-financeiro="sugestoes"]')).toHaveCount(0);
    await expect(valorDo(dialogoNova(page))).toHaveValue("100,00");
    await dialogoNova(page).getByRole("button", { name: "Voltar" }).click();
    await descartar(page).getByRole("button", { name: "Descartar" }).click();

    await page.locator('[data-financeiro="linha"]').filter({ hasText: "Restauração Estética, Raio X" }).getByRole("button").first().click();
    await expect(cartaoAberto(page).locator('[data-financeiro="servicos"] li')).toHaveCount(2);
  });

  test("pagar 100 de 300 deixa a parte com Falta R$ 200", async ({ page }) => {
    await ir(page);
    await registrar(linha(page, "Marina Souza")).click();
    await valorRecebido(page).fill("10000");
    await escolher(dialogoReceber(page), "Forma de pagamento", "Dinheiro");
    await confirmarPagamento(page).click();
    await expect(linha(page, "Marina Souza")).toContainText("R$ 200,00");
    await expect(linha(page, "Marina Souza")).toContainText("de R$ 300,00");
  });

  test("o que passa vai para a próxima, mostrado antes; acima do total é recusado", async ({ page }) => {
    await ir(page);
    await registrar(linha(page, "Marina Souza")).click();
    await valorRecebido(page).fill("40000");
    const destino = dialogoReceber(page).locator('[data-financeiro="destino"] li');
    await expect(destino).toHaveCount(2);
    await expect(destino.nth(1)).toContainText("fica faltando R$ 200,00");
    await valorRecebido(page).fill("500000");
    await expect(dialogoReceber(page).getByRole("alert")).toContainText("R$ 900,00");
    await escolher(dialogoReceber(page), "Forma de pagamento", "Pix");
    await expect(confirmarPagamento(page)).toBeDisabled();
  });

  test("cartão em 3x é um pagamento só, mostrado com as vezes", async ({ page }) => {
    await ir(page);
    await registrar(linha(page, "Beatriz Lima")).click();
    await escolher(dialogoReceber(page), "Forma de pagamento", "Cartão de crédito");
    await expect(dialogoReceber(page).getByRole("combobox", { name: "Parcelas no cartão" })).toHaveText("À vista");
    await escolher(dialogoReceber(page), "Parcelas no cartão", "3x");
    await confirmarPagamento(page).click();
    await expect(confirmacao(page)).toContainText("Pagamento de R$ 250,00 registrado");
    await filtrar(page, "Recebidos");
    await page.locator('[data-financeiro="recebido"]').filter({ hasText: "Beatriz Lima" }).getByRole("button").click();
    await expect(page.locator('[data-financeiro="recebido"]').filter({ hasText: "Beatriz Lima" })).toContainText("Cartão de crédito, 3x");
    await ficha(page).getByRole("tab", { name: "Pagamentos" }).click();
    const pagamentos = ficha(page).locator('[data-financeiro="pagamento"]');
    await expect(pagamentos).toHaveCount(1);
    await expect(pagamentos).toContainText("Cartão de crédito, 3x");
    await expect(pagamentos).toContainText("R$ 250,00");
  });

  test("ficha do cliente: os totais são a soma das cobranças", async ({ page }) => {
    await ir(page);
    await abrirFicha(page, "Marina Souza");
    const cartoes = ficha(page).locator('[data-financeiro="cartao"]');
    await expect(cartoes).toHaveCount(2);
    await expect(cartaoAberto(page)).toContainText("Tratamento completo");
    expect(await numeros(page)).toEqual([160000, 70000, 90000]);
    // Each service header says its total and what is missing.
    const soma = [0, 0, 0];
    for (let i = 0; i < 2; i++) {
      const cabeca = await cartoes.nth(i).getByRole("button").first().innerText();
      const valores = [...cabeca.matchAll(/R\$\s*([\d.,]+)/g)].map((m) => Number(m[1].replace(/\D/g, "")));
      const total = valores[valores.length - 1];
      const falta = /Falta/.test(cabeca) ? valores[0] : 0;
      [total, total - falta, falta].forEach((v, k) => (soma[k] += v));
    }
    expect(soma).toEqual([160000, 70000, 90000]);
    await ficha(page).getByRole("tab", { name: "Pagamentos" }).click();
    const pagamentos = ficha(page).locator('[data-financeiro="pagamento"]');
    await expect(pagamentos).toHaveCount(2);
    await expect(pagamentos.nth(0)).toContainText("Pix");
    await expect(pagamentos.nth(0)).toContainText("Tratamento completo");
    await expect(pagamentos.nth(1)).toContainText("Cartão de crédito, 3x");
  });

  test("a ficha abre pela URL", async ({ page }) => {
    await ir(page);
    await abrirFicha(page, "Marina Souza");
    await expect(page).toHaveURL(/cobranca=\d+/);
    await page.reload();
    await expect(cartaoAberto(page)).toContainText("Tratamento completo");
  });

  test("o dono desfaz um pagamento, com motivo", async ({ page }) => {
    await ir(page);
    await abrirFicha(page, "Marina Souza");
    await ficha(page).getByRole("tab", { name: "Pagamentos" }).click();
    const primeiro = ficha(page).locator('[data-financeiro="pagamento"]').first();
    await primeiro.getByRole("button", { name: "Desfazer pagamento", exact: true }).click();
    const d = page.locator('[data-financeiro="acao-estornar"]');
    const confirmar = d.getByRole("button", { name: "Desfazer pagamento" });
    await expect(confirmar).toBeDisabled();
    await d.getByLabel("Motivo").fill("Lançado errado");
    await confirmar.click();
    await expect(primeiro).toContainText("Desfeito. Motivo: Lançado errado");
    await expect.poll(() => numeros(page)).toEqual([160000, 40000, 120000]);
  });

  test("totais do dono e contas atrasadas no topo de A pagar", async ({ page }) => {
    await ir(page, "&aba=pagar");
    for (const [rotulo, valor] of [[/^A receber em dezembro/, "770,00"], [/^A pagar em dezembro/, "2.200,00"], [/^Saldo em dezembro/, "195,00"]] as const) await expect(total(page, rotulo)).toContainText(valor);
    await expect(parte(page, "A receber", "Atrasado")).toContainText("620,00");
    await expect(parte(page, "A receber", "Já recebido")).toContainText("280,00");
    await expect(parte(page, "A pagar", "Atrasado")).toContainText("2.200,00");
    await expect(parte(page, "A pagar", "Já pago")).toContainText("85,00");
    const contas = page.locator('[data-financeiro="conta"]');
    await expect(contas.first()).toContainText("Aluguel");
    await expect(contas.first()).toContainText("Atrasada há 4 dias");
    const aluguel = contas.filter({ hasText: "Aluguel" });
    await pagueiAConta(page, aluguel);
    // The row stays, paid, with the way back in view.
    await expect(aluguel).toContainText("Paga em 28/12/2026");
    await expect(aluguel.getByRole("button", { name: "Paguei" })).toHaveCount(0);
    await aluguel.getByRole("button", { name: "Desfazer" }).click();
    await expect(aluguel).toContainText("Atrasada há 4 dias");
  });

  test("desconto no total sai da última parte e não passa do que falta; dividir de novo troca o resto", async ({ page }) => {
    await ir(page);
    await abrirFicha(page, "Marina Souza");
    await acaoDoCartao(page, "Dar desconto");
    const desconto = page.locator('[data-financeiro="acao-descontar"]');
    await desconto.getByLabel(/^Desconto \(R\$\)/).fill("90001");
    await desconto.getByLabel("Motivo").fill("Combinado");
    await expect(desconto.getByRole("button", { name: "Dar desconto" })).toBeDisabled();
    await desconto.getByLabel(/^Desconto \(R\$\)/).fill("30000");
    await desconto.getByRole("button", { name: "Dar desconto" }).click();
    await expect.poll(() => numeros(page)).toEqual([130000, 70000, 60000]);
    const partes = cartaoAberto(page).locator('[data-financeiro="parcela"]');
    await expect(partes.nth(3)).toContainText("Abatida");
    await expect(partes.nth(3).getByRole("button", { name: "Receber" })).toHaveCount(0);

    await acaoDoCartao(page, "Dividir de novo o que falta");
    const d = page.locator('[data-financeiro="acao-renegociar"]');
    await d.getByLabel("Em quantas vezes").fill("3");
    await expect(d.getByLabel(/^Valor, 1 de/)).toHaveValue("200,00");
    await d.getByRole("button", { name: "Dividir de novo o que falta" }).click();
    await expect(d).toHaveCount(0);
    await expect(cartaoAberto(page).locator('[data-estado="renegociada"]')).toHaveCount(2);
    await expect(cartaoAberto(page).locator('[data-estado="paga"]')).toHaveCount(1);
    expect(await numeros(page)).toEqual([130000, 70000, 60000]);
  });

  test("cobrança sem pagamento é cancelada com motivo e sai da lista", async ({ page }) => {
    await ir(page);
    await abrirFicha(page, "Beatriz Lima");
    await acaoDoCartao(page, "Cancelar cobrança");
    const d = page.locator('[data-financeiro="acao-cancelar"]');
    await d.getByLabel("Motivo").fill("Lançada em dobro");
    await d.getByRole("button", { name: "Cancelar cobrança" }).click();
    await expect(ficha(page)).toContainText("Cobrança cancelada. Motivo: Lançada em dobro");
    await ficha(page).getByRole("button", { name: "Fechar", exact: true }).first().click();
    await expect(page.locator('[data-financeiro="linha"]').filter({ hasText: "Beatriz Lima" })).toHaveCount(0);
  });

  test("conta a pagar: criar, editar, pagar, desfazer e cancelar", async ({ page }) => {
    await ir(page, "&aba=pagar");
    const conta = page.locator('[data-financeiro="conta"]').filter({ hasText: "Internet nova" });
    const d = page.locator('[data-financeiro="conta-dialogo"]');
    await page.getByRole("button", { name: "Nova conta" }).click();
    await d.getByLabel("Conta", { exact: true }).fill("Internet nova");
    await d.getByLabel("Valor (R$)").fill("12000");
    await d.getByRole("button", { name: "Salvar" }).click();
    await expect(conta).toContainText("R$ 120,00");
    await conta.getByRole("button", { name: "Editar" }).click();
    await d.getByLabel("Valor (R$)").fill("13000");
    await d.getByRole("button", { name: "Salvar" }).click();
    await expect(conta).toContainText("R$ 130,00");
    const sobra = total(page, /^Saldo/);
    await pagueiAConta(page, conta);
    await expect(sobra).toContainText("R$ 65,00");
    await filtrar(page, "Pagas");
    await conta.getByRole("button", { name: "Desfazer" }).click();
    await expect(sobra).toContainText("R$ 195,00");
    await filtrar(page, "Em aberto");
    await conta.getByRole("button", { name: "Editar" }).click();
    await d.getByRole("button", { name: "Cancelar conta" }).click();
    await expect(conta).toHaveCount(0);
  });

  test("comprovante: arquivo de outro tipo é recusado, PDF entra", async ({ page }) => {
    await ir(page);
    await abrirFicha(page, "Marina Souza");
    await ficha(page).getByRole("tab", { name: "Pagamentos" }).click();
    const primeiro = ficha(page).locator('[data-financeiro="pagamento"]').first();
    const arquivo = primeiro.locator('input[type="file"]');
    await arquivo.setInputFiles({ name: "a.txt", mimeType: "text/plain", buffer: Buffer.from("x") });
    await expect(ficha(page)).toContainText("Use uma imagem (JPG, PNG, WebP) ou um PDF de até 10 MB.");
    await arquivo.setInputFiles({ name: "a.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4") });
    await expect(primeiro.getByRole("button", { name: "Abrir comprovante" })).toBeVisible();
  });

  test("páginas de 10, numeradas, com a página na URL", async ({ page }) => {
    await ir(page, "&muitos=1");
    const linhas = page.locator('[data-financeiro="linha"]');
    await expect(linhas).toHaveCount(10);
    await expect(page.locator('[data-slot="paginacao-texto"]')).toHaveText(/^Mostrando 1 a 10 de \d+$/);
    const primeira = await linhas.allInnerTexts();
    await page.getByRole("button", { name: "Página 2", exact: true }).click();
    await expect(page).toHaveURL(/pagina=2/);
    await expect(page.locator('[data-slot="paginacao-texto"]')).toHaveText(/^Mostrando 11 a 20 de/);
    await expect(linhas).toHaveCount(10);
    expect(await linhas.allInnerTexts()).not.toEqual(primeira);
    await page.reload();
    await expect(page.locator('[data-slot="paginacao-texto"]')).toHaveText(/^Mostrando 11 a 20 de/);
    // Another filter starts on its first page.
    await filtrar(page, "Atrasadas");
    await expect(page).not.toHaveURL(/pagina=/);
  });

  test("360px: a paginação cabe numa linha, com alvos de 44px", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await ir(page, "&muitos=1");
    const nav = page.locator('[data-slot="paginacao"]');
    const conferir = async () => {
      await expect(nav.locator('[aria-current="page"]')).toBeVisible();
      const caixas = await nav.getByRole("button").evaluateAll((bs) => bs.map((b) => b.getBoundingClientRect().toJSON()));
      expect(new Set(caixas.map((c) => Math.round(c.y))).size).toBe(1);
      for (const c of caixas) {
        expect(Math.round(Math.min(c.width, c.height))).toBeGreaterThanOrEqual(44);
        expect(c.right).toBeLessThanOrEqual(360);
      }
      expect(await nav.evaluate((n) => [n, n.parentElement!].every((e) => e.scrollWidth <= e.clientWidth))).toBe(true);
    };
    await conferir();
    const ultima = Number(await nav.locator('[data-slot="paginacao-pagina"]').last().getAttribute("data-pagina"));
    for (const p of [Math.ceil(ultima / 2), ultima]) {
      await ir(page, `&muitos=1&pagina=${p}`);
      await expect(nav.locator('[aria-current="page"]')).toHaveText(String(p));
      await conferir();
    }
  });
});

test.describe("Financeiro: papel, vazio, bloqueio e celular", () => {
  test("atendente não vê totais, A pagar, Configurações nem ações do dono", async ({ page }) => {
    await ir(page, "&papel=atendente&aba=pagar");
    await expect(page.locator('[data-financeiro="totais"]')).toHaveCount(0);
    await expect(page.getByRole("tab", { name: "A pagar" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Formas de pagamento", exact: true })).toHaveCount(0);
    await abrirFicha(page, "Marina Souza");
    await expect(cartaoAberto(page).locator('[data-financeiro="parcela"]')).toHaveCount(4);
    await expect(ficha(page).getByRole("button", { name: "Alterar cobrança" })).toHaveCount(0);
    await ficha(page).getByRole("tab", { name: "Pagamentos" }).click();
    await expect(ficha(page).getByRole("button", { name: "Anexar comprovante" }).first()).toBeVisible();
    await expect(ficha(page).getByRole("button", { name: "Desfazer pagamento", exact: true })).toHaveCount(0);
  });

  test("conta bloqueada lê e não age", async ({ page }) => {
    await ir(page, "&leitura=1");
    await expect(page.getByRole("button", { name: "Nova cobrança" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^(Receber|Registrar pagamento)$/ })).toHaveCount(0);
    await abrirFicha(page, "Marina Souza");
    const acoes = ficha(page).getByRole("button", { name: /Receber|Registrar pagamento|Anexar|Desfazer|Alterar|Tirar|Incluir/ });
    await expect(acoes).toHaveCount(0);
    await ficha(page).getByRole("tab", { name: "Pagamentos" }).click();
    await expect(ficha(page).locator('[data-financeiro="pagamento"]').first()).toBeVisible();
    await expect(acoes).toHaveCount(0);
  });

  test("estados vazios de cada aba", async ({ page }) => {
    await ir(page, "&vazio=1");
    await expect(page.getByText("Nada a receber por enquanto.")).toBeVisible();
    await filtrar(page, "A confirmar");
    await expect(page.getByText("Nada para confirmar.")).toBeVisible();
    await page.getByRole("tab", { name: "A pagar" }).click();
    await expect(page.getByText("Nenhuma conta em aberto.")).toBeVisible();
    await ir(page, "&vazio=1&semagenda=1");
    await mostrar(page).click();
    await expect(opcao(page, "A confirmar")).toHaveCount(0);
  });

  for (const tema of ["light", "dark"]) {
    test(`375px sem rolagem horizontal (${tema})`, async ({ page, context, baseURL }) => {
      // One walk through a dozen screens: it does not fit the default time on a busy machine.
      test.slow();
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
      const claridade = await page.evaluate(() => {
        const c = document.createElement("canvas").getContext("2d")!;
        c.fillStyle = getComputedStyle(document.querySelector('[aria-label="Cobranças e contas"]')!).backgroundColor;
        c.fillRect(0, 0, 1, 1);
        return c.getImageData(0, 0, 1, 1).data.slice(0, 3).reduce((s, v) => s + v, 0) / 3;
      });
      if (tema === "dark") expect(claridade).toBeLessThan(80);
      else expect(claridade).toBeGreaterThan(200);
      await semSobra("a receber");
      await ir(page, "&filtro=a_confirmar");
      await semSobra("a confirmar");
      await ir(page, "&por=livre&de=2026-01-01&ate=2026-12-28");
      await page.locator('[data-financeiro="resumo"]').click();
      await page.getByRole("button", { name: "Ver gráfico" }).click();
      await semSobra("números abertos");
      await ir(page, "&aba=pagar");
      await semSobra("a pagar");
      await ir(page);
      await abrirFicha(page, "Marina Souza");
      await expect(cartaoAberto(page)).toBeVisible();
      await semSobra("ficha, serviços");
      await ficha(page).getByRole("tab", { name: "Pagamentos" }).click();
      await expect(ficha(page).locator('[data-financeiro="pagamento"]').first()).toBeVisible();
      await semSobra("ficha, pagamentos");
      await page.keyboard.press("Escape");
      const d = await novaCobranca(page, "Carlos", "120000");
      await escolher(d, "Parcelas", "3x");
      await semSobra("nova cobrança");
      await jaRecebido(d).click();
      await d.getByLabel("Valor recebido (R$)").fill("30000");
      await escolher(d, "Forma de pagamento", "Cartão de crédito");
      await escolher(d, "Parcelas", "3x");
      await semSobra("nova cobrança com entrada");
      await d.getByRole("button", { name: "Voltar" }).click();
      await descartar(page).getByRole("button", { name: "Descartar" }).click();
      await registrar(linha(page, "Marina Souza")).click();
      await expect(valorRecebido(page)).toBeVisible();
      await escolher(dialogoReceber(page), "Forma de pagamento", "Cartão de crédito");
      await semSobra("registrar pagamento");
    });
  }

  test("textos neutros de ramo e sem travessão", async ({ page }) => {
    for (const q of ["", "&filtro=a_confirmar", "&aba=pagar", "&empresa=advocacia", "&papel=atendente"]) {
      await ir(page, q);
      const texto = await page.locator('[data-financeiro="tela"]').innerText();
      expect(texto, q).not.toMatch(/paciente|consulta|honor[aá]rio|processo|[\u2013\u2014]/i);
    }
  });
});

test.describe("Financeiro: falha, demora e sem internet", () => {
  test("resposta perdida: fechar, abrir e tentar de novo grava UM pagamento", async ({ page }) => {
    await ir(page, "&falha=perdida:receber");
    const tentar = async () => {
      await registrar(linha(page, "Marina Souza")).click();
      await valorRecebido(page).fill("10000");
      await pagarCom(page);
    };
    await tentar();
    await expect(dialogoReceber(page).getByRole("alert")).toContainText("Não foi possível falar com o servidor");
    await expect(confirmacao(page)).toHaveCount(0);
    await dialogoReceber(page).getByRole("button", { name: "Voltar" }).click();
    await descartar(page).getByRole("button", { name: "Descartar" }).click();
    await tentar();
    await expect(dialogoReceber(page)).toHaveCount(0);
    await expect(confirmacao(page)).toContainText("Pagamento de R$ 100,00 registrado");
    await abrirFicha(page, "Marina Souza");
    await ficha(page).getByRole("tab", { name: "Pagamentos" }).click();
    await expect(ficha(page).locator('[data-financeiro="pagamento"]').filter({ hasText: "R$ 100,00" })).toHaveCount(1);
    await expect.poll(() => numeros(page)).toEqual([160000, 80000, 80000]);
  });

  const semRespostaDeAntes = (page: Page) => dialogoReceber(page).locator('[data-financeiro="sem-resposta"]');

  test("resposta perdida: a lista já vem atualizada, o diálogo avisa e a chave vale 10 minutos", async ({ page }) => {
    await page.clock.install({ time: new Date("2026-12-28T15:00:00Z") });
    await ir(page, "&falha=perdida:receber");
    await registrar(linha(page, "Marina Souza")).click();
    await valorRecebido(page).fill("10000");
    await pagarCom(page);
    await expect(dialogoReceber(page).getByRole("alert")).toContainText("Não foi possível falar com o servidor");
    await dialogoReceber(page).getByRole("button", { name: "Voltar" }).click();
    await descartar(page).getByRole("button", { name: "Descartar" }).click();
    // The first one had been recorded: the list says so without a reload.
    await expect(linha(page, "Marina Souza")).toContainText("R$ 200,00");
    await registrar(linha(page, "Marina Souza")).click();
    await expect(semRespostaDeAntes(page)).toHaveText(
      "O último envio não teve resposta. Confira se o pagamento já aparece antes de registrar de novo."
    );
    await dialogoReceber(page).getByRole("button", { name: "Voltar" }).click();
    await page.clock.runFor("11:00");
    await registrar(linha(page, "Marina Souza")).click();
    await expect(semRespostaDeAntes(page)).toHaveCount(0);
  });

  test("resposta perdida: no diálogo aberto a chave não vence, nem em 11 minutos nem na virada do dia", async ({ page }) => {
    for (const [quando, espera] of [["2026-12-28T15:00:00Z", "11:00"], ["2026-12-29T02:58:00Z", "03:00"]]) {
      await page.clock.install({ time: new Date(quando) });
      await ir(page, "&falha=perdida:receber");
      await registrar(linha(page, "Marina Souza")).click();
      await valorRecebido(page).fill("10000");
      await pagarCom(page);
      await expect(dialogoReceber(page).getByRole("alert")).toContainText("Não foi possível falar com o servidor");
      await page.clock.runFor(espera);
      await dialogoReceber(page).getByRole("button", { name: "Registrar pagamento" }).click();
      await expect(dialogoReceber(page)).toHaveCount(0);
      await abrirFicha(page, "Marina Souza");
      await ficha(page).getByRole("tab", { name: "Pagamentos" }).click();
      await expect(ficha(page).locator('[data-financeiro="pagamento"]').filter({ hasText: "R$ 100,00" })).toHaveCount(1);
    }
  });

  test("enquanto envia, nada fecha o diálogo", async ({ page }) => {
    await ir(page, "&demora=2500");
    await registrar(linha(page, "Beatriz Lima")).click();
    await pagarCom(page);
    await expect(dialogoReceber(page).getByRole("button", { name: "Voltar" })).toBeDisabled();
    await page.keyboard.press("Escape");
    await page.mouse.click(5, 5);
    await expect(dialogoReceber(page)).toBeVisible();
    await expect(descartar(page)).toHaveCount(0);
    await expect(dialogoReceber(page)).toHaveCount(0, { timeout: 8000 });
  });

  test("sem internet: recusado com frase e nada aparece como pago", async ({ page }) => {
    await ir(page, "&falha=offline:receber");
    await registrar(linha(page, "Beatriz Lima")).click();
    await pagarCom(page);
    await expect(dialogoReceber(page).getByRole("alert")).toContainText("Não foi possível falar com o servidor");
    await expect(confirmacao(page)).toHaveCount(0);
    await dialogoReceber(page).getByRole("button", { name: "Voltar" }).click();
    await descartar(page).getByRole("button", { name: "Descartar" }).click();
    await expect(linha(page, "Beatriz Lima")).toContainText("R$ 250,00");
  });

  test("Faltou recusado volta ao que era", async ({ page }) => {
    await ir(page, "&filtro=a_confirmar&falha=offline:resolverHorario");
    const pendente = page.locator('[data-financeiro="horario"]').filter({ hasText: "Rafael Nogueira" });
    await pendente.getByRole("button", { name: "Faltou" }).click();
    await expect(page.locator('[data-financeiro="erro"]')).toContainText("Não foi possível falar com o servidor");
    await expect(pendente.getByRole("button", { name: "Atendido" })).toBeVisible();
    await expect(confirmacao(page)).toHaveCount(0);
  });

  test("Paguei recusado volta ao que era", async ({ page }) => {
    await ir(page, "&aba=pagar&falha=offline:mudarDespesa");
    const aluguel = page.locator('[data-financeiro="conta"]').filter({ hasText: "Aluguel" });
    await pagueiAConta(page, aluguel);
    await expect(page.locator('[data-financeiro="erro"]')).toBeVisible();
    await expect(aluguel).toContainText("Atrasada há 4 dias");
    await expect(aluguel.getByRole("button", { name: "Paguei" })).toBeVisible();
  });

  test("mais de 10 atrasadas: todas antes das que vão vencer; página que falha pede nova tentativa", async ({ page }) => {
    await ir(page, "&muitos=1&falha=pagina:parcelas");
    const linhas = page.locator('[data-financeiro="linha"]');
    await expect(linhas).toHaveCount(10);
    await page.getByRole("button", { name: "Página 2", exact: true }).click();
    await page.getByRole("button", { name: /Tentar/ }).click();
    const textos: string[] = [];
    // Page by page until the first one that is not late has come in.
    for (let n = 2; n <= 12; n++) {
      await expect(page.locator('[data-slot="paginacao-texto"]')).toContainText(`Mostrando ${(n - 1) * 10 + 1} a`);
      await expect(linhas.first()).toBeVisible();
      textos.push(...(await linhas.allInnerTexts()));
      if (textos.some((t) => /Vence(?!u)/.test(t)) || n === 12) break;
      await page.getByRole("button", { name: "Próxima página" }).click();
    }
    const primeiraAVencer = textos.findIndex((t) => /Vence(?!u)/.test(t));
    const ultimaAtrasada = textos.map((t) => /Atrasada\s+há/.test(t)).lastIndexOf(true);
    // Page 1 is all late (10), and they go on into the next ones.
    expect(ultimaAtrasada).toBeGreaterThanOrEqual(0);
    expect(ultimaAtrasada).toBeLessThan(primeiraAVencer);
  });
});

test.describe("Financeiro: envio anterior já registrado, e o dia que vira", () => {
  const fecharEDescartar = async (page: Page, d: Locator) => {
    await d.getByRole("button", { name: "Voltar" }).click();
    await descartar(page).getByRole("button", { name: "Descartar" }).click();
  };

  test("pagamento: valores mudados depois de resposta perdida não gravam de novo", async ({ page }) => {
    await ir(page, "&falha=perdida:receber");
    await registrar(linha(page, "Marina Souza")).click();
    await valorRecebido(page).fill("10000");
    await pagarCom(page);
    await expect(dialogoReceber(page).getByRole("alert")).toContainText("Não foi possível falar com o servidor");
    await valorRecebido(page).fill("5000");
    await confirmarPagamento(page).click();
    const aviso = dialogoReceber(page).locator('[data-financeiro="ja-registrado"]');
    await expect(aviso).toContainText("já tinha sido registrado. Em aberto agora: R$ 800,00");
    await expect(valorRecebido(page)).toHaveValue("200,00");
    // A new key: the next one is a new payment and goes through.
    await valorRecebido(page).fill("5000");
    await pagarCom(page);
    await expect(confirmacao(page)).toContainText("Pagamento de R$ 50,00 registrado");
    await expect.poll(async () => {
      await abrirFicha(page, "Marina Souza");
      return numeros(page);
    }).toEqual([160000, 85000, 75000]);
  });

  test("cobrança: valores mudados depois de resposta perdida não duplicam", async ({ page }) => {
    await ir(page, "&falha=perdida:criar");
    const d = await novaCobranca(page, "Pedro", "10000");
    await d.getByRole("button", { name: "Salvar", exact: true }).click();
    await expect(d.getByRole("alert")).toContainText("Não foi possível falar com o servidor");
    await valorDo(d).fill("20000");
    await d.getByRole("button", { name: "Salvar", exact: true }).click();
    await expect(d.locator('[data-financeiro="ja-registrado"]')).toContainText("Em aberto agora: R$ 100,00");
    await expect(d.getByRole("button", { name: "Salvar outra cobrança" })).toBeVisible();
    await fecharEDescartar(page, d);
    await expect(page.locator('[data-financeiro="linha"]').filter({ hasText: "Pedro Alves" })).toHaveCount(1);
  });

  test("a aba volta ou o dia vira: hoje, o mês e os atrasos acompanham", async ({ page }) => {
    await page.clock.install({ time: new Date("2027-01-01T02:59:00Z") });
    await page.goto("/design/financeiro?agora=2027-01-01T02:59:00Z&relogio=1&simples=1");
    const mes = page.locator('[data-financeiro="periodo"]');
    await expect(mes).toContainText(/dezembro de 2026/i);
    const atraso = async () => Number((await linha(page, "Marina Souza").innerText()).match(/Atrasada\s+há (\d+)/)![1]);
    const antes = await atraso();
    await page.clock.runFor("02:00");
    await expect(mes).toContainText(/janeiro de 2027/i);
    expect(await atraso()).toBe(antes + 1);
    await page.clock.setSystemTime(new Date("2027-01-02T12:00:00Z"));
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect.poll(atraso).toBe(antes + 2);
  });
});

test.describe("Financeiro: celular do dono", () => {
  test("a receber e a pagar de cara, saldo e gráfico a um toque e duas linhas na primeira tela", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await ir(page);
    // One line: what the side on screen is owed; the rest is a tap away.
    const resumo = page.locator('[data-financeiro="resumo"]');
    await expect(resumo).toHaveText(/A receber\s*R\$\s770,00.*R\$\s620,00\s*atrasado/);
    await expect(page.locator('[data-financeiro="total"]').filter({ visible: true })).toHaveCount(0);
    await expect(page.locator('[data-financeiro="grafico"]')).toHaveCount(0);
    const menu = await page.getByRole("navigation").filter({ visible: true }).last().boundingBox();
    const segunda = await page.locator('[data-financeiro="linha"]').nth(1).boundingBox();
    expect(segunda!.y + segunda!.height).toBeLessThanOrEqual(menu!.y);
    // The appointments to confirm are behind the filter, on the first screen.
    await expect(mostrar(page)).toBeInViewport({ ratio: 1 });
    await resumo.click();
    await expect(page.locator('[data-financeiro="total"]').filter({ visible: true })).toHaveText([/^A receber/, /^A pagar/, /^Saldo/]);
    await page.getByRole("button", { name: "Ver gráfico" }).click();
    await expect(page.locator('[data-financeiro="grafico"]')).toBeVisible();
  });

  test("corrigir: as datas voltam como estavam e mudar a primeira arrasta as outras", async ({ page }) => {
    await ir(page);
    const d = await novaCobranca(page, "Pedro", "30000");
    await escolher(d, "Parcelas", "3x");
    const data = (n: number) => d.getByRole("button", { name: `Vencimento, ${n} de 3` });
    await data(2).click();
    await page.locator('[data-dia="2027-01-20"]').click();
    await d.getByRole("button", { name: "Salvar", exact: true }).click();
    await expect(d).toHaveCount(0);
    await abrirFicha(page, "Pedro Alves");
    await acaoDoCartao(page, "Corrigir");
    await expect(data(2)).toContainText("20/01/2027");
    await expect(data(3)).toContainText("28/02/2027");
    await data(1).click();
    await page.getByRole("button", { name: "Próximo mês" }).last().click();
    await page.locator('[data-dia="2027-01-25"]').click();
    await expect(data(2)).toContainText("25/02/2027");
    await expect(data(3)).toContainText("25/03/2027");
  });

  test("o que falta não vence antes do pagamento", async ({ page }) => {
    await ir(page);
    const d = await novaCobranca(page, "Pedro", "30000");
    await jaRecebido(d).click();
    await escolher(d, "Forma de pagamento", "Pix");
    await d.getByLabel("Valor recebido (R$)").fill("10000");
    await d.locator('[data-slot="campo-data"]').last().click();
    await page.getByRole("button", { name: "Mês anterior" }).last().click();
    await page.locator('[data-dia="2026-12-27"]').click();
    await d.getByRole("button", { name: "Salvar", exact: true }).click();
    await expect(d).toContainText("O que falta não pode vencer antes da data do pagamento.");
  });

  test("no tablet os valores dos cartões ficam numa linha", async ({ page }) => {
    for (const width of [768, 1024]) {
      await page.setViewportSize({ width, height: 900 });
      await ir(page);
      await expect(total(page, /^A pagar/)).toContainText("2.200,00");
      expect((await page.locator('[data-financeiro="totais"]').boundingBox())!.height, String(width)).toBeLessThanOrEqual(130);
    }
  });

  test("no computador os três cartões cabem numa faixa baixa", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await ir(page);
    const faixa = await page.locator('[data-financeiro="totais"]').boundingBox();
    expect(faixa!.height).toBeLessThanOrEqual(120);
  });
});

test.describe("Financeiro: formulários", () => {
  test("com algo preenchido, fora não fecha e Esc e Voltar perguntam", async ({ page }) => {
    await ir(page);
    const abrir = () => page.getByRole("button", { name: "Nova cobrança" }).click();
    await abrir();
    await page.keyboard.press("Escape");
    await expect(dialogoNova(page)).toHaveCount(0);
    await abrir();
    await valorDo(dialogoNova(page)).fill("5000");
    await page.mouse.click(5, 5);
    await expect(dialogoNova(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await descartar(page).getByRole("button", { name: "Continuar editando" }).click();
    await expect(valorDo(dialogoNova(page))).toHaveValue("50,00");
    await dialogoNova(page).getByRole("button", { name: "Voltar" }).click();
    await descartar(page).getByRole("button", { name: "Descartar" }).click();
    await expect(dialogoNova(page)).toHaveCount(0);
  });

  test("serviços pelo teclado: setas, Enter e Esc fecha só a lista", async ({ page }) => {
    await ir(page);
    await page.getByRole("button", { name: "Nova cobrança" }).click();
    const campo = servico(dialogoNova(page));
    const lista = dialogoNova(page).locator('[data-financeiro="sugestoes"]');
    await campo.click();
    await expect(lista).toBeVisible();
    await expect(campo).toHaveAttribute("aria-expanded", "true");
    await campo.press("ArrowDown");
    await campo.press("ArrowDown");
    const segunda = lista.getByRole("option").nth(1);
    await expect(segunda).toHaveAttribute("aria-selected", "true");
    await expect(campo).toHaveAttribute("aria-activedescendant", (await segunda.getAttribute("id"))!);
    await campo.press("ArrowUp");
    await campo.press("Enter");
    await expect(campo).toHaveValue("Ajuste");
    await expect(lista).toHaveCount(0);
    await campo.fill("a");
    await expect(lista).toBeVisible();
    await campo.press("Escape");
    await expect(lista).toHaveCount(0);
    await expect(campo).toHaveAttribute("aria-expanded", "false");
    await expect(dialogoNova(page)).toBeVisible();
    await expect(descartar(page)).toHaveCount(0);
    await campo.press("Escape");
    await expect(descartar(page)).toBeVisible();
  });

  test("dividir: a data escolhida arrasta os meses seguintes e sobrevive à mudança de valor", async ({ page }) => {
    await ir(page);
    const d = await novaCobranca(page, "Carlos", "90000");
    await escolher(d, "Parcelas", "3x");
    const data = (n: number) => d.getByRole("button", { name: `Vencimento, ${n} de 3` });
    const valor = (n: number) => d.getByLabel(`Valor, ${n} de 3`);
    await data(1).click();
    await page.locator('[data-dia="2026-12-15"]').click();
    await expect(data(2)).toContainText("15/01/2027");
    await expect(data(3)).toContainText("15/02/2027");
    // The first date stays when the split is undone, and comes back with it.
    await escolher(d, "Parcelas", "À vista");
    await expect(d.locator('[data-slot="campo-data"]')).toContainText("15/12/2026");
    await escolher(d, "Parcelas", "3x");
    await expect(data(3)).toContainText("15/02/2027");
    await valor(1).fill("40000");
    await expect(data(2)).toContainText("15/01/2027");
    await expect(d.getByText("Valores recalculados")).toHaveCount(0);
    await valorDo(d).fill("120000");
    await expect(d.getByText("Valores recalculados")).toBeVisible();
    await expect(valor(1)).toHaveValue("400,00");
    await expect(data(1)).toContainText("15/12/2026");
    await expect(data(3)).toContainText("15/02/2027");
  });

  const centavos = (t: string) => Number(t.match(/R\$\s*([\d.,]+)/)![1].replace(/\D/g, ""));
  const periodo = (page: Page) => page.locator('[data-financeiro="periodo"]');

  test("Recebidos soma o Recebido do cartão, com pagamento parcial; o cartão leva até lá", async ({ page }) => {
    await ir(page);
    await registrar(linha(page, "Marina Souza")).click();
    await valorRecebido(page).fill("10000");
    await pagarCom(page);
    const entrou = parte(page, "A receber", "Já recebido");
    await expect(entrou).toContainText("R$ 380,00");
    await entrou.click();
    const recebidos = page.locator('[data-financeiro="recebido"]');
    await expect(recebidos).toHaveCount(3);
    await expect(recebidos.first()).toContainText("Marina Souza");
    expect((await recebidos.allInnerTexts()).reduce((s, t) => s + centavos(t), 0)).toBe(38000);
    // The methods add up to it too.
    await page.getByRole("button", { name: "Ver gráfico" }).click();
    const formas = await page.locator('[data-financeiro="formas"] li').allInnerTexts();
    expect(formas.reduce((s, t) => s + centavos(t), 0)).toBe(38000);
    await page.getByRole("button", { name: "Mês anterior" }).click();
    await expect(recebidos.first()).toBeVisible();
    await expect(recebidos.filter({ hasText: "Dinheiro" })).toHaveCount(0);
  });

  test("período: dia, semana, mês e datas escolhidas mudam números, gráfico e listas", async ({ page }) => {
    await ir(page, "&filtro=recebidos");
    const entrou = parte(page, "A receber", "Já recebido");
    await page.getByRole("button", { name: "Ver gráfico" }).click();
    const recebidos = page.locator('[data-financeiro="recebido"]');
    const colunas = page.locator('[data-financeiro="grafico"] [data-i]');
    await expect(entrou).toContainText("R$ 280,00");
    await expect(colunas).toHaveCount(31);

    await periodo(page).getByRole("tab", { name: "Dia" }).click();
    await expect(periodo(page)).toContainText("Hoje, segunda");
    await expect(entrou).toContainText("R$ 180,00");
    await expect(recebidos).toHaveCount(1);
    await expect(colunas).toHaveCount(7);
    await page.getByRole("button", { name: "Dia anterior" }).click();
    await expect(page.getByText("Nenhum recebimento em 27/12.")).toBeVisible();
    await page.getByRole("button", { name: "Voltar para hoje" }).click();
    await expect(recebidos).toHaveCount(1);

    await periodo(page).getByRole("tab", { name: "Semana" }).click();
    await page.getByRole("button", { name: "Semana anterior" }).click();
    await expect(periodo(page)).toContainText("21/12 a 27/12");
    await expect(entrou).toContainText("R$ 100,00");
    await page.reload();
    await expect(entrou).toContainText("R$ 100,00");

    await periodo(page).getByRole("tab", { name: "Período" }).click();
    await periodo(page).getByRole("button", { name: "Até" }).click();
    await page.locator('[data-dia="2026-12-28"]').click();
    await expect(entrou).toContainText("R$ 280,00");
    await expect(recebidos).toHaveCount(2);

    // What is owed in the period adds up to its card.
    const aReceber = total(page, /^A receber/);
    await aReceber.click();
    await expect(mostrar(page)).toHaveText("Do período");
    const linhas = page.locator('[data-financeiro="linha"]');
    await expect(linhas).toHaveCount(2);
    const fecha = () =>
      expect(async () => {
        const soma = (await linhas.allInnerTexts()).reduce((s, x) => s + centavos(x), 0);
        expect(soma).toBe(centavos(await aReceber.innerText()));
      }).toPass();
    await fecha();
    // Another month: no late money mixed in.
    await periodo(page).getByRole("tab", { name: "Mês" }).click();
    await page.getByRole("button", { name: "Próximo mês" }).click();
    await expect(aReceber).toContainText("em janeiro");
    await expect(parte(page, "A receber", "Atrasado")).toHaveCount(0);
    await fecha();
  });

  test("os cartões levam para a lista certa e o gráfico bate com o Recebido", async ({ page }) => {
    await page.goto("/design/financeiro?agora=2026-12-28T15:00:00Z");
    const entrou = parte(page, "A receber", "Já recebido");
    await expect(entrou).toContainText("R$ 4.");
    await page.getByRole("button", { name: "Ver gráfico" }).click();
    await expect(page.locator('[data-financeiro="comparacao"]')).toContainText("%");
    const colunas = page.locator('[data-financeiro="grafico"] [data-i]');
    const soma = await colunas.evaluateAll((els) => els.reduce((s, e) => s + Number(e.getAttribute("data-entrou")), 0));
    await expect.poll(async () => centavos(await entrou.innerText())).toBe(soma);
    // The tallest bar is really drawn.
    await expect.poll(() => colunas.locator(".painel-dia-ia").evaluateAll((els) => Math.max(...els.map((e) => e.getBoundingClientRect().height)))).toBeGreaterThan(60);
    await parte(page, "A receber", "Atrasado").click();
    await expect(mostrar(page)).toHaveText("Atrasadas");
    await parte(page, "A pagar", "Já pago").click();
    await expect(mostrar(page)).toHaveText("Pagas");
    await expect(page.locator('[data-financeiro="conta"]').first()).toContainText("Paga em");
    await total(page, /^A pagar/).click();
    await expect(mostrar(page)).toHaveText("Do período");
    // The number animates: both sides are read again until they agree.
    const contasFecham = () =>
      expect(async () => {
        const soma = (await page.locator('[data-financeiro="conta"]').allInnerTexts()).reduce((s, t) => s + centavos(t), 0);
        expect(soma).toBe(centavos(await total(page, /^A pagar/).innerText()));
      }).toPass();
    await contasFecham();
    // A month that has not started: its own bills, and no fall against the running one.
    await page.getByRole("button", { name: "Próximo mês" }).click();
    await expect(total(page, /^A receber em janeiro/)).toBeVisible();
    await expect(entrou).toContainText("R$ 0,00");
    await expect(page.locator('[data-financeiro="comparacao"]')).toHaveCount(0);
    await contasFecham();
  });

  test("conta paga agora não aparece no período de outro mês", async ({ page }) => {
    await ir(page, "&aba=pagar");
    await pagueiAConta(page, page.locator('[data-financeiro="conta"]').filter({ hasText: "Internet" }));
    await expect(page.locator('[data-financeiro="conta"]').filter({ hasText: "Internet" })).toContainText("Paga em");
    await filtrar(page, "Do período");
    await page.getByRole("button", { name: "Mês anterior" }).click();
    await page.getByRole("button", { name: "Mês anterior" }).click();
    await expect(page.getByText("Nenhuma conta a pagar neste período.")).toBeVisible();
  });

  test("Já recebido: resposta perdida e forma trocada, o aviso não manda pagar de novo", async ({ page }) => {
    await ir(page, "&falha=perdida:criar");
    const d = await novaCobranca(page, "Pedro", "30000");
    await jaRecebido(d).click();
    await d.getByLabel("Valor recebido (R$)").fill("10000");
    await escolher(d, "Forma de pagamento", "Pix");
    const salvar = d.getByRole("button", { name: "Salvar", exact: true });
    await salvar.click();
    await expect(d.getByRole("alert")).toContainText("Não foi possível falar com o servidor");
    await escolher(d, "Forma de pagamento", "Dinheiro");
    await salvar.click();
    await expect(d).toContainText("confira na ficha se ele já está lá");
    await expect(d).toContainText("Em aberto agora: R$ 200,00");
  });

  test("período novo demorando: o número antigo fica com o nome antigo, a lista antiga sai", async ({ page }) => {
    await ir(page, "&filtro=recebidos&falha=lenta:resumo;lenta:recebidos");
    await expect(total(page, "A receber em dezembro de 2026")).toContainText("R$ 770,00");
    await expect(page.locator('[data-financeiro="recebido"]')).toHaveCount(2);
    await page.getByRole("button", { name: "Mês anterior" }).click();
    await expect(periodo(page)).toContainText("novembro de 2026");
    await expect(page.locator('[data-financeiro="totais"]')).toHaveAttribute("aria-busy", "true");
    await expect(total(page, "A receber em dezembro de 2026")).toContainText("R$ 770,00");
    await expect(page.locator('[data-financeiro="recebido"]')).toHaveCount(0);
    await expect(total(page, "A receber em novembro de 2026")).toBeVisible();
    await expect(page.locator('[data-financeiro="totais"]')).toHaveAttribute("aria-busy", "false");
  });

  test("Nova cobrança: todos os campos têm a mesma altura", async ({ page }) => {
    await ir(page);
    await page.getByRole("button", { name: "Nova cobrança" }).click();
    const d = dialogoNova(page);
    const alturas = await d
      .locator('[data-slot="campo-busca"], [data-slot="campo-data"], input:not([data-slot="campo-busca"] input)')
      .evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().height)));
    expect(alturas.length).toBeGreaterThanOrEqual(5);
    expect(new Set(alturas).size).toBe(1);
  });

  test("Recebidos e Pagamentos dizem a parcela paga; parcela única não diz nada", async ({ page }) => {
    await ir(page);
    await registrar(linha(page, "Marina Souza")).click();
    await valorRecebido(page).fill("40000");
    await pagarCom(page);
    await filtrar(page, "Recebidos");
    const recebidos = page.locator('[data-financeiro="recebido"]');
    await expect(recebidos.filter({ hasText: "Marina Souza" })).toContainText("2 e 3 de 4");
    await expect(recebidos.filter({ hasText: "Rafael Nogueira" })).not.toContainText(/ de \d/);
    await recebidos.filter({ hasText: "Marina Souza" }).getByRole("button").click();
    await ficha(page).getByRole("tab", { name: "Pagamentos" }).click();
    await expect(ficha(page).locator('[data-financeiro="partes"]')).toHaveText(["2 e 3 de 4", "1 de 4"]);
  });

  test("atendente: período só nas listas de período, sem desconto, sem histórico e sem trocar comprovante", async ({ page }) => {
    await ir(page, "&papel=atendente");
    await expect(page.locator('[data-financeiro="periodo"]')).toBeHidden();
    await filtrar(page, "Recebidos");
    await expect(page.locator('[data-financeiro="periodo"]')).toBeVisible();
    await page.getByRole("button", { name: "Nova cobrança" }).click();
    await expect(dialogoNova(page)).toBeVisible();
    await expect(dialogoNova(page).getByText("Desconto")).toHaveCount(0);
    await dialogoNova(page).getByRole("button", { name: "Voltar" }).click();
    await filtrar(page, "Em aberto");
    await abrirFicha(page, "Marina Souza");
    await expect(ficha(page).getByRole("button", { name: "Histórico" })).toHaveCount(0);
    await ficha(page).getByRole("tab", { name: "Pagamentos" }).click();
    const primeiro = ficha(page).locator('[data-financeiro="pagamento"]').first();
    await primeiro.locator('input[type="file"]').setInputFiles({ name: "a.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4") });
    await expect(primeiro.getByRole("button", { name: "Abrir comprovante" })).toBeVisible();
    await expect(confirmacao(page)).toContainText("Comprovante anexado");
    await expect(primeiro.getByRole("button", { name: "Trocar arquivo" })).toHaveCount(0);
  });

  test("o dono corrige uma cobrança: formulário preenchido e a antiga fica como Corrigida", async ({ page }) => {
    await ir(page);
    await abrirFicha(page, "Beatriz Lima");
    await acaoDoCartao(page, "Corrigir");
    const d = dialogoNova(page);
    await expect(servico(d)).toHaveValue("Avaliação e limpeza");
    await expect(valorDo(d)).toHaveValue("250,00");
    await expect(d.getByRole("button", { name: "Vencimento" })).toContainText("02/01/2027");
    await valorDo(d).fill("30000");
    await d.getByRole("button", { name: "Salvar correção" }).click();
    await expect(confirmacao(page)).toContainText("Cobrança corrigida");
    const cartoes = ficha(page).locator('[data-financeiro="cartao"]');
    await expect(cartoes).toHaveCount(1);
    await expect.poll(() => numeros(page)).toEqual([30000, 0, 30000]);
    await ficha(page).getByRole("button", { name: "Mostrar corrigidas (1)" }).click();
    await expect(cartoes).toHaveCount(2);
    await expect(cartoes.nth(1)).toContainText("Corrigida");
  });

  test("valor zero salva como Cortesia, sem parcela nem pagamento", async ({ page }) => {
    await ir(page);
    const d = await novaCobranca(page, "Pedro", "");
    // An empty value is not zero: nothing is saved until one is typed.
    await expect(d.getByRole("button", { name: "Salvar cortesia" })).toHaveCount(0);
    await d.getByRole("button", { name: "Salvar", exact: true }).click();
    await expect(d.locator('[data-financeiro="sem-valor"]')).toHaveText("Digite o valor (0,00 para cortesia)");
    await expect(confirmacao(page)).toHaveCount(0);
    await valorDo(d).fill("0");
    await expect(valorDo(d)).toHaveValue("0,00");
    await expect(d.locator('[data-financeiro="total-final"]')).toContainText("Cortesia");
    await expect(jaRecebido(d)).toHaveCount(0);
    await d.getByRole("button", { name: "Salvar cortesia" }).click();
    await expect(confirmacao(page)).toContainText("Cortesia salva");
    await expect(linha(page, "Pedro Alves")).toHaveCount(0);
  });

  test("Histórico: quem fez o quê, fechado até pedir", async ({ page }) => {
    await ir(page);
    await abrirFicha(page, "Marina Souza");
    const historico = cartaoAberto(page).locator('[data-financeiro="historico"]');
    await expect(historico.locator("li")).toHaveCount(0);
    await historico.getByRole("button", { name: "Histórico" }).click();
    await expect(historico).toContainText("Lançou a cobrança");
    await expect(historico).toContainText("Registrou um pagamento");
  });
});

test.describe("Financeiro nas outras telas", () => {
  test("ficha da conversa: o saldo e Nova cobrança no bloco Financeiro, o horário na linha do tempo", async ({ page }) => {
    await page.goto("/design/contatos?sel=1&superficie=conversa");
    const bloco = page.locator('[data-slot="linha-do-tempo"]');
    const financeiro = page.locator('[data-slot="ficha-financeiro"]');
    await expect(financeiro).toContainText(/Em aberto R\$\s1\.500,00\s*R\$\s300,00 atrasado/);
    // An appointment that is part of a service opens that service's sheet.
    await bloco.getByRole("button", { name: /Tratamento completo/ }).first().click();
    await expect(ficha(page).locator('[data-financeiro="numeros"]')).toContainText("R$ 2.320,00");
    await ficha(page).getByRole("button", { name: "Fechar", exact: true }).first().click();
    await financeiro.getByRole("button", { name: "Nova cobrança" }).click();
    await expect(dialogoNova(page).locator('[data-financeiro="contato"]')).toBeVisible();
  });

  test("agenda: um horário que passou pode ser lançado já pago, faltar ou ficar sem cobrar", async ({ page }) => {
    await page.goto("/design/agenda?agora=2026-12-30T21:00:00Z");
    // A click before hydration does nothing: repeat until the detail opens.
    await expect(async () => {
      await page.getByText("Ana Paula").first().click();
      await expect(page.locator('[data-agenda="detalhe"]')).toBeVisible({ timeout: 1000 });
    }).toPass();
    const acoes = page.locator('[data-financeiro="horario-acoes"]');
    await acoes.getByRole("button", { name: "Faltou" }).click();
    await expect(acoes).toContainText("Faltou");
    await acoes.getByRole("button", { name: "Desfazer" }).click();
    // Not charged: the same form at zero, so the service stays in the history.
    await acoes.getByRole("button", { name: "Mais" }).click();
    // This contact has no charge: there is nothing to include the appointment in.
    await expect(page.locator('[data-financeiro="sem-cobranca"]')).toBeVisible();
    await expect(page.getByRole("menuitem", { name: /Já incluso/ })).toHaveCount(0);
    await page.getByRole("menuitem", { name: "Não cobrei" }).click();
    await expect(valorDo(dialogoNova(page))).toHaveValue("0,00");
    await expect(dialogoNova(page).getByRole("button", { name: "Salvar cortesia" })).toBeVisible();
    await dialogoNova(page).getByRole("button", { name: "Voltar" }).click();
    await acoes.getByRole("button", { name: "Atendido" }).click();
    await expect(valorDo(dialogoNova(page))).toHaveValue("250,00");
    await jaRecebido(dialogoNova(page)).click();
    await escolher(dialogoNova(page), "Forma de pagamento", "Dinheiro");
    await dialogoNova(page).getByRole("button", { name: "Salvar", exact: true }).click();
    await expect(acoes).toContainText("Cobrança lançada.");
  });

});
const horario = (page: Page, nome: string) => page.locator('[data-financeiro="horario"]').filter({ hasText: nome });
const FILTROS_NA_ORDEM = ["Em aberto", "Atrasadas", "A confirmar", "Previstos", "Do período", "Recebidos"];
const abrirMais = async (page: Page, nome: string) => horario(page, nome).getByRole("button", { name: "Mais" }).click();
const incluir = (page: Page) => page.getByRole("menuitem", { name: /^Já incluso/ });

test.describe("Financeiro: busca, previstos, a confirmar e formas", () => {
  for (const [largura, papel] of [[1440, ""], [375, ""], [375, "&papel=atendente"]] as const) {
    test(`a busca aparece nos seis filtros e a linha não se move (${largura}px${papel})`, async ({ page }) => {
      await page.setViewportSize({ width: largura, height: 900 });
      await ir(page, papel);
      const busca = page.getByRole("textbox", { name: "Buscar", exact: true });
      // The owner's card arrives after the list: measure once it is in.
      if (!papel) await expect(page.locator('[data-financeiro="totais"]')).toContainText("R$");
      await expect(page.locator('[data-financeiro="linha"]').first()).toBeVisible();
      await mostrar(page).click();
      await expect(page.getByRole("option")).toHaveText(FILTROS_NA_ORDEM.map((f) => new RegExp(`^${f}`)));
      await page.keyboard.press("Escape");
      const inicial = await busca.boundingBox();
      const y = (await mostrar(page).boundingBox())!.y;
      for (const nome of FILTROS_NA_ORDEM) {
        await filtrar(page, nome);
        await expect(mostrar(page)).toHaveText(new RegExp(`^${nome}`));
        await expect(busca).toHaveAttribute("placeholder", "Buscar por nome ou referência");
        expect(await busca.boundingBox(), nome).toEqual(inicial);
        expect((await mostrar(page).boundingBox())!.y, nome).toBe(y);
      }
    });
  }

  test("a busca procura no filtro ativo, diz quando não acha e não muda a contagem", async ({ page }) => {
    await ir(page);
    // Nothing beside the filter: the count lives in its option.
    await expect(page.getByRole("button", { name: /a confirmar$/ })).toHaveCount(0);
    await mostrar(page).click();
    await expect(opcao(page, "A confirmar")).toHaveText("A confirmar4");
    await page.keyboard.press("Escape");
    const busca = page.getByRole("textbox", { name: "Buscar", exact: true });
    await filtrar(page, "A confirmar");
    await busca.fill("beatriz");
    await expect(page.locator('[data-financeiro="horario"]')).toHaveCount(1);
    // The count is of everything to confirm, not of what the search found.
    await expect(mostrar(page)).toHaveText("A confirmar4");
    for (const nome of FILTROS_NA_ORDEM) {
      await filtrar(page, nome);
      await busca.fill("zzz");
      await expect(page.getByText('Nada encontrado para "zzz".'), nome).toBeVisible();
    }
  });

  test("Previstos: lista do mais próximo, total à parte e os três cartões iguais", async ({ page }) => {
    await ir(page);
    const cartoes = page.locator('[data-financeiro="totais"]');
    await expect(total(page, /^A receber/)).toBeVisible();
    const antes = await cartoes.innerText();
    await filtrar(page, "Previstos");
    const linhas = page.locator('[data-financeiro="previsto"]');
    await expect(linhas).toHaveCount(3);
    await expect(linhas.nth(0)).toContainText("Marina Souza");
    await expect(linhas.nth(0)).toContainText("R$ 250,00");
    await expect(linhas.nth(1)).toContainText("Sem valor");
    await expect(linhas.getByRole("button")).toHaveCount(0);
    await expect(page.locator('[data-financeiro="total-previsto"]')).toHaveText(/Previsto: R\$\s370,00\s*1 sem valor/);
    expect(await cartoes.innerText()).toBe(antes);
    await page.getByRole("textbox", { name: "Buscar", exact: true }).fill("juliana");
    await expect(linhas).toHaveCount(1);
    await expect(page.locator('[data-financeiro="total-previsto"]')).toHaveText(/^Previsto: R\$\s120,00$/);
  });

  test("sem agenda e sem horários, A confirmar e Previstos não existem", async ({ page }) => {
    await ir(page, "&empresa=advocacia&filtro=previstos");
    await expect(mostrar(page)).toHaveText("Em aberto");
    await mostrar(page).click();
    await expect(opcao(page, "Previstos")).toHaveCount(0);
    await expect(opcao(page, "A confirmar")).toHaveCount(0);
  });

  test("conta bloqueada vê os horários a confirmar e não age", async ({ page }) => {
    await ir(page, "&filtro=a_confirmar&leitura=1");
    await expect(horario(page, "Beatriz Lima")).toBeVisible();
    await expect(page.locator('[data-tabela="lista"]').getByRole("button")).toHaveCount(0);
  });

  test("Atendido dá uma cobrança só", async ({ page }) => {
    await ir(page, "&filtro=a_confirmar");
    await horario(page, "Beatriz Lima").getByRole("button", { name: "Atendido" }).click();
    await dialogoNova(page).getByRole("button", { name: "Salvar", exact: true }).dblclick();
    await expect(horario(page, "Beatriz Lima")).toHaveCount(0);
    await filtrar(page, "Em aberto");
    await expect(page.locator('[data-financeiro="linha"]').filter({ hasText: "Beatriz Lima" }).filter({ hasText: "Retorno" })).toHaveCount(1);
  });

  test("Já incluso com uma cobrança fecha nela, com Desfazer", async ({ page }) => {
    await ir(page, "&filtro=a_confirmar");
    await abrirMais(page, "Beatriz Lima");
    await expect(incluir(page)).toContainText("Avaliação e limpeza");
    await expect(incluir(page)).toContainText("R$ 250,00");
    await incluir(page).click();
    await expect(horario(page, "Beatriz Lima")).toContainText("Já incluso");
    await expect(confirmacao(page)).toContainText("Marcado: já incluso");
    await horario(page, "Beatriz Lima").getByRole("button", { name: "Desfazer" }).click();
    await expect(horario(page, "Beatriz Lima").getByRole("button", { name: "Atendido" })).toBeVisible();
  });

  test("Já incluso com várias cobranças pergunta em qual", async ({ page }) => {
    await ir(page);
    await (await novaCobranca(page, "Beatriz", "9000")).getByRole("button", { name: "Salvar", exact: true }).click();
    await expect(dialogoNova(page)).toHaveCount(0);
    await filtrar(page, "A confirmar");
    await abrirMais(page, "Beatriz Lima");
    await expect(incluir(page)).toContainText("Escolher a cobrança");
    await incluir(page).click();
    const escolha = page.locator('[data-financeiro="escolher-cobranca"]');
    await expect(escolha.getByRole("listitem")).toHaveCount(2);
    await expect(escolha.getByRole("listitem").first()).toContainText("Serviço combinado");
    await expect(escolha.getByRole("listitem").first()).toContainText("R$ 90,00");
    await expect(escolha.getByRole("listitem").first()).toContainText("28/12/2026");
    await escolha.getByRole("button", { name: /Avaliação e limpeza/ }).click();
    await expect(horario(page, "Beatriz Lima")).toContainText("Já incluso");
  });

  test("sem cobrança ativa não há Já incluso; leitura das cobranças que falha pede nova tentativa", async ({ page }) => {
    await ir(page, "&filtro=a_confirmar");
    await abrirMais(page, "Pedro Alves");
    await expect(page.locator('[data-financeiro="sem-cobranca"]')).toBeVisible();
    await expect(incluir(page)).toHaveCount(0);
    await ir(page, "&filtro=a_confirmar&falha=leitura:lancamentos");
    await abrirMais(page, "Beatriz Lima");
    const menu = page.getByRole("menu");
    const tentar = page.getByRole("menuitem", { name: /^Tentar de novo/ });
    await expect(tentar).toBeVisible({ timeout: 15_000 });
    // offsetHeight: the menu enters with a scale, which boundingBox would catch halfway.
    const alturaDoMenu = () => menu.evaluate((el: HTMLElement) => el.offsetHeight);
    const altura = await alturaDoMenu();
    await tentar.click();
    await expect(incluir(page)).toContainText("Avaliação e limpeza");
    expect(await alturaDoMenu()).toBe(altura);
  });

  test("uma forma ativa já vem escolhida, e o limite 1 esconde as parcelas no cartão", async ({ page }) => {
    await ir(page, "&formas=cartao_credito&vezes=1");
    await registrar(linha(page, "Beatriz Lima")).click();
    await expect(dialogoReceber(page).getByRole("combobox", { name: "Forma de pagamento" })).toHaveText("Cartão de crédito");
    await expect(dialogoReceber(page).getByRole("combobox", { name: "Parcelas no cartão" })).toHaveCount(0);
    // Nothing was touched: it closes without asking.
    await page.keyboard.press("Escape");
    await expect(dialogoReceber(page)).toHaveCount(0);
    const d = await novaCobranca(page, "Pedro", "20000");
    await jaRecebido(d).click();
    await expect(d.getByRole("combobox", { name: "Forma de pagamento" })).toHaveText("Cartão de crédito");
    await d.getByRole("button", { name: "Salvar", exact: true }).click();
    await expect(confirmacao(page)).toContainText("pagamento de R$ 200,00 registrado");
  });
});
