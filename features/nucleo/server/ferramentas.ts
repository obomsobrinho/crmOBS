// The tools behind the model loop (docs/nucleo-plano-fase-2.md, blocks D and G). Every read and write is
// injected or a `nucleo_*` function; the rules are the shared ones (`lib/agenda.ts`, `lib/fila-de-pedidos.ts`)
// and `../regras`. In `observa` no write leaves: the tool answers what it would have done.
import {
  codigoDoServico,
  consultarPeriodo,
  diaDaSaida,
  emCimaDaHora,
  NOTA_EM_CIMA_DA_HORA,
  periodosDoDia,
  preferenciaDoHorario,
  quandoFalado,
  servicoSaiuDaAgenda,
  validarHorario,
  type AgendamentoDaPessoa,
  type Intervalo,
  type PeriodoDaAgenda,
  type ServicoDaAgenda,
} from "@/lib/agenda";
import { mesmoAssunto } from "@/lib/fila-de-pedidos";
import { diaIsoSP, inicioDoDiaSP } from "@/lib/fuso";
import type { ContextoDoModelo } from "@/lib/turno-do-nucleo";
import { confirmaDireto, confirmaOpcao, expiraOpcaoEm, type RecusaDaOpcao } from "../regras/confirmacao";
import { limparConsulta, montarTrechos, textoDoResultadoDaBusca } from "../regras/busca-antiga";
import { emRelogio, falado, horaSolta } from "../regras/falado";
import { horasCitadas, jaPerguntouSeCancela, jaPerguntouSeTroca } from "../regras/travas";
import { pertoDaHora, type Argumentos, type NomeDaFerramenta } from "../regras/ferramentas";
import { textoDoHorarioAgendado } from "../regras/textos";
import type { Dados, Escopo, Escrita } from "./dados";
import type { Executar, ResultadoDaFerramenta } from "./pensar";

export type AmbienteDasFerramentas = {
  d: Dados;
  e: Escopo;
  modo: "observa" | "real";
  rodadaId: string;
  /** Conversation version read for this round. */
  versao: number;
  /** The round carries a message of the customer (a reminder, a timer or a team order does not). */
  temMensagem: boolean;
  /** Orientation round over a request: the team already decided (lifts the minimum notice). */
  ordem: { handoffId: number; segurado: number | null } | null;
  contexto: ContextoDoModelo;
  /** D6: when the team is back ("amanhã, segunda, às 9h"); null inside business hours or with no hours. */
  voltaDoTime?: string | null;
  /** Notice text for a request; null = nobody to tell. `{id}` stands for the request's number. */
  aviso: (resumo: string, atualizacao: boolean) => string | null;
  /** `novo`: the new reading of the base (`clients.nucleo_conhecimento_novo`). */
  buscar: (pergunta: string, agenteId: string | null, novo?: boolean) => Promise<string[]>;
  /** T3-14: the old-search window of this turn; absent, the tool is not offered. */
  buscaAntiga?: { antesDe: number | null; numeroDeAvisos: string | null };
  /** Phase 3: embed the customer message (3 s budget in production); null on any failure. */
  embedTexto?: (texto: string) => Promise<string | null>;
  ocupados: (dia: string) => Promise<Intervalo[] | null>;
  agora: number;
  /** The customer's texts of this round, for the times they wrote (C07). */
  falas?: string[];
  /** What was said before this round, both sides: a direct booking needs a time somebody said. */
  conversa?: string[];
  /** Our last line before this round: a question already asked there, naming the appointment, is not asked again. */
  ultimaFala?: string;
  /** The appointment the person already confirmed to cancel or asked to move, read from the conversation by code. */
  confirmado?: { cancelar?: number; trocar?: number };
  /** Why this round opens no help request (C04, C25); the model reads it. A call made by the code still opens one. */
  semPedido?: string | null;
};

const lido = (texto: string, fontes?: string[]): ResultadoDaFerramenta => ({ estado: "lido", texto, fontes: fontes ?? [texto] });
const recusada = (texto: string): ResultadoDaFerramenta => ({ estado: "recusada", texto });
/** Refused only because the person has not said yes yet: the next step is a question to them, never the team. */
const espera = (texto: string): ResultadoDaFerramenta => ({ estado: "recusada", texto, esperaSim: true });

const RECUSA_DA_OPCAO: Record<RecusaDaOpcao, string> = {
  sem_proposta: "Não há oferta aberta. Consulte os horários de novo com ver_horarios.",
  vencida: "A oferta venceu. Consulte os horários de novo com ver_horarios.",
  sem_opcao: "Essa opção não existe na oferta aberta. Consulte os horários de novo com ver_horarios.",
  sem_resposta_nova: "A pessoa ainda não escolheu: mostre as opções e espere a resposta dela.",
};
const RECUSA_DO_HORARIO: Record<string, string> = {
  passou: "Esse horário já passou. Ofereça outro com ver_horarios.",
  fora: "A agenda não atende nesse horário. Ofereça outro com ver_horarios.",
  ocupado: "Esse horário não está livre. Ofereça outro com ver_horarios.",
  antecedencia:
    "Esse horário está dentro da antecedência mínima e você não pode marcar. Use chamar_pessoa informando o horario pedido, que fica reservado enquanto o time decide.",
  sem_mensagem_do_cliente: "Sem mensagem da pessoa neste turno não se marca. Ofereça o horário e espere a resposta.",
  alvo: "Esse agendamento não está mais de pé.",
  servico: "Serviço não encontrado.",
  proposta: "A oferta venceu. Consulte os horários de novo com ver_horarios.",
  sem_lembrete: "Não há lembrete aguardando confirmação para esse agendamento.",
};

/** "15:00", the format `ver_horarios` reads. */
export const horaDoRelogio = (ms: number) => {
  const m = Math.round((ms - inicioDoDiaSP(diaIsoSP(ms))) / 60_000);
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};

export function criarExecutar(a: AmbienteDasFerramentas): Executar {
  const { d, e, contexto, agora } = a;
  const agenda = contexto.agenda;
  const semAgenda = () => recusada("A empresa não marca horários pela conversa.");
  const chave = (...partes: (string | number)[]) => `${a.rodadaId}:${partes.join(":")}`;

  const servico = (codigo: string): ServicoDaAgenda | null => {
    const lista = agenda?.servicos ?? [];
    if (lista.length === 1) return lista[0];
    const c = codigo.trim().toUpperCase();
    return lista.find((s, i) => codigoDoServico(i) === c || s.nome.toUpperCase() === c) ?? null;
  };
  /** D35: the ask that a later message of the person answers. */
  const marcaAntiga = (p: Awaited<ReturnType<Dados["lerProposta"]>>, marca: string, inicio?: number) =>
    p?.opcoes.find((o) => o.servico === marca && (inicio === undefined || Date.parse(o.inicio) === inicio));
  const respondida = (o: { versaoDaConversa: number } | undefined) => !!o && a.temMensagem && a.versao > o.versaoDaConversa;
  const marcar24h = (marca: string, inicio: number) =>
    d.acrescentarOpcoes(e, [{ servico: marca, inicio: new Date(inicio).toISOString(), expiraEm: new Date(agora + 24 * 3600_000).toISOString() }], a.versao);
  /** The hour of a direct booking has to be one that somebody said: the model never picks it for the person. */
  function ninguemDisse(inicio: number): boolean {
    if (a.ordem || !a.falas?.length || !a.conversa) return false;
    const [h, m] = horaDoRelogio(inicio).split(":");
    const t = emRelogio(falado([...a.conversa, ...a.falas].join("\n")));
    return !horasCitadas([t]).includes(`${h}:${m}`) && !horaSolta(t, Number(h));
  }
  const agendamento = (codigo: string): AgendamentoDaPessoa | null =>
    agenda?.daPessoa.find((g) => g.codigo === codigo.trim().toUpperCase()) ?? null;
  const dito = (g: { servicoNome: string; inicio: number }) => `${g.servicoNome}, ${quandoFalado(g.inicio, agora)}`;

  /** null = the slot passes the company's rules for this round. */
  async function problemaDoHorario(inicio: number, s: ServicoDaAgenda): Promise<string | null> {
    const ocupados = await a.ocupados(diaIsoSP(inicio));
    if (!ocupados) throw new Error("horários ocupados não lidos");
    const v = validarHorario({ agora, inicio, hours: agenda!.hours, ocupados, config: agenda!.config, duracaoMin: s.duracaoMin });
    return v === "ok" || (v === "antecedencia" && a.ordem && a.ordem.segurado === null) ? null : v;
  }

  /** The chosen option of the open offer, confirmed by a newer customer message. */
  async function escolher(opcaoId: number) {
    const proposta = await d.lerProposta(e);
    const confirmar = (id: number) => confirmaOpcao({ proposta, opcaoId: id, agora, versaoDoCliente: a.temMensagem ? a.versao : null });
    let c = confirmar(opcaoId);
    const pedida = proposta?.opcoes.find((o) => o.id === opcaoId);
    // C10: the same slot offered again under a newer number is the one the person accepted.
    if (!c.ok && c.motivo === "vencida" && pedida) {
      const mesma = proposta!.opcoes.find((o) => o.id !== opcaoId && o.servico === pedida.servico && Date.parse(o.inicio) === Date.parse(pedida.inicio) && confirmar(o.id).ok);
      if (mesma) c = confirmar(mesma.id);
    }
    if (!c.ok) {
      const quando = pedida && Date.parse(pedida.inicio) > agora ? quandoFalado(Date.parse(pedida.inicio), agora) : null;
      if (quando && c.motivo === "vencida") {
        const inicio = Date.parse(pedida!.inicio);
        return {
          ok: false as const,
          texto: `A oferta venceu, mas o horário (${quando}) pode continuar livre. Chame ver_horarios agora com dia "${diaIsoSP(inicio)}" e hora "${horaDoRelogio(inicio)}" e ofereça esse horário de novo. Não chame o time por isso.`,
        };
      }
      if (quando && c.motivo === "sem_resposta_nova") {
        return { ok: false as const, texto: `Nada foi marcado. Pergunte à pessoa se pode ser ${quando} e espere a resposta, com action none.` };
      }
      return { ok: false as const, texto: RECUSA_DA_OPCAO[c.motivo] };
    }
    const s = agenda!.servicos.find((x) => x.nome === c.opcao.servico);
    if (!s) return { ok: false as const, texto: RECUSA_DO_HORARIO.servico };
    return { ok: true as const, servico: s, inicio: Date.parse(c.opcao.inicio), propostaId: proposta!.id };
  }

  function feita(w: Escrita, texto: string, extra: Partial<ResultadoDaFerramenta> = {}): ResultadoDaFerramenta {
    if (w.estado !== "feita") return recusada(RECUSA_DO_HORARIO[w.resultado?.motivo ?? ""] ?? "Não foi possível fazer isso.");
    return { estado: "feita", texto, fontes: [texto], ...extra };
  }
  const simulada = (texto: string, extra: Partial<ResultadoDaFerramenta> = {}): ResultadoDaFerramenta => ({
    estado: "faria",
    texto,
    fontes: [texto],
    ...extra,
  });

  const marcado = (s: ServicoDaAgenda, inicio: number) => ({
    action: "agendar" as const,
    summary: `${s.nome}, ${quandoFalado(inicio, agora)}`,
    preferencia_horario: preferenciaDoHorario(s.nome, inicio, agora),
  });

  async function verHorarios(args: { servico: string; dia: string | null; periodo: string | null; hora: string | null }) {
    if (!agenda) return semAgenda();
    const s = servico(args.servico);
    if (!s) return lido(`Pergunte qual serviço: ${agenda.servicos.map((x, i) => `[${codigoDoServico(i)}] ${x.nome}`).join(", ")}.`);
    const dia = args.dia ? diaDaSaida(args.dia, agora) : null;
    if (!dia) return lido("Pergunte só o dia à pessoa.");
    let periodo = args.periodo as PeriodoDaAgenda | null;
    if (!periodo) {
      const doDia = periodosDoDia(dia, agenda.hours);
      if (doDia.length > 1) return lido(`Pergunte o período: ${doDia.join(" ou ")}.`);
      periodo = doDia[0] ?? "manha";
    }
    const ocupados = await a.ocupados(dia);
    if (!ocupados) throw new Error("horários ocupados não lidos");
    const perto = pertoDaHora(dia, args.hora);
    const r = consultarPeriodo({ agora, dia, periodo, hours: agenda.hours, ocupados, config: agenda.config, duracaoMin: s.duracaoMin, perto });
    switch (r.tipo) {
      case "fechado":
        return lido(r.feriado ? `A agenda não atende nesse dia (feriado: ${r.feriado}).` : "A agenda não atende nesse dia.");
      case "semPeriodo":
        return lido(`Nesse dia a agenda não atende nesse período. Períodos do dia: ${r.periodos.join(", ")}.`);
      case "vazio":
        return lido("Não há horário livre nesse dia e período. Ofereça outro dia ou período.");
      case "antecedencia":
        return lido(
          `Só há horário dentro da antecedência mínima (${r.inicios.map((i) => quandoFalado(i, agora)).join(", ")}). Você não pode marcar: se a pessoa quiser um deles, use chamar_pessoa com o horario.`
        );
      case "ofertas": {
        // C07: a time the person wrote and that is free is always among the offers, whatever hour the model asked for.
        const citados = horasCitadas(a.falas ?? []).flatMap((hora) => {
          const inicio = pertoDaHora(dia, hora);
          if (inicio === undefined) return [];
          const c = consultarPeriodo({ agora, dia, periodo: periodo!, hours: agenda.hours, ocupados, config: agenda.config, duracaoMin: s.duracaoMin, perto: inicio });
          return c.tipo === "ofertas" && c.inicios.includes(inicio) ? [inicio] : [];
        });
        const inicios = [...new Set([...citados, ...r.inicios])].slice(0, Math.max(r.inicios.length, citados.length)).sort((x, y) => x - y);
        const opcoes = inicios.map((inicio) => ({
          servico: s.nome,
          inicio: new Date(inicio).toISOString(),
          expiraEm: new Date(expiraOpcaoEm(agora, inicio, agenda.config.antecedenciaMin)).toISOString(),
        }));
        // Observa writes nothing: the options are numbered here instead of in a proposal.
        const gravada =
          a.modo === "real" ? await d.acrescentarOpcoes(e, opcoes, a.versao) : null;
        const numeradas = gravada?.opcoes ?? opcoes.map((o, i) => ({ ...o, id: i + 1 }));
        const linhas = numeradas
          .filter((o) => o.servico === s.nome && opcoes.some((n) => Date.parse(n.inicio) === Date.parse(o.inicio)))
          .map((o) => `opção ${o.id}: ${quandoFalado(Date.parse(o.inicio), agora)}`);
        // C17: the named time may be inside the minimum notice and so absent from the offers; say so
        // with the exact instant, or the model offers another time as if she had not insisted on hers.
        const dentroDaAntecedencia =
          perto !== undefined && perto > agora && perto - agora < agenda.config.antecedenciaMin * 60_000 && !inicios.includes(perto);
        const nota = dentroDaAntecedencia
          ? `\nO horário pedido (${quandoFalado(perto, agora)}) está dentro da antecedência mínima e não pode ser marcado agora. A pessoa já pediu esse horário: segure agora com chamar_pessoa informando horario {"servico":"${s.nome}","inicio":"${new Date(perto).toISOString()}"}, sem perguntar se ela quer e sem oferecer outros horários.`
          : "";
        return lido(`Horários livres de ${s.nome}:\n${linhas.join("\n")}\nOfereça esses horários com dia e hora, sem o número da opção (ele é só para a ferramenta), e espere a pessoa escolher.${nota}`);
      }
    }
  }

  /** Her own slot is taken by herself: "ocupado" would tell her the booking she has did not work (2026-12-23). */
  const jaEDela = (inicio: number) => {
    const g = agenda?.daPessoa.find((x) => x.inicio === inicio);
    return g ? recusada(`Nada a mudar: a pessoa JÁ está marcada nesse horário (${dito(g)}) e ele continua valendo. Diga que está marcado, com o dia e a hora, e não ofereça outro horário.`) : null;
  };

  async function marcar(args: { opcao: number | null; servico: string | null; inicio: string | null }) {
    if (!agenda) return semAgenda();
    let escolha: { servico: ServicoDaAgenda; inicio: number; propostaId: number | null };
    if (args.opcao !== null) {
      const c = await escolher(args.opcao);
      if (!c.ok) return recusada(c.texto);
      escolha = c;
    } else {
      const s = servico(args.servico ?? "");
      const inicio = Date.parse(args.inicio ?? "");
      if (!s || Number.isNaN(inicio)) return recusada("Informe a opção escolhida, ou o serviço e o início exato.");
      const direto = confirmaDireto({ temMensagemDoCliente: a.temMensagem || !!a.ordem, validacao: "ok" });
      if (!direto.ok) return recusada(RECUSA_DO_HORARIO[direto.motivo]);
      // C17: the team said yes to the held slot; booking it is confirming that same row.
      if (a.ordem?.segurado != null && a.ordem.segurado === inicio) {
        const r = await responderSegurado({ decisao: "pode" });
        return r.estado === "feita" || r.estado === "faria" ? { ...r, saida: marcado(s, inicio), resposta: textoDoHorarioAgendado(inicio) } : r;
      }
      if (ninguemDisse(inicio)) return recusada("A pessoa não disse esse horário. Ofereça os horários livres e espere ela escolher.");
      escolha = { servico: s, inicio, propostaId: null };
    }
    const { servico: s, inicio, propostaId } = escolha;
    const dela = jaEDela(inicio);
    if (dela) return dela;
    const problema = await problemaDoHorario(inicio, s);
    if (problema) return recusada(RECUSA_DO_HORARIO[problema]);
    const texto = `Horário marcado: ${s.nome}, ${quandoFalado(inicio, agora)}.`;
    // D19: an exact request booked at once gets the fixed sentence.
    const extra = { saida: marcado(s, inicio), ...(args.opcao === null ? { resposta: textoDoHorarioAgendado(inicio) } : {}) };
    if (a.modo === "observa") return simulada(texto, extra);
    const iso = new Date(inicio).toISOString();
    return feita(await d.marcar(e, a.rodadaId, chave("marcar", s.id, iso), { servicoId: s.id, inicio: iso, resumo: extra.saida.summary, propostaId }), texto, extra);
  }

  /** The new time the person said, for an appointment that exists: moved only after they confirmed the move. */
  async function trocaDireta(g: AgendamentoDaPessoa, cru: string) {
    const inicio = Date.parse(cru);
    const s = agenda!.servicos.find((x) => x.id === g.servicoId) ?? servico(g.servicoNome);
    if (!s || Number.isNaN(inicio)) return { ok: false as const, texto: "Informe a opção escolhida, ou o início exato." };
    if (!a.temMensagem && !a.ordem) return { ok: false as const, texto: RECUSA_DO_HORARIO.sem_mensagem_do_cliente };
    // Another day at the hour she already has ("no mesmo horário") needs nobody to write the hour.
    if (horaDoRelogio(inicio) !== horaDoRelogio(g.inicio) && ninguemDisse(inicio)) return { ok: false as const, texto: "A pessoa não disse esse horário. Ofereça os horários livres e espere ela escolher." };
    const problema = await problemaDoHorario(inicio, s);
    if (problema) return { ok: false as const, texto: RECUSA_DO_HORARIO[problema] };
    const marca = `remarcar:${g.id}`;
    if (!a.ordem && a.confirmado?.trocar !== g.id) {
      const pedida = marcaAntiga(await d.lerProposta(e), marca, inicio);
      if (!respondida(pedida) && !(a.temMensagem && jaPerguntouSeTroca(a.ultimaFala ?? "", g.inicio, inicio, a.falas ?? []))) {
        if (a.modo === "real" && !pedida) await marcar24h(marca, inicio);
        return { ok: false as const, esperaSim: true, texto: `Nada foi trocado ainda. Pergunte se pode trocar: ${dito(g)} passa para ${quandoFalado(inicio, agora)}. Troque só depois do sim dela.` };
      }
    }
    return { ok: true as const, servico: s, inicio, propostaId: null };
  }

  async function remarcar(args: { agendamento: string; opcao: number | null; inicio?: string | null }) {
    if (!agenda) return semAgenda();
    const g = agendamento(args.agendamento);
    if (!g) return recusada(RECUSA_DO_HORARIO.alvo);
    const dela = args.opcao === null ? jaEDela(Date.parse(args.inicio ?? "")) : null;
    if (dela) return dela;
    // Never fall back to another service: same answer the database gives for an inactive one.
    if (servicoSaiuDaAgenda(g, agenda.servicos)) return recusada(RECUSA_DO_HORARIO.servico);
    const c = args.opcao !== null ? await escolher(args.opcao) : await trocaDireta(g, args.inicio ?? "");
    if (!c.ok) return "esperaSim" in c && c.esperaSim ? espera(c.texto) : recusada(c.texto);
    const problema = await problemaDoHorario(c.inicio, c.servico);
    if (problema) return recusada(RECUSA_DO_HORARIO[problema]);
    const texto = `Remarcado: ${dito(g)} passou para ${quandoFalado(c.inicio, agora)}.`;
    // The team's notice says what moved, and when it was a late change (owner, 2026-12-22).
    const nota = emCimaDaHora(g.inicio, agora) ? ` ${NOTA_EM_CIMA_DA_HORA}` : "";
    const summary = `Remarcou ${g.servicoNome} de ${quandoFalado(g.inicio, agora)} para ${quandoFalado(c.inicio, agora)}.${nota}`;
    const extra = { saida: { ...marcado(c.servico, c.inicio), summary } };
    if (a.modo === "observa") return simulada(texto, extra);
    const iso = new Date(c.inicio).toISOString();
    return feita(await d.remarcar(e, a.rodadaId, chave("remarcar", g.id, iso), { agendamentoId: g.id, inicio: iso, propostaId: c.propostaId }), texto, extra);
  }

  async function cancelar(args: { agendamento: string }) {
    const g = agendamento(args.agendamento);
    if (!g) return recusada(RECUSA_DO_HORARIO.alvo);
    // D35: the first ask only names the appointment; the customer's next message confirms it.
    const marca = `cancelar:${g.id}`;
    const pedida = marcaAntiga(await d.lerProposta(e), marca);
    if (a.confirmado?.cancelar !== g.id && !respondida(pedida) && !(a.temMensagem && jaPerguntouSeCancela(a.ultimaFala ?? "", g.inicio, a.falas ?? []))) {
      if (a.modo === "real" && !pedida) await marcar24h(marca, g.inicio);
      return espera(`Antes de cancelar, confirme com a pessoa qual é: ${dito(g)}. Cancele só depois do sim dela.`);
    }
    // T2-26: after a cancel the next step is asking for the new day.
    const texto = `Cancelado: ${dito(g)}. Diga que cancelou e pergunte para que dia a pessoa quer remarcar.`;
    if (a.modo === "observa") return simulada(texto);
    return feita(await d.cancelar(e, a.rodadaId, chave("cancelar", g.id), g.id), texto);
  }

  async function confirmarPresenca(args: { agendamento: string }) {
    const g = agendamento(args.agendamento);
    if (!g) return recusada(RECUSA_DO_HORARIO.alvo);
    if (!a.temMensagem || !g.lembreteEnviadoEm) return recusada(RECUSA_DO_HORARIO.sem_lembrete);
    const texto = `Presença confirmada: ${dito(g)}.`;
    if (a.modo === "observa") return simulada(texto);
    return feita(await d.confirmarPresenca(e, a.rodadaId, chave("confirmar", g.id), g.id), texto);
  }

  async function chamarPessoa(
    args: { resumo: string; cliente_pediu: boolean; horario: { servico: string; inicio: string } | null },
    porFalha: boolean
  ) {
    if (a.semPedido && !porFalha) return recusada(a.semPedido);
    // C17: the order is the team's answer about this very slot; asking them again leaves it held and unanswered.
    if (!porFalha && args.horario && a.ordem?.segurado != null && Date.parse(args.horario.inicio) === a.ordem.segurado) {
      return recusada(
        "Esse horário já está segurado e a orientação de agora é a resposta do time: não chame o time de novo. Se ela aceita o horário, chame responder_horario_segurado com decisao pode; se recusa, com nao_pode. Se ela não fala do horário, só siga a orientação.",
      );
    }
    // One request per subject: the same subject updates the open one (12.2).
    const mesmo = contexto.pedidos.find((p) => mesmoAssunto(args.resumo, p.summary ?? ""));
    const s = args.horario ? servico(args.horario.servico) : null;
    const inicio = args.horario ? Date.parse(args.horario.inicio) : NaN;
    // D11: only a slot that is really free is held, and only one that somebody named.
    const segurar = !!s && !Number.isNaN(inicio) && inicio > agora && !ninguemDisse(inicio);
    const saida = { action: "pausar" as const, summary: args.resumo };
    const texto = `Pedido de ajuda aberto para o time: ${args.resumo}.${segurar ? " O horário pedido fica reservado até a resposta." : ""} Diga à pessoa que vai verificar, sem prometer resultado.${segurar || args.cliente_pediu ? "" : " Se as informações da empresa respondem uma parte da pergunta dela, diga só essa parte antes, sem acrescentar o que ela não perguntou."}${mesmo ? " Esse assunto já estava com o time e o pedido foi atualizado. Não repita que vai verificar; responda só ao que a pessoa trouxe de novo." : a.voltaDoTime ? " A frase de quando a equipe volta já vai junto da sua resposta: não escreva o dia nem a hora da volta." : ""}`;
    // The summary is the model's own text, often with a price only the customer named: never a source of the reply (C03).
    const extra = { saida, fontes: [], ...(mesmo ? {} : { avisaVolta: true }) };
    if (a.modo === "observa") return simulada(texto, extra);
    const w = await d.chamarPessoa(e, a.rodadaId, chave("pessoa", mesmo?.id ?? args.resumo), {
      resumo: args.resumo,
      origem: porFalha ? "falha" : args.cliente_pediu ? "cliente" : "ia",
      atualizarId: mesmo?.id ?? null,
      servicoId: segurar ? s.id : null,
      inicio: segurar ? new Date(inicio).toISOString() : null,
      agenteId: contexto.agenteId,
      aviso: mesmo ? null : a.aviso(args.resumo, false),
    });
    const semReserva = segurar && !w.resultado?.segurado;
    return feita(w, semReserva ? `${texto} O horário pedido NÃO ficou reservado.` : texto, extra);
  }

  async function responderSegurado(args: { decisao: "pode" | "nao_pode" }): Promise<ResultadoDaFerramenta> {
    if (!a.ordem) return recusada("Não há horário reservado aguardando resposta.");
    if (args.decisao === "nao_pode") {
      if (a.modo === "real") await d.liberarSegurado(e, a.ordem.handoffId);
      return { estado: a.modo === "real" ? "feita" : "faria", texto: "Reserva liberada. Avise a pessoa e ofereça outro horário." } as const;
    }
    const texto = "Horário reservado confirmado. Avise a pessoa com o dia e a hora.";
    if (a.modo === "observa") return simulada(texto);
    return feita(await d.confirmarSegurado(e, a.ordem.handoffId, a.rodadaId, chave("segurado", a.ordem.handoffId)), texto, {
      saida: { action: "agendar" },
    });
  }

  async function enviarMidia(args: { chave: string }): Promise<ResultadoDaFerramenta> {
    if (!contexto.midias.some((m) => m.chave === args.chave)) return recusada("Essa mídia não está disponível.");
    return { estado: "lido", texto: "A mídia vai junto da sua resposta.", saida: { midia: args.chave } };
  }

  return async (nome: NomeDaFerramenta, args: Argumentos, porFalha = false) => {
    // The arguments were checked against the registry schema (`lerArgumentos`).
    const x = args as never;
    switch (nome) {
      case "buscar_conversa_antiga": {
        // T3-14 (TD11, TD12, TD14): injected scope only; the result is never a
        // guardrail source (fontes empty).
        const consulta = limparConsulta((args as { texto: string }).texto);
        if (!consulta) return recusada("A busca precisa de pelo menos 3 caracteres.");
        if (!a.buscaAntiga) return recusada("Não há conversa antiga para buscar neste contato.");
        const linhas = await d.buscarConversaAntiga(e, consulta, a.buscaAntiga.antesDe ?? null);
        const trechos = montarTrechos(linhas, a.buscaAntiga.numeroDeAvisos);
        return { estado: "lido", texto: textoDoResultadoDaBusca(trechos), fontes: [] } as ResultadoDaFerramenta;
      }
      case "buscar_conhecimento": {
        const trechos = await a.buscar((args as { pergunta: string }).pergunta, contexto.agenteId, !!contexto.conhecimento);
        return trechos.length ? lido(trechos.join("\n---\n"), trechos) : lido("Nada na base de conhecimento sobre isso.", []);
      }
      case "ver_horarios":
        return verHorarios(x);
      case "marcar":
        return marcar(x);
      case "remarcar":
        return remarcar(x);
      case "cancelar":
        return cancelar(x);
      case "confirmar_presenca":
        return confirmarPresenca(x);
      case "chamar_pessoa":
        return chamarPessoa(x, porFalha);
      case "responder_horario_segurado":
        return responderSegurado(x);
      case "enviar_midia":
        return enviarMidia(x);
    }
  };
}

