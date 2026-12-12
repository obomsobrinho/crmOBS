// Relative dates count from the time of the contact's message, never from the clock of the run (spec 8.1;
// plan T2-24). The reading of the words is the agenda's (`pedidoDeHorario`); this adds the "ask" cases.
import { pedidoDeHorario, type PeriodoDaAgenda } from "../../../lib/agenda";
import { diaIsoSP, somarDias } from "../../../lib/fuso";

export type DataDaMensagem =
  | { tipo: "dia"; dia: string; periodo: PeriodoDaAgenda | "" }
  | { tipo: "semana"; de: string; ate: string }
  | { tipo: "pergunte" }
  | { tipo: "nada" };

const CITA_DIA = /(?<!\p{L})(hoje|amanh[ãa]|segunda|ter[çc]a|quarta|quinta|sexta|s[áa]bado|domingo)(?!\p{L})|\b\d{1,2}\/\d{1,2}\b|\bdia \d{1,2}\b/iu;

export function dataDaMensagem(texto: string, mensagemEm: number): DataDaMensagem {
  if (/semana que vem|pr[óo]xima semana/iu.test(texto)) {
    const hoje = diaIsoSP(mensagemEm);
    const diaDaSemana = new Date(`${hoje}T12:00:00Z`).getUTCDay();
    const segunda = somarDias(hoje, ((8 - diaDaSemana) % 7) || 7);
    const pedido = pedidoDeHorario(texto, mensagemEm);
    // "sexta da semana que vem" names a day: that weekday inside next week.
    if (pedido) {
      const alvo = new Date(`${pedido.dia}T12:00:00Z`).getUTCDay();
      return { tipo: "dia", dia: somarDias(segunda, (alvo + 6) % 7), periodo: pedido.periodo };
    }
    return { tipo: "semana", de: segunda, ate: somarDias(segunda, 6) };
  }
  const pedido = pedidoDeHorario(texto, mensagemEm);
  if (pedido) return { tipo: "dia", ...pedido };
  return CITA_DIA.test(texto) ? { tipo: "pergunte" } : { tipo: "nada" };
}
