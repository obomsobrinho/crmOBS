// The database of the core in memory, behind the real `criarDados`: the test screen (`bancada.ts`) and the
// paid cases (`testes/casos-pagos/motor.ts`) run the production core over it and nothing is written anywhere.
import { textoDoAvisoDaAgenda, type AgendamentoDaPessoa, type Intervalo, type ServicoDaAgenda } from "@/lib/agenda";
import type { Rpc } from "./dados";

const MIN = 60_000;

type Opcao = { id: number; servico: string; inicio: string; versaoDaConversa: number; expiraEm: string };
export type PropostaSim = { id: number; estado: "aberta"; expiraEm: string; opcoes: Opcao[] };
export type PedidoSim = {
  id: number;
  resumo: string;
  origem: string;
  fechado: boolean;
  fechadoEm: number | null;
  segurado: { agendamentoId: number; inicio: number } | null;
};
export type AgendamentoSim = {
  id: number;
  servicoId: number;
  servicoNome: string;
  inicio: number;
  fim: number;
  status: "confirmado" | "cancelado" | "segurado";
  /** Reminder sent and presence confirmed, as `AgendamentoDaPessoa` carries them. */
  lembreteEnviadoEm?: number | null;
  confirmadoEm?: number | null;
};
export type AcaoSim = { turno: string; tipo: string; dados: Record<string, unknown> };
export type Mundo = {
  pedidos: PedidoSim[];
  agendamentos: AgendamentoSim[];
  acoes: AcaoSim[];
  proposta: PropostaSim | null;
  /** The record is complete only while no core function outside the simulation was called. */
  naoSimulado: string[];
  versao: number;
  turnoAtual: string;
  /** Clock of the turn, for what the worker writes from an action (the cancel notice). */
  agora: number;
  seq: { pedido: number; agendamento: number; proposta: number };
};

export const ocupadosDaSimulacao = (m: Mundo): Intervalo[] =>
  m.agendamentos.filter((g) => g.status !== "cancelado").map((g) => ({ inicio: g.inicio, fim: g.fim }));

/** What this person has booked from now on, as the turn reads it. */
export const agendamentosFuturos = (m: Mundo, agora: number): AgendamentoDaPessoa[] =>
  m.agendamentos
    .filter((g) => g.status === "confirmado" && g.inicio > agora)
    .sort((x, y) => x.inicio - y.inicio)
    .slice(0, 5)
    .map((g, i) => ({
      codigo: `A${i + 1}`,
      id: g.id,
      servicoId: g.servicoId,
      servicoNome: g.servicoNome,
      inicio: g.inicio,
      fim: g.fim,
      lembreteEnviadoEm: g.lembreteEnviadoEm ?? null,
      confirmadoEm: g.confirmadoEm ?? null,
    }));

export function rpcSimulado(m: Mundo, servicos: () => ServicoDaAgenda[]): Rpc {
  const feitas = new Map<string, unknown>();
  const nome = (id: number) => servicos().find((s) => s.id === id)?.nome ?? "Serviço";
  const duracao = (id: number) => (servicos().find((s) => s.id === id)?.duracaoMin ?? 30) * MIN;
  const ocupa = (inicio: number, fim: number, ignorar?: number) =>
    m.agendamentos.some((g) => g.id !== ignorar && g.status !== "cancelado" && inicio < g.fim && fim > g.inicio);
  const anotar = (tipo: string, dados: Record<string, unknown>) => m.acoes.push({ turno: m.turnoAtual, tipo, dados });
  const feita = (alvo: number | null, resultado: Record<string, unknown> | null = null) => ({ estado: "feita", alvo_id: alvo === null ? null : String(alvo), resultado });
  const recusada = (motivo: string) => ({ estado: "recusada", alvo_id: null, resultado: { motivo } });

  return async (fn, a) => {
    const chave = typeof a.p_chave === "string" ? `${fn}:${a.p_chave}` : null;
    if (chave && feitas.has(chave)) return feitas.get(chave);
    const guardar = <T>(r: T): T => {
      if (chave) feitas.set(chave, r);
      return r;
    };
    switch (fn) {
      case "nucleo_proposta_ler":
        return m.proposta;
      case "nucleo_proposta_acrescentar": {
        const novas = a.p_opcoes as { servico: string; inicio: string; expiraEm: string }[];
        const p = m.proposta ?? (m.proposta = { id: ++m.seq.proposta, estado: "aberta", expiraEm: novas[0]?.expiraEm ?? new Date(0).toISOString(), opcoes: [] });
        let id = Math.max(0, ...p.opcoes.map((o) => o.id));
        for (const o of novas) {
          // As the SQL function does: the same slot offered again keeps its number and only lasts longer.
          const mesma = p.opcoes.find((x) => x.servico === o.servico && Date.parse(x.inicio) === Date.parse(o.inicio));
          if (mesma) mesma.expiraEm = o.expiraEm;
          else p.opcoes.push({ id: ++id, ...o, versaoDaConversa: Number(a.p_versao) });
        }
        p.expiraEm = new Date(Math.max(...p.opcoes.map((o) => Date.parse(o.expiraEm)))).toISOString();
        return p;
      }
      case "nucleo_marcar": {
        const servicoId = Number(a.p_servico_id);
        const inicio = Date.parse(String(a.p_inicio));
        const fim = inicio + duracao(servicoId);
        if (ocupa(inicio, fim)) return guardar(recusada("ocupado"));
        const g: AgendamentoSim = { id: ++m.seq.agendamento, servicoId, servicoNome: nome(servicoId), inicio, fim, status: "confirmado" };
        m.agendamentos.push(g);
        anotar("marcar", { id: g.id, servicoId, inicio, resumo: a.p_resumo, propostaId: a.p_proposta_id });
        return guardar(feita(g.id));
      }
      case "nucleo_remarcar": {
        const g = m.agendamentos.find((x) => x.id === Number(a.p_agendamento_id) && x.status === "confirmado");
        if (!g) return guardar(recusada("alvo"));
        const inicio = Date.parse(String(a.p_inicio));
        const fim = inicio + (g.fim - g.inicio);
        if (ocupa(inicio, fim, g.id)) return guardar(recusada("ocupado"));
        anotar("remarcar", { id: g.id, de: g.inicio, para: inicio });
        g.inicio = inicio;
        g.fim = fim;
        return guardar(feita(g.id));
      }
      case "nucleo_cancelar": {
        const g = m.agendamentos.find((x) => x.id === Number(a.p_agendamento_id) && x.status === "confirmado");
        if (!g) return guardar(recusada("alvo"));
        g.status = "cancelado";
        anotar("cancelar", { id: g.id, inicio: g.inicio });
        // The worker turns this action into the notice of the team (`server/worker.ts`), same text.
        anotar("aviso_agenda", { texto: textoDoAvisoDaAgenda({ nome: "", servico: g.servicoNome, antes: g.inicio, agora: m.agora, comNota: true }) });
        return guardar(feita(g.id));
      }
      case "nucleo_confirmar_presenca": {
        const g = m.agendamentos.find((x) => x.id === Number(a.p_agendamento_id) && x.status === "confirmado");
        if (!g) return guardar(recusada("alvo"));
        g.confirmadoEm = m.agora;
        anotar("confirmar_presenca", { id: g.id });
        return guardar(feita(g.id));
      }
      case "nucleo_chamar_pessoa": {
        const resumo = String(a.p_resumo);
        const atualizar = a.p_atualizar_id === null ? null : Number(a.p_atualizar_id);
        const existente = atualizar === null ? null : m.pedidos.find((p) => p.id === atualizar && !p.fechado);
        if (existente) {
          existente.resumo = resumo;
          // As the SQL function does since 20261223: a request the AI opened becomes the customer's when they ask for a person.
          if (a.p_origem === "cliente" && existente.origem === "ia") {
            existente.origem = "cliente";
            const aberto = m.acoes.find((x) => x.tipo === "pedido_novo" && x.dados.id === existente.id);
            if (aberto) aberto.dados.origem = "cliente";
          }
          anotar("pedido_atualizado", { id: existente.id, resumo, origem: a.p_origem });
          return guardar(feita(existente.id, { handoffId: existente.id, novo: false, segurado: !!existente.segurado }));
        }
        const p: PedidoSim = { id: ++m.seq.pedido, resumo, origem: String(a.p_origem), fechado: false, fechadoEm: null, segurado: null };
        const servicoId = a.p_servico_id === null ? null : Number(a.p_servico_id);
        const inicio = a.p_inicio === null ? null : Date.parse(String(a.p_inicio));
        if (servicoId !== null && inicio !== null && !ocupa(inicio, inicio + duracao(servicoId))) {
          const g: AgendamentoSim = { id: ++m.seq.agendamento, servicoId, servicoNome: nome(servicoId), inicio, fim: inicio + duracao(servicoId), status: "segurado" };
          m.agendamentos.push(g);
          p.segurado = { agendamentoId: g.id, inicio };
          anotar("segurar", { id: g.id, inicio, pedido: p.id });
        }
        m.pedidos.push(p);
        anotar("pedido_novo", { id: p.id, resumo, origem: p.origem, segurou: !!p.segurado });
        if (a.p_aviso) anotar("aviso", { pedido: p.id, texto: String(a.p_aviso) });
        return guardar(feita(p.id, { handoffId: p.id, novo: true, segurado: !!p.segurado, aviso: a.p_aviso ? String(a.p_aviso) : null }));
      }
      case "nucleo_confirmar_segurado": {
        const p = m.pedidos.find((x) => x.id === Number(a.p_handoff_id));
        const g = p?.segurado ? m.agendamentos.find((x) => x.id === p.segurado!.agendamentoId) : null;
        if (!p || !g || g.status !== "segurado") return guardar(recusada("alvo"));
        g.status = "confirmado";
        anotar("confirmar_segurado", { id: g.id, pedido: p.id, inicio: g.inicio });
        return guardar(feita(g.id));
      }
      case "nucleo_liberar_segurado": {
        const p = m.pedidos.find((x) => x.id === Number(a.p_handoff_id));
        const g = p?.segurado ? m.agendamentos.find((x) => x.id === p.segurado!.agendamentoId) : null;
        if (g && g.status === "segurado") g.status = "cancelado";
        anotar("liberar_segurado", { pedido: p?.id ?? null });
        return null;
      }
      default:
        m.naoSimulado.push(fn);
        throw new Error(`função do núcleo fora da simulação: ${fn}`);
    }
  };
}
