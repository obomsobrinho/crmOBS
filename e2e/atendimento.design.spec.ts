import { test, expect } from "@playwright/test";

// Os cinco ajustes do atendimento pedidos em 19/09/2026, depois de o dono usar a
// tela redesenhada (`docs/plano-ajustes-atendimento.md`). Um describe por item,
// na ordem do plano. Roda sem login, na tela /design.
//
// Um arquivo só, e não espalhado pelos specs por tela, pelo mesmo motivo de
// `ajustes.design.spec.ts`: ele existe para a validação item a item. Depois de
// aprovado, cada teste pode migrar para o spec da tela a que pertence.

/**
 * Deixa as escritas do browser passarem sem banco.
 *
 * A /design monta os componentes REAIS com dado falso, então os callbacks da
 * conversa mandam PATCH de verdade para o Supabase, com um tenant que não
 * existe. Sem isto o PATCH volta em erro e o componente REVERTE o estado
 * otimista, que é exatamente o que este arquivo precisa observar. Devolver 204 é
 * o que o PostgREST devolve num update sem `Prefer: return=representation`.
 *
 * Devolve a lista de escritas, para o teste poder afirmar o que foi gravado e
 * não só o que a tela pintou: o item 5 é uma regra de BANCO, e checar só o
 * pixel deixaria passar uma tela que mente.
 */
async function interceptarEscritas(page: import("@playwright/test").Page) {
  const escritas: { tabela: string; corpo: string }[] = [];
  await page.route("**/rest/v1/**", async (route) => {
    const req = route.request();
    if (req.method() !== "PATCH") return route.fallback();
    const url = new URL(req.url());
    const corpo = req.postData() ?? "";
    // Abrir a conversa zera o contador de não lidas, e esse PATCH sai sozinho em
    // toda abertura. Ele não é gesto de ninguém, então não entra na lista: senão
    // toda asserção deste arquivo carregaria uma escrita que não tem nada a ver
    // com o que ela afirma, e a ordem dela dependeria de quando o efeito roda.
    if (!corpo.includes("unread_count")) {
      escritas.push({ tabela: url.pathname.split("/").pop() ?? "", corpo });
    }
    await route.fulfill({ status: 204, body: "" });
  });
  return escritas;
}

/**
 * Espera as escritas do gesto chegarem.
 *
 * ⚠️ A tela muda ANTES do banco, de propósito (as duas escritas são otimistas),
 * então afirmar a lista logo depois de ver o rótulo novo é uma corrida: com a
 * máquina ocupada, o segundo PATCH ainda estava no ar e o teste falhava sozinho.
 */
async function esperarEscritas(escritas: unknown[], quantas: number) {
  await expect.poll(() => escritas.length).toBe(quantas);
}

// ─────────────────────────────────────────────────────────────────────
// Item 1: a borda da conversa
//
// Começou como "a sombra de rolagem está bugada" (print de uma faixa cinza com
// borda acima da caixa de escrita) e terminou com AS DUAS SOMBRAS FORA. Três
// tentativas no mesmo dia, e vale registrar a conclusão em vez das variações:
//
// 1. Eram duas `box-shadow`, e `box-shadow` pinta para FORA do elemento: a do
//    cabeçalho caía sobre a faixa "O cliente quer", opaca e com borda própria.
// 2. Viraram um elemento absoluto por borda, dentro da área que rola. Parou de
//    invadir o vizinho e continuou lendo como risco.
// 3. Saíram as duas. Quem diz "tem mais conversa deste lado" é a DISSOLUÇÃO, e
//    ela já só aparece do lado que tem conteúdo escondido.
//
// ⚠️ A regra que sobrou, e é o que estes testes trancam: **um sinal por fato**, e
// **a dissolução tem que ser MAIOR que o item que ela dissolve**. Os dois testes
// medem PIXEL, e não classe: um teste que contasse classe passava com o defeito
// inteiro na tela, que foi como ele chegou até aqui.
// ─────────────────────────────────────────────────────────────────────
test.describe("Item 1: a conversa dissolve nas bordas, sem sombra nenhuma", () => {
  /** Rola a conversa para o meio, onde as duas bordas têm conteúdo escondido. */
  async function rolarAoMeio(page: import("@playwright/test").Page) {
    // `.first()`: a coluna do cliente também é um ScrollArea dentro do <main>.
    const viewport = page
      .locator('main [data-slot="scroll-area-viewport"]')
      .first();
    await expect(viewport).toBeVisible();
    // ⚠️ Esperar a máscara de CIMA aparecer antes de rolar. A conversa abre na
    // última mensagem, e quem pula para lá é um efeito de montagem: rolar antes
    // dele perde a rolagem, porque o efeito ainda vai jogar tudo para o fim.
    // A máscara já aplicada é o sinal de que a medida aconteceu.
    await expect
      .poll(() => viewport.evaluate((el) => getComputedStyle(el).maskImage))
      .toMatch(/linear-gradient/);
    await viewport.evaluate((el) => {
      el.scrollTop = Math.round((el.scrollHeight - el.clientHeight) / 2);
    });
    // No meio, a máscara dissolve os DOIS lados.
    await expect
      .poll(() => viewport.evaluate((el) => getComputedStyle(el).maskImage))
      .toMatch(/calc\(100% - \d+px\)/);
    return viewport;
  }

  test("não existe sombra de rolagem em borda nenhuma", async ({ page }) => {
    await page.goto("/design");
    await rolarAoMeio(page);

    // 1. Nenhum elemento de sombra sobrou, nem em cima nem embaixo.
    await expect(page.locator('[data-slot="sombra-rolagem"]')).toHaveCount(0);

    // 2. E nenhum vizinho da conversa desenha `box-shadow`. Era daí que o borrão
    //    saía, e são as superfícies opacas que ele sujava.
    const sombras = await page.evaluate(() => {
      const composer = document.querySelector("main form")!.closest("div")!;
      return [
        document.querySelector("main header")!,
        document.querySelector('[data-slot="conversa-entendimento"]')!,
        composer,
        document.querySelector('main [data-slot="scroll-area"]')!,
      ].map((e) => getComputedStyle(e).boxShadow);
    });
    for (const s of sombras) expect(s).toBe("none");
  });

  test("a dissolução é maior que o balão que ela dissolve", async ({ page }) => {
    await page.goto("/design");
    const viewport = await rolarAoMeio(page);

    const medido = await page.evaluate(() => {
      const vp = document.querySelector(
        'main [data-slot="scroll-area-viewport"]'
      ) as HTMLElement;
      const baloes = [
        ...document.querySelectorAll('[data-slot="conversa-balao"]'),
      ].map((b) => b.getBoundingClientRect().height);
      const mask = getComputedStyle(vp).maskImage;
      return {
        cima: Number(mask.match(/rgb\(0, 0, 0\) (\d+)px/)?.[1] ?? 0),
        baixo: Number(mask.match(/calc\(100% - (\d+)px\)/)?.[1] ?? 0),
        balaoMedio: Math.round(
          baloes.reduce((a, b) => a + b, 0) / (baloes.length || 1)
        ),
      };
    });

    // ⚠️ A REGRA, e não o número: o balão desta tela tem 65px em média e o padrão
    // do ScrollArea é 28px, que serve para lista de texto sobre superfície lisa.
    // Nessa distância o balão ainda está em quase metade da opacidade quando a
    // borda chega, então ele não dissolve, ele é FATIADO, com o corte reto no
    // meio de uma linha de texto. Foi o print que o dono mandou.
    expect(medido.balaoMedio).toBeGreaterThan(28);
    expect(medido.cima).toBeGreaterThan(medido.balaoMedio);
    expect(medido.baixo).toBeGreaterThan(medido.balaoMedio);
    // E as duas bordas recebem o MESMO tratamento, que foi o pedido do dono
    // depois de aprovar a de baixo: "aplique o mesmo no header".
    expect(medido.cima).toBe(medido.baixo);

    // A máscara dissolve o CONTEÚDO, não pinta cor por cima: é o que faz ela
    // funcionar igual sobre a textura de rede e sobre a superfície limpa.
    await expect(viewport).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  });

  test("só dissolve o lado que tem conteúdo escondido", async ({ page }) => {
    await page.goto("/design");
    const viewport = page
      .locator('main [data-slot="scroll-area-viewport"]')
      .first();
    // A conversa abre na última mensagem: em cima há conteúdo escondido e
    // embaixo não. Dissolver o fim sem nada atrás dele apagaria a última
    // mensagem sem motivo, que é decoração fingindo ser sinal.
    await expect
      .poll(() => viewport.evaluate((el) => getComputedStyle(el).maskImage))
      .toMatch(/^linear-gradient\(rgba\(0, 0, 0, 0\)/);
    await expect
      .poll(() => viewport.evaluate((el) => getComputedStyle(el).maskImage))
      .not.toMatch(/calc\(100% - \d+px\)/);

    // No topo, o contrário: nada escondido em cima, e o fim dissolve.
    await viewport.evaluate((el) => {
      el.scrollTop = 0;
    });
    await expect
      .poll(() => viewport.evaluate((el) => getComputedStyle(el).maskImage))
      .toMatch(/calc\(100% - \d+px\)/);
    await expect
      .poll(() => viewport.evaluate((el) => getComputedStyle(el).maskImage))
      .not.toMatch(/^linear-gradient\(rgba\(0, 0, 0, 0\)/);
  });
});
// ─────────────────────────────────────────────────────────────────────
// Item 2: filtro por período na lista de conversas
//
// "Não faz sentido eu querer ficar vendo todas as conversas." A lista abria com
// 48. O padrão passou a ser HOJE, com Hoje / 7 dias / Tudo.
//
// O mock de /design foi montado para este item: três conversas de hoje, uma
// esperando desde ontem, uma de 3 dias atrás e uma de 20.
// ─────────────────────────────────────────────────────────────────────
test.describe("Item 2: a lista abre em Hoje", () => {
  const periodo = (page: import("@playwright/test").Page, rotulo: string) =>
    page.locator('[data-slot="inbox-periodo-opcao"]', { hasText: rotulo });
  const itens = (page: import("@playwright/test").Page) =>
    page.locator('[data-slot="inbox-item"]');

  test("o padrão é Hoje, e trocar de janela muda o que a lista traz", async ({
    page,
  }) => {
    await page.goto("/design");
    await expect(periodo(page, "Hoje")).toHaveAttribute("data-ativo", "sim");
    // 3 de hoje mais a que espera desde ontem (ver o teste seguinte).
    await expect(itens(page)).toHaveCount(4);

    await periodo(page, "7 dias").click();
    await expect(itens(page)).toHaveCount(5);

    await periodo(page, "Tudo").click();
    await expect(itens(page)).toHaveCount(6);
  });

  test("quem espera por você NÃO some pelo filtro de tempo", async ({
    page,
  }) => {
    await page.goto("/design");
    // ⚠️ ESTA É A PARTE PERIGOSA DO ITEM, e o motivo de ela ter teste próprio.
    // A conversa com handoff aberto é de ONTEM, ou seja, está fora da janela
    // "Hoje". Ela aparece assim mesmo, senão o recorte esconde exatamente o que
    // o produto existe para não deixar esquecer.
    await expect(periodo(page, "Hoje")).toHaveAttribute("data-ativo", "sim");
    const espera = page.locator('[data-slot="inbox-estado"]').first();
    await expect(espera).toContainText(/^(agora|há \d+)/i);
    // E o grupo dela continua na tela, com a contagem.
    await expect(
      page.locator('[data-slot="inbox-grupo"]').first()
    ).toContainText(/Esperando você/i);
  });

  test("a contagem do chip bate com o que a lista mostra", async ({ page }) => {
    await page.goto("/design");
    // Chip dizendo 12 com três linhas na tela é a lista e o contador
    // discordando. A contagem passou a sair da janela, e não do total.
    for (const janela of ["Hoje", "7 dias", "Tudo"]) {
      await periodo(page, janela).click();
      const todas = page
        .locator('[data-slot="inbox-chip"]')
        .filter({ hasText: "Todas" });
      const texto = (await todas.innerText()).replace(/\s+/g, " ");
      const n = Number(texto.match(/(\d+)/)![1]);
      await expect(itens(page), janela).toHaveCount(n);
    }
  });

  test("a busca ignora a janela", async ({ page }) => {
    await page.goto("/design");
    // Quem digita um nome quer achar a pessoa, não filtrar por data: procurar
    // alguém e não encontrar porque a conversa é de três semanas atrás é a busca
    // mentindo. O 9412 é da conversa de 20 dias atrás, que "Hoje" esconde.
    await expect(periodo(page, "Hoje")).toHaveAttribute("data-ativo", "sim");
    await expect(page.getByText("Obrigado, era só isso mesmo")).toHaveCount(0);
    await page.getByPlaceholder("Buscar nome ou mensagem").fill("9412");
    await expect(page.getByText("Obrigado, era só isso mesmo")).toBeVisible();
  });

  test("o seletor não cria uma segunda fileira de controles", async ({
    page,
  }) => {
    await page.goto("/design");
    // ⚠️ A busca já subiu de lugar uma vez por causa disto: com controles que
    // reenvolvem acima dela, o cabeçalho pulava de altura conforme a fila
    // enchia. O seletor foi para a linha do TÍTULO, que era a única com folga.
    const mesmaLinha = await page.evaluate(() => {
      const sel = document
        .querySelector('[data-slot="inbox-periodo"]')!
        .getBoundingClientRect();
      const titulo = document
        .querySelector("aside h2")!
        .getBoundingClientRect();
      const busca = document
        .querySelector('input[aria-label="Buscar conversas e mensagens"]')!
        .getBoundingClientRect();
      return {
        cruzaOTitulo: sel.top < titulo.bottom && sel.bottom > titulo.top,
        acimaDaBusca: sel.bottom <= busca.top,
        larguraDoSeletor: sel.width,
      };
    });
    expect(mesmaLinha.cruzaOTitulo).toBe(true);
    expect(mesmaLinha.acimaDaBusca).toBe(true);
    // E cabe na coluna de 296px sem espremer o título.
    expect(mesmaLinha.larguraDoSeletor).toBeLessThan(160);
  });
});

// ─────────────────────────────────────────────────────────────────────
// Item 3: a edição dos dados do contato não parecia editável
//
// "Custei perceber que podia digitar ali." Os campos usavam a variante `limpo`
// do Input: texto puro até o clique. O ajuste é de AFFORDANCE, não de arranjo,
// então a tabela de pares de 18/09 (rótulo à esquerda, valor à direita, fio por
// linha) continua igual.
// ─────────────────────────────────────────────────────────────────────
test.describe("Item 3: os dados do contato parecem editáveis", () => {
  test("o campo convida, tem altura de controle e se acende ao passar e ao digitar", async ({ page }) => {
    // ⚠️ REESCRITO EM 23/12/2026 (Conversas v3, aprovada pelo dono): o campo perdeu a
    // moldura. O que diz "dá para escrever" é o convite, a linha que se acende ao passar
    // e o contorno da marca ao digitar.
    await page.goto("/design");
    const linhas = page.locator('[data-slot="painel-dado"]');
    await expect(linhas.first()).toBeVisible();
    const campos = await linhas.locator("input").evaluateAll((els) =>
      els.map((e) => ({
        rotulo: e.getAttribute("aria-label")!,
        altura: Math.round(e.getBoundingClientRect().height),
        cursor: getComputedStyle(e).cursor,
        marcador: (e as HTMLInputElement).placeholder,
      }))
    );
    expect(campos.length).toBeGreaterThan(0);
    for (const campo of campos) {
      expect(campo.altura, campo.rotulo).toBe(32);
      expect(campo.cursor, campo.rotulo).toBe("text");
      expect(campo.marcador, campo.rotulo).toMatch(/Adicionar|Nome do campo/);
    }
    const linha = linhas.first();
    await expect(linha).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await linha.hover();
    await expect(linha).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await linha.locator("input").last().focus();
    await expect(linha).toHaveCSS("box-shadow", /inset/);
  });

  test("criar campo é um botão que cria a linha", async ({ page }) => {
    // ⚠️ REESCRITO EM 23/12/2026: saiu o tracejado, entrou o botão de texto com o sinal de mais.
    await page.goto("/design");
    const botao = page.getByRole("button", { name: "Adicionar campo" });
    await expect(botao).toBeVisible();
    await expect(botao.locator("svg")).toHaveCount(1);
    const altura = await botao.evaluate((e) => e.getBoundingClientRect().height);
    expect(altura).toBeGreaterThanOrEqual(24);

    const antes = await page.locator('[data-slot="painel-dado"]').count();
    await botao.click();
    await expect(page.locator('[data-slot="painel-dado"]')).toHaveCount(antes + 1);
    await expect(page.getByPlaceholder("Nome do campo").last()).toBeVisible();
  });

  test("os valores começam todos na mesma margem", async ({ page }) => {
    // ⚠️ REESCRITO EM 23/12/2026: o valor passou para a esquerda, ao lado do rótulo, e o fio
    // por linha saiu. O que segura a leitura é a coluna fixa do rótulo.
    await page.goto("/design");
    const valores = page.locator('[data-slot="painel-dado"] input:last-of-type');
    await expect(valores.first()).toBeVisible();
    const x = await valores.evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().left)));
    expect(new Set(x).size).toBe(1);
    await expect(valores.first()).toHaveCSS("text-align", /left|start/);
  });
});

// ─────────────────────────────────────────────────────────────────────
// Item 4: atrás das mensagens não há desenho nenhum
//
// ⚠️ REESCRITO EM 23/12/2026. O fundo de rede neural de 19/09 saiu com a tela v3 aprovada:
// a conversa é o cartão liso. Ficam as duas garantias que valem sem ele: o respiro da caixa
// de escrita e o balão opaco.
// ─────────────────────────────────────────────────────────────────────
test.describe("Item 4: a conversa é o cartão liso", () => {
  for (const tema of ["light", "dark"]) {
    test(`nenhuma textura atrás das mensagens (${tema})`, async ({ page, context, baseURL }) => {
      await context.addCookies([{ name: "theme", value: tema, url: baseURL! }]);
      await page.goto("/design");
      await expect(page.locator('[data-slot="conversa-balao"]').first()).toBeVisible();
      await expect(page.locator('[data-slot="fundo-rede"], main pattern')).toHaveCount(0);
      // Lista, conversa e ficha são colunas do MESMO cartão: nenhuma tem fundo próprio.
      const fundos = await page.evaluate(() => {
        const cartao = document.querySelector('[data-tela="conversas"]')!;
        const cor = (e: Element) => getComputedStyle(e).backgroundColor;
        const vazia = "rgba(0, 0, 0, 0)";
        return {
          cartao: cor(cartao),
          colunas: [...cartao.querySelectorAll("aside, main")].map(cor).filter((c) => c !== vazia),
        };
      });
      expect(fundos.cartao).not.toBe("rgba(0, 0, 0, 0)");
      for (const cor of fundos.colunas) expect(cor).toBe(fundos.cartao);
    });
  }

  test("a caixa de escrita não nasce colada na linha de corte", async ({
    page,
  }) => {
    await page.goto("/design");
    // ⚠️ SUBSTITUI o teste "a sombra de baixo tem a largura de quem a projeta",
    // de 19/09 de manhã: aquela sombra não existe mais. O que ficou no lugar
    // dela é o respiro. Sem ele, a caixa branca começava no ponto exato em que a
    // conversa termina, e as duas coisas viravam uma linha só; com superfície
    // lisa entre elas, a mensagem acaba de se dissolver antes de a caixa
    // começar, e a caixa lê como algo que FLUTUA sobre a conversa.
    const medido = await page.evaluate(() => {
      const form = document.querySelector("main form")!.getBoundingClientRect();
      const bloco = document
        .querySelector("main form")!
        .closest("div")!
        .getBoundingClientRect();
      const area = document
        .querySelector('main [data-slot="scroll-area"]')!
        .getBoundingClientRect();
      return {
        respiroAcimaDaCaixa: Math.round(form.top - bloco.top),
        colaNaConversa: Math.round(form.top - area.bottom),
      };
    });
    expect(medido.respiroAcimaDaCaixa).toBeGreaterThanOrEqual(8);
    expect(medido.colaNaConversa).toBeGreaterThanOrEqual(8);
  });

  test("todo balão é opaco", async ({ page }) => {
    await page.goto("/design");
    // ⚠️ O contraste do texto é garantido por CONSTRUÇÃO, não por calibragem:
    // todo balão tem fundo OPACO. O
    // dia em que alguém puser um balão translúcido, este teste avisa.
    const fundos = await page
      .locator('[data-slot="conversa-balao"]')
      .evaluateAll((els) =>
        els.map((e) => getComputedStyle(e).backgroundColor)
      );
    expect(fundos.length).toBeGreaterThan(0);
    for (const cor of fundos) {
      const alfa = cor.startsWith("rgba") ? Number(cor.split(",")[3]) : 1;
      expect(alfa, cor).toBe(1);
    }
  });
});

// ─────────────────────────────────────────────────────────────────────
// Item 5: IA e humano não podem atender a mesma conversa
//
// A invariante "IA e pessoa nunca atendem a mesma conversa" já era a regra de
// EXIBIÇÃO (`quemAtende`, lib/crm.ts) e já valia no envio manual. O que faltava
// era valer no BANCO quando o gesto é atribuir ou religar a IA: dava para ter a
// conversa de alguém com a IA ligada, e a tela mostrava as duas coisas.
// ─────────────────────────────────────────────────────────────────────
test.describe("Item 5: IA e pessoa não atendem a mesma conversa", () => {
  test("religar a IA larga o responsável", async ({ page }) => {
    const escritas = await interceptarEscritas(page);
    await page.goto("/design");

    // Estado de partida do preview: alguém assumiu, a IA está pausada.
    // Tudo escopado no cabeçalho da conversa: a lista ao lado fala das mesmas
    // pessoas, e um locator solto acharia o rótulo dela.
    const cabecalho = page.locator("main header");
    const chave = cabecalho.getByRole("switch");
    await expect(chave).toContainText("IA pausada");
    await expect(cabecalho.getByRole("button", { name: "Você" })).toBeVisible();

    await chave.click();

    await expect(chave).toContainText("IA ligada");
    // E o responsável SAIU. Era o estado contraditório: a IA volta a responder e
    // a conversa continua marcada como de uma pessoa.
    await expect(
      cabecalho.getByRole("button", { name: "Assumir" })
    ).toBeVisible();
    await expect(cabecalho.getByRole("button", { name: "Você" })).toHaveCount(0);

    // Banco, e não só pixel: as duas escritas saíram, e a segunda zera o
    // responsável.
    await esperarEscritas(escritas, 2);
    expect(escritas.map((e) => e.tabela)).toEqual([
      "dados_cliente",
      "conversations",
    ]);
    expect(escritas[0].corpo).toContain("ativa");
    expect(JSON.parse(escritas[1].corpo)).toEqual({ assigned_user_id: null });
  });

  test("atribuir pausa a IA, inclusive para um colega", async ({ page }) => {
    const escritas = await interceptarEscritas(page);
    await page.goto("/design");

    // Pré-condição: a IA precisa estar LIGADA para o gesto de atribuir ter o que
    // pausar. É o mesmo clique do teste acima, e não uma variante de mock: com
    // a regra nova, "atribuído + IA ligada" não é mais um estado que o produto
    // consiga produzir para nascer na tela.
    const cabecalho = page.locator("main header");
    const chave = cabecalho.getByRole("switch");
    await chave.click();
    await expect(chave).toContainText("IA ligada");
    await esperarEscritas(escritas, 2);
    escritas.length = 0;

    // Transferir para um COLEGA, e não assumir para si: é o caso que surpreende,
    // e a regra é a mesma (a conversa passou a ser de uma pessoa).
    await cabecalho.getByRole("button", { name: "Assumir" }).click();
    await page.getByRole("menuitem", { name: "carlos" }).click();

    await expect(cabecalho.getByRole("button", { name: "carlos" })).toBeVisible();
    await expect(chave).toContainText("IA pausada");

    await esperarEscritas(escritas, 2);
    expect(escritas.map((e) => e.tabela)).toEqual([
      "conversations",
      "dados_cliente",
    ]);
    expect(JSON.parse(escritas[1].corpo)).toEqual({ atendimento_ia: "pause" });
  });

  test("soltar a conversa NÃO religa a IA", async ({ page }) => {
    const escritas = await interceptarEscritas(page);
    await page.goto("/design");

    // "Ninguém atende" é um estado LEGÍTIMO, e é o que a lista mostra como
    // dívida visível. Religar aqui transformaria soltar numa devolução
    // silenciosa para a IA, que é decisão de quem mexe na chave.
    const cabecalho = page.locator("main header");
    await cabecalho.getByRole("button", { name: "Você" }).click();
    await page.getByRole("menuitem", { name: "Soltar a conversa" }).click();

    await expect(
      cabecalho.getByRole("button", { name: "Assumir" })
    ).toBeVisible();
    await expect(cabecalho.getByRole("switch")).toContainText("IA pausada");
    await esperarEscritas(escritas, 1);
    expect(escritas.map((e) => e.tabela)).toEqual(["conversations"]);
  });
});

// ─────────────────────────────────────────────────────────────────────
// Ajustes de 21/09/2026: a conversa estava com pouca altura
//
// Dois pedidos do dono depois de validar a tela: "chat de conversa dá para
// diminuir um pouco o height, está bem grande" e "o header com a escrita 'o
// cliente quer' pode ter uma fonte menor um pouco, se ele ainda não disse talvez
// nem faça sentido aparecer".
//
// Medido antes: numa janela de 950, a caixa de escrita ocupava 259px (27% da
// coluna) e a faixa do entendimento gastava 49px para dizer "Ainda não disse".
// ─────────────────────────────────────────────────────────────────────
test.describe("21/09: a conversa ganhou altura", () => {
  test.use({ viewport: { width: 1600, height: 950 } });

  test("a faixa do entendimento NÃO existe quando a IA não entendeu nada", async ({
    page,
  }) => {
    await page.goto("/design?entendimento=nao");
    // ⚠️ O argumento que caiu: "dizer que ainda não concluiu nada é mais útil
    // que esconder o bloco". São 49px mais uma borda gastos para informar que
    // não há informação, no topo de toda conversa nova, que é justamente quando
    // a conversa é curta e a altura importa.
    await expect(
      page.locator('[data-slot="conversa-entendimento"]')
    ).toHaveCount(0);
    await expect(page.getByText("Ainda não disse")).toHaveCount(0);
  });

  test("com entendimento ela aparece, e a frase é um degrau menor", async ({
    page,
  }) => {
    await page.goto("/design");
    const faixa = page.locator('[data-slot="conversa-entendimento"]');
    await expect(faixa).toBeVisible();
    await expect(faixa).toContainText(/O cliente quer/i);

    // 13px (papel `apoio`) e não os 15 do desenho: pedido do dono. O peso 600
    // continua, que é o que impede a frase de pesar menos que o telefone do
    // cabeçalho, que era o motivo original dos 15.
    const frase = faixa.getByText("Remarcar de quinta para sexta à tarde");
    await expect(frase).toHaveCSS("font-size", "13px");
    await expect(frase).toHaveCSS("font-weight", "600");
  });

  test("a caixa de escrita parte de UMA linha e CRESCE com o texto", async ({
    page,
  }) => {
    await page.goto("/design");
    const campo = page.locator("main form textarea");
    await expect(campo).toBeVisible();

    // ⚠️ ATUALIZADO NO MESMO DIA: partia de duas linhas, e passou a partir de
    // UMA quando o campo entrou na mesma linha do clipe e do enviar (segundo
    // pedido do dono). Com os botões ao lado, o alvo de clique da linha já é
    // grande, e duas linhas vazias viraram altura reservada sem motivo.
    //
    // ⚠️ O teste mede a ALTURA, e não o atributo `rows`: quem manda no tamanho é
    // `field-sizing: content`, e `rows` sozinho passaria mesmo com a caixa presa
    // no pior caso, que é o defeito que este ajuste corrigiu.
    const vazio = await campo.evaluate((e) =>
      Math.round(e.getBoundingClientRect().height)
    );
    // 52px desde 23/12/2026: uma linha com o respiro da caixa nova.
    expect(vazio).toBeLessThanOrEqual(52);

    await campo.fill("uma\nduas\ntrês\nquatro\ncinco");
    await expect
      .poll(() =>
        campo.evaluate((e) => Math.round(e.getBoundingClientRect().height))
      )
      .toBeGreaterThan(vazio);

    // E volta: a caixa não fica esticada depois de a mensagem sair.
    await campo.fill("");
    await expect
      .poll(() =>
        campo.evaluate((e) => Math.round(e.getBoundingClientRect().height))
      )
      .toBe(vazio);
  });

  test("a conversa fica com mais altura que a caixa de escrita, com folga", async ({
    page,
  }) => {
    await page.goto("/design?entendimento=nao");
    const medido = await page.evaluate(() => {
      const area = document
        .querySelector('main [data-slot="scroll-area"]')!
        .getBoundingClientRect().height;
      const composer = document
        .querySelector("main form")!
        .closest("div")!
        .getBoundingClientRect().height;
      return { area: Math.round(area), composer: Math.round(composer), janela: window.innerHeight };
    });
    // A conversa é o conteúdo; a caixa de escrita é ferramenta. Antes deste
    // ajuste a ferramenta levava 27% da coluna o tempo inteiro, para uma
    // mensagem de WhatsApp que quase sempre cabe em uma linha.
    expect(medido.composer / medido.janela).toBeLessThan(0.25);
    expect(medido.area).toBeGreaterThan(medido.composer * 2.5);
  });
});

test.describe("23/09: a caixa de escrita no estilo da do Claude", () => {
  test.use({ viewport: { width: 1600, height: 950 } });

  test("campo em cima, e \"+\", modo e enviar na linha de baixo", async ({ page }) => {
    await page.goto("/design");
    // ⚠️ REESCRITO EM 23/09/2026. Em 21/09 a caixa era UMA linha (clipe, campo e
    // enviar lado a lado); o dono pediu a caixa do celular também no desktop, e
    // nela o campo ocupa a largura toda e os botões ficam numa linha embaixo.
    const medido = await page.evaluate(() => {
      const form = document.querySelector("main form")!;
      const r = (el: Element) => el.getBoundingClientRect();
      const campo = r(form.querySelector("textarea")!);
      const botoes = [...form.querySelectorAll("button")]
        .filter((b) => /Anexar|Enviar/.test(b.getAttribute("aria-label") ?? b.textContent ?? ""))
        .map((b) => r(b));
      return { campoBaixo: campo.bottom, topos: botoes.map((b) => b.top) };
    });
    expect(medido.topos.length).toBe(2);
    for (const t of medido.topos) expect(t).toBeGreaterThanOrEqual(medido.campoBaixo - 1);
  });

  test("o botão de enviar é roxo e diz o que faz em cada modo", async ({ page }) => {
    // ⚠️ REESCRITO EM 23/12/2026: era só ícone. A tela v3 escreve a ação, e o texto muda com
    // o modo, porque "Enviar" numa nota interna mentiria.
    await page.goto("/design");
    await page.waitForLoadState("networkidle");
    const form = page.locator("main form");
    for (const [aba, acao] of [["Responder", "Enviar"], ["Nota interna", "Salvar nota"], ["Orientar a IA", "Orientar"]]) {
      await form.getByRole("tab", { name: aba }).click();
      const botao = form.getByRole("button", { name: acao, exact: true });
      await expect(botao).toBeDisabled();
      await form.locator("textarea").fill("texto");
      await expect(botao).toBeEnabled();
      await expect(botao).toHaveAttribute("data-variant", "brand");
      await form.locator("textarea").fill("");
    }
  });
});

// ─────────────────────────────────────────────────────────────────────
// 21/09: apagar estágio arquivado
//
// "Na pipeline temos as colunas 'Teste e2e … renomeado', arquivadas, deveria
// poder apagar." Arquivar tirava da tela e deixava para sempre na lista de
// arquivados, que virou depósito: 63 estágios de teste em dois tenants, um por
// execução da suíte, porque nem o produto nem o teste tinham como apagar.
// ─────────────────────────────────────────────────────────────────────
test.describe("21/09: estágio arquivado pode ser apagado", () => {
  test("o apagar mora na lista de arquivados, e não na coluna viva", async ({
    page,
  }) => {
    await page.goto("/design/pipeline");
    await page.getByRole("button", { name: "Gerenciar estágios" }).click();
    await expect(page.getByText("Estágios do pipeline")).toBeVisible();

    // ⚠️ Só no arquivado. Apagar direto da coluna viva seria um clique entre a
    // pessoa e um estágio que some sem volta; arquivar primeiro é o passo que
    // torna a decisão deliberada, e o Restaurar fica ali do lado.
    await expect(page.getByRole("button", { name: "Apagar Perdido" })).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Apagar Fechado" })
    ).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Apagar Novo" })
    ).toHaveCount(0);
  });

  test("apagar tira o estágio da lista", async ({ page }) => {
    await page.goto("/design/pipeline");
    await page.getByRole("button", { name: "Gerenciar estágios" }).click();
    await page.getByRole("button", { name: "Apagar Perdido" }).click();
    await expect(page.getByRole("button", { name: "Apagar Perdido" })).toHaveCount(
      0
    );
    // A seção inteira some junto: lista de arquivados vazia é seção sem
    // conteúdo, e o produto não desenha caixa vazia.
    await expect(page.getByText("Arquivados")).toHaveCount(0);
  });
});
