// The small subset of the supabase-js client the Financeiro uses (rpc with named arguments, table
// reads, Storage), over the local Postgres: every call runs as the given database role with the JWT
// claim of the user, so grants and RLS are the real ones. Never imported by app code.
import pg from "pg";

export interface Quem {
  role: "authenticated" | "service_role";
  userId?: string;
}

export interface ErroDoBanco {
  message: string;
  code?: string;
  details?: string | null;
}
type Resposta = { data: unknown; error: ErroDoBanco | null };

/** As PostgREST answers: int8 and numeric as numbers, dates and instants as text. */
const LEITORES: Record<number, (v: string) => unknown> = {
  20: Number,
  1700: Number,
  1082: (v) => v,
  1184: (v) => v.replace(" ", "T").replace(/\+00$/, "+00:00"),
};
const types = {
  getTypeParser: ((oid: number, formato: "text") => LEITORES[oid] ?? pg.types.getTypeParser(oid, formato)) as never,
};

async function comoPapel<T>(pool: pg.Pool, quem: Quem, fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query("begin");
    await c.query("select set_config('request.jwt.claim.sub', $1, true)", [quem.userId ?? ""]);
    await c.query("set local time zone 'UTC'");
    await c.query(`set local role ${quem.role}`);
    const r = await fn(c);
    await c.query("commit");
    return r;
  } catch (e) {
    await c.query("rollback");
    throw e;
  } finally {
    c.release();
  }
}

const resposta = async (p: Promise<unknown>): Promise<Resposta> => {
  try {
    return { data: await p, error: null };
  } catch (e) {
    const x = e as { message: string; code?: string; detail?: string };
    return { data: null, error: { message: x.message, code: x.code, details: x.detail ?? null } };
  }
};

function rpc(pool: pg.Pool, quem: Quem, fn: string, args: Record<string, unknown>) {
  return resposta(
    comoPapel(pool, quem, async (c) => {
      const { rows: formas } = await c.query(
        `select p.proretset, t.typtype, t.typname, coalesce(p.proargnames, '{}') as nomes,
                array(select a::regtype::text from unnest(p.proargtypes) a) as tipos
           from pg_proc p join pg_type t on t.oid = p.prorettype
          where p.proname = $1 and p.pronamespace = 'public'::regnamespace`,
        [fn],
      );
      const f = formas[0] as { proretset: boolean; typtype: string; typname: string; nomes: string[]; tipos: string[] };
      const json = new Set(f.tipos.flatMap((tipo, i) => (tipo === "jsonb" ? [f.nomes[i]] : [])));
      // JSON.stringify drops an undefined argument, so the default of the function applies.
      const nomes = Object.keys(args).filter((n) => args[n] !== undefined);
      const { rows } = await c.query({
        text: `select * from public.${fn}(${nomes.map((n, i) => `${n} => $${i + 1}`).join(", ")})`,
        values: nomes.map((n) => (json.has(n) && args[n] !== null ? JSON.stringify(args[n]) : args[n])),
        types,
      });
      return f.proretset || (f.typtype !== "b" && f.typname !== "void") ? rows : (rows[0]?.[fn] ?? null);
    }),
  );
}

function tabela(pool: pg.Pool, quem: Quem, nome: string) {
  let colunas = "*";
  const onde: string[] = [];
  const valores: unknown[] = [];
  const ordem: string[] = [];
  let limite: number | null = null;
  let mudar: string | null = null;
  let inserir: string | null = null;
  let devolver = false;
  const com = (sql: (n: string) => string, valor: unknown) => {
    valores.push(valor);
    onde.push(sql(`$${valores.length}`));
  };
  const ler = () =>
    resposta(
      comoPapel(pool, quem, async (c) => {
        const filtro = onde.length ? ` where ${onde.join(" and ")}` : "";
        const volta = devolver ? ` returning ${colunas}` : "";
        if (inserir) return (await c.query({ text: `insert into public.${nome} ${inserir}${volta}`, values: valores, types })).rows;
        if (mudar) return (await c.query({ text: `update public.${nome} set ${mudar}${filtro}${volta}`, values: valores, types })).rows;
        const text = `select ${colunas} from public.${nome}${filtro}${
          ordem.length ? ` order by ${ordem.join(", ")}` : ""
        }${limite === null ? "" : ` limit ${limite}`}`;
        return (await c.query({ text, values: valores, types })).rows;
      }),
    );
  const q = {
    select(lista: string) {
      colunas = lista;
      devolver = true;
      return q;
    },
    insert(linha: Record<string, unknown>) {
      const nomes = Object.keys(linha);
      valores.push(...nomes.map((n) => linha[n]));
      inserir = `(${nomes.join(", ")}) values (${nomes.map((_, i) => `$${i + 1}`).join(", ")})`;
      return q;
    },
    update(novos: Record<string, unknown>) {
      const nomes = Object.keys(novos);
      // Called first: its values take the first placeholders, before the filters.
      valores.push(...nomes.map((n) => novos[n]));
      mudar = nomes.map((n, i) => `${n} = $${i + 1}`).join(", ");
      return q;
    },
    eq(coluna: string, valor: unknown) {
      com((n) => `${coluna} = ${n}`, valor);
      return q;
    },
    lt(coluna: string, valor: unknown) {
      com((n) => `${coluna} < ${n}`, valor);
      return q;
    },
    in(coluna: string, lista: unknown[]) {
      com((n) => `${coluna} = any (${n})`, lista);
      return q;
    },
    is(coluna: string, valor: null) {
      onde.push(`${coluna} is ${valor}`);
      return q;
    },
    not(coluna: string, operador: "is", valor: null) {
      onde.push(`not (${coluna} ${operador} ${valor})`);
      return q;
    },
    order(coluna: string, o: { ascending?: boolean } = {}) {
      ordem.push(`${coluna} ${o.ascending === false ? "desc" : "asc"}`);
      return q;
    },
    limit(n: number) {
      limite = n;
      return q;
    },
    async maybeSingle(): Promise<Resposta> {
      const r = await ler();
      const linhas = (r.data ?? []) as unknown[];
      if (linhas.length > 1) return { data: null, error: { message: "more than one row" } };
      return { data: linhas[0] ?? null, error: r.error };
    },
    then<A, B = never>(ok?: (r: Resposta) => A | PromiseLike<A>, falhou?: (e: unknown) => B | PromiseLike<B>) {
      return ler().then(ok, falhou);
    },
  };
  return q;
}

/** Storage in memory, shared by the "browser" and the "server". A signed URL only creates (no upsert). */
export function armazenamento() {
  const objetos = new Set<string>();
  const removidos: string[] = [];
  const erro = (message: string) => ({ data: null, error: { message } });
  return {
    objetos,
    removidos,
    from() {
      return {
        exists: async (caminho: string) => ({ data: objetos.has(caminho), error: null }),
        createSignedUploadUrl: async (caminho: string) =>
          objetos.has(caminho) ? erro("The resource already exists") : { data: { token: `envio:${caminho}` }, error: null },
        uploadToSignedUrl: async (caminho: string, token: string) => {
          if (token !== `envio:${caminho}` || objetos.has(caminho)) return erro("The resource already exists");
          objetos.add(caminho);
          return { data: { path: caminho }, error: null };
        },
        createSignedUrl: async (caminho: string) =>
          objetos.has(caminho) ? { data: { signedUrl: `https://storage.test/${caminho}` }, error: null } : erro("Object not found"),
        remove: async (caminhos: string[]) => {
          for (const c of caminhos) if (objetos.delete(c)) removidos.push(c);
          return { data: [], error: null };
        },
      };
    },
  };
}

export function supabaseFalso(pool: pg.Pool, quem: Quem, storage: ReturnType<typeof armazenamento>) {
  return {
    rpc: (fn: string, args: Record<string, unknown> = {}) => rpc(pool, quem, fn, args),
    from: (nome: string) => tabela(pool, quem, nome),
    storage,
  };
}
