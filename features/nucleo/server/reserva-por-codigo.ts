// C06 (owner decision of 2026-12-16): a day AND a time named by the customer is booked by code, never offered
// back as neighbours; a day alone gets only the periods that have free slots. Since the attendance test of
// 2026-12-22 the code also decides what follows from the same reading: the period already named is read in the
// agenda, a taken or impossible time is said as such, "qualquer dia" gets times instead of the question again,
// and an appointment that exists is cancelled or moved after the person's yes (docs/adr/
// 2026-12-22-agenda-decided-by-code-after-the-attendance-test.md). The reading of the words is `../regras`; the
// checks here are the same ones the tools make (`validarHorario`), so a slot the tool would refuse is never
// booked by code. Any doubt returns null and the model's own flow runs exactly as before. In `observa` every
// write goes through the same tool, which only simulates.
import {
  consultarPeriodo,
  diaFalado,
  expedienteDoDia,
  PERIODOS_DA_AGENDA,
  periodoDe,
  periodosDoDia,
  quandoFalado,
  resumoDosPeriodos,
  validarHorario,
  type AgendamentoDaPessoa,
  type Intervalo,
  type PeriodoDaAgenda,
  servicoSaiuDaAgenda,
  type ServicoDaAgenda,
} from "@/lib/agenda";
import { diaIsoSP, inicioDoDiaSP, somarDias } from "@/lib/fuso";
import { horaTexto } from "@/lib/horarios";
import type { ContextoDoModelo } from "@/lib/turno-do-nucleo";
import { falado, limpo } from "../regras/falado";
import {
  horarioPedido,
  horasDoTexto,
  horaSozinha,
  pediuUrgencia,
  pedidoAberto,
  pediuMesmaHora,
  type HorarioPedido,
  type MensagemEscrita,
  type PedidoAberto,
} from "../regras/horario-pedido";
import { ACAO_DE_TROCA, diaDaNossaFala, disseQueMudou, disseQueNaoVem, mudancaEmAberto, pediuMaisUma, querMaisUma, semOQueJaTem, TROCAR, trocaPedida } from "../regras/mudar-agendamento";
import {
  confirmouPresenca,
  foraDoExpediente,
  jaPassou,
  perguntouDaPropriaConsulta,
  perguntouQuandoFicou,
  soQuerMarcar,
} from "../regras/leitura-da-agenda";
import {
  aceitouEste,
  alvoDoCancelamento,
  cancelamentoConfirmado,
  escolhaSemDizerQual,
  horasCitadas,
  opcaoCitada,
  opcaoPelaOrdem,
  opcoesNaFala,
  pediuCancelar,
  perguntouComoCancelar,
  soAceitou,
} from "../regras/travas";
import type { Argumentos, NomeDaFerramenta } from "../regras/ferramentas";
import { dataDaMensagem } from "../regras/datas-relativas";

export type Preparo = {
  sistema: string;
  chamada?: { nome: NomeDaFerramenta; args: Argumentos };
  sempre?: boolean;
  /** Why nothing is booked or moved in this round, whatever the model asks for. */
  naoMarcar?: string;
  /** Appointment the person already confirmed, read from the conversation. */
  confirmado?: { cancelar?: number; trocar?: number };
};

type Opcao = { id?: number; servico: string; inicio: string; expiraEm?: string };
type Entrada = {
  mensagens: MensagemEscrita[] | undefined;
  agora: number;
  contexto: ContextoDoModelo;
  /** The round carries a message of the customer; a team order or a timer never books by code. */
  temMensagem: boolean;
  ordem: unknown;
  ocupados: (dia: string) => Promise<Intervalo[] | null>;
  /** The options still choosable, offered in earlier rounds (C07, C10); absent = none. */
  oferta?: () => Promise<Opcao[]>;
  /** Every option of the open proposal, expired and cancel marks included (C09, C10); absent = none. */
  todas?: () => Promise<Opcao[]>;
  /** The conversation before this round, for the yes to a cancel question (C09); absent = none. */
  historia?: { role: string; content: string }[];
  /** Our last line, which an acceptance ("pode") answers. */
  ultimaFala?: string | null;
};

/** How far ahead the next free day is looked for when the asked day has no free slot. */
const DIAS_DE_BUSCA = 14;
/** Other days named next to the offered one when any day suits. */
const OUTROS_DIAS = 3;
const MEIO_DIA_MS = 12 * 60 * 60_000;
const MIN = 60_000;

const MARCA = /^(?:cancelar|remarcar):\d+$/;
const SOBRE_AGENDAMENTO_EXISTENTE = /cancel|desmarc|remarc|reagend|trocar|mudar o horario|adiar|antecipar/;

const nomes = (ps: string[]) => ps.map((p) => PERIODOS_DA_AGENDA.find((x) => x.chave === p)!.nome).join(" ou ");
const noDia = (dia: string, minutos: number) => inicioDoDiaSP(dia) + minutos * MIN;
const minutosDe = (ms: number) => Math.round((ms - inicioDoDiaSP(diaIsoSP(ms))) / MIN);
const relogio = (minutos: number) => `${String(Math.floor(minutos / 60)).padStart(2, "0")}:${String(minutos % 60).padStart(2, "0")}`;
const RESPONDA_TUDO = "Se a mensagem trouxe outra pergunta (preço, endereço), responda também, na mesma resposta.";

export async function prepararReserva(a: Entrada): Promise<Preparo | null> {
  const agenda = a.contexto.agenda;
  if (!agenda || !a.temMensagem || a.ordem || !a.mensagens?.length) return null;
  const e = { ...a, mensagens: a.mensagens, agenda, leitor: leitorDaAgenda(a, agenda) };
  try {
    const textos = a.mensagens.map((m) => m.texto);
    if (agenda.daPessoa.length > 0) {
      const existente = await sobreOAgendamento(e, textos);
      if (existente !== undefined) return existente;
    } else if (!disseQueMudou((a.historia ?? []).filter((t) => t.role === "assistant").map((t) => t.content).join("\n"))) {
      const semNenhum = semAgendamento(textos, a.mensagens, a.agora);
      if (semNenhum) return semNenhum;
      if (SOBRE_AGENDAMENTO_EXISTENTE.test(limpo(textos.join(" ")))) return null;
    }
    return await novaReserva(e, textos);
  } catch {
    return null;
  }
}

type Ambiente = Omit<Entrada, "mensagens"> & {
  mensagens: MensagemEscrita[];
  agenda: NonNullable<ContextoDoModelo["agenda"]>;
  leitor: ReturnType<typeof leitorDaAgenda>;
};

/** What is free, read once per day. */
function leitorDaAgenda(a: Pick<Entrada, "ocupados" | "agora">, agenda: NonNullable<ContextoDoModelo["agenda"]>) {
  const dias = new Map<string, Promise<Intervalo[] | null>>();
  const ocupados = async (dia: string) => {
    if (!dias.has(dia)) dias.set(dia, a.ocupados(dia));
    const r = await dias.get(dia)!;
    if (!r) throw new Error("horários ocupados não lidos");
    return r;
  };
  return {
    async validar(inicio: number, s: ServicoDaAgenda) {
      return validarHorario({ agora: a.agora, inicio, hours: agenda.hours, ocupados: await ocupados(diaIsoSP(inicio)), config: agenda.config, duracaoMin: s.duracaoMin });
    },
    /** The periods of the day that have a slot the AI may book. */
    async livres(dia: string, s: ServicoDaAgenda) {
      const lista = await ocupados(dia);
      return periodosDoDia(dia, agenda.hours).filter(
        (periodo) => consultarPeriodo({ agora: a.agora, dia, periodo, hours: agenda.hours, ocupados: lista, config: agenda.config, duracaoMin: s.duracaoMin }).tipo === "ofertas",
      );
    },
  };
}

const falarDoDia = (dia: string, agora: number) => diaFalado(inicioDoDiaSP(dia) + MEIO_DIA_MS, agora);

// ---- The person already has an appointment -------------------------------------------------------------------

/** undefined = the message is not about the appointment and a new booking may be read. */
async function sobreOAgendamento(a: Ambiente, textos: string[]): Promise<Preparo | null | undefined> {
  const { agenda, agora, mensagens } = a;
  const historia = a.historia ?? [];
  const marcas = a.todas ? await a.todas().catch(() => null) : [];
  if (marcas === null) return null;
  const viva = (o: Opcao) => !!o.expiraEm && Date.parse(o.expiraEm) > agora;

  // C11 of the test: the yes to our reminder.
  const lembrado = agenda.daPessoa.filter((g) => g.lembreteEnviadoEm && !g.confirmadoEm);
  if (lembrado.length === 1 && confirmouPresenca(textos, a.ultimaFala ?? "", lembrado[0].inicio)) {
    return {
      chamada: { nome: "confirmar_presenca", args: { agendamento: lembrado[0].codigo } },
      sempre: true,
      sistema: "A pessoa respondeu ao lembrete confirmando a presença e o sistema já registrou (veja o resultado acima). Agradeça em uma ou duas frases curtas, sem oferecer outro horário nem outro assunto.",
    };
  }

  // C09: the yes to "é a de sexta, dia 26, às 14h?".
  const marcados = agenda.daPessoa.filter((g) => marcas.some((o) => o.servico === `cancelar:${g.id}` && viva(o)));
  const sim = cancelamentoConfirmado(textos, historia, marcados.length > 0 ? marcados : agenda.daPessoa, agora);
  if (sim) {
    return {
      chamada: { nome: "cancelar", args: { agendamento: sim.codigo } },
      sempre: true,
      confirmado: { cancelar: sim.id },
      sistema: "A pessoa confirmou o cancelamento e cancelar já foi chamado: siga o resultado acima, sem perguntar de novo qual é. Não fale em falta, multa nem cobrança.",
    };
  }

  const troca = await trocar(a, textos, historia, marcas.filter(viva));
  if (troca !== undefined) return troca;

  // C09: the first `cancelar` only marks which one it is and asks, so it runs by code; with a mark already there
  // the next one would really cancel, and that stays with the model.
  const diasLidos = mensagens.flatMap((m) => {
    const d = dataDaMensagem(falado(m.texto), m.em ?? agora);
    return d.tipo === "dia" ? [d.dia] : [];
  });
  const alvo = a.todas ? alvoDoCancelamento(textos, agenda.daPessoa, diasLidos) : null;
  if (alvo) {
    if (marcas.some((o) => o.servico === `cancelar:${alvo.id}`)) return null;
    return {
      chamada: { nome: "cancelar", args: { agendamento: alvo.codigo } },
      sempre: true,
      sistema: "A pessoa já disse qual agendamento quer cancelar (veja o resultado de cancelar acima). Pergunte só se é esse mesmo, com o dia da semana, a data e a hora, e não cite outro agendamento.",
    };
  }
  if (perguntouComoCancelar(textos)) {
    return {
      sistema:
        "A pessoa só quer saber como faz para cancelar ou trocar: não cancele nada nem pergunte qual é. Diga que é por aqui mesmo, na conversa, e com quanto tempo de antecedência, se as informações da empresa dizem o prazo.",
    };
  }
  const faltosa = disseQueNaoVem(mensagens, agenda.daPessoa, agora);
  if (faltosa) {
    // Our question names the appointment, so the first `cancelar` (which only marks it as asked) runs by code: the
    // answer to it is then enough, in whatever words. With a mark already there it would really cancel.
    const marcar = !!a.todas && !marcas.some((o) => o.servico === `cancelar:${faltosa.id}`);
    return {
      ...(marcar ? { chamada: { nome: "cancelar" as const, args: { agendamento: faltosa.codigo } }, sempre: true } : {}),
      naoMarcar: "A pessoa ainda não disse se quer cancelar ou trocar. Pergunte antes.",
      sistema: `A pessoa disse que não vai conseguir ir ao horário que tem (${faltosa.servicoNome}, ${quandoFalado(faltosa.inicio, agora)}) e não disse o que quer fazer. Acolha em poucas palavras e pergunte só se ela prefere cancelar ou passar para outro dia, dizendo na pergunta o dia da semana, a data e a hora desse horário. Nada foi cancelado ainda: não diga que cancelou, não ofereça horário agora e não fale em falta, multa nem cobrança. ${RESPONDA_TUDO}`,
    };
  }
  // C07: "amanhã vou aí 9:30" about the time she already has: the agenda shows it taken, by herself.
  const dito = horarioPedido(mensagens, agora);
  const ditoEm = dito.tipo === "dia_e_hora" ? noDia(dito.dia, daTarde(a, dito.dia, minutosDe(dito.inicio))) : null;
  const jaTem = ditoEm === null || querMaisUma(textos) ? null : agenda.daPessoa.find((g) => g.inicio === ditoEm);
  if (jaTem) {
    return {
      naoMarcar: "Esse horário já é dela e continua marcado. Não marque nem troque: diga que está confirmado.",
      sistema: `A pessoa está falando do horário que ela JÁ TEM marcado (${jaTem.servicoNome}, ${quandoFalado(jaTem.inicio, agora)}), e ele continua valendo. Diga em uma frase curta que está confirmado, com o dia e a hora. Não diga que está ocupado, não consulte a agenda, não marque de novo e não ofereça outro horário. ${RESPONDA_TUDO}`,
    };
  }
  if (perguntouDaPropriaConsulta(textos) || perguntouQuandoFicou(textos)) {
    return {
      naoMarcar: "A pessoa só perguntou quando é. Não marque nem troque nada.",
      sistema: `Os agendamentos desta pessoa são: ${agenda.daPessoa.map((g) => `${g.servicoNome}, ${quandoFalado(g.inicio, agora)}`).join("; ")}. Diga agora o dia da semana, a data e a hora, sem perguntar qual é.`,
    };
  }
  // One more, with day and hour named: nothing to choose (attendance test, 78).
  if (pediuMaisUma(textos)) {
    if (horarioPedido(mensagens, agora, mesmaHoraDita(a)).tipo === "dia_e_hora") return undefined;
    // "sexta às 9h, mantendo a de quinta": the day of the one she keeps is not the day she asks.
    const soANova = semOQueJaTem(mensagens, agenda.daPessoa, agora);
    if (horarioPedido(soANova, agora).tipo === "dia_e_hora") {
      a.mensagens = soANova;
      return undefined;
    }
  }
  // C09: "pode ser dia 10 às 15h" right after we said it was cancelled and asked the new day is a new booking,
  // whatever other appointment is there. Otherwise a new one by code would duplicate (C09, C10).
  return disseQueMudou(a.ultimaFala ?? "") && /\?/.test(a.ultimaFala ?? "") && !SOBRE_AGENDAMENTO_EXISTENTE.test(limpo(textos.join(" "))) ? undefined : null;
}

/** The move of an appointment: asked now, or asked before and answered now. undefined = it is not about a move. */
async function trocar(a: Ambiente, textos: string[], historia: { role: string; content: string }[], vivas: Opcao[]): Promise<Preparo | null | undefined> {
  const { agenda, agora, mensagens } = a;
  const aberta = mudancaEmAberto(historia, agenda.daPessoa, agora);
  const pedida = trocaPedida(mensagens, agenda.daPessoa, agora);
  const alvo = pedida?.alvo ?? aberta?.alvo;
  if (!alvo) return undefined;
  const pedido = pedida?.pedido ?? (await respostaDaTroca(a, textos, alvo, aberta!.dia, vivas));
  if (!pedido || pedido.tipo === "nenhum") return pedida ? null : undefined;
  const s = agenda.servicos.find((x) => x.nome === alvo.servicoNome) ?? (agenda.servicos.length === 1 ? agenda.servicos[0] : null);
  // A service that left the agenda is not moved, and never becomes the one that remains.
  if (!s || servicoSaiuDaAgenda(alvo, agenda.servicos)) return null;
  const continua = `O agendamento de hoje dela (${quandoFalado(alvo.inicio, agora)}) continua marcado até ela escolher: não cancele.`;
  if (pedido.tipo !== "dia_e_hora") return semHora(a, pedido, s, continua);

  const inicio = noDia(pedido.dia, daTarde(a, pedido.dia, minutosDe(pedido.inicio)));
  const v = await a.leitor.validar(inicio, s);
  if (v === "antecedencia" || v === "passou") return null;
  if (v !== "ok") return outroHorario(a, inicio, s, v, continua);
  // The move asked in an earlier message is confirmed by the time she names now; asked just now, she confirms first.
  const confirmada = !!aberta && aberta.alvo.id === alvo.id;
  return {
    chamada: { nome: "remarcar", args: { agendamento: alvo.codigo, opcao: null, inicio: new Date(inicio).toISOString() } },
    sempre: true,
    ...(confirmada ? { confirmado: { trocar: alvo.id } } : {}),
    sistema: confirmada
      ? "A troca já foi pedida ao sistema: siga o resultado acima. Se foi feita, diga em uma frase para quando ficou, com o dia da semana, a data e a hora, e não ofereça outro horário. Não fale em falta, multa nem cobrança."
      : "O horário novo está livre. Pergunte só se pode trocar, dizendo de quando para quando, com o dia da semana, a data e a hora dos dois, e espere o sim. Não fale em falta, multa nem cobrança.",
  };
}

/** What the answer to our line about the move picks; null = nothing readable. */
async function respostaDaTroca(a: Ambiente, textos: string[], alvo: AgendamentoDaPessoa, dia: string | null, vivas: Opcao[]): Promise<HorarioPedido | null> {
  // "pode ser sexta no mesmo horário": the hour she has today, unless another one was named since.
  const outraHora = horasCitadas([a.ultimaFala ?? ""]).some((h) => h !== relogio(minutosDe(alvo.inicio)));
  const direto = horarioPedido(a.mensagens, a.agora, outraHora ? null : minutosDe(alvo.inicio));
  if (direto.tipo !== "nenhum") return direto.tipo === "dia_e_hora" && direto.inicio === alvo.inicio ? null : direto;
  const exato = (inicio: number): HorarioPedido => ({ tipo: "dia_e_hora", dia: diaIsoSP(inicio), inicio });
  // "sim, pode trocar": the time we asked about.
  const perguntada = vivas.filter((o) => o.servico === `remarcar:${alvo.id}`).at(-1);
  if (perguntada && a.ultimaFala?.includes("?") && textos.every((t) => aceitouEste(t, Date.parse(perguntada.inicio), ACAO_DE_TROCA, a.agora))) {
    return exato(Date.parse(perguntada.inicio));
  }
  const daOferta = await daUltimaOferta(a, textos);
  if (daOferta) return exato(daOferta.inicio);
  // "às 10h tá ótimo" after "sexta tenho de manhã ou à tarde".
  const minutos = horaSozinha(a.mensagens);
  const outroDia = diaDaNossaFala(a.ultimaFala ?? "", diaIsoSP(alvo.inicio), a.agora) ?? dia;
  return minutos !== null && outroDia ? exato(noDia(outroDia, minutos)) : null;
}

/** She talks about an appointment and there is none ahead. */
function semAgendamento(textos: string[], mensagens: MensagemEscrita[], agora: number): Preparo | null {
  const t = falado(textos.join("\n"));
  if (jaPassou(mensagens, agora)) return null;
  if (!pediuCancelar(textos) && !TROCAR.test(t) && !perguntouDaPropriaConsulta(textos)) return null;
  // "remarcar" with the new time already named may be a booking: the model reads it.
  if (TROCAR.test(t) && horarioPedido(mensagens, agora).tipo !== "nenhum") return null;
  return {
    naoMarcar: "Não há horário marcado para esta pessoa. Diga que não encontrou nenhum e espere a resposta dela.",
    sistema:
      "Não existe nenhum horário marcado daqui para a frente para esta pessoa na agenda. Diga que não encontrou horário marcado para ela neste número e pergunte se quer marcar um. Não pergunte qual é o agendamento, não diga que cancelou e não invente dia nem hora. Se ela falar de um horário que já passou ou insistir que marcou, use chamar_pessoa.",
  };
}

// ---- A new booking ---------------------------------------------------------------------------------------------

async function novaReserva(a: Ambiente, textos: string[]): Promise<Preparo | null> {
  const { agenda, agora, mensagens } = a;
  // C10: the offer the person quoted expired; it is read again before it is offered.
  const citada = a.todas && textos.some((t) => t.includes("[citando:")) ? opcaoCitada(textos, await a.todas()) : null;
  if (citada?.expiraEm && Date.parse(citada.expiraEm) <= agora && Date.parse(citada.inicio) > agora) {
    const inicio = Date.parse(citada.inicio);
    return {
      sistema: `A pessoa escolheu ${quandoFalado(inicio, agora)}, de uma oferta que já venceu. Antes de responder, chame ver_horarios com o serviço "${citada.servico}", dia "${diaIsoSP(inicio)}" e hora "${relogio(minutosDe(inicio))}". Se estiver livre, pergunte se pode ser esse horário, com action none; se não, ofereça os que vierem.`,
    };
  }
  let pedido = horarioPedido(mensagens, agora, mesmaHoraDita(a));
  let s = servicoDoPedido(agenda.servicos, mensagens);
  if (pedido.tipo === "nao_bate") {
    return {
      naoMarcar: "O dia da semana e a data que a pessoa disse não são o mesmo dia. Pergunte qual dos dois é antes de marcar.",
      sistema: `O dia da semana e a data que a pessoa disse não batem. Não marque nada: pergunte se é ${falarDoDia(pedido.outro, agora)} ou ${falarDoDia(pedido.dia, agora)}.`,
    };
  }
  if (pedido.tipo === "nenhum") {
    const daOferta = await daUltimaOferta(a, textos);
    if (!daOferta) return semDia(a, textos, s);
    pedido = { tipo: "dia_e_hora", dia: diaIsoSP(daOferta.inicio), inicio: daOferta.inicio };
    s = agenda.servicos.find((x) => x.nome === daOferta.servico) ?? null;
  }
  if (!s) return null;
  if (pedido.tipo !== "dia_e_hora") return semHora(a, pedido, s);

  const inicio = noDia(pedido.dia, daTarde(a, pedido.dia, minutosDe(pedido.inicio)));
  const v = await a.leitor.validar(inicio, s);
  if (v === "ok") {
    return {
      chamada: { nome: "marcar", args: { opcao: null, servico: s.nome, inicio: new Date(inicio).toISOString() } },
      sistema:
        "O horário que a pessoa pediu já foi marcado pelo sistema (veja o resultado de marcar acima). A frase \"Horário agendado: ...\" vai junto da sua resposta por código: não a escreva e não repita o dia e a hora. Não ofereça outros horários. Responda só ao que a pessoa trouxe além do horário; se não houver mais nada, uma frase curta e cordial.",
    };
  }
  // With a request open the slot may be the one held for her while the team answers (C17).
  if (v === "passou" || a.contexto.pedidos.length > 0) return null;
  if (v === "antecedencia") {
    const quando = quandoFalado(inicio, agora);
    return {
      chamada: { nome: "chamar_pessoa", args: { resumo: `Quer ${s.nome} ${quando}, com menos tempo do que a agenda pede`, cliente_pediu: false, horario: { servico: s.nome, inicio: new Date(inicio).toISOString() } } },
      sempre: true,
      naoMarcar: "Esse horário depende do time, que já foi chamado. Não marque outro no lugar.",
      sistema: `O horário pedido (${quando}) está em cima da hora e só o time pode liberar; o time já foi chamado (veja o resultado acima). Diga que vai ver com o time se consegue esse horário, sem dizer que está marcado e sem prometer. Não ofereça outro horário no lugar. ${RESPONDA_TUDO}`,
    };
  }
  return outroHorario(a, inicio, s, v);
}

/**
 * The hour "no mesmo horário" points to when the message itself does not say: the last one she named, or the one of
 * our last line, or the one she has booked. Two different candidates, or none, is null: the model asks.
 */
function mesmaHoraDita(a: Ambiente): number | null {
  if (!a.mensagens.some((m) => pediuMesmaHora(m.texto))) return null;
  const dela = (a.historia ?? []).findLast((t) => t.role === "user" && horasCitadas([t.content]).length > 0)?.content ?? "";
  const horas = new Set([...horasCitadas([dela]), ...horasCitadas([a.ultimaFala ?? ""])]);
  if (horas.size === 0) for (const g of a.agenda.daPessoa) horas.add(relogio(minutosDe(g.inicio)));
  if (horas.size !== 1) return null;
  const [h, m] = [...horas][0].split(":").map(Number);
  return h * 60 + m;
}

/** "sexta às 3" where the agenda opens at 8h is three in the afternoon. */
function daTarde(a: Ambiente, dia: string, minutos: number): number {
  const exp = expedienteDoDia(dia, a.agenda.hours);
  const dentro = (m: number) => !!exp && noDia(dia, m) >= exp.inicio && noDia(dia, m) < exp.fim;
  return minutos >= 60 && minutos < 7 * 60 && !dentro(minutos) && dentro(minutos + 720) ? minutos + 720 : minutos;
}

/** The exact time cannot be booked: say so and offer the nearest ones of that day. */
async function outroHorario(a: Ambiente, inicio: number, s: ServicoDaAgenda, v: "ocupado" | "fora", mais = ""): Promise<Preparo | null> {
  const dia = diaIsoSP(inicio);
  const livres = await a.leitor.livres(dia, s);
  const exp = expedienteDoDia(dia, a.agenda.hours);
  const quando = quandoFalado(inicio, a.agora);
  if (livres.length === 0) return semHora(a, { tipo: "so_dia", dia }, s, mais);
  const dentro = !!exp && inicio >= exp.inicio && inicio + s.duracaoMin * MIN <= exp.fim;
  const porque =
    v === "ocupado"
      ? `O horário que a pessoa pediu (${quando}) não está livre.`
      : dentro
        ? `A agenda não tem início às ${horaTexto(minutosDe(inicio))}${a.agenda.config.inicio === "hora" ? ": os horários são de hora em hora" : ""}.`
        : `A agenda não atende às ${horaTexto(minutosDe(inicio))} nesse dia${exp ? ` (atende das ${horaTexto(minutosDe(exp.inicio))} às ${horaTexto(minutosDe(exp.fim))})` : ""}.`;
  const pedido = periodoDe(inicio);
  const periodo = livres.includes(pedido) ? pedido : pedido === "manha" ? livres[0] : livres.at(-1)!;
  return {
    chamada: { nome: "ver_horarios", args: { servico: s.nome, dia, periodo, hora: relogio(minutosDe(inicio)) } },
    sempre: true,
    naoMarcar: "O horário que a pessoa pediu não pode ser marcado. Ofereça os que estão livres e espere ela escolher.",
    sistema: `${porque} Comece dizendo isso à pessoa, com o motivo, e, na mesma resposta, ofereça os horários do resultado acima, para ela escolher. Não marque outro por conta própria. ${mais} ${RESPONDA_TUDO}`,
  };
}

/** A day with no time: the slots of the period named, the periods that have some, or the next day that has any. */
async function semHora(a: Ambiente, pedido: Exclude<HorarioPedido, { tipo: "dia_e_hora" }>, s: ServicoDaAgenda, mais = ""): Promise<Preparo | null> {
  if (pedido.tipo !== "so_dia") return null;
  const { agora } = a;
  const { dia, periodo } = pedido;
  // Nobody named an hour, not even our last line: whatever the model books now is its own pick.
  const ditas = [...(a.historia ?? []).filter((t) => t.role === "user").map((t) => t.content), ...a.mensagens.map((m) => m.texto), a.ultimaFala ?? ""];
  const semHoraDita = ditas.some((t) => horasDoTexto(t).tipo !== "nenhuma") ? {} : { naoMarcar: "A pessoa ainda não disse a hora. Ofereça os horários livres e espere ela escolher." };
  const doDia = await a.leitor.livres(dia, s);
  if (periodo && doDia.includes(periodo)) return ofertaDoPeriodo(s, dia, periodo, `A pessoa já disse o dia e o período (${falarDoDia(dia, agora)}, ${nomes([periodo])}).`, mais);
  if (doDia.length > 0) {
    const sem = periodo ? ` O período que ela pediu (${nomes([periodo])}) não tem horário livre nesse dia: diga isso.` : "";
    return {
      ...semHoraDita,
      sistema: `A pessoa pediu só o dia (${falarDoDia(dia, agora)}), sem hora.${sem} Segundo a agenda, esse dia tem horário livre ${nomes(doDia)}. Ofereça só ${doDia.length > 1 ? "esses períodos" : "esse período"} e deixe a pessoa escolher; não diga horários específicos nem ofereça outro período. Se ela já escolheu um desses períodos, consulte ver_horarios para ele.${mais ? ` ${mais}` : ""} ${RESPONDA_TUDO}`,
    };
  }
  if (dia === diaIsoSP(agora) && pediuUrgencia(a.mensagens) && a.contexto.pedidos.length === 0) {
    return {
      chamada: { nome: "chamar_pessoa", args: { resumo: "Pede para ser atendido hoje, com urgência, e a agenda não tem horário livre hoje", cliente_pediu: false, horario: null } },
      sempre: true,
      naoMarcar: "Hoje não tem horário que você possa marcar, e o time já foi chamado.",
      sistema:
        "A pessoa precisa de atendimento hoje e a agenda não tem horário livre hoje que você possa marcar. O time já foi chamado (veja o resultado acima). Acolha em uma frase e diga que vai ver com o time se há como atender hoje, sem prometer encaixe. Não ofereça outro dia agora.",
    };
  }
  for (let i = 1; i <= DIAS_DE_BUSCA; i++) {
    const outro = somarDias(dia, i);
    const ps = await a.leitor.livres(outro, s);
    if (ps.length > 0) {
      return {
        ...semHoraDita,
        sistema: `A pessoa pediu só o dia (${falarDoDia(dia, agora)}), mas a agenda não tem horário livre nele. O próximo dia com horário livre é ${falarDoDia(outro, agora)}, ${nomes(ps)}. Diga que esse dia não tem horário e ofereça esse próximo dia com ${ps.length > 1 ? "esses períodos" : "esse período"}, sem horários específicos.${mais ? ` ${mais}` : ""} ${foraDaAgenda(a)}`.trim(),
      };
    }
  }
  return null;
}

const ofertaDoPeriodo = (s: ServicoDaAgenda, dia: string, periodo: PeriodoDaAgenda, porque: string, mais = ""): Preparo => ({
  chamada: { nome: "ver_horarios", args: { servico: s.nome, dia, periodo, hora: null } },
  sempre: true,
  naoMarcar: "A pessoa ainda não escolheu a hora. Ofereça os horários livres e espere ela escolher.",
  sistema: `${porque} Os horários livres estão no resultado acima: ofereça esses, com a hora de cada um, sem perguntar o dia nem o período. ${mais} ${RESPONDA_TUDO}`,
});

/** The person asks for a time the company is never open at. Empty when there is none. */
function foraDaAgenda(a: Ambiente): string {
  const fora = foraDoExpediente(a.mensagens.map((m) => m.texto), a.agenda.hours);
  return fora.length > 0 ? `A empresa não atende ${fora.join(" nem ")}: a agenda atende ${resumoDosPeriodos(a.agenda.hours)}. Diga isso e ofereça só dentro desse horário; não diga que vai ver horário fora dele.` : "";
}

/** No day named: any day suits, the choice cannot be told, only the wish to book, or a time the company is closed at. */
async function semDia(a: Ambiente, textos: string[], s: ServicoDaAgenda | null): Promise<Preparo | null> {
  if (a.ultimaFala && a.oferta && escolhaSemDizerQual(textos, a.ultimaFala, (await a.oferta()).filter((o) => !MARCA.test(o.servico)), a.agora)) {
    return {
      naoMarcar: "A pessoa não disse qual dos horários oferecidos ela quer. Pergunte qual antes de marcar.",
      sistema: "A pessoa aceitou, mas você ofereceu mais de um horário e não dá para saber qual ela quer. Pergunte qual deles, repetindo os que você ofereceu. Não marque e não escolha por ela.",
    };
  }
  const aberto = pedidoAberto(a.mensagens, a.agora);
  if (aberto && s) return qualquerDia(a, aberto, s);
  const fora = foraDaAgenda(a);
  if (fora) return { sistema: `${fora} Pergunte qual dia fica melhor. ${RESPONDA_TUDO}` };
  if (soQuerMarcar(textos)) return { sistema: "A pessoa quer marcar e não disse o dia: pergunte só o dia. Não escolha o dia por ela, não repita preço e não chame o time." };
  return null;
}

/** "qualquer dia dessa semana", "o mais cedo que tiver": the first day with a slot, and the next ones by name. */
async function qualquerDia(a: Ambiente, p: PedidoAberto, s: ServicoDaAgenda): Promise<Preparo | null> {
  const achados: { dia: string; periodos: PeriodoDaAgenda[] }[] = [];
  for (let i = 0; i <= DIAS_DE_BUSCA && achados.length <= OUTROS_DIAS; i++) {
    const dia = somarDias(p.de, i);
    if (p.ate && dia > p.ate) break;
    const ps = (await a.leitor.livres(dia, s)).filter((x) => !p.periodo || x === p.periodo);
    if (ps.length > 0) achados.push({ dia, periodos: ps });
  }
  if (achados.length === 0) return null;
  const [primeiro, ...outros] = achados;
  const tambem = outros.length > 0 ? ` Também há horário livre em ${outros.map((o) => `${falarDoDia(o.dia, a.agora)} (${nomes(o.periodos)})`).join(", ")}: pode citar esses dias, sem dizer a hora deles.` : "";
  return ofertaDoPeriodo(
    s,
    primeiro.dia,
    primeiro.periodos[0],
    `A pessoa deixou o dia em aberto${p.periodo ? ` (${nomes([p.periodo])})` : ""}. O primeiro dia com horário livre é ${falarDoDia(primeiro.dia, a.agora)}.`,
    tambem.trim(),
  );
}

/**
 * What an answer to our last offer picks: "pode" when that line has ONE choosable time (C10), "o segundo" by its
 * place, or an hour alone when every choosable option is on the same day (C07). Anything else is null.
 */
async function daUltimaOferta(a: Ambiente, textos: string[]): Promise<{ servico: string; inicio: number } | null> {
  if (!a.oferta || !a.ultimaFala) return null;
  const aceitou = soAceitou(textos);
  const minutos = aceitou ? null : horaSozinha(a.mensagens);
  const curta = textos.length === 1 && textos[0].length <= 40;
  if (!aceitou && minutos === null && !curta) return null;
  // The marks of a cancel or a move being confirmed are not offers.
  const opcoes = (await a.oferta()).filter((o) => !MARCA.test(o.servico));
  // An offer of ours the person did not just read does not count.
  const lidas = opcoesNaFala(a.ultimaFala, opcoes, a.agora);
  if (aceitou) {
    const unicas = new Map(lidas.map((o) => [`${o.servico} ${Date.parse(o.inicio)}`, o]));
    const [o] = unicas.values();
    return unicas.size === 1 && horasCitadas([a.ultimaFala]).length === 1 ? { servico: o.servico, inicio: Date.parse(o.inicio) } : null;
  }
  if (minutos === null) {
    const o = opcaoPelaOrdem(textos[0], a.ultimaFala, opcoes);
    return o ? { servico: o.servico, inicio: Date.parse(o.inicio) } : null;
  }
  const dias = new Set(lidas.map((o) => `${o.servico} ${diaIsoSP(Date.parse(o.inicio))}`));
  if (dias.size !== 1) return null;
  const dia = diaIsoSP(Date.parse(lidas[0].inicio));
  return { servico: lidas[0].servico, inicio: noDia(dia, daTarde(a, dia, minutos)) };
}

/** The service of the request: the only one, or the one whose name the customer wrote. */
function servicoDoPedido(servicos: ServicoDaAgenda[], mensagens: MensagemEscrita[]): ServicoDaAgenda | null {
  if (servicos.length === 1) return servicos[0];
  const texto = limpo(mensagens.map((m) => m.texto).join(" "));
  const citados = servicos.filter((s) => texto.includes(limpo(s.nome)));
  return citados.length === 1 ? citados[0] : null;
}
