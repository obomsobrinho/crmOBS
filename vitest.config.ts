import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Vitest só para regra pura, auxiliar de cache e esquema (docs/plano-dados-e-estado.md, D2).
// Tela e fluxo continuam no Playwright (`e2e/`).
//
// Projeto `sql` (núcleo do agente, docs/plano-core-agente-v6.md, 17.1): roda num Postgres
// descartável (scripts/sql-teste/url.mjs). Sem endereço, os testes são pulados. Um arquivo
// por vez, porque todos usam o mesmo banco.
export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./", import.meta.url)) },
  },
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: "unit",
          include: ["lib/**/*.test.ts", "features/**/*.test.ts"],
          exclude: ["**/*.sql.test.ts", "**/node_modules/**"],
          environment: "node",
        },
      },
      {
        extends: true,
        test: {
          name: "sql",
          include: ["features/**/*.sql.test.ts"],
          environment: "node",
          globalSetup: ["./scripts/sql-teste/preparar.mjs"],
          fileParallelism: false,
        },
      },
    ],
  },
});
