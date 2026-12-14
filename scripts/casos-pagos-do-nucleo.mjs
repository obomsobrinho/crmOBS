// CASOS PAGOS DO NÚCLEO (T2-56): ver o cabeçalho de features/nucleo/testes/casos-pagos/principal.ts.
//
//   node scripts/casos-pagos-do-nucleo.mjs [--casos C02,C05] [--vezes N] [--saida arquivo.json] [--teto 24] [--seco] [--sem-banco]
//
// Fora do vitest e do CI. Lê o .env.local (Supabase e OpenAI). O banco é lido de verdade só para a OBS
// (persona e conhecimento), por um cliente que barra toda escrita (scripts/ensaio/servico-somente-leitura.ts);
// as variáveis da Evolution e do n8n são apagadas antes de carregar o código: nada sai para o WhatsApp.
import { fileURLToPath } from "node:url";
import { createJiti } from "jiti";

const raiz = fileURLToPath(new URL("..", import.meta.url));
process.loadEnvFile(`${raiz}.env.local`);
for (const k of Object.keys(process.env)) {
  if (k.startsWith("EVOLUTION_") || k.startsWith("N8N_")) delete process.env[k];
}

const jiti = createJiti(import.meta.url, {
  alias: {
    "@/lib/supabase/service": `${raiz}scripts/ensaio/servico-somente-leitura.ts`,
    "server-only": `${raiz}scripts/ensaio/vazio.ts`,
    "@": raiz,
  },
});
const { principal } = await jiti.import(`${raiz}features/nucleo/testes/casos-pagos/principal.ts`);
await principal(process.argv.slice(2));
