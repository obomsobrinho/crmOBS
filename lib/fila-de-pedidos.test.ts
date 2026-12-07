import { describe, expect, it } from "vitest";
import { INTERVALO_DO_AVISO_MS, avisoDoPedidoAberto, type PedidoEmAberto } from "./fila-de-pedidos";

const AGORA = Date.parse("2026-12-06T15:00:00Z");
const minAtras = (m: number) => new Date(AGORA - m * 60_000).toISOString();
const pedido = (id: number, avisado_em: string | null): PedidoEmAberto => ({ id, summary: "x", motivo: null, avisado_em });

describe("avisoDoPedidoAberto: pendente e atualização com intervalo de 30 minutos", () => {
  it("o intervalo é de 30 minutos", () => expect(INTERVALO_DO_AVISO_MS).toBe(1_800_000));

  it("pedido sem avisado_em é pendente no próximo turno, mesmo sem atualização", () => {
    expect(avisoDoPedidoAberto({ abertos: [pedido(917, null)], atualizadoId: null, agora: AGORA })).toEqual({ id: 917, tipo: "pendente" });
  });
  it("com vários pendentes, o mais antigo da fila primeiro; um aviso por turno", () => {
    expect(avisoDoPedidoAberto({ abertos: [pedido(1, minAtras(5)), pedido(2, null), pedido(3, null)], atualizadoId: null, agora: AGORA })).toEqual({ id: 2, tipo: "pendente" });
  });
  it("o pendente vem antes da atualização", () => {
    expect(avisoDoPedidoAberto({ abertos: [pedido(1, minAtras(90)), pedido(2, null)], atualizadoId: 1, agora: AGORA })).toEqual({ id: 2, tipo: "pendente" });
  });
  it("atualização depois de 30 minutos do último aviso avisa de novo", () => {
    expect(avisoDoPedidoAberto({ abertos: [pedido(7, minAtras(30))], atualizadoId: 7, agora: AGORA })).toEqual({ id: 7, tipo: "atualizacao" });
    expect(avisoDoPedidoAberto({ abertos: [pedido(7, minAtras(600))], atualizadoId: 7, agora: AGORA })).toEqual({ id: 7, tipo: "atualizacao" });
  });
  it("atualização dentro dos 30 minutos não avisa", () => {
    expect(avisoDoPedidoAberto({ abertos: [pedido(7, minAtras(29))], atualizadoId: 7, agora: AGORA })).toBeNull();
  });
  it("sem atualização e sem pendente, nada: um agradecimento depois do aviso não avisa", () => {
    expect(avisoDoPedidoAberto({ abertos: [pedido(7, minAtras(600))], atualizadoId: null, agora: AGORA })).toBeNull();
    expect(avisoDoPedidoAberto({ abertos: [], atualizadoId: null, agora: AGORA })).toBeNull();
  });
  it("data ilegível não avisa; pedido da bancada (id negativo) nunca é pendente", () => {
    expect(avisoDoPedidoAberto({ abertos: [pedido(7, "lixo")], atualizadoId: 7, agora: AGORA })).toBeNull();
    expect(avisoDoPedidoAberto({ abertos: [pedido(-1, null)], atualizadoId: null, agora: AGORA })).toBeNull();
  });
});
