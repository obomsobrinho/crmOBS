import { test, expect } from "@playwright/test";
import { servico, tenantDeTeste } from "./semente";

// VÁRIOS AGENTES, as rotas contra o banco de verdade (27/11/2026, entrega 2 de
// docs/plano-agentes-por-campanha.md). O dono (que está em ADMIN_USER_IDS) duplica o
// padrão, liga, mexe em "Pode marcar na agenda", salva e apaga uma regra SÓ desse
// agente (a lista do padrão em `clients` não muda) e arquiva. Nenhuma campanha aponta
// para o agente de teste, então nenhum turno de verdade cai nele.
// ⚠️ NADA VAI AO WHATSAPP. No fim o agente de teste e as publicações dele saem do
// banco (o produto nunca apaga um agente; a limpeza é do teste).
// SERIAL: escreve em `agentes` e `agent_publications` do tenant de teste.

const MARCA = `Regra de teste e2e ${Date.now()}: ignorar.`;
let clientId = "";
const criados: string[] = [];

test.beforeAll(async () => {
  clientId = (await tenantDeTeste(servico())).clientId;
});

test.afterAll(async () => {
  if (criados.length === 0) return;
  const svc = servico();
  await svc.from("agent_publications").delete().in("agente_id", criados);
  await svc.from("agentes").delete().in("id", criados).eq("padrao", false);
});

test("duplicar o padrão, ligar, agenda, regra só do agente, arquivar", async ({ page }) => {
  const svc = servico();
  const { data: antesDoPadrao } = await svc.from("clients").select("regras_salvas").eq("id", clientId).single();

  const novo = await page.request.post(`/api/clients/${clientId}/agentes`, { data: { duplicarDe: "padrao" } });
  expect(novo.status(), await novo.text()).toBe(200);
  const { agente } = await novo.json();
  criados.push(agente.id);
  expect(agente).toMatchObject({ padrao: false, ativo: false, arquivado_em: null });
  expect(agente.nome).toMatch(/\(cópia\)$/);
  // A lista nunca devolve o prompt.
  expect(agente.persona).toBeUndefined();

  const patch = (data: Record<string, unknown>) => page.request.patch(`/api/clients/${clientId}/agentes`, { data: { agenteId: agente.id, ...data } });

  const ligou = await patch({ acao: "ligar" });
  expect(ligou.status(), await ligou.text()).toBe(200);
  expect((await ligou.json()).agente).toMatchObject({ ativo: true });
  expect((await ligou.json()).agente.publicado_em).toBeTruthy();

  expect((await (await patch({ acao: "tirar_agenda" })).json()).agente.pode_agendar).toBe(false);
  expect((await (await patch({ acao: "permitir_agenda" })).json()).agente.pode_agendar).toBe(true);
  expect((await patch({ acao: "renomear", nome: "  " })).status()).toBe(400);

  const regra = await page.request.post(`/api/clients/${clientId}/agent-rules`, { data: { texto: MARCA, agenteId: agente.id } });
  expect(regra.status(), await regra.text()).toBe(200);
  const { data: linha } = await svc.from("agentes").select("regras_salvas").eq("id", agente.id).single();
  expect(linha?.regras_salvas).toContain(MARCA);
  const { data: doPadrao } = await svc.from("clients").select("regras_salvas").eq("id", clientId).single();
  expect(doPadrao?.regras_salvas).toEqual(antesDoPadrao?.regras_salvas);
  const { count: versoes } = await svc.from("agent_publications").select("id", { count: "exact", head: true }).eq("agente_id", agente.id);
  expect(versoes).toBe(1);
  expect((await page.request.delete(`/api/clients/${clientId}/agent-rules`, { data: { texto: MARCA, agenteId: agente.id } })).status()).toBe(200);

  const arquivou = await patch({ acao: "arquivar" });
  expect((await arquivou.json()).agente).toMatchObject({ ativo: false });
  expect((await patch({ acao: "ligar" })).status()).toBe(409);

  // O padrão só renomeia por aqui: arquivar o padrão é recusado.
  const { data: padrao } = await svc.from("agentes").select("id").eq("client_id", clientId).eq("padrao", true).single();
  const recusa = await page.request.patch(`/api/clients/${clientId}/agentes`, { data: { agenteId: padrao!.id, acao: "arquivar" } });
  expect(recusa.status()).toBe(409);
});

test("/agente da empresa do dono abre na lista; o padrão abre o formulário de sempre", async ({ page }) => {
  const svc = servico();
  const { data: padrao } = await svc.from("agentes").select("id, nome").eq("client_id", clientId).eq("padrao", true).single();
  await page.goto("/agente");
  await expect(page.getByRole("heading", { name: "Agentes", level: 1 })).toBeVisible();
  const cartao = page.locator('[data-slot="cartao-agente"][data-padrao]');
  await expect(cartao).toContainText(padrao!.nome);
  await expect(cartao).toContainText("Quem não veio de campanha");
  await page.goto(`/agente?agente=${padrao!.id}`);
  await expect(page.getByRole("heading", { name: padrao!.nome, level: 1 })).toBeVisible();
  await expect(page.locator('[data-slot="voltar-agentes"]')).toBeVisible();
  // Um id que não é desta empresa volta para a lista.
  await page.goto("/agente?agente=00000000-0000-4000-8000-000000000000");
  await expect(page).toHaveURL(/\/agente$/);
});
