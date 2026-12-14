// T2-37b, the true value of PEDIDO_VENCEU_PASSA_NO_GATE: the expired-slot message passes the 12.5
// gate like any AI-started message. The false value is proven in relogios.sql.test.ts (the constant
// as built is false, owner W1). The mock flips only this module's copy of the constant.
import type pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { criarEmpresa, novoPool, URL_DE_TESTE } from "./banco";
import { falsos } from "./falsos";
import { rodarConversas } from "../server/worker";
import { um } from "./fila";

vi.mock("server-only", () => ({}));
vi.mock("../regras/constantes", async (importOriginal) => {
  const atual = await importOriginal<typeof import("../regras/constantes")>();
  return { ...atual, PEDIDO_VENCEU_PASSA_NO_GATE: true };
});

const FONE = "5511900000005@s.whatsapp.net";
const SEMPRE = { open: true, from: "00:00", to: "23:59" };
const HORAS = Object.fromEntries(["dom", "seg", "ter", "qua", "qui", "sex", "sab"].map((d) => [d, SEMPRE]));

describe.skipIf(!URL_DE_TESTE)("núcleo: pedido vencido com gate ligado (T2-37b)", () => {
  let pool: pg.Pool;
  let c: string;

  beforeAll(() => {
    pool = novoPool();
  });
  afterAll(() => pool.end());

  beforeEach(async () => {
    await pool.query("update public.clients set nucleo_modo = 'desligado'");
    c = await criarEmpresa(pool, "pedido-venceu-gate");
    await pool.query(
      "update public.clients set nucleo_modo = 'real', notify_group_jid = '120363000000000003@g.us', agent_config = $2 where id = $1",
      [c, { hours: HORAS }],
    );
    await pool.query("insert into public.dados_cliente (client_id, telefone, nomewpp) values ($1,$2,'Ana')", [c, FONE]);
    await pool.query("insert into public.conversations (client_id, phone) values ($1,$2)", [c, FONE]);
  });

  it("T2-37b PEDIDO_VENCEU_PASSA_NO_GATE=true: the gate applies and refuses with the channel down", async () => {
    await pool.query(
      `insert into public.nucleo_eventos (client_id, phone, tipo, modo, chave, dados)
       values ($1,$2,'pedido_venceu','real','venceu:gate', jsonb_build_object('servico','Corte','inicio', now() + interval '2 hours'))`,
      [c, FONE],
    );
    await pool.query("select public.nucleo_empurrar($1,$2,true)", [c, FONE]);
    await pool.query("update public.clients set evolution_instance = null where id = $1", [c]);
    const f = falsos(pool);
    await rodarConversas(f.portas);
    expect(f.pedidos).toEqual([]);
    const passo = await um<{ resumo: { recusada?: boolean; motivo?: string } }>(
      pool,
      "select resumo from public.nucleo_passos where client_id = $1 and tipo = 'conferencia' order by id desc limit 1",
      [c],
    );
    expect(passo.resumo).toMatchObject({ recusada: true, motivo: "canal_desconectado" });
    const exec = await um<{ resultado: string; motivo: string }>(
      pool,
      "select resultado, motivo from public.nucleo_execucoes where client_id = $1 order by inicio desc limit 1",
      [c],
    );
    expect(exec).toEqual({ resultado: "quieta", motivo: "não puxou: canal_desconectado" });
  });
});
