// CALIBRAÇÃO DO JUIZ (T3B-24): ver o cabeçalho de features/nucleo/testes/bancada/juiz/principal.ts.
//
//   node scripts/calibrar-juiz.mjs --seco --rotulos <arquivo.jsonl> --fontes <arquivo.json> --trocas <arquivo.json> --juizes anthropic/claude-inventado --saida <arquivo.json>
//   node scripts/calibrar-juiz.mjs --rotulos <arquivo.jsonl> --fontes <arquivo.json> --trocas <arquivo.json> --juizes anthropic/claude-inventado --teto 2 --saida <arquivo.json>
//
// Fora do vitest e do CI. O .env.local é lido só se existir, então uma rodada seca funciona sem ele
// (uma rodada paga continua falhando sem OPENROUTER_API_KEY). As variáveis da Evolution, do n8n e da
// OpenAI são apagadas antes de carregar o código: nada sai para o WhatsApp nem para o modelo que
// responde, só as chamadas pagas do juiz ao OpenRouter saem desta máquina.
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createJiti } from "jiti";

const raiz = fileURLToPath(new URL("..", import.meta.url));
const envLocal = `${raiz}.env.local`;
if (existsSync(envLocal)) process.loadEnvFile(envLocal);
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
const { principal } = await jiti.import(`${raiz}features/nucleo/testes/bancada/juiz/principal.ts`);
await principal(process.argv.slice(2));
