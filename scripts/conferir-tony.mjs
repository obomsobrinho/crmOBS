// CONFERIR O TONY IDÊNTICO contra o banco de verdade (27/11/2026). Vários agentes
// por empresa (docs/plano-agentes-por-campanha.md) não podem mudar um byte do
// prompt do agente padrão. Este script lê a linha real da OBS e compara o md5 do
// prompt montado pelo caminho antigo (congelado em scripts/ensaio/tony-real.ts)
// com o caminho que o turno usa hoje. Só leitura; imprime hashes, nunca texto.
//
//   node scripts/conferir-tony.mjs            (OBS)
//   node scripts/conferir-tony.mjs "Empresa"  (outra empresa)
//
// Roda pelo `logado` (`e2e/tony-identico.auth.spec.ts`).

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
const { conferirTony } = await jiti.import(`${raiz}scripts/ensaio/tony-real.ts`);
let depois;
try {
  const m = await jiti.import(`${raiz}lib/agente-do-turno.ts`);
  if (typeof m.personaDoAgente === "function")
    depois = (row, agendaAtiva) => m.personaDoAgente({ padrao: row, extra: null }, agendaAtiva).persona;
} catch {
  // antes da entrega 1 o módulo não existe: só o hash de referência
}
const r = await conferirTony(process.argv[2] || "OBS", depois);
console.log(JSON.stringify(r));
process.exit(r.ok ? 0 : 1);
