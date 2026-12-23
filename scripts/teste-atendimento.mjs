// TESTE DE ATENDIMENTO: ver o cabeçalho de features/nucleo/testes/atendimento/principal.ts.
//
//   node scripts/teste-atendimento.mjs --seco
//   node scripts/teste-atendimento.mjs --teto 5
//
// Fora do vitest e do CI. As empresas são inventadas: nenhum banco é lido, e as variáveis do Supabase, da
// Evolution e do n8n são apagadas antes de carregar o código. Nada sai para o WhatsApp.
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createJiti } from "jiti";

const raiz = fileURLToPath(new URL("..", import.meta.url));
if (existsSync(`${raiz}.env.local`)) process.loadEnvFile(`${raiz}.env.local`);
for (const k of Object.keys(process.env)) {
  if (/^(EVOLUTION_|N8N_|SUPABASE_|NEXT_PUBLIC_SUPABASE_)/.test(k)) delete process.env[k];
}

const jiti = createJiti(import.meta.url, {
  alias: { "server-only": `${raiz}scripts/ensaio/vazio.ts`, "@": raiz },
});
const { principal } = await jiti.import(`${raiz}features/nucleo/testes/atendimento/principal.ts`);
await principal(process.argv.slice(2));
