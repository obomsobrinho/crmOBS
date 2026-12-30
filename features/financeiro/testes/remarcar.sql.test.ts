// Rescheduling cancels an appointment and writes a new one: what was "Já incluso" follows it, through
// the real paths (the agent's SQL, a held slot, the team's function).
import { randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { remarcarAgendamento } from "../../../lib/agenda-servidor";
import { novoPool, URL_DE_TESTE } from "../../nucleo/testes/banco";
import { um } from "../../nucleo/testes/fila";
import { ferramentas, FONE, type Empresa } from "./apoio";
import { armazenamento, supabaseFalso } from "./supabase-falso";

vi.mock("server-only", () => ({}));

const HORA = 3_600_000;

describe.skipIf(!URL_DE_TESTE)("Financeiro: a rescheduled appointment stays included", () => {
  let pool: pg.Pool;
  let f: ReturnType<typeof ferramentas>;
  let a: Empresa;
  let servico: number;
  let cobranca: number;
  let antigo: number;

  beforeAll(() => {
    pool = novoPool();
    f = ferramentas(pool);
  });
  afterAll(() => pool.end());
  beforeEach(async () => {
    a = await f.empresa("re-a");
    servico = Number((await um<{ id: string }>(
      pool,
      "insert into public.agenda_servicos (client_id, nome, preco, duracao_min) values ($1,'Sessao',20000,30) returning id",
      [a.id],
    )).id);
    cobranca = (await f.criar(a, { p_parcelas: [{ vencimento: await f.hoje(), valor: 100000 }] })).cobrancaId;
    antigo = await f.horario(a, -48, { servico });
    await f.escrever("financeiro_resolver_horario", a, { p_agendamento_id: antigo, p_situacao: "incluso", p_cobranca_id: cobranca });
  });

  const daqui = (horas: number) => new Date(Date.now() + horas * HORA);

  const remarcar = async (id: number, inicio: Date) =>
    (await f.rpc("nucleo_remarcar", {
      p_client_id: a.id,
      p_phone: FONE,
      p_rodada_id: randomUUID(),
      p_chave: randomUUID(),
      p_agendamento_id: id,
      p_inicio: inicio.toISOString(),
    })) as { estado: string; alvo_id: string };

  const cancelar = (id: number) =>
    pool.query("update public.agendamentos set status = 'cancelado', cancelado_em = now(), segurado_ate = null where id = $1", [id]);

  const segurar = async (de: number) =>
    Number((await um<{ id: string }>(
      pool,
      `insert into public.agendamentos (client_id, phone, nome, servico_id, servico_nome, inicio, fim, status, origem, segurado_ate, remarcado_de)
       values ($1,$2,'Ana',$3,'Sessao', now() + interval '5 days', now() + interval '5 days 30 minutes', 'segurado', 'ia',
         now() + interval '1 hour', $4) returning id`,
      [a.id, FONE, servico, de],
    )).id);

  /** What the screens say when `vivo` is the one appointment still standing, then once it is past. */
  async function conferir(vivo: number) {
    const ler = <T>(sql: string, args: unknown[]) => f.como(a.atendente, async (c) => (await c.query(sql, args)).rows as T[]);
    const linha = async () =>
      (await ler<{ tipo: string; id: string; resposta: string | null; incluso_descricao: string | null }>(
        "select * from public.financeiro_linha_do_tempo($1,$2,p_limite => 50)",
        [a.id, FONE],
      )).find((l) => l.tipo === "horario" && Number(l.id) === vivo);
    const conferirComum = async () => {
      const [c] = await ler<{ atendimentos: { id: number }[] }>(
        "select atendimentos from public.financeiro_cobrancas_do_contato($1, p_id => $2)",
        [a.id, cobranca],
      );
      expect(c.atendimentos.map((x) => x.id)).toContain(vivo);
      expect(await linha()).toMatchObject({ resposta: "incluso", incluso_descricao: "Serviço combinado" });
      expect(await ler("select * from public.financeiro_previstos($1)", [a.id])).toEqual([]);
      expect((await ler("select * from public.financeiro_previstos_total($1)", [a.id]))[0]).toMatchObject({ quantidade: 0, soma: "0" });
    };
    await conferirComum();
    await pool.query(
      "update public.agendamentos set inicio = now() - interval '3 hours', fim = now() - interval '150 minutes' where id = $1",
      [vivo],
    );
    await conferirComum();
    expect(await ler("select * from public.financeiro_falta_lancar($1)", [a.id])).toEqual([]);
  }

  const inclusos = async () =>
    (await pool.query("select agendamento_id::int id from public.financeiro_horarios where client_id = $1 and situacao = 'incluso'", [a.id]))
      .rows.map((r) => r.id as number);

  it("by the agent (nucleo_remarcar)", async () => {
    const r = await remarcar(antigo, daqui(72));
    expect(r.estado).toBe("feita");
    expect(await inclusos()).toEqual([Number(r.alvo_id)]);
    await conferir(Number(r.alvo_id));
  });

  it("twice in a row", async () => {
    const um1 = Number((await remarcar(antigo, daqui(72))).alvo_id);
    const dois = Number((await remarcar(um1, daqui(96))).alvo_id);
    expect(await inclusos()).toEqual([dois]);
    await conferir(dois);
  });

  it("refused: the answer stays where it was", async () => {
    const ocupado = await f.horario(a, -96, { servico });
    await f.escrever("financeiro_resolver_horario", a, { p_agendamento_id: ocupado, p_situacao: "incluso", p_cobranca_id: cobranca });
    const inicio = (await um<{ inicio: Date }>(pool, "select inicio from public.agendamentos where id = $1", [ocupado])).inicio;
    expect((await remarcar(antigo, inicio)).estado).toBe("recusada");
    expect((await inclusos()).sort()).toEqual([antigo, ocupado].sort());
    await cancelar(ocupado);
    await conferir(antigo);
  });

  it("a held slot takes the answer only when it is confirmed", async () => {
    await cancelar(antigo);
    const novo = await segurar(antigo);
    expect(await inclusos()).toEqual([antigo]);
    await pool.query("update public.agendamentos set status = 'confirmado', segurado_ate = null where id = $1", [novo]);
    expect(await inclusos()).toEqual([novo]);
    await conferir(novo);
  });

  it("a held slot that expires takes nothing", async () => {
    const novo = await segurar(antigo);
    await cancelar(novo);
    expect(await inclusos()).toEqual([antigo]);
    await conferir(antigo);
  });

  it("by the team (remarcarAgendamento)", async () => {
    // eslint-disable-next-line no-restricted-syntax -- the fake implements only the calls the function makes
    const svc = supabaseFalso(pool, { role: "service_role" }, armazenamento()) as unknown as Parameters<typeof remarcarAgendamento>[0];
    const inicio = daqui(72).getTime();
    const r = await remarcarAgendamento(svc, {
      clientId: a.id, id: antigo, inicio, fim: inicio + HORA / 2, servicoId: servico, servicoNome: "Sessao", origem: "time", por: "time",
    });
    if (!r.ok) throw new Error(r.motivo);
    expect(await inclusos()).toEqual([r.id]);
    await conferir(r.id);
  });
});
