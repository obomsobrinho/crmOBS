import { test, expect } from "@playwright/test";

// Testes de fumaça das telas /design (sem login, sem banco). Garantem que a UT
// renderiza e os elementos-chave da Fase 1 existem.

test.describe("Equipe (/design/equipe)", () => {
  test("mostra convite, membros e papéis", async ({ page }) => {
    await page.goto("/design/equipe");
    await expect(page.getByRole("heading", { name: "Equipe" })).toBeVisible();
    await expect(page.getByText("Convidar por e-mail")).toBeVisible();
    await expect(page.getByText("ana.dona@oticavision.com")).toBeVisible();
    await expect(page.getByText("carlos.silva@oticavision.com")).toBeVisible();
    // Badge de papel (span do membro, não a <option> escondida do select).
    await expect(
      page.locator("span").filter({ hasText: /^Dono$/ }).first()
    ).toBeVisible();
    await expect(
      page.locator("span").filter({ hasText: /^Atendente$/ }).first()
    ).toBeVisible();
  });
});

test.describe("Inbox (/design)", () => {
  test("mostra atribuição, tags, notas e filtros", async ({ page }) => {
    await page.goto("/design");
    // A seção "Atendimento" saiu do painel de contexto na migração de UI: quem
    // atende virou um chip no cabeçalho da conversa, e ter os dois era a mesma
    // decisão em dois lugares. O que ficou é o chip, que abre o seletor.
    await expect(
      page.getByRole("button", { name: /Você|Ninguém assumiu ainda/ }).first()
    ).toBeVisible();
    // ⚠️ ATUALIZADO EM 18/09/2026, ao aplicar o desenho da coluna do cliente.
    // Este teste exigia um rótulo "Tags" visível, que era a segunda faixa do
    // cabeçalho da conversa. No desenho aprovado as tags são chips na coluna do
    // cliente e NÃO têm rótulo: um chip colorido com o nome dentro já diz o que
    // é, e o rótulo gastava largura numa coluna de 292px. O que prova que a
    // seção continua existindo é o convite a preencher.
    await expect(
      page.getByRole("button", { name: "+ tag" })
    ).toBeVisible();
    // "Notas internas" virou só "Notas" no painel, e escrever nota passou a ser
    // uma aba do campo de escrita, em vez de um formulário próprio.
    await expect(page.getByText("Notas", { exact: true })).toBeVisible();
    // Desde 23/09/2026 o modo "Nota interna" mora na pílula do modo, e não numa aba.
    await expect(page.locator('[data-slot="composer-modo"]')).toBeVisible();
    // Os filtros viraram CHIPS em 18/09/2026, no lugar do menu suspenso: o menu
    // escondia a contagem, e dava para ter três conversas esperando por você sem
    // nada na tela dizendo isso. "Precisa de você" virou "Esperando", o mesmo
    // nome do grupo da lista.
    await expect(page.getByRole("button", { name: /Todas/ })).toBeVisible();
    await expect(
      page.getByRole("button", { name: /Esperando/ })
    ).toBeVisible();
  });

  test("busca por nome filtra a lista", async ({ page }) => {
    await page.goto("/design");
    await expect(page.getByRole("link", { name: /Franck/ })).toBeVisible();
    await page.getByPlaceholder("Buscar nome ou mensagem").fill("franck");
    await expect(page.getByRole("link", { name: /Franck/ })).toBeVisible();
    // "Olá, vim pelo qr code!" é de outra conversa; deve sumir no filtro.
    await expect(page.getByText("Olá, vim pelo qr code!")).toHaveCount(0);
  });

  test("contato é editado no lugar, sem passo de abrir formulário", async ({
    page,
  }) => {
    await page.goto("/design");
    // A migração tirou o botão "Editar" que trocava a lista por um formulário
    // com Cancelar e Salvar: eram três cliques para corrigir uma letra. Agora
    // cada linha é o próprio campo e grava ao perder o foco.
    await expect(page.getByRole("button", { name: "Editar" })).toHaveCount(0);
    // ⚠️ ATUALIZADO EM 19/09/2026: o marcador do campo de nome era "Como você
    // chama este contato". Ele descrevia em vez de convidar, e não cabia num
    // campo de 145px. Virou "Adicionar nome", junto com a correção de
    // affordance do item 3 (`e2e/atendimento.design.spec.ts`). O que este teste
    // afirma continua sendo o mesmo: o campo já está na tela, sem passo de abrir
    // formulário.
    await expect(page.getByPlaceholder("Adicionar nome")).toBeVisible();
    // Sem Cancelar e Salvar: gravar ao perder o foco é o que tirou os cliques.
    await expect(page.getByRole("button", { name: "Salvar" })).toHaveCount(0);
  });
});

// ─────────────────────────────────────────────────────────────
// COLUNA DO CLIENTE, desenho aprovado de 18/09/2026.
//
// Estes testes travam o que o desenho PEDE e o código anterior não fazia. Cada
// um nasceu de uma divergência real entre a prancha e a tela, e não de uma
// leitura genérica de "ficou parecido": o dono comparou as duas e a frase foi
// "você nem alterou nada aqui".
// ─────────────────────────────────────────────────────────────
test.describe("Coluna do cliente (/design)", () => {
  // A coluna é a última <aside> da tela; a primeira é a lista de conversas.
  const coluna = (page: import("@playwright/test").Page) =>
    page.locator("aside").last();

  test("os dois números de contexto são cartões, e não uma linha de rodapé", async ({
    page,
  }) => {
    await page.goto("/design");
    const cartoes = coluna(page).locator('[data-slot="painel-metrica"]');
    await expect(cartoes).toHaveCount(2);
    await expect(cartoes.first()).toContainText("Cliente desde");
    await expect(cartoes.nth(1)).toContainText("Mensagens");
    // O valor fica ACIMA do rótulo, e é ele que tem o peso. Sem esta asserção o
    // teste passaria com os dois na mesma linha, que é o formato antigo.
    const ordem = await cartoes.first().evaluate((el) => {
      const [valor, rotulo] = [...el.children] as HTMLElement[];
      return {
        valorEmCima:
          valor.getBoundingClientRect().top < rotulo.getBoundingClientRect().top,
        pesoValor: getComputedStyle(valor).fontWeight,
        pesoRotulo: getComputedStyle(rotulo).fontWeight,
      };
    });
    expect(ordem.valorEmCima).toBe(true);
    expect(Number(ordem.pesoValor)).toBeGreaterThan(Number(ordem.pesoRotulo));

    // ⚠️ E A LINHA DE RODAPÉ NÃO PODE VOLTAR. Ela dizia exatamente o mesmo
    // ("Cliente desde 20 jul · 68 mensagens") no pé da coluna, e ter as duas
    // seria o mesmo número duas vezes na mesma tela. O desenho ainda traz essa
    // linha, mas com `margin-top:auto` dentro de um `overflow:hidden`: medida no
    // navegador, ela cai fora da altura da coluna e nunca aparece.
    await expect(
      coluna(page).getByText(/Cliente desde .* · \d+ mensage/)
    ).toHaveCount(0);
  });

  test("o cadastro é uma tabela de pares, com o valor alinhado à direita", async ({
    page,
  }) => {
    await page.goto("/design");
    const linhas = coluna(page).locator('[data-slot="painel-dado"]');
    await expect(linhas.first()).toBeVisible();

    const medida = await linhas.first().evaluate((el) => {
      const rotulo = el.querySelector("span") as HTMLElement;
      const valor = el.querySelector("input") as HTMLInputElement;
      return {
        larguraRotulo: Math.round(rotulo.getBoundingClientRect().width),
        alinhamento: getComputedStyle(valor).textAlign,
        // O fio que fecha a linha é o que faz o bloco ler como cadastro.
        fio: getComputedStyle(el).borderBottomWidth,
      };
    });
    // 86px, medido no desenho. É a coluna fixa que alinha todos os rótulos.
    expect(medida.larguraRotulo).toBe(86);
    // ⚠️ O alinhamento à direita é o ponto do bloco: os valores formam uma
    // segunda margem, e dá para comparar um com o outro sem atravessar o
    // rótulo. Antes eles nasciam colados no rótulo, cada um começando num lugar.
    expect(medida.alinhamento).toBe("right");
    expect(medida.fio).not.toBe("0px");
  });

  test("as tags saíram do cabeçalho da conversa e moram na coluna do cliente", async ({
    page,
  }) => {
    await page.goto("/design");
    // O convite a preencher existe, e existe DENTRO da coluna.
    const maisTag = coluna(page).getByRole("button", { name: "+ tag" });
    await expect(maisTag).toBeVisible();
    // ⚠️ E não existe em mais lugar nenhum da tela. O cabeçalho da conversa
    // tinha uma segunda faixa só para hospedar as tags, com um rótulo "TAGS" e
    // um botão "Adicionar"; o desenho aprovado tem cabeçalho de uma linha só.
    await expect(page.getByRole("button", { name: "+ tag" })).toHaveCount(1);
    await expect(page.getByText("Tags", { exact: true })).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Adicionar", exact: true })
    ).toHaveCount(0);

    // O chip abre o seletor no lugar, sem tirar a pessoa da conversa.
    await maisTag.click();
    await expect(coluna(page).getByPlaceholder("Nova tag")).toBeVisible();
  });

  test("cada bloco abre com rótulo em caixa alta e um filete até a borda", async ({
    page,
  }) => {
    await page.goto("/design");
    // É o filete que separa um bloco do outro agora que a coluna deixou de ter
    // uma borda entre seções. Sem ele o rótulo fica boiando sobre a lista.
    for (const nome of ["Dados", "Notas"]) {
      const rotulo = coluna(page).getByText(nome, { exact: true });
      await expect(rotulo).toBeVisible();
      const estilo = await rotulo.evaluate((el) => {
        const c = getComputedStyle(el);
        const fio = el.nextElementSibling as HTMLElement;
        // O que vem depois do filete na mesma linha (a contagem "1 de 3
        // preenchidos" do bloco Dados, desde 30/09/2026) não conta como sobra.
        const depois = fio.nextElementSibling as HTMLElement | null;
        const linha = el.parentElement!.getBoundingClientRect();
        const f = fio.getBoundingClientRect();
        return {
          caixaAlta: c.textTransform,
          tamanho: c.fontSize,
          fioLargura: Math.round(f.width),
          fioAltura: Math.round(f.height),
          sobra: Math.round(linha.right - f.right - (depois ? depois.getBoundingClientRect().width : 0)),
        };
      });
      expect(estilo.caixaAlta).toBe("uppercase");
      // Piso da interface, e o papel `rotulo` da casa.
      expect(estilo.tamanho).toBe("12px");
      expect(estilo.fioAltura).toBe(1);
      // Ocupa o resto da linha, e não um traço decorativo de 20px.
      expect(estilo.fioLargura).toBeGreaterThan(60);
      expect(estilo.sobra).toBeLessThanOrEqual(8);
    }
  });

  test("o telefone é o endereço de WhatsApp: ponto e tinta verdes, e leva ao wa.me", async ({
    page,
  }) => {
    await page.goto("/design");
    const tel = coluna(page).locator('[data-slot="painel-telefone"]');
    await expect(tel).toHaveAttribute("href", /wa\.me\//);
    // `human-ink` (o papel de TINTA do verde), nunca `human-fill`. Era cinza de
    // rodapé, do mesmo peso da hora da última mensagem.
    const cor = await tel.evaluate((el) => getComputedStyle(el).color);
    const verde = await page.evaluate(() =>
      getComputedStyle(document.documentElement)
        .getPropertyValue("--human-ink")
        .trim()
    );
    // Compara pelo token, e não por um hex escrito no teste: assim o teste não
    // vira um segundo lugar onde a cor está declarada.
    const paraRgb = async (hex: string) =>
      page.evaluate((h) => {
        const d = document.createElement("div");
        d.style.color = h;
        document.body.append(d);
        const c = getComputedStyle(d).color;
        d.remove();
        return c;
      }, hex);
    expect(cor).toBe(await paraRgb(verde));
  });

  test("não usa travessão em texto visível", async ({ page }) => {
    await page.goto("/design");
    const texto = (await coluna(page).innerText()) ?? "";
    expect(texto).not.toContain("—");
    expect(texto).not.toContain("–");
  });
});

test.describe("Agente (/design/agente)", () => {
  test("renderiza as três abas mais a saída para o modo avançado", async ({
    page,
  }) => {
    await page.goto("/design/agente");
    // As abas agora são as três SEÇÕES do formulário, e trocam conteúdo de
    // verdade. O par guiado/avançado deixou de ser aba em 28/08/2026: as três
    // abas são recortes do MESMO formulário e o avançado é outro formulário, e
    // misturar os dois sentidos numa faixa só fazia "prompt à mão" parecer mais
    // uma seção da configuração guiada.
    await expect(page.getByRole("tab", { name: "Quem atende" })).toBeVisible();
    await expect(page.getByRole("tab", { name: "O que ele sabe" })).toBeVisible();
    await expect(
      page.getByRole("tab", { name: "O que ele pode fazer" })
    ).toBeVisible();

    await expect(page.getByRole("tab", { name: "Guiado" })).toHaveCount(0);
    await expect(page.getByRole("tab", { name: "Avançado" })).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Escrever o prompt à mão" })
    ).toBeVisible();
  });
});

test.describe("Bancada de teste (/design/playground)", () => {
  // A bancada deixou de ser tela e virou painel lateral dentro do /agente. O
  // preview abre o painel já aberto, então o que se testa aqui é o painel.
  test("mostra conversa, os 3 painéis e o diagnóstico do turno", async ({
    page,
  }) => {
    await page.goto("/design/playground");
    const painel = page.locator('[data-slot="sheet-content"]');
    await expect(painel).toBeVisible();
    await expect(
      painel.getByRole("heading", { name: "Testar o agente" })
    ).toBeVisible();
    // A promessa que faz o painel existir: testa o que está na tela, sem salvar.
    await expect(painel.getByText(/mesmo sem salvar/)).toBeVisible();
    await expect(page.getByRole("button", { name: "Resetar" })).toBeVisible();
    // Painéis do diagnóstico.
    await expect(page.getByText("Handoff", { exact: true })).toBeVisible();
    await expect(page.getByText("Classificação", { exact: true })).toBeVisible();
    await expect(page.getByText("Resumo", { exact: true })).toBeVisible();
    // A conversa de exemplo termina com a IA pedindo ajuda. Desde 29/09/2026 o
    // pedido aparece NA CONVERSA de teste, no molde da caixa da tela de
    // Conversas, e o painel de handoff do diagnóstico só informa.
    await expect(
      page.getByText("A IA abriu handoff", { exact: true })
    ).toBeVisible();
    // É a MESMA caixa da tela de Conversas (MessageComposer com pedido), no
    // lugar da caixa do cliente, e não uma cópia.
    const pedido = page.locator('[data-slot="pedido-caixa"]');
    await expect(pedido).toContainText("A IA pediu sua ajuda");
    await expect(pedido).toContainText("emergência");
    await expect(pedido.locator('[data-slot="composer-modo"]')).toContainText("Orientar a IA");
    await expect(pedido.getByRole("button", { name: "Resolvido" })).toBeVisible();
    await expect(page.getByRole("textbox", { name: "Mensagem de teste" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Orientar e responder" })).toHaveCount(0);
    await expect(page.getByText("Aguardando atendimento")).toBeVisible();
    // Trecho recuperado do RAG aparece no painel de classificação.
    await expect(page.getByText(/Encaixes de urgência/)).toBeVisible();
    // Resolvido devolve a caixa do cliente (o campo que fala direto com a IA).
    await pedido.getByRole("button", { name: "Resolvido" }).click();
    await expect(
      page.getByRole("textbox", { name: "Mensagem de teste" })
    ).toBeVisible();
  });
});

test.describe("Assinatura (/design/assinatura)", () => {
  test("conta bloqueada explica o estado sem prometer botão que não existe", async ({
    page,
  }) => {
    await page.goto("/design/assinatura");
    // O mock é o pior caso, que é o que o gate do servidor produz.
    await expect(
      page.getByRole("heading", { name: "Acesso pausado" })
    ).toBeVisible();
    await expect(page.getByText(/teste gratuito terminou/)).toBeVisible();
    await expect(
      page.getByText(/atendimento automático e o envio de mensagens estão parados/)
    ).toBeVisible();
    // O que o dono precisa conferir: estado, plano, atendentes e a conta.
    await expect(page.getByText("Plano", { exact: true })).toBeVisible();
    await expect(page.getByText("nenhum plano escolhido")).toBeVisible();
    await expect(page.getByText("Atendentes", { exact: true })).toBeVisible();
    // O dono não conta como atendente: 3 membros no mock viram 2 atendentes.
    await expect(page.getByText("2 além do dono")).toBeVisible();
    await expect(page.getByText("Teste termina em")).toBeVisible();
    // Sempre dá para sair (a tela é um beco sem saída se não tiver isso).
    await expect(page.getByRole("button", { name: "Sair" })).toBeVisible();
  });

  test("é caixa e não vitrine: preço, documento e pagamento, sem propaganda", async ({
    page,
  }) => {
    await page.goto("/design/assinatura");
    // Três linhas secas de plano, com preço e quantos atendentes.
    for (const p of ["Essencial", "Profissional", "Avançado"]) {
      await expect(page.getByText(p, { exact: true })).toBeVisible();
    }
    await expect(page.getByText("R$ 197")).toBeVisible();
    await expect(page.getByText("R$ 597")).toBeVisible();
    // Documento é exigência do gateway para emitir a cobrança, e a tela diz isso.
    // Só Pix ou cartão (dono, 02/12/2026): a tela não promete boleto.
    const doc = page.getByLabel("CPF ou CNPJ de quem paga");
    await expect(doc).toBeVisible();
    await expect(page.getByText(/Exigido para emitir a cobrança/)).toBeVisible();
    await expect(page.getByText("Pix ou cartão. Você escolhe na próxima tela.")).toBeVisible();
    // Máscara enquanto digita: CPF até 11 dígitos, CNPJ com 14.
    await doc.pressSequentially("12345678901");
    await expect(doc).toHaveValue("123.456.789-01");
    await doc.fill("");
    await doc.pressSequentially("12345678000195");
    await expect(doc).toHaveValue("12.345.678/0001-95");
    await expect(
      page.getByRole("button", { name: "Ir para o pagamento" })
    ).toBeVisible();
    // Sem vitrine: nada de chamariz de marketing dentro do sistema.
    const texto = (await page.locator("body").innerText()).toLowerCase();
    expect(texto).not.toContain("mais popular");
    expect(texto).not.toContain("recomendado");
    expect(texto).not.toContain("melhor custo");
    // Teste vencido não tem fatura em atraso para pagar.
    await expect(page.getByRole("button", { name: "Pagar a fatura em aberto" })).toHaveCount(0);
  });

  test("em atraso, a tela leva à fatura em aberto sem passar pela troca de plano", async ({ page }) => {
    // Só leitura: o botão pede a fatura e sai para ela. Aqui a rota é interceptada
    // (dado falso), o que prova a chamada e o destino, nunca o Asaas.
    let chamadas = 0;
    await page.route("**/api/billing/fatura", async (rota) => {
      chamadas++;
      await rota.fulfill({ json: { invoiceUrl: "/design/assinatura?pago=1" } });
    });
    await page.route("**/api/billing/subscribe", (rota) => rota.abort());
    await page.goto("/design/assinatura?estado=atraso");
    await expect(page.getByRole("heading", { name: "Acesso pausado" })).toBeVisible();
    await expect(page.getByText("Pagamento em atraso", { exact: true })).toBeVisible();
    // Quem já assina não digita documento de novo, e a troca de plano continua lá.
    await expect(page.getByLabel("CPF ou CNPJ de quem paga")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Trocar para este plano" })).toBeVisible();
    await page.getByRole("button", { name: "Pagar a fatura em aberto" }).click();
    await page.waitForURL(/pago=1/);
    expect(chamadas).toBe(1);
  });

  test("cancelar avisa que o acesso vai até o fim do período já pago (P4, 02/12/2026)", async ({ page }) => {
    await page.route("**/api/billing/subscribe", (rota) => rota.abort());
    await page.goto("/design/assinatura?estado=atraso");
    await page.getByRole("button", { name: "Cancelar assinatura" }).click();
    await expect(
      page.getByText(/Você continua com acesso completo até o fim do\s+período já pago; depois a conta fica em modo leitura/)
    ).toBeVisible();
  });
});

// Desenho do atendimento aplicado em 18/09/2026 (pasta "Formulário enviado,
// aguardando respostas"), dentro da estrutura de cartões que já existia: o dono
// pediu para manter cartão de conversas, cartão de chat e cartão de detalhes.
test.describe("Lista de conversas redesenhada", () => {
  test("a lista vem agrupada por estado, com contagem", async ({ page }) => {
    await page.goto("/design");
    const grupos = page.locator('[data-slot="inbox-grupo"]');
    await expect(grupos.first()).toBeVisible();
    // A ordem é a da urgência, e é ela que responde "por onde eu começo?" sem
    // ninguém filtrar nada.
    const textos = (await grupos.allInnerTexts()).join(" | ");
    // Duas mudanças de 18/09/2026 nesta linha, e as duas são do desenho:
    // 1. "IA atendendo" e não "A IA está atendendo": em caixa alta o artigo só
    //    gastava largura.
    // 2. A flag `i`. O rótulo virou `uppercase` no CSS, e `innerText` devolve o
    //    texto COMO É PINTADO ("ESPERANDO VOCÊ"), não como está no JSX. Sem a
    //    flag o teste falharia por causa da caixa, que é justamente o que o
    //    papel `text-rotulo` existe para impor.
    expect(textos).toMatch(/Esperando você/i);
    expect(textos).toMatch(/Assumidas pelo time/i);
    expect(textos).toMatch(/IA atendendo/i);
  });

  // ── O que a fidelidade ao desenho travou (18/09/2026) ────────────────
  // Estes quatro nasceram de um retorno do dono na tela aplicada: "cores que não
  // tem, filtros errados, conversa selecionada não está no tom". Nenhum deles
  // checava nada antes, porque o esqueleto (agrupar, chip, contar) já passava
  // com a cor errada.

  test("cada grupo tem a SUA cor, e as três são diferentes", async ({ page }) => {
    await page.goto("/design");
    const grupos = page.locator('[data-slot="inbox-grupo"]');
    await expect(grupos.first()).toBeVisible();
    const cores = await grupos.evaluateAll((els) =>
      els.map((e) => getComputedStyle(e).color)
    );
    expect(cores.length).toBeGreaterThanOrEqual(3);
    // Eram três cabeçalhos cinza com um ponto âmbar no primeiro, e a lista lia
    // como "uma seção que importa e duas sobras". Cada estado tem dono: âmbar é
    // pendência, verde é humano, roxo é a IA.
    expect(new Set(cores).size).toBe(cores.length);
  });

  test("a conversa aberta tem barra da marca e fundo PRÓPRIO, não o do hover", async ({
    page,
  }) => {
    await page.goto("/design");
    const aberta = page.locator('[data-slot="inbox-item"][aria-current="page"]');
    await expect(aberta).toBeVisible();
    const medida = await aberta.evaluate((el) => {
      const raiz = getComputedStyle(document.documentElement);
      const barra = el.querySelector('[data-slot="inbox-barra"]') as HTMLElement;
      const pinta = (v: string) => {
        // Resolve o token para o mesmo formato que o getComputedStyle devolve.
        const s = document.createElement("span");
        s.style.color = v.trim();
        document.body.appendChild(s);
        const cor = getComputedStyle(s).color;
        s.remove();
        return cor;
      };
      return {
        fundo: getComputedStyle(el).backgroundColor,
        barra: getComputedStyle(barra).backgroundColor,
        selBg: pinta(raiz.getPropertyValue("--sel-bg")),
        selBar: pinta(raiz.getPropertyValue("--sel-bar")),
        activeBg: pinta(raiz.getPropertyValue("--active-bg")),
      };
    });
    // A barra é o roxo da marca, e a largura dela (3px) é o que o desenho pede.
    expect(medida.barra).toBe(medida.selBar);
    // ⚠️ E o fundo NÃO é `--active-bg`. Seleção e hover usavam a mesma cor, e
    // por isso passar o ponteiro em outra linha apagava o "você está aqui".
    expect(medida.fundo).toBe(medida.selBg);
    expect(medida.fundo).not.toBe(medida.activeBg);
  });

  test("quem espera por você tem barra âmbar mesmo com a conversa fechada", async ({
    page,
  }) => {
    await page.goto("/design");
    const barras = page.locator(
      '[data-slot="inbox-item"]:not([aria-current]) [data-slot="inbox-barra"]'
    );
    await expect(barras.first()).toBeVisible();
    const cores = await barras.evaluateAll((els) =>
      els.map((e) => getComputedStyle(e).backgroundColor)
    );
    const pintadas = cores.filter((c) => !c.includes("rgba(0, 0, 0, 0)"));
    // Exatamente uma no mock: a conversa com handoff aberto há 6h. Se TODAS
    // tivessem barra, ela não diria nada; se nenhuma tivesse, a fila só
    // apareceria depois de alguém filtrar.
    expect(pintadas).toHaveLength(1);
    expect(cores.length).toBeGreaterThan(1);
  });

  test("o chip de filtro ativo se distingue por COR, não só por peso", async ({
    page,
  }) => {
    await page.goto("/design");
    const chips = page.locator('[data-slot="inbox-chip"]');
    await expect(chips.first()).toBeVisible();
    const fundos = await chips.evaluateAll((els) =>
      els.map((e) => ({
        ativo: e.getAttribute("data-ativo") === "sim",
        fundo: getComputedStyle(e).backgroundColor,
        tinta: getComputedStyle(e).color,
      }))
    );
    const ativo = fundos.find((f) => f.ativo);
    expect(ativo).toBeTruthy();
    // O ativo inverte: fundo na tinta, rótulo na superfície. Antes ele mudava só
    // `font-weight` e a borda um degrau, o que não se lê a um metro da tela.
    for (const outro of fundos.filter((f) => !f.ativo)) {
      expect(ativo!.fundo).not.toBe(outro.fundo);
    }
  });

  test("o filtro mostra o número junto do rótulo", async ({ page }) => {
    await page.goto("/design");
    const chips = page.locator('[data-slot="inbox-chip"]');
    await expect(chips.first()).toBeVisible();
    // O menu suspenso antigo escondia a contagem atrás de um clique: dava para
    // ter conversas esperando por você sem nada na tela dizendo isso.
    for (const c of await chips.all()) await expect(c).toContainText(/\d+/);
  });

  test("filtrar desliga o agrupamento", async ({ page }) => {
    await page.goto("/design");
    const chip = page.locator('[data-slot="inbox-chip"]').filter({ hasText: /Esperando/ });
    await expect(chip).toBeVisible();
    await page.waitForTimeout(400);
    await chip.click();
    // Com a lista recortada, um cabeçalho repetindo o nome do filtro é ruído: a
    // lista inteira já é daquele grupo.
    await expect(page.locator('[data-slot="inbox-grupo"]')).toHaveCount(0);
  });
});

test.describe("Conversa redesenhada", () => {
  test("o entendimento da IA é a primeira linha da conversa", async ({ page }) => {
    await page.goto("/design");
    const faixa = page.locator('[data-slot="conversa-entendimento"]');
    await expect(faixa).toBeVisible();
    await expect(faixa).toContainText(/O cliente quer/i);
    // ⚠️ Uma vez só na tela. Antes o mesmo texto morava na coluna da direita;
    // ter os dois é a mesma frase duas vezes, e a de cima é a que se lê primeiro.
    await expect(page.getByText("Entendimento", { exact: true })).toHaveCount(0);
  });

  test("a caixa de escrita diz PARA ONDE o texto vai, numa frase só", async ({ page }) => {
    await page.goto("/design");
    await page.waitForLoadState("networkidle");
    // ⚠️ REESCRITO EM 23/09/2026. Eram três abas de modo com o destino escrito
    // ao lado e uma faixa de aviso embaixo, e o dono pediu a caixa do celular
    // também no desktop ("acho desnecessário ter dois textos"). O modo mora
    // numa pílula, e o que diz a consequência de enviar é UMA frase.
    const contexto = page.locator('[data-slot="composer-contexto"]');
    await expect(contexto).toHaveText(/Vai para o WhatsApp do cliente/);
    await expect(page.locator("main form").getByRole("tab")).toHaveCount(0);
    await page.locator('[data-slot="composer-modo"]').click();
    await page.getByRole("menuitem", { name: /Nota interna/ }).click();
    await expect(contexto).toHaveText("Só o time vê. O cliente não recebe.");
  });

});

// ── O que a fidelidade ao desenho travou na CONVERSA (18/09/2026) ──────
// Estes nasceram da lista do dono olhando a tela aplicada ao lado da prancha:
// "título do nome está diferente, telefone está diferente, chat de conversa as
// tabs estão diferentes". Nenhum dos três checava nada antes, porque a estrutura
// (existe nome, existe telefone, existem três abas) já passava com a tipografia
// e a cor erradas.
//
// ⚠️ DESCRIBE PRÓPRIO COM JANELA PRÓPRIA, e isto não é conveniência: o desenho
// foi aprovado em 1920 e comparado com a tela em 1600, e o cabeçalho da conversa
// esconde por largura o que não cabe (a hora da última mensagem e os rótulos de
// dois controles saem abaixo de 1536px, para o NOME nunca sair). Em 1280, que é
// o `Desktop Chrome` padrão do Playwright, metade destas asserções estaria
// medindo o modo estreito e chamando isso de desenho.
test.describe("Conversa redesenhada: fidelidade ao desenho", () => {
  test.use({ viewport: { width: 1600, height: 950 } });

  test("o nome do contato é tinta principal, e não a cor do avatar", async ({
    page,
  }) => {
    await page.goto("/design");
    const nome = page.locator('[data-slot="conversa-nome"]');
    await expect(nome).toBeVisible();
    const medido = await nome.evaluate((el) => {
      const c = getComputedStyle(el);
      // O avatar do cabeçalho é o vizinho anterior do bloco de texto: é dele que
      // o nome herdava a cor.
      const av = el
        .closest("header")!
        .querySelector('[data-slot="avatar"]') as HTMLElement;
      return {
        cor: c.color,
        fonte: c.fontFamily,
        tamanho: c.fontSize,
        peso: c.fontWeight,
        corDoAvatar: getComputedStyle(av).color,
      };
    });
    // O defeito: o nome saía pintado com a cor do avatar daquele contato. Cor de
    // avatar existe para diferenciar UMA linha das outras numa lista; aqui só há
    // um nome, então ela não distingue nada e ainda tira do nome a autoridade de
    // ser o texto mais forte da faixa.
    expect(medido.cor).not.toBe(medido.corDoAvatar);
    // Tipografia de título da casa, na família de display (medida no desenho).
    expect(medido.fonte).toMatch(/Space Grotesk/);
    expect(medido.tamanho).toBe("18px");
    expect(medido.peso).toBe("600");
  });

  test("o telefone é o endereço de WhatsApp, e não uma nota de rodapé", async ({
    page,
  }) => {
    await page.goto("/design");
    const tel = page.locator('[data-slot="conversa-telefone"]');
    const ultima = page.locator('[data-slot="conversa-ultima"]');
    await expect(tel).toBeVisible();
    await expect(ultima).toBeVisible();
    const corTel = await tel.evaluate((el) => getComputedStyle(el).color);
    const corUltima = await ultima.evaluate((el) => getComputedStyle(el).color);
    // Os dois eram a MESMA linha cinza de 12px, coladas por um ponto médio, e
    // as duas liam como sobra. Agora o telefone tem tratamento próprio (tinta
    // verde, o humano no WhatsApp) e a hora fica em tinta de apoio.
    expect(corTel).not.toBe(corUltima);
    // E o ponto ao lado dele, que é o que faz a cor significar "WhatsApp" em vez
    // de "link".
    await expect(tel.locator("span[aria-hidden]")).toHaveCount(1);
  });

  test("cada modo tem a sua cor na pílula e no enviar", async ({ page }) => {
    await page.goto("/design");
    await page.waitForLoadState("networkidle");
    // ⚠️ REESCRITO EM 23/09/2026 (a caixa do celular foi para o desktop). Antes
    // media três abas; agora a cor do modo mora na pílula, e é ela, junto da
    // moldura, que impede escrever nota achando que é resposta ao cliente.
    const pilula = page.locator('[data-slot="composer-modo"]');
    const cor = () => pilula.evaluate((el) => getComputedStyle(el).color);
    const cores = [await cor()];
    for (const nome of [/Nota interna/, /Orientar a IA/]) {
      // Espera o menu anterior terminar de fechar: tocar na pílula durante a
      // animação de saída não abre de novo.
      await expect(page.getByRole("menu")).toHaveCount(0);
      await expect(async () => {
        await pilula.click();
        await expect(page.getByRole("menuitem", { name: nome })).toBeVisible({ timeout: 1500 });
      }).toPass();
      await page.getByRole("menuitem", { name: nome }).click();
      const antes = cores[cores.length - 1];
      await expect.poll(cor).not.toBe(antes);
      cores.push(await cor());
    }
    expect(new Set(cores).size).toBe(3);
  });

  test("o modo mora numa pílula, e não em três botões", async ({ page }) => {
    await page.goto("/design");
    // ⚠️ REESCRITO EM 23/09/2026. Este teste media os três botões de modo (28px,
    // pedido de 22/09); eles saíram com a caixa nova. Fica a garantia de que o
    // controle do modo é um só e cabe na linha dos botões.
    await expect(page.locator('[data-slot="composer-modo"]')).toHaveCount(1);
    const h = await page
      .locator('[data-slot="composer-modo"]')
      .evaluate((el) => el.getBoundingClientRect().height);
    expect(h).toBeLessThanOrEqual(40);
  });

  test("o separador de dia é VISÍVEL sobre a conversa", async ({ page }) => {
    await page.goto("/design");
    const dia = page.locator('[data-slot="conversa-dia"] [data-slot="badge"]');
    await expect(dia.first()).toBeVisible();
    // ⚠️ O defeito que este teste tranca: a pílula usava `bg-bloco`, e no tema
    // claro `--s-bloco` e `--s-msg` têm o MESMO valor. A pílula era desenhada
    // com borda, raio e respiro, e ficava invisível: na tela sobrava o texto
    // solto "27 DE JULHO DE 2026" no meio do nada. Testar a existência do
    // elemento nunca pegaria isso, porque ele sempre existiu.
    const cores = await dia.first().evaluate((el) => {
      const fundo = el.closest('[data-slot="scroll-area"]') ?? el.parentElement!;
      return {
        pilula: getComputedStyle(el).backgroundColor,
        conversa: getComputedStyle(fundo as HTMLElement).backgroundColor,
      };
    });
    expect(cores.pilula).not.toBe(cores.conversa);
  });

  test("o balão aponta para quem falou, e não cresce com a janela", async ({
    page,
  }) => {
    await page.goto("/design");
    const recebido = page
      .locator('[data-slot="conversa-balao"][data-autor="cliente"]')
      .first();
    const daIa = page
      .locator('[data-slot="conversa-balao"][data-autor="ia"]')
      .first();
    await expect(recebido).toBeVisible();
    await expect(daIa).toBeVisible();
    // O canto recortado (4px) é do AUTOR: em cima à esquerda no recebido, em
    // cima à direita no enviado. Era embaixo, e só no último balão de cada
    // sequência, o que dava geometrias diferentes para balões que dizem a mesma
    // coisa sobre quem falou.
    await expect(recebido).toHaveCSS("border-top-left-radius", "4px");
    await expect(daIa).toHaveCSS("border-top-right-radius", "4px");
    // Largura ABSOLUTA, medida no desenho. Era `min(74%, 560px)`, ou seja, o
    // balão encolhia justamente na tela estreita, onde ele precisa de mais
    // espaço, e a linha de texto crescia sem limite útil na tela larga.
    await expect(recebido).toHaveCSS("max-width", "620px");
  });

  test("a marca de que o time assumiu não inventa quem assumiu", async ({
    page,
  }) => {
    await page.goto("/design");
    const marco = page.locator('[data-slot="conversa-marco"]').first();
    await expect(marco).toBeVisible();
    await expect(marco).toContainText(/O time assumiu a conversa · \d{2}:\d{2}/i);
    // ⚠️ O desenho escreve "Bruna assumiu a conversa · 12:03", e o produto NÃO
    // pode: `chat_messages` não tem coluna de autor, então quem mandou pelo CRM
    // não fica gravado. Pôr aqui o responsável ATUAL da conversa (que o mock
    // tem, e chama Ana) seria afirmar uma coisa que o banco não sabe.
    const texto = await marco.innerText();
    expect(texto).not.toMatch(/Ana|Carlos/);
  });
});
