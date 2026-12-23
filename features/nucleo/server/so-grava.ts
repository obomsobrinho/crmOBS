// `observa` (spec 18): the whole turn runs and nothing is written. Reads go to the real client; every
// write is only noted, and the history stops at the message the round is about.
import type { createServiceClient } from "@/lib/supabase/service";

type Svc = ReturnType<typeof createServiceClient>;

const RPC_DE_LEITURA = /^(match_|painel_|inbox_|chat_resumo_|tenant_members|nucleo_conhecimento_)/;

/** Accepts any filter chain and answers as a write that worked. */
function respostaFalsa() {
  let um = false;
  const alvo = {} as Record<string, unknown>;
  const cadeia: unknown = new Proxy(alvo, {
    get(_, prop) {
      if (prop === "then") {
        const linha = { id: 0 };
        return (ok: (v: unknown) => unknown, erro?: (e: unknown) => unknown) =>
          Promise.resolve({ data: um ? linha : [linha], error: null, count: 0 }).then(ok, erro);
      }
      return () => {
        if (prop === "single" || prop === "maybeSingle") um = true;
        return cadeia;
      };
    },
  });
  return cadeia;
}

export function soGrava(real: Svc, historicoAte: number | null): { svc: Svc; escritas: string[] } {
  const escritas: string[] = [];
  const anotar = (oQue: string) => {
    escritas.push(oQue);
    return respostaFalsa();
  };
  // eslint-disable-next-line no-restricted-syntax -- a stand-in client: only the four methods the turn uses
  const r = real as unknown as {
    from: (t: string) => { select: (...a: unknown[]) => { lte: (c: string, v: number) => unknown } };
    rpc: (f: string, a?: unknown, o?: unknown) => unknown;
    storage: unknown;
  };
  const svc = {
    from: (tabela: string) => ({
      select: (...args: unknown[]) => {
        const consulta = r.from(tabela).select(...args);
        return tabela === "chat_messages" && historicoAte !== null ? consulta.lte("id", historicoAte) : consulta;
      },
      insert: () => anotar(`insert ${tabela}`),
      update: () => anotar(`update ${tabela}`),
      upsert: () => anotar(`upsert ${tabela}`),
      delete: () => anotar(`delete ${tabela}`),
    }),
    rpc: (fn: string, args?: unknown, opcoes?: unknown) =>
      RPC_DE_LEITURA.test(fn) ? r.rpc(fn, args, opcoes) : anotar(`rpc ${fn}`),
    storage: r.storage,
  };
  // eslint-disable-next-line no-restricted-syntax -- the stand-in client passes as the real one
  return { svc: svc as unknown as Svc, escritas };
}
