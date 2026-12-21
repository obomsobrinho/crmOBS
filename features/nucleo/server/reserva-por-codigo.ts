// C06 (owner decision of 2026-12-16): a day AND a time named by the customer is booked by code, never offered
// back as neighbours; a day alone gets only the periods that have free slots. The reading of the words is
// `../regras/horario-pedido.ts`; the checks here are the same ones `marcar` makes (`validarHorario`), so a
// slot the tool would refuse is never booked by code. Any doubt returns null and the model's own flow runs
// exactly as before. In `observa` the booking goes through the same tool, which only simulates.
import {
  consultarPeriodo,
  diaFalado,
  PERIODOS_DA_AGENDA,
  periodosDoDia,
  validarHorario,
  type Intervalo,
  type ServicoDaAgenda,
} from "@/lib/agenda";
import { diaIsoSP, inicioDoDiaSP, somarDias } from "@/lib/fuso";
import type { ContextoDoModelo } from "@/lib/turno-do-nucleo";
import { horarioPedido, horaSozinha, type MensagemEscrita } from "../regras/horario-pedido";
import { horasCitadas, opcoesNaFala, soAceitou } from "../regras/travas";
import type { Argumentos, NomeDaFerramenta } from "../regras/ferramentas";

export type Preparo = { sistema: string; chamada?: { nome: NomeDaFerramenta; args: Argumentos } };

/** How far ahead the next free day is looked for when the asked day has no free slot. */
const DIAS_DE_BUSCA = 14;
const MEIO_DIA_MS = 12 * 60 * 60_000;

const SOBRE_AGENDAMENTO_EXISTENTE = /cancel|desmarc|remarc|reagend|trocar|mudar o horario|adiar|antecipar/;

const limpo = (t: string) =>
  t
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");

export async function prepararReserva(a: {
  mensagens: MensagemEscrita[] | undefined;
  agora: number;
  contexto: ContextoDoModelo;
  /** The round carries a message of the customer; a team order or a timer never books by code. */
  temMensagem: boolean;
  ordem: unknown;
  ocupados: (dia: string) => Promise<Intervalo[] | null>;
  /** The options still choosable, offered in earlier rounds (C07, C10); absent = none. */
  oferta?: () => Promise<{ servico: string; inicio: string }[]>;
  /** Our last line, which an acceptance ("pode") answers. */
  ultimaFala?: string | null;
}): Promise<Preparo | null> {
  const agenda = a.contexto.agenda;
  if (!agenda || !a.temMensagem || a.ordem || !a.mensagens?.length) return null;
  // One booking per person: with a future booking the batch may be about it (cancel, move), never a new one
  // by code (C09, C10). Words about an existing booking also keep the model's flow.
  if (agenda.daPessoa.length > 0 || SOBRE_AGENDAMENTO_EXISTENTE.test(limpo(a.mensagens.map((m) => m.texto).join(" ")))) return null;
  try {
    let pedido = horarioPedido(a.mensagens, a.agora);
    let s = servicoDoPedido(agenda.servicos, a.mensagens);
    if (pedido.tipo === "nenhum") {
      const daOferta = await daUltimaOferta({ ...a, mensagens: a.mensagens });
      if (!daOferta) return null;
      pedido = { tipo: "dia_e_hora", dia: diaIsoSP(daOferta.inicio), inicio: daOferta.inicio };
      s = agenda.servicos.find((x) => x.nome === daOferta.servico) ?? null;
    }
    if (!s) return null;
    const duracaoMin = s.duracaoMin;
    const falado = (dia: string) => diaFalado(inicioDoDiaSP(dia) + MEIO_DIA_MS, a.agora);

    if (pedido.tipo === "dia_e_hora") {
      const ocupados = await a.ocupados(pedido.dia);
      if (!ocupados) return null;
      const v = validarHorario({ agora: a.agora, inicio: pedido.inicio, hours: agenda.hours, ocupados, config: agenda.config, duracaoMin: s.duracaoMin });
      if (v !== "ok") return null;
      return {
        chamada: { nome: "marcar", args: { opcao: null, servico: s.nome, inicio: new Date(pedido.inicio).toISOString() } },
        sistema:
          "O horário que a pessoa pediu já foi marcado pelo sistema (veja o resultado de marcar acima). A frase \"Horário agendado: ...\" vai junto da sua resposta por código: não a escreva e não repita o dia e a hora. Não ofereça outros horários. Responda só ao que a pessoa trouxe além do horário; se não houver mais nada, uma frase curta e cordial.",
      };
    }

    // Day only: the periods that have free slots that day, or the next day that has some.
    const livres = async (dia: string) => {
      const ocupados = await a.ocupados(dia);
      if (!ocupados) throw new Error("horários ocupados não lidos");
      return periodosDoDia(dia, agenda.hours).filter(
        (periodo) =>
          consultarPeriodo({ agora: a.agora, dia, periodo, hours: agenda.hours, ocupados, config: agenda.config, duracaoMin }).tipo === "ofertas",
      );
    };
    const nomes = (ps: string[]) => ps.map((p) => PERIODOS_DA_AGENDA.find((x) => x.chave === p)!.nome).join(" ou ");
    const doDia = await livres(pedido.dia);
    if (doDia.length > 0) {
      return {
        sistema: `A pessoa pediu só o dia (${falado(pedido.dia)}), sem hora. Segundo a agenda, esse dia tem horário livre ${nomes(doDia)}. Ofereça só ${doDia.length > 1 ? "esses períodos" : "esse período"} e deixe a pessoa escolher; não diga horários específicos nem ofereça outro período. Se ela já escolheu um desses períodos, consulte ver_horarios para ele.`,
      };
    }
    for (let i = 1; i <= DIAS_DE_BUSCA; i++) {
      const dia = somarDias(pedido.dia, i);
      const ps = await livres(dia);
      if (ps.length > 0) {
        return {
          sistema: `A pessoa pediu só o dia (${falado(pedido.dia)}), mas a agenda não tem horário livre nele. O próximo dia com horário livre é ${falado(dia)}, ${nomes(ps)}. Diga que esse dia não tem horário e ofereça esse próximo dia com ${ps.length > 1 ? "esses períodos" : "esse período"}, sem horários específicos.`,
        };
      }
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * What an answer to our last offer picks: "pode" when that line has ONE choosable time (C10), or an hour alone
 * when every choosable option is on the same day (C07). Anything else is null.
 */
async function daUltimaOferta(a: {
  mensagens: MensagemEscrita[];
  oferta?: () => Promise<{ servico: string; inicio: string }[]>;
  ultimaFala?: string | null;
}): Promise<{ servico: string; inicio: number } | null> {
  if (!a.oferta || !a.ultimaFala) return null;
  const textos = a.mensagens.map((m) => m.texto);
  const aceitou = soAceitou(textos);
  const minutos = aceitou ? null : horaSozinha(a.mensagens);
  if (!aceitou && minutos === null) return null;
  const opcoes = await a.oferta();
  // An offer of ours the person did not just read does not count.
  const lidas = opcoesNaFala(a.ultimaFala, opcoes);
  if (aceitou) {
    const unicas = new Map(lidas.map((o) => [`${o.servico} ${Date.parse(o.inicio)}`, o]));
    const [o] = unicas.values();
    return unicas.size === 1 && horasCitadas([a.ultimaFala]).length === 1 ? { servico: o.servico, inicio: Date.parse(o.inicio) } : null;
  }
  const dias = new Set(lidas.map((o) => `${o.servico} ${diaIsoSP(Date.parse(o.inicio))}`));
  if (dias.size !== 1) return null;
  return { servico: lidas[0].servico, inicio: inicioDoDiaSP(diaIsoSP(Date.parse(lidas[0].inicio))) + minutos! * 60_000 };
}

/** The service of the request: the only one, or the one whose name the customer wrote. */
function servicoDoPedido(servicos: ServicoDaAgenda[], mensagens: MensagemEscrita[]): ServicoDaAgenda | null {
  if (servicos.length === 1) return servicos[0];
  const texto = limpo(mensagens.map((m) => m.texto).join(" "));
  const citados = servicos.filter((s) => texto.includes(limpo(s.nome)));
  return citados.length === 1 ? citados[0] : null;
}
