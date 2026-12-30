import { ErroDaApi, FRASE_SEM_RESPOSTA } from "@/lib/query/erro";
import type { FonteFinanceiro } from "./fonte";

/**
 * `/design` only: failure, delay and offline over the memory source, so the screens can be proven.
 * `falha` is `kind:method` joined by `;`:
 * `offline` (the write never arrives), `perdida` (the first one is applied and its answer is lost),
 * `leitura` (the first read is refused), `pagina` (the first next page is refused: page 2 on of a table,
 * the next rows of a feed).
 * `lenta` (every read takes 1.5 s).
 * `demora` delays every write, in ms.
 */

const ESCRITAS = new Set([
  "criar", "corrigir", "receber", "estornar", "descontar", "renegociar", "cancelar", "definirExito",
  "resolverHorario", "salvarServico", "removerServico", "criarDespesa", "mudarDespesa", "anexarComprovante",
  "criarServico", "salvarFormas", "criarForma", "salvarForma",
]);

export function comFalhas<T extends FonteFinanceiro>(fonte: T, falha = "", demora = 0): T {
  const falhas = new Map(
    falha.split(";").filter(Boolean).map((f) => {
      const [tipo, metodo] = f.split(":");
      return [metodo, tipo] as const;
    })
  );
  if (!falhas.size && !demora) return fonte;
  const jaFalhou = new Set<string>();
  const primeira = (metodo: string) => !jaFalhou.has(metodo) && !!jaFalhou.add(metodo);
  const semRede = () => new TypeError(FRASE_SEM_RESPOSTA);
  const recusa = () => new ErroDaApi(400, FRASE_SEM_RESPOSTA);
  // eslint-disable-next-line no-restricted-syntax -- the entries are the source's own methods, wrapped; TS cannot follow that
  return Object.fromEntries(
    Object.entries(fonte).map(([metodo, fazer]: [string, (...a: unknown[]) => Promise<unknown>]) => [
      metodo,
      async (...args: unknown[]) => {
        const tipo = falhas.get(metodo);
        if (ESCRITAS.has(metodo) && demora) await new Promise((ok) => setTimeout(ok, demora));
        if (tipo === "lenta") await new Promise((ok) => setTimeout(ok, 1500));
        if (tipo === "offline") throw semRede();
        if (tipo === "leitura" && primeira(metodo)) throw recusa();
        // The second argument is the page number of a table or the last row of a feed.
        if (tipo === "pagina" && args[1] != null && args[1] !== 1 && primeira(metodo)) throw recusa();
        const r = await fazer(...args);
        if (tipo === "perdida" && primeira(metodo)) throw semRede();
        return r;
      },
    ])
  ) as unknown as T;
}
