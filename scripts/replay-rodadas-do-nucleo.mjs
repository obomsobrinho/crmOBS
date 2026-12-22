// REPLAY DAS RODADAS REAIS (T3B-25): ver o cabeçalho de features/nucleo/testes/bancada/replay-rodadas.ts.
//
//   node scripts/bancada-do-nucleo.mjs [--conjunto regressao|capacidade|todos] [--casos C01,C06] [--vezes N] [--teto <usd>] [--seco] [--sem-banco] [--saida arquivo.json] [--base resumo.json] [--historico arquivo.json] [--modelo vendor/modelo] [--colunas a.json,b.json]
//
// Fora do vitest e do CI (os testes de principal.ts rodam só --seco --sem-banco). Telemetria, sharing e cache
// do promptfoo são desligados antes de carregar qualquer código deste repo (B3): nada sai da máquina além das
// chamadas do modelo de uma rodada paga. O .env.local é lido só se existir, então uma rodada seca sem banco
// funciona sem ele (uma rodada paga continua falhando sem OPENAI_API_KEY). O banco é lido de verdade só para a
// OBS (persona e conhecimento), por um cliente que barra toda escrita (scripts/ensaio/servico-somente-leitura.ts);
// as variáveis da Evolution e do n8n são apagadas antes de carregar o código: nada sai para o WhatsApp.
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createJiti } from "jiti";

const raiz = fileURLToPath(new URL("..", import.meta.url));
process.env.PROMPTFOO_DISABLE_TELEMETRY = "1";
process.env.PROMPTFOO_DISABLE_SHARING = "true";
process.env.PROMPTFOO_CACHE_ENABLED = "false";
const envLocal = `${raiz}.env.local`;
if (existsSync(envLocal)) process.loadEnvFile(envLocal);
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
const { principal } = await jiti.import(`${raiz}features/nucleo/testes/bancada/replay-rodadas.ts`);
await principal(process.argv.slice(2));
