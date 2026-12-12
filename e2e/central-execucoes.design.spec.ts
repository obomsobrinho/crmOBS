import { readFileSync } from "node:fs";
import { test, expect, type Page } from "@playwright/test";
import {
  consultaDasExecucoesDaCentral,
  execucoesDasLinhas,
  linhasDoPasso,
  paginaDeExecucoes,
  type LinhaDaExecucao,
} from "../lib/admin-execucoes";
import { consultaDasExecucoes } from "../features/central/schemas";

// CENTRAL: ABA "EXECUÇÕES" DO NÚCLEO (docs/plano-core-agente-v6.md, 15.3; fase 1). Regras puras
// (lib/admin-execucoes.ts: máscara, frases dos passos, cursor) e a tela no preview
// /design/clientes/detalhe, com dados falsos. A lista de verdade é `nucleo_admin_execucoes`
// (features/nucleo/testes/painel.sql.test.ts).

const linha = (o: Partial<LinhaDaExecucao>): LinhaDaExecucao => ({
  id: "00000000-0000-4000-9000-000000000001",
  phone: "5500900000001",
  inicio: "2026-12-10T10:00:00.123456+00:00",
  fim: null,
  modo: "real",
  motor_versao: "nucleo-1-x",
  resultado: null,
  motivo: null,
  tokens_entrada: null,
  tokens_saida: null,
  tokens_cache: null,
  custo_usd: null,
  copia_lida: null,
  passos: [],
  envios: [],
  ...o,
});

test.describe("Regra das execuções (lib/admin-execucoes.ts)", () => {
  test("cartão e senha saem mascarados de todo texto livre", () => {
    const cartao = "4111 1111 1111 1111";
    const [e] = execucoesDasLinhas([
      linha({
        motivo: `falha com ${cartao}`,
        copia_lida: { mensagem: "a senha: abc123" },
        passos: [{ ordem: 0, tipo: "modelo", resumo: { respostas: [`anotei ${cartao}`] }, ms: 10, erro: cartao }],
        envios: [{ id: 1, parte: 0, conteudo: cartao, estado: "aceita", tentativas: 0, erro: cartao }],
      }),
    ]);
    expect(JSON.stringify(e)).not.toContain("4111 1111");
    expect(JSON.stringify(e)).not.toContain("abc123");
    expect(e.copia).toBe("a senha: [senha]");
    expect(e.envios[0].conteudo).toBe("**** 1111");
  });

  test("o passo vira frases; o que não se reconhece aparece como veio", () => {
    expect(linhasDoPasso("contexto", { mensagens: [1, 2], historicoAte: 9 })).toEqual([
      "Leu 2 mensagens do contato",
      "Histórico lido até a mensagem 9",
    ]);
    expect(linhasDoPasso("modelo", { action: "none", modelo: "m", respostas: [] })).toEqual([
      "Decisão: só responder",
      "Modelo: m",
      "Sem resposta ao contato",
    ]);
    expect(linhasDoPasso("saida", { enviaria: 1, faria: ["agent_turns"] })).toEqual([
      "Enviaria 1 mensagem",
      "Gravaria: agent_turns",
    ]);
    expect(linhasDoPasso("ferramenta", { nome: "horarios" })).toEqual(['{"nome":"horarios"}']);
    expect(linhasDoPasso("contexto", {})).toEqual([]);
  });

  test("o cursor mantém os microssegundos; malformado é recusado; o telefone não vai na consulta", () => {
    const [e] = execucoesDasLinhas([linha({})]);
    const q = new URLSearchParams(consultaDasExecucoesDaCentral(e.id, e));
    expect(q.toString()).not.toContain(e.phone);
    const lido = consultaDasExecucoes.parse(Object.fromEntries(q));
    expect(lido).toEqual({ conversa: e.id, depois: { em: e.inicio, id: e.id } });
    expect(consultaDasExecucoes.parse({})).toEqual({ conversa: null, depois: null });
    for (const torto of [
      { conversa: "5500900000001" },
      { em: e.inicio },
      { id: e.id },
      { em: "ontem", id: e.id },
      { em: "2026-02-31T10:00:00Z", id: e.id },
      { em: e.inicio, id: "1" },
    ]) {
      expect(consultaDasExecucoes.safeParse(torto).success).toBe(false);
    }
  });

  test("uma conversa que não é deste cliente não devolve nada", () => {
    const todas = execucoesDasLinhas([linha({})]);
    expect(paginaDeExecucoes(todas, "00000000-0000-4000-9000-000000000999", null)).toEqual([]);
    expect(paginaDeExecucoes(todas, null, null)).toHaveLength(1);
  });

  test("a função SQL fica fora do alcance do navegador e antes do bloco que revoga", () => {
    const sql = readFileSync("supabase/migrations/20261212130452_nucleo_fase_1.sql", "utf8");
    const funcao = sql.indexOf("create function public.nucleo_admin_execucoes");
    expect(funcao).toBeGreaterThan(0);
    expect(funcao).toBeLessThan(sql.lastIndexOf("revoke execute on function %s from anon, authenticated, public"));
  });
});

const BARBEARIA = "/design/clientes/detalhe?cliente=00000000-0000-4000-8000-000000000001&aba=execucoes";
const aba = (page: Page) => page.locator('[data-slot="central-aba-execucoes"]');
const itens = (page: Page) => aba(page).locator('[data-slot="execucao"]');

test.describe("Aba Execuções (/design/clientes/detalhe)", () => {
  test("10 por vez, da mais nova para a mais antiga, até as 23", async ({ page }) => {
    await page.goto(BARBEARIA);
    await expect(page.locator('[data-slot="central-aba-execucoes-gatilho"]')).toHaveAttribute("data-state", "active");
    await expect(itens(page)).toHaveCount(10);
    await itens(page).last().scrollIntoViewIfNeeded();
    await expect(itens(page)).toHaveCount(20);
    await itens(page).last().scrollIntoViewIfNeeded();
    await expect(itens(page)).toHaveCount(23);
    const ids = await itens(page).evaluateAll((els) => els.map((e) => e.getAttribute("data-execucao")));
    expect(new Set(ids).size).toBe(23);
    expect(ids[0]).toBe("00000000-0000-4000-9000-000000000001");

    const primeira = itens(page).first();
    await expect(primeira.locator('[data-slot="execucao-modo"]')).toHaveText("Real");
    await expect(primeira.locator('[data-slot="execucao-resultado"]')).toHaveText("Enviou");
    await expect(primeira.locator('[data-slot="execucao-medida"]')).toContainText("R$ 0,04");
    await expect(primeira.locator('[data-slot="execucao-medida"]')).toContainText("nucleo-1-exemplo");
    // Não há controle de modo na central (seção 18).
    await expect(aba(page).getByRole("switch")).toHaveCount(0);
    await expect(aba(page).getByRole("combobox")).toHaveCount(0);
  });

  test("os detalhes mostram passos com tempo, envios com estado e a cópia só na barrada ou falha", async ({ page }) => {
    await page.goto(BARBEARIA);
    await expect(itens(page)).toHaveCount(10);
    await page.waitForLoadState("networkidle");

    const enviada = itens(page).nth(0);
    await enviada.locator('[data-slot="execucao-abrir"]').click();
    await expect(enviada.locator('[data-slot="execucao-passo"]')).toHaveCount(2);
    await expect(enviada.locator('[data-tipo="modelo"]')).toContainText("3,4 s");
    await expect(enviada.locator('[data-slot="execucao-envio"]')).toContainText("Aceita");
    await expect(enviada.locator('[data-slot="execucao-copia"]')).toHaveCount(0);

    const barrada = itens(page).nth(1);
    await barrada.locator('[data-slot="execucao-abrir"]').click();
    await expect(barrada.locator('[data-tipo="conferencia"]')).toContainText("A conferência barrou a resposta do modelo");
    await expect(barrada.locator('[data-slot="execucao-envio"]')).toContainText("Recusada");
    await expect(barrada.locator('[data-slot="execucao-envio"]')).toContainText("4 recusas");
    await expect(barrada.locator('[data-slot="execucao-copia"]')).toContainText("**** 1111");
    await expect(barrada.locator('[data-slot="execucao-copia"]')).not.toContainText("4111");

    const falha = itens(page).nth(2);
    await expect(falha.locator('[data-slot="execucao-resultado"]')).toHaveText("Falhou");
    await expect(falha.locator('[data-slot="execucao-motivo"]')).toContainText("o modelo não respondeu a tempo");
    await expect(falha.locator('[data-slot="execucao-medida"]')).toContainText("sem custo medido");
    await falha.locator('[data-slot="execucao-abrir"]').click();
    await expect(falha.locator('[data-slot="execucao-copia"]')).toContainText("[senha]");
    await expect(falha).toContainText("Nada foi para a fila de envio.");

    const observa = itens(page).nth(3);
    await expect(observa.locator('[data-slot="execucao-modo"]')).toHaveText("Observa");
    await expect(observa.locator('[data-slot="execucao-motivo"]')).toContainText("modo observa, nada é enviado");
  });

  test("tocar no número filtra a conversa, vai para a URL sem o telefone e volta", async ({ page }) => {
    await page.goto(BARBEARIA);
    await expect(itens(page)).toHaveCount(10);
    await page.waitForLoadState("networkidle");
    await itens(page).first().locator('[data-slot="execucao-conversa"]').click();

    await expect(page).toHaveURL(/conversa=00000000-0000-4000-9000-000000000001/);
    expect(page.url()).not.toContain("5500900000001");
    const filtro = aba(page).locator('[data-slot="execucoes-filtro"]');
    await expect(filtro).toContainText("Só a conversa +55 (00) 90000-0001");
    await expect(itens(page)).toHaveCount(8);
    await expect(itens(page).filter({ hasText: "90000-0002" })).toHaveCount(0);

    await filtro.getByRole("button", { name: "Ver todas" }).click();
    await expect(page).not.toHaveURL(/conversa=/);
    await expect(itens(page).filter({ hasText: "90000-0002" }).first()).toBeVisible();
  });

  test("cliente sem execução e banco sem o registro dizem cada um o seu", async ({ page }) => {
    await page.goto("/design/clientes/detalhe?cliente=00000000-0000-4000-8000-000000000002&aba=execucoes");
    await expect(aba(page).locator('[data-slot="execucoes-vazio"]')).toHaveText(
      "Nenhuma execução registrada para este cliente.",
    );

    await page.goto(`${BARBEARIA}&execucoes=indisponivel`);
    await expect(aba(page).getByRole("alert")).toContainText(
      "O registro das execuções ainda não está disponível neste banco.",
    );
    // A tela continua de pé: as outras abas abrem.
    await page.waitForLoadState("networkidle");
    await page.getByRole("tab", { name: "Visão geral" }).click();
    await expect(page.locator('[data-slot="central-aba-visao"]')).toBeVisible();
  });

  test("cabe em 390px sem rolar a página de lado, com a aba aberta", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(BARBEARIA);
    await expect(itens(page)).toHaveCount(10);
    await page.waitForLoadState("networkidle");
    await itens(page).first().locator('[data-slot="execucao-abrir"]').click();
    const largura = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(largura).toBeLessThanOrEqual(390);
    await page.getByRole("tab", { name: "Ações" }).click();
    await expect(page.locator('[data-slot="central-aba-acoes"]')).toBeVisible();
  });
});
