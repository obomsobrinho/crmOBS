// The services typed in the montagem over the real routes and SQL (one write per line, through
// `financeiro_salvar_servico`), then PUT /api/agenda/config, for a company that never published.
import type pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { gravarServicosDaMontagem, type ServicoDaMontagem, type ServicoGravado } from "../../agenda/api/servicos-da-montagem";
import { AGENDA_PADRAO, SEM_SERVICO_PARA_LIGAR } from "../../../lib/agenda";
import { novoPool, URL_DE_TESTE } from "../../nucleo/testes/banco";
import { PUT } from "@/app/api/agenda/config/route";
import { ferramentas, type Empresa } from "./apoio";
import { buscarNaRota, estado, servidorFalso, sessao } from "./servidor-falso";
import { armazenamento, supabaseFalso } from "./supabase-falso";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({}) }));
vi.mock("@/lib/auth", () => ({ getMyClient: async () => sessao() }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: estado.pessoa && { id: estado.pessoa.userId } }, error: null }) },
  }),
}));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: () => estado.servico }));

type Linha = { nome: string; preco: number | null; na_agenda: boolean; duracao_min: number | null };

describe.skipIf(!URL_DE_TESTE)("montagem: services one by one, then the agenda settings", () => {
  let pool: pg.Pool;
  let f: ReturnType<typeof ferramentas>;
  let e: Empresa;
  let fonte: ReturnType<ReturnType<typeof servidorFalso>["fonteDe"]>;

  beforeAll(() => {
    pool = novoPool();
    f = ferramentas(pool);
    vi.stubGlobal("fetch", buscarNaRota);
  });
  afterAll(() => {
    vi.unstubAllGlobals();
    return pool.end();
  });
  beforeEach(async () => {
    e = await f.empresa("agenda-config");
    const servidor = servidorFalso(pool);
    const falso = supabaseFalso(pool, { role: "service_role" }, armazenamento());
    // The funnel function lives in a migration the test database does not run.
    estado.servico = { ...falso, rpc: (fn: string, args: Record<string, unknown>) => (fn === "agenda_etapa_do_funil" ? { error: null } : falso.rpc(fn, args)) };
    estado.pessoa = { clientId: e.id, userId: e.dono, papel: "dono" };
    fonte = servidor.fonteDe(estado.pessoa);
  });

  const banco = async () =>
    (await pool.query("select nome, preco::int, na_agenda, duracao_min from public.agenda_servicos where client_id = $1 and ativo order by id", [e.id]))
      .rows as Linha[];
  const ler = async (): Promise<ServicoGravado[]> =>
    (await pool.query("select id::int, nome, preco::int, na_agenda, duracao_min from public.agenda_servicos where client_id = $1 and ativo order by id", [e.id]))
      .rows.map((s) => ({ id: s.id, nome: s.nome, preco: s.preco, naAgenda: s.na_agenda, duracaoMin: s.duracao_min }));
  let seq = 0;
  const linha = (nome: string, duracao = "30"): ServicoDaMontagem => ({ id: null, chave: `t${++seq}`, nome, duracao });
  /** Saves the list, keeping the ids on the lines as the screen does. */
  async function gravar(lista: ServicoDaMontagem[], vistos: number[], porta = fonte) {
    const erro = await gravarServicosDaMontagem({
      lista,
      vistos,
      ler,
      fonte: porta,
      aoGravar: (chave, id) => {
        lista.find((l) => l.chave === chave)!.id = id;
        if (!vistos.includes(id)) vistos.push(id);
      },
    });
    return erro;
  }
  async function ligar() {
    const r = await PUT(
      new Request("http://app.test/api/agenda/config", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ config: { ...AGENDA_PADRAO, ativa: true } }),
      }),
    );
    return { status: r.status, corpo: (await r.json()) as { error?: string } };
  }

  it("a new company saves its services and turns the agenda on; without one it is refused", async () => {
    expect(await ligar()).toEqual({ status: 400, corpo: { error: SEM_SERVICO_PARA_LIGAR } });
    const lista = [linha("Corte"), linha("Barba", "15")];
    expect(await gravar(lista, [])).toBeNull();
    expect((await ligar()).status).toBe(200);
    expect(await banco()).toEqual([
      { nome: "Corte", preco: null, na_agenda: true, duracao_min: 30 },
      { nome: "Barba", preco: null, na_agenda: true, duracao_min: 15 },
    ]);
  });

  it("a failure in the middle names the service; the retry duplicates nothing", async () => {
    const lista = [linha("Corte"), linha("Barba"), linha("Sobrancelha")];
    const vistos: number[] = [];
    // The second answer is lost after the database recorded the service.
    let n = 0;
    const perde = {
      salvarServico: fonte.salvarServico,
      criarServico: async (p: Parameters<typeof fonte.criarServico>[0]) => {
        const r = await fonte.criarServico(p);
        if (++n === 2) throw new TypeError("rede");
        return r;
      },
    };
    expect(await gravar(lista, vistos, { ...fonte, ...perde })).toContain("Serviço “Barba”");
    expect(lista.map((l) => l.id !== null)).toEqual([true, false, false]);
    expect(await gravar(lista, vistos)).toBeNull();
    expect((await banco()).map((s) => s.nome)).toEqual(["Corte", "Barba", "Sobrancelha"]);
  });

  it("keeps a stored price, turns on a same name outside the agenda, takes off what left the list", async () => {
    const novo = async (nome: string, preco: number, naAgenda: boolean) =>
      (await fonte.criarServico({ chave: crypto.randomUUID(), nome, preco, naAgenda, ...(naAgenda ? { duracaoMin: 30 } : {}) })).servicoId;
    const corte = await novo("Corte", 4000, true);
    await novo("Avaliação", 700, false);
    const vistos = [corte];
    const editado = { ...linha("Corte curto", "45"), id: corte };
    expect(await gravar([editado], vistos)).toBeNull();
    expect((await banco())[0]).toEqual({ nome: "Corte curto", preco: 4000, na_agenda: true, duracao_min: 45 });
    // The only service is swapped for another: the agenda, on, is never left empty.
    expect((await ligar()).status).toBe(200);
    expect(await gravar([linha("avaliacao")], vistos)).toBeNull();
    expect((await banco()).map((s) => [s.nome, s.preco, s.na_agenda])).toEqual([
      ["Corte curto", 4000, false],
      ["avaliacao", 700, true],
    ]);
  });

  it("two lines with the same name are refused, naming it", async () => {
    expect(await gravar([linha("Corte"), linha("CORTE")], [])).toBe("Serviço “CORTE”: Já existe um serviço com este nome.");
    expect(await banco()).toHaveLength(1);
  });
});
