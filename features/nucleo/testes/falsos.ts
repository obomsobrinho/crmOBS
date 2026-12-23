// Fake ports for the core tests: the real SQL of the local database, a fake brain and a fake
// Evolution. Never imported by app code.
import pg from "pg";
import { criarDados, type Rpc } from "../server/dados";
import { executarConsolidacao } from "../server/consolidar";
import type { FiltroDaBusca, LeituraDaMidia, PedidoAoCerebro, Portas, RespostaDoCerebro } from "../server/portas";
import type { MensagemDaInstancia, ResultadoDaParte } from "../../../lib/evolution-respostas";

/** Calls the `nucleo_*` functions the way PostgREST does: named arguments, jsonb as JSON. */
export function rpcDoPg(pool: pg.Pool): Rpc {
  const formas = new Map<string, { linhas: boolean; json: Set<string> }>();
  const formaDe = async (fn: string) => {
    let f = formas.get(fn);
    if (!f) {
      const { rows } = await pool.query(
        `select p.proretset, t.typtype, t.typname, coalesce(p.proargnames, '{}') as nomes,
                array(select a::regtype::text from unnest(p.proargtypes) a) as tipos
           from pg_proc p join pg_type t on t.oid = p.prorettype
          where p.proname = $1 and p.pronamespace = 'public'::regnamespace`,
        [fn],
      );
      const r = rows[0];
      const linhas = r.proretset || (r.typtype !== "b" && r.typname !== "void");
      const json = new Set<string>((r.tipos as string[]).flatMap((tipo, i) => (tipo === "jsonb" ? [r.nomes[i] as string] : [])));
      f = { linhas, json };
      formas.set(fn, f);
    }
    return f;
  };
  return async (fn, args) => {
    const forma = await formaDe(fn);
    const nomes = Object.keys(args);
    const lista = nomes.map((n, i) => `${n} => $${i + 1}`).join(", ");
    const valores = nomes.map((n) => (forma.json.has(n) && args[n] !== null ? JSON.stringify(args[n]) : args[n]));
    const { rows } = await pool.query({
      text: `select * from public.${fn}(${lista})`,
      values: valores,
      // int8 as a number, as PostgREST answers.
      types: {
        getTypeParser: ((oid: number, formato: "text") => (oid === 20 ? Number : pg.types.getTypeParser(oid, formato))) as never,
      },
    });
    return forma.linhas ? rows : (rows[0]?.[fn] ?? null);
  };
}

type RespostaDoEnvio = Pick<ResultadoDaParte, "resultado"> & Partial<ResultadoDaParte>;

export type Enviada = { instancia: string; destino: string; texto: string };

export type Falsos = {
  portas: Portas;
  pedidos: PedidoAoCerebro[];
  enviadas: Enviada[];
  avisos: string[];
  /** Alerts to the product owner; `donoRecebe(false)` makes them fail. */
  alertas: string[];
  donoRecebe: (sim: boolean) => void;
  fechados: { handoffId: number; instrucao: string }[];
  consolidacoes: { clientId: string; phone: string; modo: string }[];
  /** Change what the fake consolidation model answers (T3-11). */
  modeloMemoria: (f: (p: { instrucao: string; entrada: string }) => Promise<{ cru: unknown }>) => void;
  /** Change what the fakes answer. */
  cerebro: (f: (p: PedidoAoCerebro) => Promise<Partial<RespostaDoCerebro>> | Partial<RespostaDoCerebro>) => void;
  midia: (l: LeituraDaMidia) => void;
  envio: (f: (e: Enviada) => RespostaDoEnvio) => void;
  instancia: (mensagens: MensagemDaInstancia[]) => void;
};

export function falsos(pool: pg.Pool): Falsos {
  let responder: (p: PedidoAoCerebro) => Promise<Partial<RespostaDoCerebro>> | Partial<RespostaDoCerebro> = (p) => ({
    mensagens: [`resposta: ${p.mensagem}`],
  });
  let leitura: LeituraDaMidia = { estado: "lida", texto: "quero marcar" };
  let proximoId = 0;
  let envio: (e: Enviada) => RespostaDoEnvio = () => ({ resultado: "aceita", whatsappId: `W${++proximoId}-${Math.random()}` });
  let naInstancia: MensagemDaInstancia[] = [];
  let modeloMemoria: (p: { instrucao: string; entrada: string }) => Promise<{ cru: unknown }> = async () => ({
    cru: { memorias: [], pendencias: [], resolver_pendencias: [], resumo: null },
  });
  const consolidacoes: { clientId: string; phone: string; modo: string }[] = [];
  const pedidos: PedidoAoCerebro[] = [];
  const enviadas: Enviada[] = [];
  const avisos: string[] = [];
  const alertas: string[] = [];
  let recebe = true;
  const fechados: Falsos["fechados"] = [];
  const portas: Portas = {
    rpc: rpcDoPg(pool),
    async cerebro(p) {
      pedidos.push(p);
      return {
        mensagens: [],
        action: "none",
        resumo: "",
        preferenciaHorario: "",
        midia: null,
        motivoDoSilencio: null,
        recusadaPelaChecagem: false,
        agenteId: null,
        modelo: null,
        tokens: { entrada: null, saida: null, cache: null },
        faria: [],
        ...(await responder(p)),
      };
    },
    lerMidia: async () => leitura,
    async avisar(_, texto) {
      avisos.push(texto);
      return true;
    },
    async avisarDono(texto) {
      if (recebe) alertas.push(texto);
      return recebe;
    },
    async fecharPedido(_, handoffId, instrucao) {
      fechados.push({ handoffId, instrucao });
      await pool.query("update public.handoffs set closed_at = now() where id = $1", [handoffId]);
    },
    async enviar(instancia, destino, conteudo) {
      const e = { instancia, destino, texto: "texto" in conteudo ? conteudo.texto : conteudo.arquivo.url };
      const r: ResultadoDaParte = { whatsappId: null, erro: null, ...envio(e) };
      if (r.resultado === "aceita") enviadas.push(e);
      return r;
    },
    async buscar(_, filtro: FiltroDaBusca) {
      const mensagens = naInstancia.filter(
        (m) => (!filtro.id || m.id === filtro.id) && (!filtro.remoteJid || m.remoteJid === filtro.remoteJid),
      );
      return { paginas: 1, mensagens };
    },
    async consolidar(e) {
      consolidacoes.push({ clientId: e.clientId, phone: e.phone, modo: e.modo });
      const d = criarDados(rpcDoPg(pool));
      return executarConsolidacao(
        {
          ler: (s) => d.consolidarLer(s),
          gravar: (a) => d.consolidarGravar(a),
          falhou: (a) => d.consolidarFalhou(a),
          pulou: (s, modo, de, ate) => d.consolidarPulou(s, modo, de, ate),
          modelo: async (p) => ({
            cru: (await modeloMemoria(p)).cru,
            tokens: { entrada: 100, cache: null, saida: 20 },
            modelo: "fake-memoria",
          }),
          embeder: async (textos) => textos.map(() => null),
          custoUsd: () => 0.001,
          agora: () => Date.now(),
        },
        { clientId: e.clientId, phone: e.phone },
        e.modo,
      );
    },
    agora: () => Date.now(),
    dormir: (ms) => new Promise((ok) => setTimeout(ok, Math.min(ms, 5))),
    motor: "nucleo-1-teste",
    dominio: "app.test",
  };
  return {
    portas,
    pedidos,
    enviadas,
    avisos,
    alertas,
    donoRecebe: (sim) => void (recebe = sim),
    fechados,
    consolidacoes,
    modeloMemoria: (f) => void (modeloMemoria = f),
    cerebro: (f) => void (responder = f),
    midia: (l) => void (leitura = l),
    envio: (f) => void (envio = f),
    instancia: (m) => void (naInstancia = m),
  };
}
