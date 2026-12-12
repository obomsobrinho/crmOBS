// The tool adapters against the real `nucleo_*` functions (T2-07, T2-22, T2-25, T2-26, T2-34, T2-36).
import { randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AGENDA_PADRAO, feriadoQueFecha } from "@/lib/agenda";
import type { BusinessHours } from "@/lib/agent-prompt";
import { diaIsoSP } from "@/lib/fuso";
import { criarDados } from "../server/dados";
import { criarExecutar, type AmbienteDasFerramentas } from "../server/ferramentas";
import { criarModeloDoNucleo, type Colhido } from "../server/modelo-do-nucleo";
import { normalizeOutput } from "@/lib/agent";
import { criarEmpresa, novoPool, URL_DE_TESTE } from "./banco";
import { rpcDoPg } from "./falsos";
import { um } from "./fila";

vi.mock("server-only", () => ({}));

const FONE = "5511900000003@s.whatsapp.net";
const dia = { open: true, from: "08:00", to: "18:00" };
const HORAS = { dom: dia, seg: dia, ter: dia, qua: dia, qui: dia, sex: dia, sab: dia } as BusinessHours;

/** 10h in São Paulo, three or more days ahead, never a holiday. */
function horarioLivre(): number {
  for (let n = 3; ; n++) {
    const d = new Date(Date.now() + n * 86_400_000);
    d.setUTCHours(13, 0, 0, 0);
    if (!feriadoQueFecha(diaIsoSP(d), AGENDA_PADRAO)) return d.getTime();
  }
}

describe.skipIf(!URL_DE_TESTE)("núcleo: ferramentas contra o banco", () => {
  let pool: pg.Pool;
  let c: string;
  let servicoId: number;
  const inicio = horarioLivre();
  const iso = new Date(inicio).toISOString();

  beforeAll(() => {
    pool = novoPool();
  });
  afterAll(() => pool.end());

  beforeEach(async () => {
    await pool.query("update public.clients set nucleo_modo = 'desligado'");
    c = await criarEmpresa(pool, "ferramentas");
    await pool.query("insert into public.dados_cliente (client_id, telefone, nomewpp) values ($1,$2,'Ana')", [c, FONE]);
    await pool.query("insert into public.conversations (client_id, phone) values ($1,$2)", [c, FONE]);
    servicoId = Number(
      (await um<{ id: string }>(pool, "insert into public.agenda_servicos (client_id, nome, duracao_min) values ($1,'Corte',30) returning id", [c])).id,
    );
  });

  const agendamentos = async () =>
    (await pool.query("select status, inicio from public.agendamentos where client_id = $1 order by id", [c])).rows as { status: string }[];

  function ambiente(extra: Partial<AmbienteDasFerramentas> = {}, daPessoa: { id: number; inicio: number }[] = []) {
    return criarExecutar({
      d: criarDados(rpcDoPg(pool)),
      e: { clientId: c, phone: FONE },
      modo: "real",
      rodadaId: randomUUID(),
      versao: 1,
      temMensagem: true,
      ordem: null,
      contexto: {
        agenda: {
          config: { ...AGENDA_PADRAO, ativa: true },
          servicos: [{ id: servicoId, nome: "Corte", duracaoMin: 30 }],
          daPessoa: daPessoa.map((g) => ({ codigo: "A1", servicoId, servicoNome: "Corte", fim: g.inicio + 1_800_000, ...g })),
          hours: HORAS,
          atendimento: HORAS,
        },
        pedidos: [],
        midias: [],
        agoraMs: Date.now(),
        agenteId: null,
      },
      aviso: (resumo) => `pedido {id}: ${resumo}`,
      buscar: async () => [],
      ocupados: async () =>
        (await pool.query("select inicio, fim from public.agendamentos where client_id = $1 and status <> 'cancelado'", [c])).rows.map((r) => ({
          inicio: r.inicio.getTime(),
          fim: r.fim.getTime(),
        })),
      agora: Date.now(),
      ...extra,
    });
  }

  it("D19 horario exato agenda na hora, with the fixed sentence", async () => {
    const r = await ambiente()("marcar", { opcao: null, servico: "Corte", inicio: iso });
    expect(r.estado).toBe("feita");
    expect(r.resposta).toMatch(/^Horário agendado: .+, dia \d+, às 10h$/);
    expect(r.saida?.action).toBe("agendar");
    expect(await agendamentos()).toMatchObject([{ status: "confirmado" }]);
  });

  it("D19 never books without a customer message, nor a taken slot", async () => {
    expect((await ambiente({ temMensagem: false })("marcar", { opcao: null, servico: "Corte", inicio: iso })).estado).toBe("recusada");
    await ambiente()("marcar", { opcao: null, servico: "Corte", inicio: iso });
    expect((await ambiente()("marcar", { opcao: null, servico: "Corte", inicio: iso })).estado).toBe("recusada");
    expect(await agendamentos()).toHaveLength(1);
  });

  it("D12 the round that offers never books; the customer's answer does", async () => {
    const args = { servico: "Corte", dia: diaIsoSP(inicio), periodo: "manha" };
    const oferta = await ambiente()("ver_horarios", args);
    const id = Number(/opção (\d+)/.exec(oferta.texto)![1]);
    const mesma = await ambiente()("marcar", { opcao: id, servico: null, inicio: null });
    expect(mesma).toMatchObject({ estado: "recusada" });
    const depois = await ambiente({ versao: 2 })("marcar", { opcao: id, servico: null, inicio: null });
    expect(depois.estado).toBe("feita");
    expect(depois.resposta).toBeUndefined();
  });

  it("D35 cancelar confirma qual, then cancels and asks for the new day", async () => {
    await ambiente()("marcar", { opcao: null, servico: "Corte", inicio: iso });
    const { id } = await um<{ id: string }>(pool, "select id from public.agendamentos where client_id = $1", [c]);
    const meus = [{ id: Number(id), inicio }];
    const primeira = await ambiente({}, meus)("cancelar", { agendamento: "A1" });
    expect(primeira.texto).toContain("confirme com a pessoa");
    expect(await agendamentos()).toMatchObject([{ status: "confirmado" }]);
    const segunda = await ambiente({ versao: 2 }, meus)("cancelar", { agendamento: "A1" });
    expect(segunda.estado).toBe("feita");
    expect(segunda.texto).toContain("para que dia a pessoa quer remarcar");
    expect(await agendamentos()).toMatchObject([{ status: "cancelado" }]);
  });

  it("D11 D14 a request holds the slot; the team's answer confirms it", async () => {
    const pedido = await ambiente()("chamar_pessoa", { resumo: "Quer às 10h", cliente_pediu: false, horario: { servico: "Corte", inicio: iso } });
    expect(pedido.estado).toBe("feita");
    expect(await agendamentos()).toMatchObject([{ status: "segurado" }]);
    const { id, origem } = await um<{ id: string; origem: string }>(pool, "select id, origem from public.handoffs where client_id = $1", [c]);
    expect(origem).toBe("ia");
    const sim = await ambiente({ ordem: { handoffId: Number(id), segurado: inicio }, temMensagem: false })("responder_horario_segurado", { decisao: "pode" });
    expect(sim.estado).toBe("feita");
    expect(await agendamentos()).toMatchObject([{ status: "confirmado" }]);
  });

  it("D14 a reply the check refuses still opens the request, once, with its notice", async () => {
    let colhido: Colhido | undefined;
    const modelo = criarModeloDoNucleo({
      d: criarDados(rpcDoPg(pool)),
      e: { clientId: c, phone: FONE },
      modo: "real",
      rodadaId: randomUUID(),
      versao: 1,
      temMensagem: true,
      ordem: null,
      aviso: (resumo) => `pedido {id}: ${resumo}`,
      buscar: async () => [],
      ocupados: async () => [],
      aceitos: [{ valor: "R$ 40", origem: "pessoa", fonte: "pedido 1" }],
      modelo: async () => ({ output: normalizeOutput({ messages: ["Fica R$ 40"] }), usage: null, model: "gpt-5.4-mini" }),
      agora: () => Date.now(),
      colher: (x) => (colhido = x),
    });
    const contexto = { agenda: null, pedidos: [], midias: [], agoraMs: Date.now(), agenteId: null };
    const rodada = await modelo({ persona: "P", history: [], message: "quanto custa?", apiKey: "k" }, contexto);
    // O12: a value a person typed earlier passes the check and is recorded with its source.
    expect(colhido).toBeUndefined();
    const fim = await rodada.fechar(rodada.output, false);
    expect(fim).toEqual({ agendou: false, pedidoNaFila: false });
    expect(colhido?.valores).toMatchObject([{ valor: "R$ 40", origem: "pessoa" }]);
    expect((await rodada.fechar(rodada.output, true)).pedidoNaFila).toBe(true);
    const acoes = await pool.query("select tipo, resultado->>'aviso' as aviso from public.nucleo_acoes where client_id = $1", [c]);
    expect(acoes.rows).toHaveLength(1);
    expect(acoes.rows[0]).toMatchObject({ tipo: "abrir_pedido" });
    expect(acoes.rows[0].aviso).toMatch(/^pedido \d+: /);
  });

  it("observa writes nothing", async () => {
    const obs = ambiente({ modo: "observa" });
    expect((await obs("marcar", { opcao: null, servico: "Corte", inicio: iso })).estado).toBe("faria");
    expect((await obs("chamar_pessoa", { resumo: "x", cliente_pediu: true, horario: null })).estado).toBe("faria");
    await obs("ver_horarios", { servico: "Corte", dia: diaIsoSP(inicio), periodo: "manha" });
    expect(await agendamentos()).toHaveLength(0);
    for (const t of ["handoffs", "nucleo_propostas", "nucleo_acoes"]) {
      expect((await pool.query(`select 1 from public.${t} where client_id = $1`, [c])).rowCount).toBe(0);
    }
  });
});
