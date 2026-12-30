import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import type { ClienteItem } from "@/lib/clientes";
import { aplicarContato } from "./api/cache";
import { chavesDeContatos, type FiltroDaLista } from "./api/chaves";
import { fonteClientesDaMemoria } from "./api/fonte";
import { sincronizarContato } from "./api/sincronizar";

// Realtime of the Contatos table (docs/plano-financeiro-tabelas.md, 9.2): one event, one row.

const dia = (d: number) => `2026-12-${String(d).padStart(2, "0")}T12:00:00Z`;
const contato = (id: number, quando: string | null, nome = `Contato ${id}`): ClienteItem => ({
  id,
  phone: `55119000000${String(id).padStart(2, "0")}`,
  name: nome,
  nomeCadastrado: true,
  lastMessageAt: quando,
  conversationId: id,
  pausada: false,
  temAtendente: false,
  tags: [],
  campos: [],
  email: null,
  birthDate: null,
  fotoPath: null,
});
/** Ids 1 to 25, from the most recent (25) to the oldest (1). */
const base = () => Array.from({ length: 25 }, (_, i) => contato(i + 1, dia(i + 1)));
const ids = (p: { itens: ClienteItem[] }) => p.itens.map((c) => c.id);
const f = (pagina: number, busca = "", filtro: FiltroDaLista["filtro"] = "todos"): FiltroDaLista => ({ filtro, busca, pagina });

const pagina1 = () => ({ itens: [...base()].reverse().slice(0, 10), total: 25 });
const pagina2 = () => ({ itens: [...base()].reverse().slice(10, 20), total: 25 });

describe("aplicarContato", () => {
  it("page 1: a row from another page goes to the top and the last one leaves", () => {
    const r = aplicarContato(pagina1(), f(1), contato(3, dia(28)));
    expect(ids(r)).toEqual([3, 25, 24, 23, 22, 21, 20, 19, 18, 17]);
    expect(r.total).toBe(25);
  });

  it("page 1: an old contact that changed (a tag, a name) does not enter the page", () => {
    const antes = pagina1();
    expect(aplicarContato(antes, f(1), contato(3, dia(3), "Outro nome"))).toBe(antes);
  });

  it("page 1: a new contact with no message only shows when the page holds the whole list", () => {
    const cheia = pagina1();
    expect(aplicarContato(cheia, f(1), contato(26, null))).toBe(cheia);
    const curta = { itens: [contato(2, dia(2)), contato(1, dia(1))], total: 2 };
    expect(ids(aplicarContato(curta, f(1), contato(26, null)))).toEqual([2, 1, 26]);
  });

  it.each([f(2), f(1, "maria"), f(1, "", "frio")])("page %o: patched where it is, never moved in or out", (chave) => {
    const antes = pagina2();
    const r = aplicarContato(antes, chave, contato(12, dia(28), "Novo nome"));
    expect(ids(r)).toEqual(ids(antes));
    expect(r.itens.find((c) => c.id === 12)?.name).toBe("Novo nome");
    expect(aplicarContato(antes, chave, contato(3, dia(28)))).toBe(antes);
  });
});

describe("sincronizarContato", () => {
  async function montar(chaves: FiltroDaLista[], contatos = base()) {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 60_000 } } });
    const fonte = fonteClientesDaMemoria(contatos, Date.parse(dia(30)));
    const params = (c: FiltroDaLista) => ({ filtro: c.filtro, busca: c.busca, fora: [], hoje: dia(30), frioAntes: dia(1) });
    const leituras = vi.fn();
    for (const c of chaves) {
      const observador = new QueryObserver(qc, {
        queryKey: chavesDeContatos.lista(c),
        queryFn: () => {
          leituras();
          return fonte.tabela(params(c), c.pagina);
        },
      });
      observador.subscribe(() => {});
    }
    await vi.waitFor(() => expect(chaves.every((c) => qc.getQueryData(chavesDeContatos.lista(c)))).toBe(true));
    leituras.mockClear();
    const ler = (c: FiltroDaLista) => qc.getQueryData<{ itens: ClienteItem[]; total: number }>(chavesDeContatos.lista(c))!;
    return { qc, fonte, leituras, ler };
  }

  it("a new message moves one row on page 1 without reading the list", async () => {
    const todos = base();
    const { qc, fonte, leituras, ler } = await montar([f(1)], todos);
    todos[2] = contato(3, dia(28));
    const linha = vi.spyOn(fonte, "linha");
    await sincronizarContato(qc, fonte, [], { qual: { phone: todos[2].phone } });
    expect(linha).toHaveBeenCalledTimes(1);
    expect(ids(ler(f(1))).slice(0, 2)).toEqual([3, 25]);
    expect(leituras).not.toHaveBeenCalled();
  });

  it("page 2 with the row elsewhere: nothing is even read", async () => {
    const { qc, fonte, leituras, ler } = await montar([f(2)]);
    const linha = vi.spyOn(fonte, "linha");
    const antes = ler(f(2));
    await sincronizarContato(qc, fonte, [], { qual: { phone: contato(1, null).phone } });
    expect(linha).not.toHaveBeenCalled();
    expect(leituras).not.toHaveBeenCalled();
    expect(ler(f(2))).toBe(antes);
  });

  it("a new contact changes only the total away from page 1, and only once if told twice", async () => {
    const todos = base();
    const { qc, leituras, ler } = await montar([f(2)], todos);
    const antes = ids(ler(f(2)));
    const novo = contato(26, null);
    const comNovo = fonteClientesDaMemoria([...todos, novo], Date.parse(dia(30)));
    for (let i = 0; i < 2; i++) await sincronizarContato(qc, comNovo, [], { qual: { id: 26 }, novo: true });
    expect(ler(f(2)).total).toBe(26);
    expect(ids(ler(f(2)))).toEqual(antes);
    expect(leituras).not.toHaveBeenCalled();
  });

  it("a deleted contact leaves the page and the total follows, with search too", async () => {
    const todos = base();
    const chave = f(1, "Contato 2");
    const { qc, leituras, ler } = await montar([chave], todos);
    const antes = ler(chave).total;
    const sem = fonteClientesDaMemoria(todos.filter((c) => c.id !== 25), Date.parse(dia(30)));
    await sincronizarContato(qc, sem, [], { qual: { id: 25 }, apagado: true });
    expect(ids(ler(chave))).not.toContain(25);
    expect(ler(chave).total).toBe(antes - 1);
    expect(leituras).not.toHaveBeenCalled();
  });
});
