import { test, expect } from "@playwright/test";

// Painel (redesenho de 27/08/2026). Roda sem login, em /design/painel, que
// renderiza a tela INTEIRA e na mesma ordem da tela real.
//
// Cada bloco aqui existe por um defeito que ACONTECEU. Não enfraquecer sem
// trocar por uma asserção mais forte.

/** Troca o tema pelo mesmo caminho da tela: cookie mais recarga. */
async function tema(
  page: import("@playwright/test").Page,
  valor: "light" | "dark"
) {
  await page.context().addCookies([
    { name: "theme", value: valor, url: "http://localhost" },
  ]);
  await page.goto("/design/painel");
}

/**
 * Clica numa aba do seletor de período DA OPERAÇÃO e espera a troca acontecer.
 * Escopo no bloco: o seletor vale para a operação inteira, com o "Por que a IA te
 * chamou" dentro dela (23/12/2026), e cada bloco manda no próprio período.
 */
async function periodo(
  page: import("@playwright/test").Page,
  rotulo: "Dia" | "Semana" | "Quinzena" | "Mês"
) {
  const aba = page.locator('[data-slot="painel-operacao"]').getByRole("tab", { name: rotulo, exact: true });
  await aba.click();
  await expect(aba).toHaveAttribute("aria-selected", "true");
}

test.describe("Painel: hierarquia de numeral", () => {
  test("os degraus de número, e a manchete é o maior", async ({ page }) => {
    // Abaixo de 1300 a manchete desce para 112.
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/design/painel");

    // O defeito que isto conserta: os dez números da tela usavam o MESMO
    // `text-display` (24px), e a manchete só se distinguia por cor de fundo.
    //
    // ⚠️ Os degraus são os da tela aprovada em 23/12/2026: 124 na manchete (Bebas
    // Neue) e 32 em todo indicador e no movimento. Não afrouxar sem medir a tela
    // aprovada de novo.
    const tamanhos = await page.evaluate(() => {
      const px = (e: Element) =>
        Math.round(parseFloat(getComputedStyle(e).fontSize));
      const vals = [...document.querySelectorAll('[data-slot="stat-valor"]')];
      const manchete = document
        .querySelector('[data-slot="stat"]')!
        .querySelector('[data-slot="stat-valor"]')!;
      // O numeral do movimento não é um `Stat`: entra na medição pelo próprio `data-slot`.
      const mov = document.querySelector(
        '[data-slot="painel-movimento-numero"]'
      )!;
      return {
        cartoes: [...new Set(vals.map(px))].sort((a, b) => a - b),
        manchete: px(manchete),
        movimento: px(mov),
        maior: Math.max(...vals.map(px)),
        fonte: getComputedStyle(manchete).fontFamily,
      };
    });

    expect(tamanhos.cartoes).toEqual([32, 124]);
    expect(tamanhos.manchete).toBe(124);
    expect(tamanhos.fonte).toMatch(/bebas/i);
    expect(tamanhos.manchete).toBe(tamanhos.maior);
    // O movimento usa o mesmo numeral do cartão: o degrau de 44 saiu em 23/12/2026.
    expect(tamanhos.movimento).toBe(32);
  });

  test("todo cartão diz de qual período é o número", async ({ page }) => {
    await page.goto("/design/painel");

    // O defeito real que isto mata: a tela mostrava "Leads qualificados 9"
    // (7 dias) ao lado de "19 leads qualificados em julho" (mês), com o período
    // escrito só no título da seção.
    const legendas = await page.evaluate(() =>
      [...document.querySelectorAll('[data-slot="stat"]')].map((s) =>
        (s.querySelector('[data-slot="stat-legenda"]')?.textContent ?? "").trim()
      )
    );

    expect(legendas.length).toBeGreaterThanOrEqual(4);
    expect(legendas.filter((l) => l === "")).toEqual([]);
    // Nos cartões da operação a legenda é para o leitor de tela; à vista, o período
    // está no subtítulo do bloco.
    await expect(page.locator('[data-slot="painel-operacao"]').getByText("Últimos 7 dias, comparados com o período anterior")).toBeVisible();
  });

  test("a mediana declara o tamanho da amostra", async ({ page }) => {
    await page.goto("/design/painel");
    // Mediana de 3 atendimentos e mediana de 138 não são o mesmo número, e o
    // cartão precisa dizer qual dos dois ele é.
    const cartao = page
      .locator('[data-slot="stat"]')
      .filter({ hasText: "Tempo da primeira resposta" })
      .first();
    await expect(cartao.locator('[data-slot="painel-amostra"]')).toHaveText(
      /^Metade dos \d+ atendimentos em até \S+\.$/
    );
  });
});

test.describe("Painel: cartões flutuando sobre o canvas", () => {
  for (const modo of ["dark", "light"] as const) {
    test(`no ${modo} o cartão fica ACIMA do fundo da página`, async ({ page }) => {
      await tema(page, modo);

      // No claro isto só funciona porque o painel deixou de ser um cartão
      // branco: `--s-bloco` claro é #f3f3f6, exatamente igual ao `--canvas`, e um
      // cartão `bloco` sobre o canvas ficaria invisível.
      const cores = await page.evaluate(() => {
        const g = (e: Element) => getComputedStyle(e).backgroundColor;
        return {
          canvas: getComputedStyle(document.body).backgroundColor,
          cartoes: [
            ...new Set(
              [...document.querySelectorAll('[data-slot="stat"]')]
                .map(g)
                // A variante `vazio` é tracejada e sem fundo de propósito.
                .filter((c) => c !== "rgba(0, 0, 0, 0)")
            ),
          ],
        };
      });

      expect(cores.cartoes.length).toBeGreaterThan(0);
      expect(cores.cartoes).not.toContain(cores.canvas);
    });
  }
});

test.describe("Painel: selo de variação", () => {
  test("resposta mais rápida é BOA notícia, mesmo o número tendo caído", async ({
    page,
  }) => {
    await page.goto("/design/painel");

    // É o erro clássico que a direção declarada em lib/delta.ts evita: o padrão
    // de qualquer dashboard é "subiu, verde", e no tempo de resposta menos é
    // melhor. O mock da semana cai de 21s para 8s.
    const selo = page.getByText(/mais rápido/);
    await expect(selo).toBeVisible();

    const classe = await selo.evaluate(
      (el) => (el.closest('[data-slot="badge"]') ?? el).className
    );
    expect(classe).toContain("text-ok-ink"); // verde = estado bom
  });

  test("base pequena sai em valor absoluto, não em porcentagem", async ({
    page,
  }) => {
    await page.goto("/design/painel");
    // No período "Dia" as bases são pequenas: "atendidas sem você" vai de 4 para
    // 6. "+50%" seria verdade aritmética e mentira de leitura, então sai "+2".
    //
    // ⚠️ Este teste mirava em "Pessoas novas", que era o cartão da seção "Está
    // crescendo?". Essa seção deixou de existir na rodada 3: o gráfico de
    // movimento responde a mesma pergunta, e o número de pessoas novas foi para
    // o rodapé dele. A regra testada (base abaixo de PISO_PERCENTUAL sai em
    // valor absoluto) é exatamente a mesma.
    await periodo(page, "Dia");
    const cartao = page
      .locator('[data-slot="stat"]')
      .filter({ hasText: "Atendidas sem você" });
    await expect(cartao.locator('[data-slot="badge"]')).toHaveText("+2");
  });

  test("volume nunca é vermelho, mesmo quando cai", async ({ page }) => {
    await page.goto("/design/painel");
    // Menos escalada pode ser a base ficando melhor, e mais escalada pode ser só
    // mais demanda. `direcao: "neutra"` é o que impede o dono de torcer pelo
    // número errado. O mock da semana cai de 12 para 9.
    const badge = page
      .locator('[data-slot="stat"]')
      .filter({ hasText: "Preferiu confirmar" })
      .locator('[data-slot="badge"]');
    await expect(badge).toHaveText("-25%");
    await expect(badge).not.toHaveClass(/danger/);
  });
});

test.describe("Painel: filtro de período", () => {
  test("os quatro períodos existem e trocam os números", async ({ page }) => {
    await page.goto("/design/painel");
    for (const r of ["Dia", "Semana", "Quinzena", "Mês"] as const) {
      await expect(
        page.locator('[data-slot="painel-operacao"]').getByRole("tab", { name: r, exact: true })
      ).toBeVisible();
    }

    const autonomia = page
      .locator('[data-slot="stat"]')
      .filter({ hasText: "Atendidas sem você" })
      .locator('[data-slot="stat-valor"]');

    await periodo(page, "Semana");
    await expect(autonomia).toHaveText("31");
    await periodo(page, "Mês");
    await expect(autonomia).toHaveText("112");
  });

  test("sem período anterior comparável, o selo SOME", async ({ page }) => {
    await page.goto("/design/painel");
    // É a regra de lib/delta.ts que impede variação inventada. No mock a
    // quinzena não tem período anterior medido.
    await periodo(page, "Quinzena");

    const operacao = page.locator('[data-slot="stat"]').filter({
      hasText:
        /Atendidas sem você|Tempo da primeira resposta|Preferiu confirmar|Pessoas novas/,
    });
    await expect(operacao.locator('[data-slot="badge"]')).toHaveCount(0);
    await expect(
      page.getByText("sem quinzena anterior completa").first()
    ).toBeVisible();
  });

  test("a legenda do cartão acompanha o período escolhido", async ({ page }) => {
    await page.goto("/design/painel");
    // TODO cartão diz de quando é o número, e o subtítulo do bloco também.
    const operacao = page.locator('[data-slot="painel-operacao"]');
    const legenda = operacao.locator('[data-slot="stat"]').filter({ hasText: "Atendidas sem você" }).locator('[data-slot="stat-legenda"]');

    await periodo(page, "Semana");
    await expect(legenda).toHaveText("últimos 7 dias");
    await periodo(page, "Dia");
    await expect(legenda).toHaveText("últimas 24 horas");
    await expect(operacao.getByText("Últimas 24 horas, comparadas com o mesmo dia da semana passada")).toBeVisible();
  });
});

test.describe("Painel: gráfico de hora dentro da manchete", () => {
  test("⚠️ a soma das partes sólidas É o número da manchete", async ({ page }) => {
    await page.goto("/design/painel");

    // ⚠️ A ASSERÇÃO MAIS IMPORTANTE DA TELA. A manchete diz "N mensagens
    // respondidas fora do horário" e as colunas sólidas são essas mesmas linhas,
    // hora a hora. Se as duas divergirem, o cliente confere no WhatsApp dele em
    // dez segundos e a tela inteira perde a credibilidade.
    //
    // Lê os `data-fora` em vez de medir pixel: altura de barra é proporcional ao
    // maior valor, não absoluta, então medir pixel não provaria a igualdade.
    const soma = await page
      .locator('[data-slot="painel-horas"] .painel-hora')
      .evaluateAll((hs) => hs.reduce((s, h) => s + Number((h as HTMLElement).dataset.fora ?? 0), 0));
    expect(soma).toBeGreaterThan(0);
    // Espera a contagem de entrada terminar: o valor é o do fim dela.
    await expect(page.locator('[data-slot="stat-valor"]').first()).toHaveText(String(soma));
  });

  test("são 24 colunas e as barras têm ALTURA de verdade", async ({ page }) => {
    await page.goto("/design/painel");

    // ⚠️ ESTE TESTE EXISTE POR UM DEFEITO MEDIDO EM PRODUÇÃO (27/08/2026): um
    // gráfico renderizou INVISÍVEL (coluna 1px, barra 0px), porque `items-end`
    // deixava a coluna com a altura do conteúdo e a barra, que tem altura em
    // porcentagem, resolvia para zero contra pai automático. O e2e da época
    // passava, porque contava colunas e nunca mediu uma barra.
    const m = await page.evaluate(() => {
      const raiz = document.querySelector('[data-slot="painel-horas"]')!;
      const alturas = [...raiz.querySelectorAll(".painel-hora > *")].map(
        (b) => b.getBoundingClientRect().height
      );
      return {
        colunas: raiz.querySelectorAll(".painel-hora").length,
        barras: alturas.length,
        maior: Math.max(...alturas),
        zeradas: alturas.filter((h) => h === 0).length,
      };
    });

    expect(m.colunas).toBe(24);
    expect(m.barras).toBeGreaterThan(0);
    expect(m.maior).toBeGreaterThan(10);
    expect(m.zeradas).toBe(0);
  });

  test("a legenda avisa que fim de semana conta como fora", async ({ page }) => {
    await page.goto("/design/painel");
    const g = page.locator('[data-slot="painel-horas"]');
    // Sem esta frase, uma parte sólida às 14h pareceria defeito: dentro ou fora
    // considera o DIA DA SEMANA, não só a hora.
    await expect(g.getByText("Fim de semana conta como fechada", { exact: false })).toBeVisible();
    // Feriado NÃO entra: a conta de "fora do horário" olha o dia da semana e a hora.
    await expect(g).not.toContainText(/feriado/i);
    await expect(g.getByText("Aberta, 8h às 18h")).toBeVisible();
  });

  test("uma mesma hora empilha as duas partes", async ({ page }) => {
    await page.goto("/design/painel");
    // A pilha é a peça central: a hora comercial tem risquinho em cima e
    // sólido embaixo (o sólido vem do fim de semana). Se nenhuma hora tivesse as duas, o
    // gráfico seria só duas faixas e a legenda não faria sentido.
    const empilhadas = await page.evaluate(
      () =>
        [
          ...document.querySelectorAll(
            '[data-slot="painel-horas"] .painel-hora'
          ),
        ].filter(
          (h) =>
            Number((h as HTMLElement).dataset.fora ?? 0) > 0 &&
            Number((h as HTMLElement).dataset.dentro ?? 0) > 0
        ).length
    );
    expect(empilhadas).toBeGreaterThan(0);
  });
});

test.describe("Painel: movimento", () => {
  test("cada dia é uma coluna: a IA sólida, o time em risquinho, e a legenda soma os dias", async ({
    page,
  }) => {
    await page.goto("/design/painel");
    const secao = page.locator('[data-slot="painel-movimento"]');
    await expect(secao).toBeVisible();

    const m = await secao.locator(".painel-dia").evaluateAll((dias) => ({
      ia: dias.reduce((s, d) => s + Number((d as HTMLElement).dataset.ia), 0),
      time: dias.reduce((s, d) => s + Number((d as HTMLElement).dataset.time), 0),
      comTime: dias.filter((d) => Number((d as HTMLElement).dataset.time) > 0).length,
      risquinhos: dias.filter((d) => d.querySelector(".painel-risquinho")).length,
      menor: Math.min(...dias.flatMap((d) => [...d.children].map((c) => c.getBoundingClientRect().height))),
    }));
    // O time se distingue pela textura, não por uma segunda cor.
    expect(m.risquinhos).toBe(m.comTime);
    expect(m.comTime).toBeGreaterThan(0);
    expect(m.menor).toBeGreaterThan(0);
    const legenda = secao.locator('[data-slot="painel-movimento-legenda"]');
    await expect(legenda).toContainText(`${m.ia} respondidas pela IA`);
    await expect(legenda).toContainText(`${m.time} pelo time`);
  });

  test("a dica aparece no mouse e nas setas do teclado, e Esc a fecha", async ({ page }) => {
    await page.goto("/design/painel");
    const secao = page.locator('[data-slot="painel-movimento"]');
    const dica = page.locator('[data-slot="painel-dica"]');
    await secao.locator(".painel-dia").nth(12).hover();
    await expect(dica).toContainText("8 pela IA");
    await expect(dica).toContainText("2 pelo time");
    await page.mouse.move(2, 2);
    await expect(dica).toHaveCount(0);
    await secao.locator('[data-slot="painel-movimento-grafico"]').focus();
    await page.keyboard.press("Home");
    await expect(dica).toContainText("2 pela IA");
    await page.keyboard.press("Escape");
    await expect(dica).toHaveCount(0);
  });

  test("o rodapé traz pico, média e menor dia", async ({ page }) => {
    await page.goto("/design/painel");
    const secao = page.locator('[data-slot="painel-movimento"]');
    await expect(secao.getByText(/Pico de \d+/)).toBeVisible();
    await expect(secao.getByText(/média de [\d,]+ por dia/)).toBeVisible();
    await expect(secao.getByText(/Menor dia \d+/)).toBeVisible();
  });

  test("o seletor de 14 e 30 dias troca o número de pontos", async ({
    page,
  }) => {
    await page.goto("/design/painel");
    const secao = page.locator('[data-slot="painel-movimento"]');

    await expect(secao.locator(".painel-dia")).toHaveCount(14);
    await secao.getByRole("tab", { name: "30 dias" }).click();
    await expect(secao.locator(".painel-dia")).toHaveCount(30);
  });

  test("um dia sem movimento aparece, em vez de sumir do eixo", async ({
    page,
  }) => {
    await page.goto("/design/painel");
    // O buraco É a informação (um dia sem conversa). Se a série pulasse o dia, o
    // eixo encurtaria e o vale desapareceria.
    const secao = page.locator('[data-slot="painel-movimento"]');
    await expect(secao.locator('.painel-dia[data-ia="0"][data-time="0"]')).toHaveCount(1);
    await expect(secao.locator(".painel-dia-zero")).toHaveCount(1);
  });

  test("nada de biblioteca de gráfico", async ({ page }) => {
    await page.goto("/design/painel");
    const secao = page.locator('[data-slot="painel-movimento"]');
    // As colunas são da casa: biblioteca pesaria na rota e brigaria com o risquinho.
    await expect(secao.locator("canvas, .recharts-wrapper")).toHaveCount(0);
    await expect(secao.locator('[data-slot="painel-movimento-grafico"]')).toHaveCount(1);
  });
});

test.describe("Painel: a fila", () => {
  test("mostra a IDADE da espera e leva para algum lugar", async ({ page }) => {
    await page.goto("/design/painel");
    // "3" é uma fila; "a mais antiga há 12 minutos" é um problema. A idade é a
    // informação, e é ela que transforma relatório em tarefa.
    const fila = page.locator('[data-slot="painel-fila"]').first();
    await expect(fila).toContainText("3");
    await expect(fila).toContainText("pessoas esperando você");
    await expect(fila).toContainText("A mais antiga há 12 minutos");
    await expect(
      fila.getByRole("link", { name: /Ver quem está esperando/ })
    ).toBeVisible();
  });

  test("fica no TOPO, ao lado da saudação e antes da manchete", async ({ page }) => {
    await page.goto("/design/painel");
    const fila = (await page.locator('[data-slot="painel-fila"]').boundingBox())!;
    const saudacao = (await page.getByRole("heading", { level: 1 }).boundingBox())!;
    const manchete = (await page.locator("[data-manchete]").boundingBox())!;
    expect(fila.x).toBeGreaterThanOrEqual(saudacao.x + saudacao.width);
    expect(fila.y + fila.height).toBeLessThanOrEqual(manchete.y);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(/^(Bom dia|Boa tarde|Boa noite), Ótica Vision$/);
  });

  test("o botão só vira âmbar depois do limiar", async ({ page }) => {
    // ⚠️ Os dois estados juntos só existem na rota de estados de borda: a tela
    // real mostra um por vez.
    await page.goto("/design/painel-estados");
    // Botão âmbar em toda fila ensinaria a ignorá-lo. O limiar é uma constante
    // nomeada (ESPERA_AVISO_MS), porque veio da ferramenta de desenho.
    const filas = page.locator('[data-slot="painel-fila"][data-urgente]');
    await expect(filas.filter({ hasText: "há 6 horas" })).toHaveAttribute(
      "data-urgente",
      "sim"
    );
    await expect(filas.filter({ hasText: "Ninguém está esperando" })).toHaveAttribute(
      "data-urgente",
      "nao"
    );
  });

  test("a fila não tem selo de variação", async ({ page }) => {
    await page.goto("/design/painel");
    // É foto de AGORA, não período: comparar "agora" com "agora da semana
    // passada" não significa nada.
    const fila = page.locator('[data-slot="painel-fila"]').first();
    await expect(fila.locator('[data-slot="badge"]')).toHaveCount(0);
  });

  test("zero é um presente, não uma tela vazia", async ({ page }) => {
    await page.goto("/design/painel-estados");
    await expect(
      page.getByText("Ninguém está esperando você agora.")
    ).toBeVisible();
  });
});

test.describe("Painel: blocos sem dado ainda", () => {
  test("⚠️ bloco sem dado não aparece, nem com XX", async ({ page }) => {
    // O eixo do produto é que a IA não inventa. Até 23/12/2026 os blocos sem medição
    // apareciam com "XX"; desde então eles simplesmente não estão na tela.
    for (const rota of ["/design/painel", "/design/painel-estados"]) {
      await page.goto(rota);
      await expect(page.locator('[data-em-breve], [data-slot="painel-assuntos"]')).toHaveCount(0);
      await expect(page.locator("body")).not.toContainText(/\bXX\b|Em breve|Objeções|Assuntos em alta/);
    }
  });
});

test.describe("Painel: os balões e a rosca", () => {
  test("um balão por conversa até 60, em proporção acima disso, e a legenda avisa", async ({ page }) => {
    await page.goto("/design/painel");
    const cartao = page.locator('[data-slot="stat"]').filter({ hasText: "Atendidas sem você" });
    const baloes = cartao.locator('[data-slot="painel-baloes"]');
    await expect(baloes.locator('[data-quem="ia"]')).toHaveCount(31);
    await expect(baloes.locator('[data-quem="time"]')).toHaveCount(11);
    await expect(cartao).not.toContainText("Em proporção");
    // Nenhum balão some para fora da caixa.
    await expect
      .poll(() =>
        baloes.evaluate((el) => {
          const c = el.getBoundingClientRect();
          return [...el.children].map((b) => b.getBoundingClientRect()).filter((b) => b.bottom > c.bottom + 1 || b.height < 4).length;
        })
      )
      .toBe(0);
    await periodo(page, "Mês");
    await expect(baloes.locator("[data-quem]")).toHaveCount(40);
    await expect(cartao).toContainText("Em proporção: 40 balões para 151 conversas");
    // 1 conversa com o time em 151 ainda deixa um balão.
    await page.goto("/design/painel-estados");
    await expect(page.locator('[data-slot="painel-baloes"] [data-quem="time"]')).toHaveCount(1);
  });

  test("a rosca tem no máximo cinco fatias e a soma é o total", async ({ page }) => {
    await page.goto("/design/painel-estados");
    const bloco = page.locator('[data-slot="painel-motivos"]');
    const itens = await bloco.locator("[data-motivo]").evaluateAll((els) => els.map((e) => [e.getAttribute("data-motivo"), Number(e.getAttribute("data-n"))] as const));
    expect(itens.length).toBeLessThanOrEqual(5);
    expect(itens.at(-1)![0]).toBe("sem");
    expect(itens.map(([k]) => k)).toContain("outros");
    await expect(bloco.locator('[data-slot="painel-motivos-total"]')).toContainText(String(itens.reduce((s, [, n]) => s + n, 0)));
    await expect(bloco.locator("circle")).toHaveCount(itens.length);
  });
});

test.describe("Painel: prova de que a IA não inventa", () => {
  test("a contenção é apresentada como escolha, não como falha", async ({
    page,
  }) => {
    await page.goto("/design/painel");
    const cartao = page
      .locator('[data-slot="stat"]')
      .filter({ hasText: "Preferiu confirmar" });
    await expect(cartao).toHaveCount(1);
    // O verbo carrega tudo: "preferiu confirmar" é integridade, "não soube" é
    // pedido de reembolso.
    await expect(cartao).toContainText("em vez de chutar");
  });

  test("nada na tela acusa a IA de não saber", async ({ page }) => {
    await page.goto("/design/painel");
    // `action = 'pausar'` também dispara por política, não só por buraco de
    // conhecimento. Chamar isso de "não soube responder" seria overclaim.
    const texto = await page.locator("body").innerText();
    expect(texto).not.toContain("não soube");
  });

  test("a resposta do agente aparece na íntegra, com para quem e quanto demorou", async ({
    page,
  }) => {
    await page.goto("/design/painel");
    const secao = page.locator('[data-slot="painel-ultima-resposta"]');
    await expect(secao).toBeVisible();
    await expect(secao).toContainText("A avaliação com o time é sem custo");
    await expect(secao).toContainText("Marcela A., às 21h34");
    await expect(secao).toContainText("9 segundos depois · fora do horário");
    // ⚠️ O n8n grava um turno de duas mensagens numa linha só, unido por " | ",
    // e o painel era o último lugar que ainda mostrava o pipe na tela.
    await expect(secao).not.toContainText(" | ");
  });
});

test.describe("Painel: cada bloco manda no próprio período", () => {
  test("não existe seletor global nem aviso de que algo não o segue", async ({
    page,
  }) => {
    await page.goto("/design/painel");

    // ⚠️ O aviso escrito "não segue o seletor" era o SINTOMA de o controle estar
    // no lugar errado. Com o seletor dentro de cada bloco, ele deixou de ser
    // necessário, e reintroduzir o texto significaria que o global voltou.
    const texto = await page.locator("body").innerText();
    expect(texto).not.toMatch(/não segue o seletor/i);

    // Dois seletores independentes: o da operação (4 períodos) e o do movimento
    // (14 e 30 dias). Cada um dentro do próprio bloco.
    await expect(
      page.locator('[data-slot="painel-operacao"]').getByRole("tablist")
    ).toHaveCount(1);
    await expect(
      page.locator('[data-slot="painel-movimento"]').getByRole("tablist")
    ).toHaveCount(1);
  });

  test("trocar o período da operação NÃO mexe na manchete", async ({ page }) => {
    await page.goto("/design/painel");
    const manchete = page.locator('[data-slot="stat-valor"]').first();
    // Depois da contagem de entrada.
    await expect(manchete).toHaveText("213");

    await periodo(page, "Mês");
    // A frase mais forte da tela é mês fechado mais acumulado, e não pode
    // encolher com um clique em outro bloco.
    await expect(manchete).toHaveText("213");
  });
});

test.describe("Painel: escrita", () => {
  test("não usa travessão em texto visível", async ({ page }) => {
    await page.goto("/design/painel");
    const texto = await page.locator("body").innerText();
    expect(texto).not.toMatch(/[—–]/);
  });

  test("nenhum texto fixo assume um único segmento", async ({ page }) => {
    await page.goto("/design/painel");
    // Os clientes têm advogado, pediatra, barbeiro, engenheiro, clínica e comércio.
    // Quem carrega a linguagem do segmento é o preset, nunca a tela.
    const texto = await page.locator("body").innerText();
    expect(texto).not.toMatch(/\bconsulta\b/i);
    expect(texto).not.toMatch(/\bpaciente/i);
    expect(texto).not.toMatch(/\bagendamento/i);
  });
});
