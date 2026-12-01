import { test, expect } from "@playwright/test";
import { servico, tenantDeTeste } from "./semente";

// MÍDIAS E "QUEM PODE USAR" contra o banco de verdade (01/12/2026). O dono (em
// ADMIN_USER_IDS) cria um agente de teste, sobe um PDF por URL assinada, cadastra a mídia
// DESLIGADA e só para esse agente, muda quem pode usar e confere cada escrita no banco.
// ⚠️ NADA VAI AO WHATSAPP: a mídia nasce desligada e restrita a um agente que nenhuma
// campanha usa. No fim a mídia, o arquivo e o agente de teste saem (o produto nunca
// apaga; a limpeza é do teste).
// SERIAL: escreve em `agentes`, `agent_midias`, `agent_midia_agentes` e no bucket.

let clientId = "";
const agentes: string[] = [];
const midias: number[] = [];
const arquivos: string[] = [];
const CHAVE = `teste_e2e_${Date.now()}`.slice(0, 40);

test.beforeAll(async () => {
  clientId = (await tenantDeTeste(servico())).clientId;
});

test.afterAll(async () => {
  const svc = servico();
  if (midias.length) await svc.from("agent_midias").delete().in("id", midias);
  if (arquivos.length) await svc.storage.from("whatsapp-media").remove(arquivos);
  if (agentes.length) {
    await svc.from("agent_publications").delete().in("agente_id", agentes);
    await svc.from("agentes").delete().in("id", agentes).eq("padrao", false);
  }
});

test("cadastrar mídia só para um agente, mudar quem pode usar e editar", async ({ page }) => {
  const svc = servico();
  const novo = await page.request.post(`/api/clients/${clientId}/agentes`, { data: { nome: "Agente de teste e2e (mídias)" } });
  expect(novo.status(), await novo.text()).toBe(200);
  const agenteId = (await novo.json()).agente.id as string;
  agentes.push(agenteId);

  // O arquivo errado é recusado antes de qualquer URL.
  const errado = await page.request.post(`/api/clients/${clientId}/midias/upload-url`, { data: { tipo: "document", mime: "image/png", size: 10 } });
  expect(errado.status()).toBe(400);

  const pdf = Buffer.from("%PDF-1.4\n% teste e2e\n");
  const url = await page.request.post(`/api/clients/${clientId}/midias/upload-url`, { data: { tipo: "document", mime: "application/pdf", size: pdf.length } });
  expect(url.status(), await url.text()).toBe(200);
  const { bucket, path, token } = await url.json();
  expect(bucket).toBe("whatsapp-media");
  expect(path).toMatch(new RegExp(`^${clientId}/biblioteca/[0-9a-f-]+\\.pdf$`));
  arquivos.push(path);

  // Sem o arquivo no bucket a mídia não grava.
  const semArquivo = await page.request.post(`/api/clients/${clientId}/midias`, {
    data: { tipo: "document", path, mime: "application/pdf", chave: CHAVE, descricao: "PDF de teste.", quandoEnviar: "Nunca (teste).", ativo: false },
  });
  expect(semArquivo.status()).toBe(400);

  const subiu = await svc.storage.from(bucket).uploadToSignedUrl(path, token, pdf, { contentType: "application/pdf" });
  expect(subiu.error).toBeNull();

  const criada = await page.request.post(`/api/clients/${clientId}/midias`, {
    data: {
      tipo: "document",
      path,
      mime: "application/pdf",
      chave: CHAVE,
      descricao: "PDF de teste.",
      quandoEnviar: "Nunca (teste).",
      nomeArquivo: "Teste.pdf",
      ativo: false,
      acesso: { todos: false, agentes: [agenteId] },
    },
  });
  expect(criada.status(), await criada.text()).toBe(200);
  const { midia } = await criada.json();
  midias.push(midia.id);
  expect(midia).toMatchObject({ chave: CHAVE, tipo: "document", ativo: false, acesso: { todos: false, agentes: [agenteId] } });
  const { data: linha } = await svc.from("agent_midias").select("todos_os_agentes, path, nome_arquivo").eq("id", midia.id).single();
  expect(linha).toMatchObject({ todos_os_agentes: false, path, nome_arquivo: "Teste.pdf" });
  const { data: lig } = await svc.from("agent_midia_agentes").select("agente_id").eq("midia_id", midia.id);
  expect(lig).toEqual([{ agente_id: agenteId }]);

  // Chave repetida: 409.
  const repetida = await page.request.post(`/api/clients/${clientId}/midias`, {
    data: { tipo: "document", path, mime: "application/pdf", chave: CHAVE, descricao: "x", quandoEnviar: "x", ativo: false },
  });
  expect(repetida.status()).toBe(409);

  // Quem pode usar: sem ninguém é recusado; um agente de fora também; Todos limpa a ligação.
  const acesso = (a: unknown) => page.request.put(`/api/clients/${clientId}/acesso`, { data: { tipo: "midia", id: String(midia.id), acesso: a } });
  expect((await acesso({ todos: false, agentes: [] })).status()).toBe(400);
  expect((await acesso({ todos: false, agentes: ["00000000-0000-0000-0000-000000000000"] })).status()).toBe(400);
  const todos = await acesso({ todos: true });
  expect(todos.status(), await todos.text()).toBe(200);
  const { data: depois } = await svc.from("agent_midias").select("todos_os_agentes").eq("id", midia.id).single();
  expect(depois?.todos_os_agentes).toBe(true);
  const { count } = await svc.from("agent_midia_agentes").select("agente_id", { count: "exact", head: true }).eq("midia_id", midia.id);
  expect(count).toBe(0);
  // Volta a restringir (a mídia de teste nunca fica liberada para o agente de verdade).
  expect((await acesso({ todos: false, agentes: [agenteId] })).status()).toBe(200);

  // Editar: textos e o liga/desliga; a chave não muda.
  const editada = await page.request.patch(`/api/clients/${clientId}/midias`, {
    data: { id: midia.id, descricao: "PDF de teste, editado.", quandoEnviar: "Nunca (teste).", ativo: false },
  });
  expect(editada.status(), await editada.text()).toBe(200);
  expect((await editada.json()).midia).toMatchObject({ chave: CHAVE, descricao: "PDF de teste, editado." });

  // Item de outra empresa ou inexistente: 404.
  expect((await page.request.put(`/api/clients/${clientId}/acesso`, { data: { tipo: "documento", id: "00000000-0000-0000-0000-000000000000", acesso: { todos: true } } })).status()).toBe(404);
});
