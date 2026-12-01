import { test, expect } from "@playwright/test";
import { linhasDoCartao, type AgenteDaLista } from "../lib/agentes";

// VÁRIOS AGENTES NA TELA (27/11/2026, entrega 2 de docs/plano-agentes-por-campanha.md).
// Prévias com dados falsos (`/design/agente?agentes=lista|extra`): provam layout e texto,
// nunca o banco. As rotas contra o banco estão em `e2e/agentes.serial.spec.ts`.

test.describe("Lista de agentes (/design/agente?agentes=lista)", () => {
  test("cartões com estado, Padrão só no padrão e o padrão nunca arquiva", async ({ page }) => {
    await page.goto("/design/agente?agentes=lista");
    const cartoes = page.locator('[data-slot="cartao-agente"]');
    await expect(cartoes).toHaveCount(3);
    await expect(page.getByRole("heading", { name: "Agentes", level: 1 })).toBeVisible();
    await expect(cartoes.first()).toContainText("Padrão");
    await expect(cartoes.first()).toContainText("Quem não veio de campanha");
    await expect(cartoes.nth(1)).toContainText("Chalés do Caparaó (rodando)");
    await expect(cartoes.nth(2)).toContainText("Desativado");
    await page.getByRole("button", { name: "Mais ações de Tony" }).click();
    await expect(page.getByRole("menuitem", { name: "Duplicar" })).toBeVisible();
    await expect(page.getByRole("menuitem", { name: "Arquivar" })).toHaveCount(0);
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Mais ações de Reativação" }).click();
    await page.getByRole("menuitem", { name: "Arquivar" }).click();
    await page.getByRole("button", { name: "Arquivar" }).click();
    await expect(cartoes).toHaveCount(2);
  });

  test("renomear muda só o cartão", async ({ page }) => {
    await page.goto("/design/agente?agentes=lista");
    await page.getByRole("button", { name: "Mais ações de Site para chalé" }).click();
    await page.getByRole("menuitem", { name: "Renomear" }).click();
    await page.getByLabel("Nome do agente").fill("Sites de pousada");
    await page.getByRole("button", { name: "Salvar nome" }).click();
    await expect(page.locator('[data-slot="cartao-agente"]').nth(1)).toContainText("Sites de pousada");
  });
});

test.describe("Formulário de um agente extra (/design/agente?agentes=extra)", () => {
  test("título do agente, volta à lista, sem conexão nem avisos, com Pode marcar e Copiar para", async ({ page }) => {
    await page.goto("/design/agente?agentes=extra&regras=1");
    await expect(page.getByRole("heading", { name: "Site para chalé", level: 1 })).toBeVisible();
    await expect(page.locator('[data-slot="voltar-agentes"]')).toBeVisible();
    await page.getByRole("tab", { name: "O que ele pode fazer" }).click();
    await expect(page.getByRole("switch", { name: "Pode marcar na agenda" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Avisos" })).toHaveCount(0);
    await expect(page.getByText("Só deste agente. Copie para outro quando valer para ele também.")).toBeVisible();
    await page.getByRole("button", { name: /^Copiar a regra para outro agente: Frete/ }).click();
    await expect(page.getByRole("menuitem", { name: "Tony (padrão)" })).toBeVisible();
    await page.getByRole("menuitem", { name: "Tony (padrão)" }).click();
    await expect(page.getByText("Regra copiada para Tony.")).toBeVisible();
  });

  test("o formulário do padrão segue igual nas outras empresas", async ({ page }) => {
    await page.goto("/design/agente");
    await expect(page.getByRole("heading", { name: "Agente de IA", level: 1 })).toBeVisible();
    await expect(page.locator('[data-slot="voltar-agentes"]')).toHaveCount(0);
  });
});

test("linhas do cartão: atende, campanhas, agenda e publicação", () => {
  const base: AgenteDaLista = { id: "a", nome: "X", padrao: false, ativo: true, podeAgendar: false, publicadoEm: null, campanhas: [], criadoEm: "2026-11-27T00:00:00Z" };
  const v = (a: AgenteDaLista) => Object.fromEntries(linhasDoCartao(a, () => "27/11, 16:40").map((l) => [l.rotulo, l.valor]));
  expect(v({ ...base, padrao: true, podeAgendar: null })).toMatchObject({ Atende: "Quem não veio de campanha", Agenda: "A da empresa", Publicado: "Nunca" });
  expect(v({ ...base, ativo: false })).toMatchObject({ Atende: "Ninguém (desativado)", Agenda: "Não marca" });
  expect(v({ ...base, campanhas: ["Chalés (rodando)"], publicadoEm: "x" })).toMatchObject({ Atende: "Leads das campanhas abaixo", Campanhas: "Chalés (rodando)", Publicado: "27/11, 16:40" });
});
