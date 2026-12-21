// RÓTULOS DO DONO (T3B-21): ver o cabeçalho de features/nucleo/testes/bancada/rotulos/planilha.ts.
//
//   node scripts/rotulos-do-nucleo.mjs gerar [--limite 80]
//   node scripts/rotulos-do-nucleo.mjs converter --planilha <arquivo.xlsx>
//   node scripts/rotulos-do-nucleo.mjs converter-perguntas --planilha <arquivo.xlsx>
//   node scripts/rotulos-do-nucleo.mjs perguntas
//   node scripts/rotulos-do-nucleo.mjs fontes
//
// Fora do vitest e do CI. Lê o .env.local (Supabase). O banco é só lido (o cliente de serviço é trocado pelo que
// barra toda escrita, scripts/ensaio/servico-somente-leitura.ts) e só a OBS. Tudo vai para
// features/nucleo/testes/bancada/dados-reais/ (fora do git).
import { fileURLToPath } from "node:url";
import { createJiti } from "jiti";

const raiz = fileURLToPath(new URL("..", import.meta.url));
process.loadEnvFile(`${raiz}.env.local`);
for (const k of Object.keys(process.env)) {
  if (k.startsWith("EVOLUTION_") || k.startsWith("N8N_") || k.startsWith("OPENAI_")) delete process.env[k];
}

const jiti = createJiti(import.meta.url, {
  alias: {
    "@/lib/supabase/service": `${raiz}scripts/ensaio/servico-somente-leitura.ts`,
    "server-only": `${raiz}scripts/ensaio/vazio.ts`,
    "@": raiz,
  },
});
const { principal } = await jiti.import(`${raiz}features/nucleo/testes/bancada/rotulos/planilha.ts`);
await principal(process.argv.slice(2));
