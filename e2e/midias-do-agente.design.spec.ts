import { test, expect, type Page } from "@playwright/test";
import { chaveSugerida, problemaDaMidia, problemaDoArquivo, caminhoDaMidiaNova, MAX_BYTES_DA_MIDIA } from "../lib/midias";
import { resumoDoAcesso, acessoDaLinha } from "../lib/acesso-do-agente";

// DOCUMENTOS E MÍDIAS POR AGENTE NA TELA (01/12/2026): "quem pode usar" em cada documento
// e mídia, e o cadastro de mídia (vídeo, imagem ou PDF) pelo /agente. Prévia com dados
// falsos (/design/agente?acesso=1): nada é gravado. Só nas empresas do dono do produto;
// sem `acesso` a tela é a de sempre.

const PREVIA = "/design/agente?acesso=1";

async function abrir(page: Page, extra = "") {
  await page.goto(`${PREVIA}${extra}`);
  // No guiado o bloco mora numa aba fechada (montada, escondida): basta estar na página.
  await expect(page.locator('[data-bloco="midias-do-agente"]')).toBeAttached({ timeout: 30_000 });
}

test.describe("Mídias do agente: regras puras", () => {
  test("a chave sugerida sai do nome do arquivo, sem acento e com _", () => {
    expect(chaveSugerida("Planos e Valores.pdf")).toBe("planos_e_valores");
    expect(chaveSugerida("Vídeo  Como-Funciona (final).MP4")).toBe("video_como_funciona_final");
  });

  test("o arquivo: formato do tipo, vazio e o teto de 16 MB", () => {
    expect(problemaDoArquivo("document", "application/pdf", 1000)).toBeNull();
    expect(problemaDoArquivo("document", "image/png", 1000)).toContain("PDF");
    expect(problemaDoArquivo("video", "video/mp4", 0)).toBe("O arquivo está vazio.");
    expect(problemaDoArquivo("image", "image/jpeg", MAX_BYTES_DA_MIDIA + 1)).toContain("16 MB");
  });

  test("os campos: chave no formato, descrição e quando enviar obrigatórios, textos aparados", () => {
    const base = { chave: "planos", descricao: " PDF dos planos ", quandoEnviar: " quando pedirem ", legenda: "", nomeArquivo: "" };
    const ok = problemaDaMidia(base);
    expect(ok).toEqual({ ok: true, campos: { ...base, descricao: "PDF dos planos", quandoEnviar: "quando pedirem" } });
    expect(problemaDaMidia({ ...base, chave: "Planos" })).toMatchObject({ ok: false, campo: "chave" });
    expect(problemaDaMidia({ ...base, descricao: "  " })).toMatchObject({ ok: false, campo: "descricao" });
    expect(problemaDaMidia({ ...base, quandoEnviar: "" })).toMatchObject({ ok: false, campo: "quandoEnviar" });
  });

  test("o caminho novo fica na pasta das mídias da empresa, com a extensão do formato", () => {
    expect(caminhoDaMidiaNova("c1", "u1", "document", "application/pdf")).toBe("c1/biblioteca/u1.pdf");
    expect(caminhoDaMidiaNova("c1", "u1", "document", "image/png")).toBeNull();
  });

  test("o resumo de quem pode usar e a leitura da ligação", () => {
    const agentes = [{ id: "a", nome: "Tony" }, { id: "b", nome: "Chalés" }, { id: "c", nome: "Reativação" }];
    expect(resumoDoAcesso({ todos: true }, agentes)).toBe("Todos os agentes");
    expect(resumoDoAcesso({ todos: false, agentes: ["b"] }, agentes)).toBe("Só Chalés");
    expect(resumoDoAcesso({ todos: false, agentes: ["a", "b", "c"] }, agentes)).toBe("Só Tony e mais 2");
    expect(resumoDoAcesso({ todos: false, agentes: [] }, agentes)).toBe("Nenhum agente");
    expect(acessoDaLinha(true, [{ agente_id: "a" }])).toEqual({ todos: true });
    expect(acessoDaLinha(false, [{ agente_id: "b" }])).toEqual({ todos: false, agentes: ["b"] });
  });
});

test.describe("Mídias do agente: a tela (prévia)", () => {
  test("cada documento e cada mídia diz quem pode usar; a mídia desligada aparece marcada", async ({ page }) => {
    await abrir(page, "&modo=avancado&agentes=extra");
    const docs = page.locator('[data-slot="docs-lista"]');
    await expect(docs.locator('[data-slot="quem-pode-usar"]').first()).toHaveText("Só Site para chalé");
    const midias = page.locator('[data-slot="midias-lista"]');
    await expect(midias.locator("li")).toHaveCount(3);
    await expect(midias.locator('[data-midia="planos_e_valores"] [data-slot="quem-pode-usar"]')).toHaveText("Só Site para chalé");
    await expect(midias.locator('[data-midia="foto_fachada"]')).toContainText("Desligada");
  });

  test("quem pode usar: Todos os agentes grava e o resumo muda; Só estes sem ninguém não salva", async ({ page }) => {
    await abrir(page, "&modo=avancado");
    const linha = page.locator('[data-midia="planos_e_valores"]');
    await linha.locator('[data-slot="quem-pode-usar"]').click();
    const dialogo = page.locator('[data-dialogo="quem-pode-usar"]');
    await expect(dialogo).toBeVisible();
    // Desmarca o único agente: sem ninguém, Salvar fica travado e a frase diz o que falta.
    await dialogo.getByLabel("Site para chalé").click();
    await expect(dialogo.getByText("Marque pelo menos um agente.")).toBeVisible();
    await expect(dialogo.getByRole("button", { name: "Salvar" })).toBeDisabled();
    await dialogo.locator('[data-opcao="todos"]').click();
    await expect(dialogo.locator('[data-slot="lista-de-agentes"]')).toHaveCount(0);
    await dialogo.getByRole("button", { name: "Salvar" }).click();
    await expect(dialogo).toHaveCount(0);
    await expect(linha.locator('[data-slot="quem-pode-usar"]')).toHaveText("Todos os agentes");
  });

  test("cadastrar um PDF: a chave vem do nome, o nome no WhatsApp também, e a mídia entra na lista", async ({ page }) => {
    await abrir(page, "&midias=0");
    // No guiado o bloco mora na aba "O que ele pode fazer".
    await page.getByRole("tab", { name: /pode fazer/i }).click();
    await expect(page.locator('[data-slot="midias-lista"]')).toContainText("Nenhuma mídia ainda.");
    await page.locator('[data-slot="cadastrar-midia"]').click();
    const folha = page.locator('[data-folha="midia"]');
    await expect(folha).toBeVisible();
    // Sem arquivo, Cadastrar diz o que falta.
    await folha.locator('[data-slot="salvar-midia"]').click();
    await expect(folha.getByText("Escolha o arquivo.")).toBeVisible();
    // Um arquivo do tipo errado é recusado na hora.
    await folha.locator('[data-slot="arquivo-da-midia"]').setInputFiles({ name: "foto.png", mimeType: "image/png", buffer: Buffer.from("x") });
    await expect(folha.getByText(/não serve para documento/)).toBeVisible();
    await folha.locator('[data-slot="arquivo-da-midia"]').setInputFiles({ name: "Planos e Valores.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4") });
    await expect(folha.locator('[data-slot="arquivo-escolhido"]')).toContainText("Planos e Valores.pdf");
    await expect(folha.getByPlaceholder("planos_e_valores")).toHaveValue("planos_e_valores");
    await expect(folha.getByPlaceholder("Planos e valores.pdf")).toHaveValue("Planos e Valores.pdf");
    await folha.getByPlaceholder("PDF com os planos e o valor de cada um.").fill("PDF com os planos e valores.");
    await folha.getByPlaceholder("Quando a pessoa perguntar os planos ou quanto custa.").fill("Quando perguntarem o preço.");
    // Só estes, com o agente de chalés.
    await folha.locator('[data-opcao="so-estes"]').click();
    await folha.getByLabel("Site para chalé").click();
    await folha.locator('[data-slot="salvar-midia"]').click();
    await expect(folha).toHaveCount(0);
    const nova = page.locator('[data-midia="planos_e_valores"]');
    await expect(nova).toContainText("PDF com os planos e valores.");
    await expect(nova.locator('[data-slot="quem-pode-usar"]')).toHaveText("Só Site para chalé");
  });

  test("editar: o arquivo e a chave não mudam; desligar marca a mídia", async ({ page }) => {
    await abrir(page, "&modo=avancado");
    await page.getByRole("button", { name: "Editar video_como_funciona" }).click();
    const folha = page.locator('[data-folha="midia"]');
    await expect(folha.locator('[data-slot="tipo-da-midia"]')).toHaveCount(0);
    await expect(folha.locator('[data-slot="arquivo-da-midia"]')).toHaveCount(0);
    await folha.getByRole("switch").click();
    await folha.locator('[data-slot="salvar-midia"]').click();
    await expect(page.locator('[data-midia="video_como_funciona"]')).toContainText("Desligada");
  });

  test("fora das empresas do dono do produto a tela é a de sempre: sem mídias e sem quem pode usar", async ({ page }) => {
    await page.goto("/design/agente?modo=avancado");
    await expect(page.locator("textarea").first()).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('[data-bloco="midias-do-agente"]')).toHaveCount(0);
    await expect(page.locator('[data-slot="quem-pode-usar"]')).toHaveCount(0);
    await page.goto("/design/agente");
    await expect(page.locator('[data-slot="docs-lista"]')).toBeAttached({ timeout: 30_000 });
    await expect(page.locator('[data-slot="quem-pode-usar"]')).toHaveCount(0);
  });

  test("nenhum travessão nos blocos novos", async ({ page }) => {
    await abrir(page, "&modo=avancado");
    const texto = await page.locator('[data-bloco="midias-do-agente"]').innerText();
    expect(texto).not.toMatch(/[–—]/);
  });
});
