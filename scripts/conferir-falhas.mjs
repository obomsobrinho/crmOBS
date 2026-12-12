// CONFERÊNCIA DAS FALHAS DO TURNO (01/12/2026): roda `processTurn` contra banco,
// Evolution e modelo de mentira (scripts/falhas/), um cenário por etapa que pode
// falhar, e imprime o resultado em JSON. Nada sai da máquina; não lê .env.
//   node scripts/conferir-falhas.mjs
import { fileURLToPath } from "node:url";
import { createJiti } from "jiti";

const raiz = fileURLToPath(new URL("..", import.meta.url));
const jiti = createJiti(import.meta.url, {
  alias: {
    "@/lib/supabase/service": `${raiz}scripts/falhas/svc-falso.ts`,
    "@/lib/evolution": `${raiz}scripts/falhas/evolution-falsa.ts`,
    "next/server": `${raiz}scripts/falhas/next-server-falso.ts`,
    "server-only": `${raiz}scripts/ensaio/vazio.ts`,
    "@": raiz,
  },
});
const { conferir } = await jiti.import(`${raiz}scripts/falhas/main.ts`);
console.log(JSON.stringify(await conferir()));
