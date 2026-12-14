import { describe, expect, it } from "vitest";
import type { BusinessHours } from "../../../lib/agent-prompt";
import { listaDoDia, textoDaListaDoDia, type PedidoDaLista } from "./lista-do-dia";

const dia = (open: boolean, from = "08:00") => ({ open, from, to: "18:00" });
const hours = { seg: dia(true, "10:00"), ter: dia(true), qua: dia(true), qui: dia(true), sex: dia(true), sab: dia(false), dom: dia(false) } as BusinessHours;
const em = (iso: string) => Date.parse(`${iso}:00-03:00`);
const pedidos: PedidoDaLista[] = [
  { id: 2, abertoEm: "2026-12-15T08:10:00-03:00", resumo: "Horário de sábado às 9h" },
  { id: 1, abertoEm: "2026-12-14T15:40:00-03:00", resumo: "Desconto no pacote." },
];
const lista = (agora: number, o: Partial<Parameters<typeof listaDoDia>[0]> = {}) => listaDoDia({ pedidos, hours, agora, jaEnviada: false, ...o });

describe("D3 lista do dia", () => {
  it("oldest first, from the opening of that weekday", () => {
    expect(lista(em("2026-12-15T08:00"))?.pedidos.map((p) => p.id)).toEqual([1, 2]);
    expect(lista(em("2026-12-14T09:00"))).toBeNull();
    expect(lista(em("2026-12-14T10:00"))).not.toBeNull();
  });
  it("empty day, closed day, already sent and after closing send nothing", () => {
    expect(lista(em("2026-12-15T09:00"), { pedidos: [] })).toBeNull();
    expect(lista(em("2026-12-13T09:00"))).toBeNull();
    expect(lista(em("2026-12-15T09:00"), { jaEnviada: true })).toBeNull();
    expect(lista(em("2026-12-15T19:00"))).toBeNull();
  });
  it("is the owner's W4 text", () => {
    const agora = em("2026-12-15T09:00");
    expect(textoDaListaDoDia(lista(agora)!.pedidos, agora, "crm")).toBe(
      "Pedidos de ajuda em aberto (2):\n1. Desconto no pacote, desde ontem às 15:40.\nhttps://crm/pedidos?abrir=1\n2. Horário de sábado às 9h, desde hoje às 08:10.\nhttps://crm/pedidos?abrir=2",
    );
  });
  it("an older request shows the date, and a request without subject says so", () => {
    const t = textoDaListaDoDia([{ id: 3, abertoEm: "2026-12-01T11:00:00-03:00", resumo: null }], em("2026-12-15T09:00"), null);
    expect(t).toBe("Pedidos de ajuda em aberto (1):\n1. Sem assunto, desde 01/12 às 11:00.");
  });
});
