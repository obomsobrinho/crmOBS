// `PUT /api/agenda/config` over the service table shared with the Financeiro
// (docs/plano-financeiro-servico-unico.md, section 2), with the table in memory.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PUT } from "@/app/api/agenda/config/route";
import { chaveDoServico } from "@/lib/financeiro";

interface Linha {
  id: number;
  client_id: string;
  nome: string;
  duracao_min: number | null;
  preco: number | null;
  na_agenda: boolean;
  ativo: boolean;
  ordem: number;
}

const banco = vi.hoisted(() => ({ linhas: [] as unknown[], seq: 100 }));
const tabela = () => banco.linhas as Linha[];

vi.mock("server-only", () => ({}));
vi.mock("@/lib/rota", async (original) => ({
  ...(await original<typeof import("@/lib/rota")>()),
  sessaoDaRota: async () => ({ mine: { id: "empresa" } }),
}));
vi.mock("@/lib/supabase/service", () => ({
  createServiceClient: () => ({
    from(nome: string) {
      const filtros: ((l: Record<string, unknown>) => boolean)[] = [];
      let mudanca: Record<string, unknown> | null = null;
      const escrever = () => {
        if (nome !== "agenda_servicos") return { data: null, error: null };
        const alvos = tabela().filter((l) => filtros.every((f) => f({ ...l })));
        if (!mudanca) return { data: alvos, error: null };
        for (const l of alvos) {
          const novo = { ...l, ...mudanca };
          if (repetido(novo)) return { data: null, error: { code: "23505", message: "duplicate" } };
          Object.assign(l, novo);
        }
        return { data: null, error: null };
      };
      const q = {
        select: () => q,
        order: () => q,
        eq: (c: string, v: unknown) => (filtros.push((l) => l[c] === v), q),
        in: (c: string, v: unknown[]) => (filtros.push((l) => v.includes(l[c])), q),
        update: (m: Record<string, unknown>) => ((mudanca = m), q),
        insert: async (m: Partial<Linha>) => {
          const nova = { id: ++banco.seq, preco: null, na_agenda: true, ativo: true, ...m } as Linha;
          if (repetido(nova)) return { error: { code: "23505", message: "duplicate" } };
          tabela().push(nova);
          return { error: null };
        },
        maybeSingle: async () => ({ data: null, error: null }),
        then: (ok: (r: unknown) => unknown) => Promise.resolve(escrever()).then(ok),
      };
      return q;
    },
    async rpc(fn: string, args: { p_busca?: string }) {
      if (fn !== "financeiro_servicos_pagina") return { data: null, error: null };
      const q = chaveDoServico(args.p_busca ?? "");
      return { data: tabela().filter((l) => l.ativo && chaveDoServico(l.nome).includes(q)), error: null };
    },
  }),
}));

/** The unique index `agenda_servicos_nome`. */
const repetido = (l: Linha) =>
  l.ativo && tabela().some((x) => x.id !== l.id && x.ativo && chaveDoServico(x.nome) === chaveDoServico(l.nome));

const linha = (id: number, nome: string, extra: Partial<Linha> = {}): Linha => ({
  id,
  client_id: "empresa",
  nome,
  duracao_min: 30,
  preco: null,
  na_agenda: true,
  ativo: true,
  ordem: id,
  ...extra,
});

async function salvar(servicos: unknown[], ativa = true) {
  const r = await PUT(
    new Request("http://app.test/api/agenda/config", {
      method: "PUT",
      body: JSON.stringify({ config: { ativa }, servicos }),
    }),
  );
  return { status: r.status, corpo: (await r.json()) as { error?: string; servicos?: unknown[] } };
}
const s = (id: number | null, nome: string, extra: Record<string, unknown> = {}) => ({ id, nome, duracaoMin: 30, ...extra });

beforeEach(() => {
  banco.linhas = [
    linha(1, "Corte", { preco: 5000 }),
    linha(2, "Barba", { preco: 3000 }),
    linha(3, "Hidratação", { na_agenda: false, duracao_min: null, preco: 9000 }),
  ];
  banco.seq = 100;
});
const de = (id: number) => tabela().find((l) => l.id === id)!;

describe("saving the agenda's services", () => {
  it("without `preco` keeps the stored prices, and only lists the agenda's", async () => {
    const r = await salvar([s(1, "Corte"), s(2, "Barba")]);
    expect(r.status).toBe(200);
    expect(r.corpo.servicos).toEqual([
      { id: 1, nome: "Corte", duracaoMin: 30, preco: 5000 },
      { id: 2, nome: "Barba", duracaoMin: 30, preco: 3000 },
    ]);
    expect(de(3).na_agenda).toBe(false);
  });

  it("writes `preco` when sent; null is no price; anything else is refused before writing", async () => {
    await salvar([s(1, "Corte", { preco: 6000 }), s(2, "Barba", { preco: null })]);
    expect([de(1).preco, de(2).preco]).toEqual([6000, null]);
    for (const preco of [-1, 0, 1.5, "10"]) {
      expect((await salvar([s(1, "Corte", { preco }), s(2, "Barba")])).status).toBe(400);
    }
    expect(de(1).preco).toBe(6000);
  });

  it("a removed service leaves the agenda and stays active", async () => {
    await salvar([s(1, "Corte")]);
    expect(de(2)).toMatchObject({ ativo: true, na_agenda: false, preco: 3000 });
  });

  it("a new name equal to a service outside the agenda turns it on", async () => {
    const r = await salvar([s(1, "Corte"), s(2, "Barba"), s(null, "hidratacao", { duracaoMin: 45 })]);
    expect(r.status).toBe(200);
    expect(tabela()).toHaveLength(3);
    expect(de(3)).toMatchObject({ na_agenda: true, duracao_min: 45, preco: 9000 });
  });

  it("removed and typed again in the same save is the same service", async () => {
    await salvar([s(1, "Corte"), s(null, "barba")]);
    expect(tabela()).toHaveLength(3);
    expect(de(2)).toMatchObject({ na_agenda: true, preco: 3000 });
  });

  it("a rename onto a service outside the agenda is refused with a message and writes nothing", async () => {
    const r = await salvar([s(1, "Hidratação"), s(2, "Barba nova")]);
    expect(r.status).toBe(409);
    expect(r.corpo.error).toContain("fora da agenda");
    expect([de(1).nome, de(2).nome]).toEqual(["Corte", "Barba"]);
  });

  it("the same name twice is refused", async () => {
    expect((await salvar([s(1, "Corte"), s(null, "CORTE")])).status).toBe(409);
    expect((await salvar([s(1, "Novo"), s(2, "novo")])).status).toBe(409);
    expect(tabela()).toHaveLength(3);
  });
});
