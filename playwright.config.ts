import fs from "node:fs";
import { defineConfig, devices } from "@playwright/test";

// Carrega credenciais de teste de .env.e2e.local (fora do git). Evita dep extra.
try {
  for (const line of fs.readFileSync(".env.e2e.local", "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
  }
} catch {
  // sem arquivo local: só os testes sem login rodam.
}

// Testes e2e do CRM. Rodam contra o dev server (porta 3001 por padrão). Os testes
// sem login batem nas telas /design (liberadas pelo proxy em dev). Os testes com
// login usam o storageState gravado por e2e/auth.setup.ts (credenciais em
// .env.e2e.local, fora do git).
//
// `E2E_PORT` existe porque o Next 16 RECUSA um segundo dev server no mesmo
// diretório: se já existe um rodando em OUTRA porta (o do dia a dia, por
// exemplo), o Playwright não consegue subir o dele e a suíte nem começa. Com
// `E2E_PORT=3000 npm run test:e2e -- --project=sem-login` ele reusa o que já está
// no ar, em vez de obrigar a derrubar o servidor de quem está trabalhando.
const PORTA = process.env.E2E_PORT ?? "3001";
const BASE = `http://localhost:${PORTA}`;

// O projeto `ia` (as 12 armadilhas contra o cérebro real) SÓ EXISTE quando foi
// pedido pelo nome na linha de comando. Cada execução dele faz 12 chamadas ao
// modelo, que custam dinheiro; `npm run test:e2e` (todos os projetos) não pode
// pagar isso sem querer. `--project=ia` e `--project ia` entram; o resto, não.
//
// ⚠️ Os WORKERS recarregam este arquivo sem os argumentos da linha de comando
// (o `argv` deles é o do processo filho), e um projeto que existe no processo
// principal e não existe no worker falha com "Project ia not found". Por isso a
// decisão é copiada para o ambiente, que o worker herda.
const IA_PEDIDO =
  process.env.E2E_IA === "1" ||
  process.argv.some((a) => a === "ia" || a === "--project=ia");
if (IA_PEDIDO) process.env.E2E_IA = "1";
// O projeto `n8n` (01/10/2026) segue a MESMA regra: ponta a ponta contra o n8n
// de PRODUÇÃO e o cérebro real, com o telefone impossível (DDD 00). Cada rodada
// chama o modelo e o Whisper de verdade, então só roda quando pedida pelo nome.
const N8N_PEDIDO =
  process.env.E2E_N8N === "1" ||
  process.argv.some((a) => a === "n8n" || a === "--project=n8n");
if (N8N_PEDIDO) process.env.E2E_N8N = "1";
// O projeto `bateria` (05/10/2026): os 70 casos de diagnóstico do atendimento
// contra o cérebro real (`*.bateria.spec.ts`). Mesma regra: paga, só pelo nome.
const BATERIA_PEDIDA =
  process.env.E2E_BATERIA === "1" ||
  process.argv.some((a) => a === "bateria" || a === "--project=bateria");
if (BATERIA_PEDIDA) process.env.E2E_BATERIA = "1";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: BASE,
    trace: "on-first-retry",
  },
  webServer: {
    command: `npm run dev -- -p ${PORTA}`,
    url: BASE,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
  projects: [
    // Prepara as sessões logadas (dono e atendente) uma vez; os testes
    // autenticados reusam.
    // Desde 26/09/2026 também SEMEIA a conversa de teste no tenant de teste
    // (`semente.setup.ts`, ver `e2e/semente.ts`), com autorização do dono.
    // `teardown` (02/12/2026, dono): quando tudo que depende de `setup` termina (as
    // suítes que gravam em produção), `reindex` mede o inchaço dos índices e
    // reindexa fora do horário de atendimento (`e2e/reindex.teardown.ts`).
    { name: "setup", testMatch: /(auth|semente)\.setup\.ts/, teardown: "reindex" },
    { name: "reindex", testMatch: /reindex\.teardown\.ts/ },
    {
      name: "sem-login",
      testMatch: /.*\.design\.spec\.ts/,
      use: { ...devices["Desktop Chrome"] },
    },
    {
      // Celular (plano do mobile, 23/09/2026): as telas /design em 375x812, com
      // toque. Pixel 5 porque é Chromium (o único navegador instalado aqui); o
      // tamanho é o do desenho, não o do aparelho.
      name: "mobile",
      testMatch: /.*.mobile.spec.ts/,
      use: { ...devices["Pixel 5"], viewport: { width: 375, height: 812 } },
    },
    {
      name: "logado",
      testMatch: /.*\.auth\.spec\.ts/,
      // ⚠️ DOIS workers, não o padrão (28/09/2026). Cada tela com login consulta a
      // sessão no Supabase Auth mais de uma vez, e com 4 workers a suíte fazia de
      // 100 a 200 chamadas por minuto ao Auth. O projeto do Supabase é pequeno: o
      // Auth passou a devolver 500 e 504 (sem conseguir falar com o próprio banco)
      // e os testes de login, recuperar senha e arrastar caíam de vez em quando,
      // sem defeito nenhum no produto. Visto nos logs do Auth.
      workers: 2,
      use: {
        ...devices["Desktop Chrome"],
        storageState: "e2e/.auth/dono.json",
      },
      dependencies: ["setup"],
    },
    // Permissões do ATENDENTE. Projeto próprio porque é a única forma honesta de
    // provar o que é dono-only: com a sessão do dono, cada uma dessas asserções
    // provaria o contrário do que afirma. Existe desde 17/09/2026, quando o
    // segundo usuário passou a existir no tenant de teste.
    {
      name: "atendente",
      testMatch: /.*\.att\.spec\.ts/,
      use: {
        ...devices["Desktop Chrome"],
        storageState: "e2e/.auth/atendente.json",
      },
      dependencies: ["setup"],
    },
    // Testes que afirmam AUSÊNCIA ("isto não deve acontecer") e por isso não
    // toleram outro worker escrevendo no mesmo tenant ao mesmo tempo.
    //
    // ⚠️ Existe porque um deles quebrou de verdade: o teste do realtime exige que
    // abrir o inbox NÃO re-busque a lista, e os testes de pipeline, rodando em
    // paralelo, escrevem em `conversations`. O realtime fez o que devia, a lista
    // re-buscou, e a asserção de zero caiu com 5. O código estava certo e o teste
    // errado. `dependencies` faz este projeto começar só depois que o `logado`
    // inteiro terminou, e um worker só impede que eles briguem entre si.
    {
      name: "logado-serial",
      testMatch: /.*\.serial\.spec\.ts/,
      fullyParallel: false,
      workers: 1,
      use: {
        ...devices["Desktop Chrome"],
        storageState: "e2e/.auth/dono.json",
      },
      dependencies: ["logado"],
    },
    // As 12 armadilhas contra o cérebro real (`*.ia.spec.ts`). Condicional a
    // `IA_PEDIDO` (ver o topo): fora de `logado` porque paga 12 chamadas ao
    // modelo, e fora da lista padrão para ninguém pagar sem querer.
    //
    // `retries: 0` (29/10/2026, pedido do dono): a repetição automática pagava
    // cada falha em dobro sem ninguém pedir. Repetir um caso que falhou é decisão
    // de quem roda (`--retries=1`), sabendo que custa.
    ...(IA_PEDIDO
      ? [
          {
            name: "ia",
            testMatch: /.*\.ia\.spec\.ts/,
            retries: 0,
            workers: 3,
            use: {
              ...devices["Desktop Chrome"],
              storageState: "e2e/.auth/dono.json",
            },
            dependencies: ["setup"],
          },
        ]
      : []),
    // Ponta a ponta do atendimento (`*.n8n.spec.ts`): webhook simulado da
    // Evolution -> n8n de produção -> cérebro -> banco, e a tela de Conversas
    // conferindo o resultado. Um worker só: os cenários escrevem na MESMA
    // conversa de teste.
    ...(N8N_PEDIDO
      ? [
          {
            name: "n8n",
            testMatch: /.*.n8n.spec.ts/,
            workers: 1,
            timeout: 240_000,
            use: {
              ...devices["Desktop Chrome"],
              storageState: "e2e/.auth/dono.json",
            },
            dependencies: ["setup"],
          },
        ]
      : []),
    // Os 70 casos de diagnóstico do atendimento. `retries: 1` pelo mesmo motivo
    // do `ia`: o modelo varia, e só duas falhas seguidas contam.
    ...(BATERIA_PEDIDA
      ? [
          {
            name: "bateria",
            testMatch: /.*\.bateria\.spec\.ts/,
            retries: 1,
            workers: 3,
            use: {
              ...devices["Desktop Chrome"],
              storageState: "e2e/.auth/dono.json",
            },
            dependencies: ["setup"],
          },
        ]
      : []),
  ],
});
