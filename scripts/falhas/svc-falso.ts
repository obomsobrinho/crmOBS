// O `createServiceClient` da conferência das falhas do turno (scripts/conferir-falhas.mjs
// troca `@/lib/supabase/service` por este arquivo). NADA toca o banco: cada consulta é
// anotada e respondida pela regra do cenário (um erro numa etapa, uma linha de mentira
// noutra). Sem regra: lista vazia, linha nula, contagem zero.

type Op = "select" | "insert" | "update" | "upsert" | "delete" | "rpc";

export interface Consulta {
  tabela: string;
  op: Op;
  /** As colunas do select (ou "assinar" no Storage). */
  colunas: string;
  valores: unknown;
  head: boolean;
  unico: boolean;
  /** Filters of the query, in the order they were chained (golden trace only). */
  filtros?: unknown[];
}

export interface Resposta {
  data?: unknown;
  error?: { message: string } | null;
  count?: number | null;
}

let regra: (c: Consulta) => Resposta | undefined = () => undefined;
export const consultas: Consulta[] = [];

/** A regra do próximo cenário; zera o registro das consultas. */
export function definirRegra(r: (c: Consulta) => Resposta | undefined): void {
  regra = r;
  consultas.length = 0;
}

class Consultinha {
  c: Consulta;
  constructor(tabela: string, op: Op = "select", valores: unknown = null) {
    this.c = { tabela, op, colunas: "", valores, head: false, unico: false };
  }
  select(colunas = "*", o?: { head?: boolean }) {
    if (this.c.op === "select") {
      this.c.colunas = colunas;
      this.c.head = !!o?.head;
    }
    return this;
  }
  insert(v: unknown) {
    this.c.op = "insert";
    this.c.valores = v;
    return this;
  }
  update(v: unknown) {
    this.c.op = "update";
    this.c.valores = v;
    return this;
  }
  upsert(v: unknown) {
    this.c.op = "upsert";
    this.c.valores = v;
    return this;
  }
  delete() {
    this.c.op = "delete";
    return this;
  }
  maybeSingle() {
    this.c.unico = true;
    return this;
  }
  single() {
    this.c.unico = true;
    return this;
  }
  then<T>(ok: (r: { data: unknown; error: { message: string } | null; count: number | null }) => T, falha?: (e: unknown) => T) {
    consultas.push(this.c);
    const r = regra(this.c) ?? {};
    const vazio = this.c.unico || this.c.op !== "select" ? null : [];
    return Promise.resolve({ data: r.data === undefined ? vazio : r.data, error: r.error ?? null, count: r.count ?? 0 }).then(ok, falha);
  }
}
// Os filtros só encadeiam: a regra decide pela tabela, a operação e as colunas.
for (const f of ["eq", "neq", "not", "is", "in", "gt", "gte", "lt", "lte", "or", "order", "limit", "range", "filter", "match", "contains"]) {
  (Consultinha.prototype as unknown as Record<string, (...a: unknown[]) => unknown>)[f] = function (this: Consultinha, ...args: unknown[]) {
    (this.c.filtros ??= []).push([f, ...args]);
    return this;
  };
}

export function createServiceClient() {
  return {
    from: (tabela: string) => new Consultinha(tabela),
    rpc: (nome: string, args: unknown) => new Consultinha(`rpc:${nome}`, "rpc", args),
    storage: {
      from: (bucket: string) => ({
        createSignedUrl: async (path: string) => {
          const c: Consulta = { tabela: `storage:${bucket}`, op: "select", colunas: "assinar", valores: path, head: false, unico: true };
          consultas.push(c);
          const r = regra(c) ?? {};
          return { data: r.error ? null : (r.data ?? { signedUrl: `https://falso/${path}` }), error: r.error ?? null };
        },
      }),
    },
  };
}
