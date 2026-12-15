// T3-18: apagar_contato over the real SQL (two companies, same phone), plus the TD24 guard.
import type pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { criarEmpresa, novoPool, URL_DE_TESTE } from "./banco";
import { rpcDoPg } from "./falsos";
import { um } from "./fila";
import { listaDeTabelasDoContato, TABELAS_MANTIDAS_DO_CONTATO } from "../../../lib/apagar-contato";

const FONE_JID = "5511900000055@s.whatsapp.net";

describe.skipIf(!URL_DE_TESTE)("T3-18 apagar um contato", () => {
  let pool: pg.Pool;
  let rpc: ReturnType<typeof rpcDoPg>;
  let a: string;
  let b: string;

  beforeAll(() => {
    pool = novoPool();
    rpc = rpcDoPg(pool);
  });
  afterAll(() => pool.end());

  const empresa = async (nome: string) => {
    const id = await criarEmpresa(pool, nome);
    await pool.query("update public.clients set nucleo_modo = 'real' where id = $1", [id]);
    await pool.query("insert into public.dados_cliente (client_id, telefone, nomewpp) values ($1,$2,'Ana')", [id, FONE_JID]);
    await pool.query("insert into public.conversations (client_id, phone) values ($1,$2)", [id, FONE_JID]);
    await pool.query("insert into public.nucleo_conversas (client_id, phone) values ($1,$2)", [id, FONE_JID]);
    return id;
  };

  beforeEach(async () => {
    await pool.query("update public.clients set nucleo_modo = 'desligado'");
    a = await empresa("apaga-a");
    b = await empresa("apaga-b");
  });

  const contar = async (tabela: string, clientId: string) =>
    Number((await um<{ n: string }>(pool, `select count(*) n from public.${tabela} where client_id = $1`, [clientId])).n);

  async function semear(clientId: string, sufixo: string) {
    await pool.query("insert into public.chat_messages (client_id, phone, user_message) values ($1,$2,$3)", [clientId, FONE_JID, `oi ${sufixo}`]);
    await pool.query("insert into public.nucleo_memorias (client_id, phone, texto, categoria, quem_disse) values ($1,$2,$3,'preferencia','cliente')", [clientId, FONE_JID, `memória ${sufixo}`]);
    await pool.query("insert into public.nucleo_resumos (client_id, phone, texto, ate_mensagem_id) values ($1,$2,$3,1)", [clientId, FONE_JID, `resumo ${sufixo}`]);
    await pool.query("insert into public.conversation_qualifications (client_id, phone, summary) values ($1,$2,$3)", [clientId, FONE_JID, `qualificação ${sufixo}`]);
    await pool.query("insert into public.agent_turns (client_id, phone) values ($1,$2)", [clientId, FONE_JID]);
    const exec = await um<{ id: string }>(
      pool,
      "insert into public.nucleo_execucoes (client_id, phone, rodada_id, motor_versao, modo) values ($1,$2,gen_random_uuid(),'t','real') returning id",
      [clientId, FONE_JID],
    );
    await pool.query("insert into public.nucleo_passos (execucao_id, client_id, ordem, tipo, resumo) values ($1,$2,1,'contexto','{}')", [exec.id, clientId]);
  }

  it("deletes every listed table for that phone in company A and leaves B whole; agent_turns kept", async () => {
    await semear(a, "a");
    await semear(b, "b");
    const r = (await rpc("apagar_contato", {
      p_client_id: a,
      p_phone: FONE_JID,
      p_lista: listaDeTabelasDoContato(),
      p_mantidas: [...TABELAS_MANTIDAS_DO_CONTATO],
    })) as unknown as { apagou: boolean; contagens: Record<string, number> };
    expect(r.apagou).toBe(true);
    for (const t of listaDeTabelasDoContato()) {
      if (t === "dados_cliente") {
        expect(await contar(t, a)).toBe(0);
      } else if (t === "nucleo_passos") {
        expect(Number((await um<{ n: string }>(pool, "select count(*) n from public.nucleo_passos where client_id = $1", [a])).n)).toBe(0);
      } else {
        expect(await contar(t, a)).toBe(0);
      }
    }
    // Kept on purpose (accounting rows): agent_turns of A stays.
    expect(await contar("agent_turns", a)).toBe(1);
    // Company B with the same phone is whole.
    expect(await contar("nucleo_memorias", b)).toBe(1);
    expect(await contar("chat_messages", b)).toBe(1);
    expect(await contar("dados_cliente", b)).toBe(1);
    expect(await contar("nucleo_passos", b)).toBe(1);
  });

  it("a listed table missing from the list makes the function abort and deletes nothing", async () => {
    await semear(a, "a");
    const semMemorias = listaDeTabelasDoContato().filter((t) => t !== "nucleo_memorias");
    await expect(
      rpc("apagar_contato", {
        p_client_id: a,
        p_phone: FONE_JID,
        p_lista: semMemorias,
        p_mantidas: [...TABELAS_MANTIDAS_DO_CONTATO],
      }),
    ).rejects.toThrow(/fora da lista/);
    expect(await contar("nucleo_memorias", a)).toBe(1);
    expect(await contar("chat_messages", a)).toBe(1);
    expect(await contar("dados_cliente", a)).toBe(1);
  });
});
