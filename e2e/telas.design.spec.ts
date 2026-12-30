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

  test("em 360px o e-mail ganha uma linha inteira e nada é cortado", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto("/design/equipe");
    const linha = page.locator('[data-slot="equipe-linha"]').nth(1);
    const email = linha.locator('[data-slot="equipe-email"]');
    const l = (await linha.boundingBox())!;
    const e = (await email.boundingBox())!;
    expect(e.width).toBeGreaterThan(l.width - 16);
    expect(await email.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  });
});

test.describe("Inbox (/design)", () => {
  test("mostra atribuição, tags, notas e filtros", async ({ page }) => {
    await page.goto("/design");
    // A seção "Atendimento" saiu do painel de contexto na migração de UI: quem
    // atende virou um chip no cabeçalho da conversa, e ter os dois era a mesma
    // decisão em dois lugares. O que ficou é o chip, que abre o seletor.
    await expect(
      page.getByRole("button", { name: /Você|Assumir/ }).first()
    ).toBeVisible();
    // ⚠️ ATUALIZADO EM 18/09/2026, ao aplicar o desenho da coluna do cliente.
    // Este teste exigia um rótulo "Tags" visível, que era a segunda faixa do
    // cabeçalho da conversa. No desenho aprovado as tags são chips na coluna do
    // cliente e NÃO têm rótulo: um chip colorido com o nome dentro já diz o que
    // é, e o rótulo gastava largura numa coluna de 292px. O que prova que a
    // seção continua existindo é o convite a preencher.
    await expect(
      page.getByRole("button", { name: "+ etiqueta" })
    ).toBeVisible();
    // "Notas internas" virou só "Notas" no painel, e escrever nota passou a ser
    // uma aba do campo de escrita, em vez de um formulário próprio.
    await expect(page.getByText("Notas", { exact: true })).toBeVisible();
    // Desde 23/12/2026 o modo é uma aba visível da caixa.
    await expect(page.getByRole("tab", { name: "Nota interna" })).toBeVisible();
    // Os filtros viraram CHIPS em 18/09/2026, no lugar do menu suspenso: o menu
    // escondia a contagem, e dava para ter três conversas esperando por você sem
    // nada na tela dizendo isso. "Precisa de você" virou "Esperando", o mesmo
    // nome do grupo da lista.
    await expect(page.getByRole("tab", { name: /Todas/ })).toBeVisible();
    await expect(
      page.getByRole("tab", { name: /Esperando/ })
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

  test("os números de contexto são uma linha só, no topo", async ({ page }) => {
    // ⚠️ REESCRITO EM 23/12/2026: os dois cartões viraram uma linha sob o nome.
    await page.goto("/design");
    const linha = coluna(page).locator('[data-slot="painel-metrica"]');
    await expect(linha).toHaveCount(1);
    await expect(linha).toHaveText(/^Cliente desde .+ · 68 mensagens$/);
    const acimaDosDados = await page.evaluate(
      () =>
        document.querySelector('[data-slot="painel-metrica"]')!.getBoundingClientRect().bottom <
        document.querySelector('[data-slot="painel-dado"]')!.getBoundingClientRect().top
    );
    expect(acimaDosDados).toBe(true);
  });

  test("o cadastro é uma tabela de pares, com o rótulo em coluna fixa", async ({ page }) => {
    // ⚠️ REESCRITO EM 23/12/2026: rótulo de 88px (76 até 1380), valor à esquerda, sem fio.
    for (const [largura, rotulo] of [[1440, 88], [1280, 76]]) {
      await page.setViewportSize({ width: largura, height: 900 });
      await page.goto("/design");
      const linha = coluna(page).locator('[data-slot="painel-dado"]').first();
      await expect(linha).toBeVisible();
      await expect(linha.locator("span").first()).toHaveCSS("width", `${rotulo}px`);
      await expect(linha).toHaveCSS("border-bottom-width", "0px");
    }
  });

  test("as tags saíram do cabeçalho da conversa e moram na coluna do cliente", async ({
    page,
  }) => {
    await page.goto("/design");
    // O convite a preencher existe, e existe DENTRO da coluna.
    const maisTag = coluna(page).getByRole("button", { name: "+ etiqueta" });
    await expect(maisTag).toBeVisible();
    // ⚠️ E não existe em mais lugar nenhum da tela. O cabeçalho da conversa
    // tinha uma segunda faixa só para hospedar as tags, com um rótulo "TAGS" e
    // um botão "Adicionar"; o desenho aprovado tem cabeçalho de uma linha só.
    await expect(page.getByRole("button", { name: "+ etiqueta" })).toHaveCount(1);
    await expect(page.getByText("Tags", { exact: true })).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Adicionar", exact: true })
    ).toHaveCount(0);

    // O chip abre o seletor no lugar, sem tirar a pessoa da conversa.
    await maisTag.click();
    await expect(coluna(page).getByPlaceholder("Nova etiqueta")).toBeVisible();
  });

  test("cada bloco abre com um fio e o título em caixa normal", async ({ page }) => {
    // ⚠️ REESCRITO EM 23/12/2026: saíram a caixa alta e o filete ao lado do rótulo.
    await page.goto("/design");
    for (const nome of ["Dados", "Notas"]) {
      const rotulo = coluna(page).getByText(nome, { exact: true });
      await expect(rotulo).toBeVisible();
      await expect(rotulo).toHaveCSS("text-transform", "none");
      await expect(rotulo).toHaveCSS("font-size", "13px");
      await expect(rotulo).toHaveCSS("font-weight", "700");
      const fio = await rotulo.evaluate((el) => {
        let e: HTMLElement | null = el as HTMLElement;
        while (e && getComputedStyle(e).borderTopWidth === "0px") e = e.parentElement;
        return e ? Math.round(el.getBoundingClientRect().top - e.getBoundingClientRect().top) : null;
      });
      expect(fio, nome).not.toBeNull();
      expect(fio!, nome).toBeLessThan(40);
    }
  });

  test("o telefone leva ao wa.me, em cinza e com o ícone de sair", async ({ page }) => {
    // ⚠️ REESCRITO EM 23/12/2026: verde agora só quer dizer "está certo". Quem diz que o
    // telefone abre outra tela é o ícone.
    await page.goto("/design");
    const tel = coluna(page).locator('[data-slot="painel-telefone"]');
    await expect(tel).toHaveAttribute("href", /wa\.me\//);
    await expect(tel.locator("svg")).toHaveCount(1);
    const [cor, tinta] = await tel.evaluate((el) => {
      const d = document.createElement("div");
      d.style.color = "var(--ink-2)";
      document.body.append(d);
      const c = getComputedStyle(d).color;
      d.remove();
      return [getComputedStyle(el).color, c];
    });
    expect(cor).toBe(tinta);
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
    await expect(pedido.getByRole("tab", { name: "Orientar a IA" })).toHaveAttribute("data-state", "active");
    await expect(pedido.getByRole("button", { name: "Marcar resolvido" })).toBeVisible();
    await expect(page.getByRole("textbox", { name: "Mensagem de teste" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Orientar e responder" })).toHaveCount(0);
    await expect(page.getByText("Aguardando atendimento")).toBeVisible();
    // Trecho recuperado do RAG aparece no painel de classificação.
    await expect(page.getByText(/Encaixes de urgência/)).toBeVisible();
    // Marcar resolvido devolve a caixa do cliente (o campo que fala direto com a IA).
    await pedido.getByRole("button", { name: "Marcar resolvido" }).click();
    await expect(
      page.getByRole("textbox", { name: "Mensagem de teste" })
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
    expect(textos).toMatch(/Esperando você[\s\S]*Ninguém atendendo[\s\S]*Assumidas pelo time/i);
    // A IA atendendo aparece em "Tudo": hoje, no exemplo, ninguém está só com ela.
    await page.locator('[data-slot="inbox-periodo-opcao"]', { hasText: "Tudo" }).click();
    await expect(grupos.filter({ hasText: "IA atendendo" })).toBeVisible();
    await expect(grupos.last()).toContainText("IA atendendo");
  });

  // ── O que a fidelidade ao desenho travou (18/09/2026) ────────────────
  // Estes quatro nasceram de um retorno do dono na tela aplicada: "cores que não
  // tem, filtros errados, conversa selecionada não está no tom". Nenhum deles
  // checava nada antes, porque o esqueleto (agrupar, chip, contar) já passava
  // com a cor errada.

  test("cada grupo tem a SUA cor na linha do lado, e a de ninguém é tracejada", async ({ page }) => {
    // ⚠️ REESCRITO EM 23/12/2026: a cor saiu do título e foi para a linha de 2px que junta as
    // conversas do grupo. São quatro grupos.
    await page.goto("/design");
    await page.locator('[data-slot="inbox-periodo-opcao"]', { hasText: "Tudo" }).click();
    await expect(page.locator('[data-slot="inbox-grupo"]')).toHaveCount(4);
    const linhas = await page.locator(".linha-de-grupo").evaluateAll((els) =>
      els.map((e) => {
        const c = getComputedStyle(e, "::before");
        return { grupo: e.getAttribute("data-grupo")!, largura: c.width, cor: getComputedStyle(e).getPropertyValue("--grupo-cor").trim(), desenho: c.backgroundImage };
      })
    );
    const porGrupo = new Map(linhas.map((l) => [l.grupo, l]));
    expect([...porGrupo.keys()].sort()).toEqual(["espera", "ia", "ninguem", "time"]);
    expect(new Set([...porGrupo.values()].map((l) => l.cor)).size).toBe(4);
    for (const l of linhas) {
      expect(l.largura).toBe("2px");
      if (l.grupo === "ninguem") expect(l.desenho).toContain("repeating-linear-gradient");
      else expect(l.desenho).toBe("none");
    }
  });

  test("a conversa aberta tem fundo PRÓPRIO, não o do hover", async ({ page }) => {
    // ⚠️ ATUALIZADO EM 23/12/2026: a barra saiu (quem marca a lateral é o grupo); o fundo
    // lilás continua diferente do cinza de passar o ponteiro.
    await page.goto("/design");
    const aberta = page.locator('[data-slot="inbox-item"][aria-current="page"]');
    await expect(aberta).toBeVisible();
    const medida = await aberta.evaluate((el) => {
      const resolve = (v: string) => {
        const s = document.createElement("span");
        s.style.color = `var(${v})`;
        document.body.appendChild(s);
        const cor = getComputedStyle(s).color;
        s.remove();
        return cor;
      };
      return { fundo: getComputedStyle(el).backgroundColor, selBg: resolve("--sel-bg"), activeBg: resolve("--active-bg") };
    });
    expect(medida.fundo).toBe(medida.selBg);
    expect(medida.fundo).not.toBe(medida.activeBg);
  });

  test("quem espera por você diz há quanto tempo e o quê, em âmbar, e só ele", async ({ page }) => {
    // ⚠️ REESCRITO EM 23/12/2026: a barra âmbar da linha virou a frase do pedido.
    await page.goto("/design");
    const estados = page.locator('[data-slot="inbox-estado"]');
    await expect(estados).toHaveCount(1);
    await expect(estados).toHaveText(/^(agora há pouco|há .+): .+/i);
    const [cor, ambar] = await estados.evaluate((el) => {
      const s = document.createElement("span");
      s.style.color = "var(--warn-ink)";
      document.body.appendChild(s);
      const c = getComputedStyle(s).color;
      s.remove();
      return [getComputedStyle(el).color, c];
    });
    expect(cor).toBe(ambar);
  });

  test("o filtro ativo se distingue por cor e pela linha embaixo", async ({ page }) => {
    // ⚠️ REESCRITO EM 23/12/2026: os chips viraram filtros em texto, com a linha no ativo.
    await page.goto("/design");
    const chips = page.locator('[data-slot="inbox-chip"]');
    await expect(chips.first()).toBeVisible();
    const vistos = await chips.evaluateAll((els) =>
      els.map((e) => {
        const l = getComputedStyle(e, "::after");
        return { ativo: e.getAttribute("data-ativo") === "sim", tinta: getComputedStyle(e).color, linha: l.content !== "none" && l.backgroundColor !== "rgba(0, 0, 0, 0)" };
      })
    );
    const ativos = vistos.filter((f) => f.ativo);
    expect(ativos).toHaveLength(1);
    expect(ativos[0].linha).toBe(true);
    for (const outro of vistos.filter((f) => !f.ativo)) {
      expect(outro.linha).toBe(false);
      expect(outro.tinta).not.toBe(ativos[0].tinta);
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
    // Em 23/12/2026 o modo voltou a ser aba, dentro da caixa; a frase continua uma só.
    await expect(page.locator("main form").getByRole("tab")).toHaveCount(3);
    await page.getByRole("tab", { name: "Nota interna" }).click();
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
    // Desde 23/12/2026 o nome é título de bloco (Manrope 14,5/700), não título de página.
    expect(medido.fonte).toMatch(/Manrope/);
    expect(medido.tamanho).toBe("14.5px");
    expect(medido.peso).toBe("700");
  });

  test("embaixo do nome fica o telefone, ou o aviso de que ninguém atende", async ({ page }) => {
    // ⚠️ REESCRITO EM 23/12/2026: saíram o ponto verde e a hora da última mensagem.
    await page.goto("/design");
    const tel = page.locator('[data-slot="conversa-telefone"]');
    await expect(tel).toHaveText(/^\+55 \(\d{2}\) [\d-]+$/);
    const cor = await tel.evaluate((el) => getComputedStyle(el).color);
    await page.goto("/design?atende=ninguem");
    await expect(tel).toHaveText("Ninguém atendendo");
    expect(await tel.evaluate((el) => getComputedStyle(el).color)).not.toBe(cor);
    // E a dívida vem com as duas saídas, em cima da caixa de escrita.
    const faixa = page.locator('[data-slot="conversa-sem-dono"]');
    await expect(faixa).toContainText("Ninguém está atendendo.");
    await expect(faixa.getByRole("button", { name: "Ligar a IA" })).toBeVisible();
    await expect(faixa.getByRole("button", { name: "Assumir" })).toHaveAttribute("data-variant", "team");
  });

  test("cada modo tem a sua cor na caixa inteira e na aba", async ({ page }) => {
    // ⚠️ REESCRITO EM 23/12/2026: a cor do modo mora na caixa, o que impede escrever nota
    // achando que é resposta ao cliente.
    await page.goto("/design");
    await page.waitForLoadState("networkidle");
    const caixa = page.locator("main .caixa-escrita");
    const cores: string[] = [];
    for (const [nome, modo] of [["Responder", "responder"], ["Nota interna", "nota"], ["Orientar a IA", "orientar"]]) {
      const aba = page.getByRole("tab", { name: nome });
      await aba.click();
      await expect(caixa).toHaveAttribute("data-modo", modo);
      // A cor do fundo faz transição de 0,2 s.
      await page.waitForTimeout(300);
      const fundo = await caixa.evaluate((el) => getComputedStyle(el).backgroundColor);
      const daAba = await aba.evaluate((el) => getComputedStyle(el).backgroundColor);
      expect(daAba).not.toBe(fundo);
      cores.push(fundo);
    }
    expect(new Set(cores).size).toBe(3);
  });

  test("os três modos ficam à vista, numa faixa só", async ({ page }) => {
    // ⚠️ REESCRITO EM 23/12/2026: a pílula escondia o modo num menu.
    await page.goto("/design");
    const faixa = page.locator('[data-slot="composer-modos"]');
    await expect(faixa).toHaveCount(1);
    await expect(faixa.getByRole("tab")).toHaveText(["Responder", "Nota interna", "Orientar a IA"]);
    expect(await faixa.evaluate((el) => el.getBoundingClientRect().height)).toBeLessThanOrEqual(40);
  });

  test("o separador de dia se lê sobre a conversa", async ({ page }) => {
    // ⚠️ REESCRITO EM 23/12/2026: era uma pílula; virou texto centrado, sem caixa.
    await page.goto("/design");
    const dia = page.locator('[data-slot="conversa-dia"]').first();
    await expect(dia).toBeVisible();
    await expect(dia).toHaveCSS("text-align", "center");
    await expect(dia).toHaveCSS("font-size", "12px");
    await expect(dia.locator('[data-slot="badge"]')).toHaveCount(0);
  });

  test("o canto e o avatar marcam o FIM da sequência de quem falou", async ({ page }) => {
    // ⚠️ REESCRITO EM 23/12/2026: o canto de 4px foi para baixo e só no último balão da
    // sequência, junto do avatar; balão sem borda, com no máximo 540px.
    await page.goto("/design");
    const baloes = page.locator('[data-slot="conversa-balao"]');
    await expect(baloes.first()).toBeVisible();
    const vistos = await baloes.evaluateAll((els) =>
      els.map((e) => {
        const c = getComputedStyle(e);
        return {
          lado: e.getAttribute("data-lado"),
          fim: e.getAttribute("data-fim") === "sim",
          esq: c.borderBottomLeftRadius,
          dir: c.borderBottomRightRadius,
          borda: c.borderTopWidth,
          largura: e.getBoundingClientRect().width,
        };
      })
    );
    expect(vistos.some((b) => b.lado === "in" && b.fim)).toBe(true);
    expect(vistos.some((b) => b.lado === "out" && b.fim)).toBe(true);
    for (const b of vistos) {
      expect(b.borda).toBe("0px");
      expect(b.largura).toBeLessThanOrEqual(540);
      expect(b.esq).toBe(b.fim && b.lado === "in" ? "4px" : "12px");
      expect(b.dir).toBe(b.fim && b.lado === "out" ? "4px" : "12px");
    }
    await expect(page.locator('[data-slot="conversa-balao-autor"]:not(:empty)')).toHaveCount(
      vistos.filter((b) => b.fim && b.lado === "out").length
    );
  });

  test("a marca de que o time assumiu não inventa quem assumiu", async ({
    page,
  }) => {
    await page.goto("/design");
    const marco = page.locator('[data-slot="conversa-marco"]').first();
    await expect(marco).toBeVisible();
    await expect(marco).toContainText(/O time assumiu a conversa às \d{2}:\d{2}/);
    // ⚠️ O desenho escreve "Bruna assumiu a conversa · 12:03", e o produto NÃO
    // pode: `chat_messages` não tem coluna de autor, então quem mandou pelo CRM
    // não fica gravado. Pôr aqui o responsável ATUAL da conversa (que o mock
    // tem, e chama Ana) seria afirmar uma coisa que o banco não sabe.
    const texto = await marco.innerText();
    expect(texto).not.toMatch(/Ana|Carlos/);
  });
});
