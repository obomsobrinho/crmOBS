// The clock in the worker (T2-34, T2-37b, T2-38, T2-42, T2-43, T2-32), with the fake brain and Evolution.
import type pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { criarDados } from "../server/dados";
import { relogios, rodarConversas } from "../server/worker";
import { criarEmpresa, novoPool, URL_DE_TESTE } from "./banco";
import { falsos, rpcDoPg } from "./falsos";

vi.mock("server-only", () => ({}));

const FONE = "5511900000004@s.whatsapp.net";
const SEMPRE = { open: true, from: "00:00", to: "23:59" };
const HORAS = Object.fromEntries(["dom", "seg", "ter", "qua", "qui", "sex", "sab"].map((d) => [d, SEMPRE]));

describe.skipIf(!URL_DE_TESTE)("núcleo: relógios no worker", () => {
  let pool: pg.Pool;
  let c: string;
  beforeAll(() => {
    pool = novoPool();
  });
  afterAll(() => pool.end());
  beforeEach(async () => {
    await pool.query("update public.clients set nucleo_modo = 'desligado'");
    c = await criarEmpresa(pool, "relogios");
    await pool.query(
      "update public.clients set nucleo_modo = 'real', notify_group_jid = '120363000000000002@g.us', agent_config = $2 where id = $1",
      [c, { hours: HORAS }],
    );
    await pool.query("insert into public.handoffs (client_id, phone, summary) values ($1,$2,'Desconto no pacote')", [c, FONE]);
  });

  async function conversa() {
    await pool.query("update public.clients set evolution_instance = $2 where id = $1", [c, `i-${c}`]);
    await pool.query("insert into public.dados_cliente (client_id, telefone, nomewpp) values ($1,$2,'Ana')", [c, FONE]);
    await pool.query("insert into public.conversations (client_id, phone) values ($1,$2)", [c, FONE]);
  }
  async function venceu() {
    await pool.query(
      `insert into public.nucleo_eventos (client_id, phone, tipo, modo, chave, dados)
       values ($1,$2,'pedido_venceu','real','venceu:1', jsonb_build_object('servico','Corte','inicio', now() + interval '2 hours'))`,
      [c, FONE],
    );
    await pool.query("select public.nucleo_empurrar($1,$2,true)", [c, FONE]);
  }

  it("D11 an expired held slot makes a turn that tells the customer", async () => {
    await conversa();
    await venceu();
    const f = falsos(pool);
    await rodarConversas(f.portas);
    expect(f.pedidos).toHaveLength(1);
    expect(f.pedidos[0]).toMatchObject({ mensagem: "", temMensagem: false });
    expect(f.pedidos[0].retomada).toContain("o horário reservado de Corte");
  });

  it("T2-37b PEDIDO_VENCEU_PASSA_NO_GATE=false: the expired-slot message goes even with the channel down", async () => {
    await conversa();
    // The 12.5 gate would refuse this (canal_desconectado); with the constant false it does not apply.
    await pool.query("update public.clients set evolution_instance = null where id = $1", [c]);
    await venceu();
    const f = falsos(pool);
    await rodarConversas(f.portas);
    expect(f.pedidos).toHaveLength(1);
    expect(f.pedidos[0].retomada).toContain("o horário reservado de Corte");
  });

  it("D9 outside business hours the message waits for the opening", async () => {
    await conversa();
    const amanha = new Date(Date.now() + 86_400_000);
    const nome = ["dom", "seg", "ter", "qua", "qui", "sex", "sab"][amanha.getUTCDay()];
    const fechado = Object.fromEntries(Object.keys(HORAS).map((d) => [d, d === nome ? SEMPRE : { open: false, from: "08:00", to: "18:00" }]));
    await pool.query("update public.clients set agent_config = $2 where id = $1", [c, { hours: fechado }]);
    await venceu();
    const f = falsos(pool);
    await rodarConversas(f.portas);
    expect(f.pedidos).toHaveLength(0);
    const { rows } = await pool.query("select disponivel_em > now() as depois, consumido_em from public.nucleo_eventos where client_id = $1", [c]);
    expect(rows).toEqual([{ depois: true, consumido_em: null }]);
  });

  it("T2-38 an order the AI did not carry out keeps the request with a held slot open", async () => {
    await conversa();
    const { rows } = await pool.query("select id from public.handoffs where client_id = $1", [c]);
    await pool.query(
      `with h as (insert into public.agendamentos (client_id, phone, servico_nome, inicio, fim, status, segurado_ate, origem)
         values ($1,$2,'Corte', now() + interval '2 days', now() + interval '2 days 30 minutes', 'segurado', now() + interval '2 days', 'ia') returning id)
       update public.handoffs o set horario_segurado_id = h.id from h where o.id = $3`,
      [c, FONE, rows[0].id],
    );
    await criarDados(rpcDoPg(pool)).orientacao(c, Number(rows[0].id), "pode marcar", null);
    const f = falsos(pool);
    await rodarConversas(f.portas);
    expect(f.pedidos[0].ordem?.segurado).toBeGreaterThan(Date.now());
    expect(f.fechados).toHaveLength(0);
  });

  it("D3 lista do dia goes to the outbox once", async () => {
    const p = falsos(pool).portas;
    const d = criarDados(rpcDoPg(pool));
    await relogios(p, d);
    await relogios(p, d);
    const saida = await pool.query("select destino, conteudo from public.nucleo_saida where client_id = $1", [c]);
    expect(saida.rows).toHaveLength(1);
    expect(saida.rows[0].destino).toBe("aviso");
    expect(saida.rows[0].conteudo).toMatch(/^Pedidos de ajuda em aberto \(1\):\n1\. Desconto no pacote, desde hoje/);
  });
});
