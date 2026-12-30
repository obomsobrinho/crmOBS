import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ClienteItem } from "@/lib/clientes";
import { chavesDeContatos, type FiltroDaLista } from "./api/chaves";
import { ATRASO_DO_CONTATO_MS, criarFila, mudancaDoEvento } from "./api/fila";
import { fonteClientesDaMemoria } from "./api/fonte";
import { sincronizarLote, type Mudanca } from "./api/sincronizar";

// The queue of the Contatos bridge and what one batch reads.

vi.mock("@/lib/supabase/client", () => ({ assinarComSessao: () => () => {} }));

const contato = (id: number, nome = `Contato ${id}`): ClienteItem => ({
  id,
  phone: `55119000000${String(id).padStart(2, "0")}`,
  name: nome,
  nomeCadastrado: true,
  lastMessageAt: `2026-12-${String(id).padStart(2, "0")}T12:00:00Z`,
  conversationId: id,
  pausada: false,
  temAtendente: false,
  tags: [],
  campos: [],
  email: null,
  birthDate: null,
  fotoPath: null,
});
const todos = () => Array.from({ length: 15 }, (_, i) => contato(i + 1));
const fonteDe = (contatos: ClienteItem[]) => fonteClientesDaMemoria(contatos, Date.parse("2026-12-30T12:00:00Z"));
const chave: FiltroDaLista = { filtro: "todos", busca: "", pagina: 1 };
const pagina = (contatos: ClienteItem[]) => ({ itens: [...contatos].reverse().slice(0, 10), total: contatos.length });
const porId = (id: number, extra: Partial<Mudanca> = {}): Mudanca => ({ qual: { id }, ...extra });

type Pagina = ReturnType<typeof pagina>;

/** An observed list whose reads the test answers by hand. */
function tela(inicial?: Pagina) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 60_000 } } });
  const responder: ((p: Pagina) => void)[] = [];
  const ler = vi.fn(() => new Promise<Pagina>((r) => responder.push(r)));
  const observador = new QueryObserver(qc, { queryKey: chavesDeContatos.lista(chave), queryFn: ler, initialData: inicial });
  const fechar = observador.subscribe(() => {});
  const dados = () => qc.getQueryData<Pagina>(chavesDeContatos.lista(chave));
  return { qc, observador, ler, responder, fechar, dados };
}

afterEach(() => vi.useRealTimers());

describe("criarFila", () => {
  it("groups the events of one contact and keeps what each one said", async () => {
    vi.useFakeTimers();
    const aplicar = vi.fn(async () => {});
    const fila = criarFila(aplicar);
    fila(porId(1, { novo: true }));
    fila(porId(1));
    fila(porId(2));
    await vi.advanceTimersByTimeAsync(ATRASO_DO_CONTATO_MS);
    expect(aplicar).toHaveBeenCalledTimes(1);
    expect(aplicar).toHaveBeenCalledWith([porId(1, { novo: true }), porId(2)]);
  });

  it("steady traffic still flushes", async () => {
    vi.useFakeTimers();
    const aplicar = vi.fn(async () => {});
    const fila = criarFila(aplicar);
    for (let i = 0; i < 20; i++) {
      fila(porId(i));
      await vi.advanceTimersByTimeAsync(ATRASO_DO_CONTATO_MS / 2);
    }
    expect(aplicar).toHaveBeenCalledTimes(10);
  });

  it("batches run one after another, and a failed one does not stop the next", async () => {
    vi.useFakeTimers();
    vi.spyOn(console, "error").mockImplementation(() => {});
    let falhar = () => {};
    const aplicar = vi.fn(() => new Promise<void>((_, r) => (falhar = () => r(new Error("rede")))));
    const fila = criarFila(aplicar);
    for (const id of [1, 2]) {
      fila(porId(id));
      await vi.advanceTimersByTimeAsync(ATRASO_DO_CONTATO_MS);
    }
    expect(aplicar).toHaveBeenCalledTimes(1);
    falhar();
    await vi.advanceTimersByTimeAsync(0);
    expect(aplicar).toHaveBeenCalledTimes(2);
    vi.restoreAllMocks();
  });

  it("the notices number is never a change", () => {
    const evento = (telefone: string) => ({ tabela: "dados_cliente", tipo: "INSERT" as const, novo: { telefone }, antigo: null });
    const avisos = "5511900000099@s.whatsapp.net";
    expect(mudancaDoEvento(evento(avisos), avisos)).toBeNull();
    expect(mudancaDoEvento(evento(contato(1).phone), avisos)).toEqual({ qual: { phone: contato(1).phone }, novo: true });
  });
});

describe("sincronizarLote", () => {
  it("more than 10 contacts: no read per contact, one read of the list", async () => {
    const t = tela(pagina(todos()));
    const fonte = fonteDe(todos());
    const linha = vi.spyOn(fonte, "linha");
    const fim = sincronizarLote(t.qc, fonte, [], Array.from({ length: 11 }, (_, i) => porId(i + 1)));
    await vi.waitFor(() => expect(t.ler).toHaveBeenCalledTimes(1));
    t.responder[0](pagina(todos()));
    await fim;
    expect(linha).not.toHaveBeenCalled();
    expect(t.ler).toHaveBeenCalledTimes(1);
  });

  it("new contacts ask for the total once per batch", async () => {
    const t = tela(pagina(todos()));
    const fonte = fonteDe(todos());
    const total = vi.spyOn(fonte, "total");
    await sincronizarLote(t.qc, fonte, [], [porId(1, { novo: true }), porId(2, { novo: true }), porId(3, { novo: true })]);
    expect(total).toHaveBeenCalledTimes(1);
  });

  it.each(["hidden", "unmounted"])("a %s screen reads nothing", async (caso) => {
    const t = tela(pagina(todos()));
    if (caso === "unmounted") t.fechar();
    const fonte = fonteDe(todos());
    const leituras = [vi.spyOn(fonte, "linha"), vi.spyOn(fonte, "total"), vi.spyOn(fonte, "tabela")];
    await sincronizarLote(t.qc, fonte, [], [porId(1, { novo: true })], caso === "hidden");
    for (const l of leituras) expect(l).not.toHaveBeenCalled();
    expect(t.ler).not.toHaveBeenCalled();
    expect(t.qc.getQueryState(chavesDeContatos.lista(chave))?.isInvalidated).toBe(true);
  });

  it("a read in flight does not bring the old row back", async () => {
    const antigos = todos();
    const novos = antigos.map((c) => (c.id === 15 ? contato(15, "Novo nome") : c));
    const t = tela(pagina(antigos));
    void t.observador.refetch();
    const fim = sincronizarLote(t.qc, fonteDe(novos), [], [porId(15)]);
    await vi.waitFor(() => expect(t.ler).toHaveBeenCalledTimes(2));
    t.responder[0](pagina(antigos));
    t.responder[1](pagina(novos));
    await fim;
    expect(t.dados()?.itens[0].name).toBe("Novo nome");
  });

  it("when the first read is the one canceled, the page still ends with data", async () => {
    const t = tela();
    const fim = sincronizarLote(t.qc, fonteDe(todos()), [], [porId(15)]);
    await vi.waitFor(() => expect(t.ler).toHaveBeenCalledTimes(2));
    t.responder[1](pagina(todos()));
    await fim;
    expect(t.dados()?.itens).toHaveLength(10);
  });

  it("away from page 1 the counts are still marked old", async () => {
    vi.useFakeTimers();
    const t = tela(pagina(todos()));
    t.qc.setQueryData(chavesDeContatos.contagens(), {});
    await sincronizarLote(t.qc, fonteDe(todos()), [], [porId(1)]);
    await vi.advanceTimersByTimeAsync(1000);
    expect(t.qc.getQueryState(chavesDeContatos.contagens())?.isInvalidated).toBe(true);
  });
});
