import { describe, expect, it } from "vitest";
import { chaveDoServico } from "@/lib/financeiro";
import { ErroDaApi } from "@/lib/query/erro";
import { gravarServicosDaMontagem, type ServicoDaMontagem, type ServicoGravado } from "./api/servicos-da-montagem";

/** A catalog in memory with the refusals of `financeiro_salvar_servico`: same name, 20, never empty. */
function catalogo(nomes: string[], agendaAtiva = true) {
  const itens: ServicoGravado[] = nomes.map((nome, i) => ({ id: i + 1, nome, preco: (i + 1) * 100, naAgenda: true, duracaoMin: 30 }));
  const naAgenda = () => itens.filter((s) => s.naAgenda).length;
  let falharEm = 0;
  let escritas = 0;
  function gravar(id: number | null, p: { nome: string; preco?: number | null; naAgenda?: boolean; duracaoMin?: number | null }) {
    if (++escritas === falharEm) throw new TypeError("rede");
    const atual = itens.find((s) => s.id === id);
    if (itens.some((s) => s !== atual && chaveDoServico(s.nome) === chaveDoServico(p.nome))) throw new ErroDaApi(409, "nome repetido");
    if (p.naAgenda && !atual?.naAgenda && naAgenda() >= 20) throw new ErroDaApi(409, "limite");
    if (agendaAtiva && atual?.naAgenda && !p.naAgenda && naAgenda() === 1) throw new ErroDaApi(409, "agenda vazia");
    const novo = { id: atual?.id ?? itens.length + 1, nome: p.nome, preco: p.preco ?? null, naAgenda: !!p.naAgenda, duracaoMin: p.duracaoMin ?? atual?.duracaoMin ?? null };
    if (atual) Object.assign(atual, novo);
    else itens.push(novo);
    return novo.id;
  }
  const fonte = {
    criarServico: async (p: Parameters<typeof gravar>[1]) => ({ servicoId: gravar(null, p) }),
    salvarServico: async (id: number, p: Parameters<typeof gravar>[1]) => gravar(id, p),
  };
  const vistos = itens.map((s) => s.id);
  const salvar = (lista: ServicoDaMontagem[]) =>
    gravarServicosDaMontagem({
      lista,
      vistos,
      ler: async () => itens.map((s) => ({ ...s })),
      fonte,
      aoGravar: (chave, id) => {
        lista.find((l) => l.chave === chave)!.id = id;
        if (!vistos.includes(id)) vistos.push(id);
      },
    });
  return {
    salvar,
    /** The n-th write from now fails without reaching the catalog. */
    falhar: (n: number) => (falharEm = escritas + n),
    agenda: () => itens.filter((s) => s.naAgenda).map((s) => `${s.nome}:${s.preco}`),
  };
}

let seq = 0;
const linha = (nome: string, id: number | null = null): ServicoDaMontagem => ({ id, chave: `u${++seq}`, nome, duracao: "30" });

describe("a line renamed to a service that left the list", () => {
  it("uses that service, with its price, and the former one leaves the agenda", async () => {
    const c = catalogo(["Corte", "Barba"]);
    const lista = [linha("corte", 2)];
    expect(await c.salvar(lista)).toBeNull();
    expect(lista[0].id).toBe(1);
    expect(c.agenda()).toEqual(["corte:100"]);
  });

  it.each([1, 2])("a retry after write %i fails ends the same", async (n) => {
    const c = catalogo(["Corte", "Barba"]);
    const lista = [linha("corte", 2)];
    c.falhar(n);
    expect(await c.salvar(lista)).not.toBeNull();
    expect(await c.salvar(lista)).toBeNull();
    expect(c.agenda()).toEqual(["corte:100"]);
  });

  it("works down a chain of renames", async () => {
    const c = catalogo(["Corte", "Barba", "Escova"]);
    expect(await c.salvar([linha("Barba", 1), linha("Escova", 2)])).toBeNull();
    expect(c.agenda()).toEqual(["Barba:200", "Escova:300"]);
  });

  it("swapping two names is still refused", async () => {
    const c = catalogo(["Corte", "Barba"]);
    expect(await c.salvar([linha("Barba", 1), linha("Corte", 2)])).toContain("nome repetido");
  });
});

describe("replacing all 20 services", () => {
  const antigos = Array.from({ length: 20 }, (_, i) => `Antigo ${i}`);
  const novos = () => Array.from({ length: 20 }, (_, i) => linha(`Novo ${i}`));
  const esperado = Array.from({ length: 20 }, (_, i) => `Novo ${i}:null`);

  it("fits under the limit with the agenda on", async () => {
    const c = catalogo(antigos);
    expect(await c.salvar(novos())).toBeNull();
    expect(c.agenda()).toEqual(esperado);
  });

  // 19 removals, then the first add (20), the held one (21) and the other adds.
  it.each([10, 20, 21, 30])("a retry after write %i fails ends the same", async (n) => {
    const c = catalogo(antigos);
    const lista = novos();
    c.falhar(n);
    expect(await c.salvar(lista)).not.toBeNull();
    expect(await c.salvar(lista)).toBeNull();
    expect(c.agenda()).toEqual(esperado);
  });
});
