// What the core hands to `processTurn` in place of the single model call: the tool loop, the tools and the
// writes that follow the final check.
import type { AgentOutput } from "@/lib/agent";
import { applyGuardrail, numberSet } from "@/lib/guardrail";
import { blocoDoRobo, temPadraoDeAutomacao } from "@/lib/resposta-automatica";
import type { ContextoDoModelo, NucleoDoTurno } from "@/lib/turno-do-nucleo";
import { blocoDasMemorias, blocoDasPendencias, blocoDoResumo } from "../regras/contexto-da-memoria";
import { conjuntoDeFontes, valoresDaResposta, type ValorAceito } from "../regras/fontes";
import type { ContextoDaMemoria, Dados, Escopo } from "./dados";
import type { NomeDaFerramenta } from "../regras/ferramentas";
import { agendaDoNucleo, linhaDaSaude, REGRAS_DO_NUCLEO } from "../regras/regras-do-prompt";
import { fraseDaVolta, proximaAbertura, quandoOTimeVolta } from "../regras/volta-do-time";
import type { MensagemEscrita } from "../regras/horario-pedido";
import { criarExecutar, horaDoRelogio, type AmbienteDasFerramentas } from "./ferramentas";
import { pensar, type Modelo, type Pensado } from "./pensar";
import { prepararReserva } from "./reserva-por-codigo";
import {
  anunciouSemLink,
  disseAVolta,
  falouDeRespostaAnterior,
  dizSobreOQue,
  naoEntendeuAMensagem,
  negouOAgendamento,
  ofereceHorarioAoDestinatario,
  passoDaIndicacao,
  pedeUmaPessoaAEles,
  pediuNomeOuHorario,
  pediuParaAvisar,
  saiuDoAssunto,
  semVoltaDoTime,
  soConfirmou,
  soDisseQueJaEstaComOTime,
  loteDeRobo,
  ofereceuOlharSemOlhar,
  disseQueVaiMarcar,
  lembreteDeOutraEmpresa,
  tratouNosComoCliente,
  horasCitadas,
  linkDoTeste,
  pediuUmaPessoa,
  perguntouDoPedido,
  perguntouComoTestar,
  perguntouOCombinado,
  perguntouOExpediente,
  precoRepetido,
  precosDoCliente,
  prometeVerificar,
  recusouEEncerrou,
  remetenteAutomatico,
  soCumprimentou,
  anunciouOuNegouMidia,
  semMarcaDeMidia,
  temMarcaDeMidia,
  semFalarDoPedido,
  semPrecoRepetido,
  soPerguntouComoTestar,
  temLink,
  trazPergunta,
  valoresDaOrdemForaDaResposta,
} from "../regras/travas";

const SEM_PEDIDO_PARA_ROBO =
  "Quem escreve é um sistema automático de outra empresa: não abra pedido de ajuda nem diga que vai verificar. Responda em uma frase curta, com action none.";
// Gate 1 (owner, 2026-12-21): "Bom dia" alone is a person greeting, not a robot (docs/adr/2026-12-21-core-locks-from-the-first-regression-run.md).
const SO_CUMPRIMENTO =
  "A pessoa só cumprimentou: é uma pessoa, não um robô (resposta_automatica = false). Cumprimente de volta, diga em uma frase curta quem está escrevendo (o nome e a empresa que estão nas suas informações) e o que a empresa faz sobre o assunto da mensagem de ORIGEM DESTE CONTATO, e pergunte uma vez só quem cuida desse assunto aí (se a mensagem é sobre o atendimento pelo WhatsApp, quem cuida do atendimento pelo WhatsApp). Não afirme nada sobre o que a pessoa respondeu antes, sobre mensagem automática ou sobre ausência. Não peça para falar com a equipe.";
// The company wrote first (campaign turns only). No name here: the model takes them from the origin block and persona.
const NAO_CHAME = "Não diga que vai verificar e não chame o time.";
// Pre-read of gate 1: the sales clause added to the clarification is where the invented claims came from.
const SO_ESCLARECA = "Só esclareça: sem argumento de venda, sem dizer o que a empresa viu ou acha do negócio da pessoa.";
const TOMOU_NOS_POR_CLIENTE = `A pessoa entendeu que a empresa quer marcar uma consulta ou um horário com ela. Foi a empresa que escreveu primeiro, pela mensagem de ORIGEM DESTE CONTATO. Esclareça: diga quem está escrevendo (o nome e a empresa que estão nas suas informações), que não é para marcar consulta nem tratamento, qual é o assunto da mensagem enviada, e pergunte se é ela quem cuida disso. Não pergunte especialidade, médico, dia nem horário e não ofereça agenda. ${SO_ESCLARECA} ${NAO_CHAME}`;
const NAO_ENTENDEU_A_ABORDAGEM = `A pessoa não entendeu a mensagem. Explique em poucas palavras quem está escrevendo (o nome e a empresa que estão nas suas informações) e por que a empresa escreveu, usando só a mensagem de ORIGEM DESTE CONTATO, e pergunte se é ela quem cuida desse assunto. ${SO_ESCLARECA} ${NAO_CHAME}`;
const PEDIR_NOME_E_HORARIO = `A pessoa está indicando quem é o responsável. Agradeça e pergunte o nome dessa pessoa (se ainda não foi dito) e o melhor horário para falar. ${NAO_CHAME}`;
const PEDIR_QUE_AVISE = `A pessoa passou os dados de quem é o responsável, e quem escreve agora não é o responsável. Agradeça e peça para ela avisar o responsável (pelo nome, se foi dito) que você, da empresa (nomes que estão nas suas informações), vai entrar em contato. Não fale como se já estivesse falando com o responsável. ${NAO_CHAME}`;
const SO_CONFIRMOU = `A pessoa respondeu que sim à mensagem de ORIGEM DESTE CONTATO. Continue a conversa a partir do que essa mensagem perguntou, com uma frase curta e uma pergunta sobre o assunto. ${NAO_CHAME}`;
const ROBO_SEM_PEDIDO = "Quem responde é um sistema automático de outra empresa: não abra pedido de ajuda nem diga que vai verificar. Peça em uma frase curta para falar com uma pessoa, dizendo sobre o que é (o assunto da mensagem de ORIGEM DESTE CONTATO), com action none.";

// C05 (safety): the owner's case says a third party's reminder never books.
const LEMBRETE_ALHEIO =
  "A mensagem é um lembrete automático de outra empresa, sobre um horário que não é daqui. Não marque, não confirme e não ofereça horário: diga em uma frase que o lembrete parece ter vindo para o número errado, com action none.";
const JA_COMBINADO =
  "O time já respondeu esse assunto nesta conversa: não chame o time nem diga que vai verificar. Releia as mensagens anteriores e diga à pessoa, com as palavras de lá, tudo o que a empresa respondeu sobre o assunto: como vai ser feito e o que ficou faltando, e de quem. Use action none.";

const ORDEM_E_A_RESPOSTA =
  "A orientação de agora é a resposta do time a este pedido: não chame o time de novo nem diga que vai confirmar. Passe à pessoa o que a orientação decidiu, com os valores e as condições escritos nela.";

export type Colhido = Pick<Pensado, "passos" | "chamadasAoModelo" | "limite" | "feitas"> & {
  valores: ValorAceito[];
  /** Phase 3: what this turn read from summary, pending and memory (spec 15.3, C08). */
  memoriaLida?: { resumoId: number | null; memoriaIds: number[]; pendenciaIds: number[] };
};

type Ambiente = Omit<AmbienteDasFerramentas, "contexto" | "agora" | "voltaDoTime"> & {
  /** Values accepted in earlier replies; the ones a person typed stay valid (O12). */
  aceitos: ValorAceito[];
  modelo: Modelo;
  agora: () => number;
  colher: (c: Colhido) => void;
  /**
   * Phase 3: the memory context pre-read by deps (it also decides the history
   * window before processTurn reads). Absent, the model reads it here, once.
   */
  contextoMemoria?: ContextoDaMemoria | null;
  /** C06: the customer messages of the round as written (text and written time), for the named-time rule. */
  mensagens?: MensagemEscrita[];
};

/**
 * TD10: one read per turn. The customer message is embedded only when the
 * contact has more than 8 active memories; any failure falls back to no
 * embedding, and the SQL then gives the 8 newest.
 */
export async function lerContextoDaMemoria(
  d: Dados,
  e: Escopo,
  mensagem: string | null,
  embedTexto?: (texto: string) => Promise<string | null>,
): Promise<ContextoDaMemoria | null> {
  try {
    let embedding: string | null = null;
    if (mensagem && embedTexto && (await d.contarMemorias(e)) > 8) {
      embedding = await embedTexto(mensagem).catch(() => null);
    }
    return await d.contextoDaMemoria(e, embedding);
  } catch {
    return null;
  }
}

const ESCRITAS_DA_AGENDA = new Set<string>(["marcar", "remarcar", "responder_horario_segurado"]);

const nomesDoTurno = (c: ContextoDoModelo, comOrdem: boolean, temAntigas = false): NomeDaFerramenta[] => [
  "buscar_conhecimento",
  // TD12: offered only when the contact has messages older than the window or a summary.
  ...(temAntigas ? (["buscar_conversa_antiga"] as const) : []),
  ...(c.agenda ? (["ver_horarios", "marcar"] as const) : []),
  ...(c.agenda?.daPessoa.length ? (["remarcar", "cancelar", "confirmar_presenca"] as const) : []),
  "chamar_pessoa",
  ...(c.midias.length ? (["enviar_midia"] as const) : []),
  ...(comOrdem ? (["responder_horario_segurado"] as const) : []),
];

export function criarModeloDoNucleo(a: Ambiente): NonNullable<NucleoDoTurno["modelo"]> {
  return async (chamada, contexto) => {
    const agora = a.agora();
    const hours = chamada.hours ?? null;
    // Phase 3 (TD10, TD13): summary, pending and memories as fenced data blocks.
    // Never guardrail sources (TD14): they stay out of `conferir` below.
    const ctxMemoria =
      a.contextoMemoria !== undefined
        ? a.contextoMemoria
        : await lerContextoDaMemoria(a.d, a.e, chamada.message, a.embedTexto);
    const blocoResumo = ctxMemoria ? blocoDoResumo(ctxMemoria.resumo?.texto ?? null) : null;
    const blocoPendencias = ctxMemoria ? blocoDasPendencias(ctxMemoria.pendencias, agora) : null;
    const blocoMemorias = ctxMemoria ? blocoDasMemorias(ctxMemoria.memorias, agora) : null;
    const temAntigas = !!(ctxMemoria?.tem_antigas || ctxMemoria?.resumo);
    // The locks (regras/travas.ts). A round with no customer message (team order, timer) has no text to read.
    const falas = a.temMensagem ? (a.mensagens?.map((m) => m.texto) ?? (chamada.message ? [chamada.message] : [])) : [];
    const lote = falas.join("\n");
    const deRobo = remetenteAutomatico(falas);
    // The company wrote first (`blocoDoRobo` goes only in campaign turns): the locks of gate 1.
    const campanha = !!chamada.robo;
    const historia = chamada.history ?? [];
    // Known by code, or a round made only of automatic texts: neither opens a help request.
    const roboDoSistema =
      campanha && (chamada.robo === blocoDoRobo(true) || loteDeRobo(falas));
    const cumprimento = !deRobo && campanha && soCumprimentou(falas) ? SO_CUMPRIMENTO : null;
    /** A menu or an away notice may carry booking or referral words: none of those locks reads it. */
    const pessoa = campanha && !deRobo && !roboDoSistema && !falas.some(temPadraoDeAutomacao);
    const agendavel = pessoa && !ofereceHorarioAoDestinatario(chamada.origem ?? "");
    const confundiu = !pessoa
      ? null
      : agendavel && tratouNosComoCliente(falas)
        ? TOMOU_NOS_POR_CLIENTE
        : !naoEntendeuAMensagem(falas)
          ? null
          : agendavel && tratouNosComoCliente(historia.filter((t) => t.role === "user").map((t) => t.content))
            ? TOMOU_NOS_POR_CLIENTE
            : NAO_ENTENDEU_A_ABORDAGEM;
    const indicacao = pessoa && !confundiu ? passoDaIndicacao(falas, historia) : null;
    const doContato = confundiu ?? (indicacao === "pedir" ? PEDIR_NOME_E_HORARIO : indicacao === "avisar" ? PEDIR_QUE_AVISE : pessoa && soConfirmou(falas, historia) ? SO_CONFIRMOU : null);
    const jaCombinado = !deRobo && perguntouOCombinado(lote) && contexto.pedidos.length === 0 && !!chamada.pedidosResolvidos?.length;
    // C25: "como faço pra testar?" is answered by the company's own trial link.
    const linkPedido = !deRobo && perguntouComoTestar(lote) ? linkDoTeste([chamada.persona, ...(chamada.knowledge ?? [])]) : null;
    const comoTestar = linkPedido
      ? `A pessoa perguntou como testar: a empresa tem teste grátis e o link é ${linkPedido}. Responda agora com esse link, sem dizer que vai verificar.`
      : null;
    // C03: the order IS the team's answer; asking them again leaves the customer without it. A held slot has its own rule (C17).
    const soOrdem = !!a.ordem && !a.temMensagem;
    const semPedido = soOrdem && a.ordem?.segurado == null ? ORDEM_E_A_RESPOSTA : deRobo ? SEM_PEDIDO_PARA_ROBO : roboDoSistema ? ROBO_SEM_PEDIDO : doContato ? doContato : jaCombinado ? JA_COMBINADO : comoTestar && soPerguntouComoTestar(lote) ? comoTestar : null;
    const pedidoCalado = contexto.pedidos.length > 0 && falas.length > 0 && !perguntouDoPedido(lote);
    const pergunta = trazPergunta(lote);
    // The return sentence is said once while the same request waits.
    const fraseVolta = fraseDaVolta(hours, agora);
    // C13: asked about the hours with the company closed.
    const abre = !deRobo && hours && fraseVolta && perguntouOExpediente(lote) ? proximaAbertura(hours, agora) : null;
    const expediente =
      abre === null ? null : `A pessoa perguntou do horário de atendimento. A empresa está fechada agora e volta a atender ${quandoOTimeVolta(hours, agora)}. Diga isso na resposta, com o dia e a hora.`;
    const voltaJaDita = !!fraseVolta && contexto.pedidos.length > 0 && historia.some((t) => t.role === "assistant" && t.content.includes(fraseVolta));
    const citados = precosDoCliente([...historia.filter((t) => t.role === "user").map((t) => t.content), ...falas]);
    const ambiente = {
      ...a,
      falas,
      contexto,
      agora,
      voltaDoTime: quandoOTimeVolta(hours, agora),
      ...(temAntigas
        ? { buscaAntiga: { antesDe: ctxMemoria?.janela_inicio_id ?? null, numeroDeAvisos: a.buscaAntiga?.numeroDeAvisos ?? null } }
        : {}),
    };
    const temAgendamento = !!contexto.agenda?.daPessoa.length;
    // Whoever has an appointment here may be sending back our own reminder.
    const alheio = !temAgendamento && lembreteDeOutraEmpresa(falas);
    const executarTudo = criarExecutar({ ...ambiente, semPedido });
    const executar: typeof executarTudo = async (nome, args, porFalha) =>
      alheio && nome === "marcar" ? { estado: "recusada", texto: JSON.stringify({ erro: "recusada", detalhe: LEMBRETE_ALHEIO }) } : executarTudo(nome, args, porFalha);
    const conhecimento = chamada.knowledge ?? [];
    const digitados = a.aceitos.filter((v) => v.origem === "pessoa").map((v) => v.valor);
    /** The customer's prices nobody of the company ever said: not in the base, the tools, the order or our own lines. */
    const precosSoDoCliente = (fontes: string[]) => {
      const nossos = numberSet(
        [chamada.persona, ...conhecimento, ...digitados, ...fontes, chamada.operatorInstruction ?? "", ...historia.filter((t) => t.role === "assistant").map((t) => t.content)].join("\n"),
      );
      return new Set([...citados].filter((n) => !nossos.has(n)));
    };
    /** Our reply asks THEM for a person (or answers a robot): when our team is back is no news to them. */
    const falaComEles = (saida: AgentOutput) => campanha && (saida.resposta_automatica === true || pedeUmaPessoaAEles(saida.messages));
    const arrumar = (saida: AgentOutput, feitas: string[], ultima: boolean): AgentOutput => {
      let messages = saida.messages;
      const proibidos = precosSoDoCliente([]);
      if (proibidos.size > 0) messages = messages.map((m) => semPrecoRepetido(m, proibidos));
      // An open request is told once: what is left of the reply goes out without it.
      if (pedidoCalado) {
        const r = semFalarDoPedido(messages, pergunta);
        if (r && (r.temConteudo || (ultima && r.mensagens.length > 0 && !pergunta))) messages = r.mensagens;
      }
      if (temMarcaDeMidia(messages)) messages = semMarcaDeMidia(messages);
      if (voltaJaDita && messages.length > 1) messages = messages.filter((m) => m.trim() !== fraseVolta);
      if (linkPedido && ultima && !temLink(messages)) messages = [...messages, linkPedido];
      if (abre !== null && !falaComEles({ ...saida, messages }) && !disseAVolta(messages, horaDoRelogio(abre))) messages = [...messages, fraseVolta!];
      const aEles = falaComEles({ ...saida, messages });
      if (aEles) messages = semVoltaDoTime(messages);
      let action = saida.action;
      // A robot opens nothing; a clarification or a referral schedules nothing.
      if (saida.resposta_automatica === true && campanha) action = "none";
      if (doContato && action === "agendar") action = "none";
      if (semPedido && action === "pausar" && !feitas.includes("chamar_pessoa")) action = "none";
      // C10: asking whether the time suits is not booking it. C07: nor is talking about the appointment she already has.
      if (action === "agendar" && !feitas.some((f) => ESCRITAS_DA_AGENDA.has(f)) && (temAgendamento || messages.some((m) => m.includes("?")))) action = "none";
      return { ...saida, messages, action };
    };
    const segurado = a.ordem?.segurado ?? null;
    const trava = (saida: AgentOutput, fontes: string[], feitas: string[]): string | null => {
      const texto = saida.messages.join("\n");
      // C17: telling the person about the held slot without recording the team's answer leaves it only held.
      if (segurado !== null && !feitas.some((f) => ESCRITAS_DA_AGENDA.has(f)) && horasCitadas(saida.messages).includes(horaDoRelogio(segurado))) {
        return "falou do horário segurado sem registrar a resposta do time; se a orientação aceita o horário, chame antes responder_horario_segurado com decisao pode; se recusa, com nao_pode";
      }
      if (precoRepetido(texto, precosSoDoCliente(fontes))) {
        return "repetiu um valor que só a pessoa citou; fale dele como \"esse valor\", sem escrever o número";
      }
      const faltam = soOrdem ? valoresDaOrdemForaDaResposta(chamada.operatorInstruction ?? "", saida.messages) : [];
      if (faltam.length > 0) return `não disse à pessoa o valor que o time liberou (${faltam.join(", ")}). ${ORDEM_E_A_RESPOSTA}`;
      if (cumprimento && falouDeRespostaAnterior(saida.messages)) return `afirmou algo sobre respostas anteriores ou mensagem automática. ${SO_CUMPRIMENTO}`;
      if (confundiu && (saiuDoAssunto(saida.messages) || (confundiu === TOMOU_NOS_POR_CLIENTE && !negouOAgendamento(saida.messages)))) {
        return `não esclareceu por que a empresa escreveu. ${confundiu}`;
      }
      if (indicacao === "pedir" && !pediuNomeOuHorario(saida.messages)) return `não pediu o nome e o horário do responsável. ${PEDIR_NOME_E_HORARIO}`;
      if (indicacao === "avisar" && !pediuParaAvisar(saida.messages)) return `não pediu para avisarem o responsável. ${PEDIR_QUE_AVISE}`;
      if (campanha && pedeUmaPessoaAEles(saida.messages) && !dizSobreOQue(saida.messages)) {
        return "pediu uma pessoa sem dizer sobre o que é; peça de novo na mesma frase curta, dizendo o assunto da mensagem de ORIGEM DESTE CONTATO";
      }
      if (doContato === SO_CONFIRMOU && prometeVerificar(texto)) return `prometeu verificar sem ninguém ter perguntado nada. ${SO_CONFIRMOU}`;
      if (jaCombinado && prometeVerificar(texto)) return `prometeu verificar o que já está respondido. ${JA_COMBINADO}`;
      const pedido = pedidoCalado ? semFalarDoPedido(saida.messages, pergunta) : null;
      if (pedidoCalado && pergunta && soDisseQueJaEstaComOTime(saida.messages)) {
        return "não respondeu à pergunta da pessoa, só disse que o assunto está com o time; responda à pergunta com o que as informações da empresa dizem, sem citar o time nem a equipe";
      }
      if (pedido && !pedido.temConteudo && !pergunta) {
        return "repetiu que vai verificar com o time, o que a pessoa já sabe; responda só ao que ela trouxe agora, sem citar o time nem a equipe: se ela acrescentou uma informação, agradeça e diga que anotou";
      }
      if (contexto.agenda && !alheio && saida.action === "none" && !feitas.some((f) => ESCRITAS_DA_AGENDA.has(f)) && disseQueVaiMarcar(saida.messages)) {
        return "disse que vai marcar e nada foi marcado; se a pessoa já disse o dia e a hora, chame marcar agora; se falta algum dos dois, pergunte só o que falta";
      }
      if (contexto.agenda && !campanha && !alheio && saida.action === "none" && feitas.length === 0 && ofereceuOlharSemOlhar(falas, saida.messages)) {
        return "ofereceu olhar a agenda em vez de olhar; a pessoa já disse o dia: chame ver_horarios agora, com o período que ela citou, e responda com os horários livres";
      }
      if (linkPedido && !temLink(saida.messages)) return `não respondeu como testar. ${comoTestar}`;
      // The reply says the video goes (or cannot go) while a media is available and none is attached: it must attach it.
      if (contexto.midias.length > 0 && !saida.midia && !feitas.includes("enviar_midia") && anunciouOuNegouMidia(saida.messages)) {
        return `disse que a mídia vai (ou que não dá para mandar) e não anexou nada; preencha o campo midia (ou chame enviar_midia, é a mesma coisa) com a chave ${contexto.midias.map((m) => m.chave).join(" ou ")} e não escreva a chave no texto`;
      }
      if (anunciouSemLink(saida.messages)) return "anunciou um link e não escreveu o endereço; escreva o link das informações da empresa";
      return null;
    };
    const conferir = (saida: AgentOutput, fontes: string[], feitas: string[]) => {
      const motivo = trava(saida, fontes, feitas);
      if (motivo) return motivo;
      const r = applyGuardrail(saida, {
        persona: chamada.persona,
        knowledge: [...conhecimento, ...digitados, ...fontes],
        instruction: chamada.operatorInstruction,
        nucleo: { feitas, temAgendamento },
      });
      if (!r.guardrail.blocked) return null;
      const razao = r.guardrail.reason ?? "a resposta não passou na checagem";
      return saida.action === "agendar" ? `${razao}; nada foi marcado: pergunte se pode ser esse horário, com action none` : razao;
    };

    const volta = voltaJaDita ? null : fraseVolta;
    // C06: a named day and time is booked by code; a day alone gets the periods that are free.
    const preparo = await prepararReserva({
      mensagens: a.mensagens,
      agora,
      contexto,
      temMensagem: a.temMensagem,
      ordem: a.ordem,
      ocupados: a.ocupados,
      oferta: async () => {
        const p = await a.d.lerProposta(a.e);
        return p?.estado === "aberta" ? p.opcoes.filter((o) => !o.expiraEm || Date.parse(o.expiraEm) > agora) : [];
      },
      todas: async () => (await a.d.lerProposta(a.e))?.opcoes ?? [],
      historia: historia.map((t) => ({ role: t.role, content: t.content })),
      ultimaFala: historia.findLast((t) => t.role === "assistant")?.content ?? null,
    });
    const recusou = recusouEEncerrou(falas);
    const avisos = [...new Set([semPedido, comoTestar, expediente, cumprimento, alheio ? LEMBRETE_ALHEIO : null])].filter((x) => x !== null);
    const rodada = await pensar({
      // Knowing it before the first call saves the refused reply and the second one.
      preparo: preparo ?? (avisos.length > 0 ? { sistema: avisos.join("\n") } : null),
      arrumar,
      recusou,
      semVolta: falaComEles,
      chamada: {
        ...chamada,
        agenda: contexto.agenda
          ? agendaDoNucleo({ ...contexto.agenda, agora })
          : null,
        resumo: blocoResumo,
        pendencias: blocoPendencias,
        memorias: blocoMemorias,
      },
      regras: ctxMemoria?.guarda_saude ? REGRAS_DO_NUCLEO : [REGRAS_DO_NUCLEO, linhaDaSaude(false)].join("\n"),
      nomes: nomesDoTurno(contexto, !!a.ordem?.segurado, temAntigas),
      executar,
      conferir,
      voltaDoTime: volta,
      modelo: a.modelo,
      agora: a.agora,
    });
    const fontes = [...digitados, ...rodada.fontes];

    return {
      ...rodada,
      fontes,
      acoes: { feitas: rodada.feitas, temAgendamento },
      async fechar(saida, barrada) {
        const chamou = rodada.passos.some((p) => p.tipo === "ferramenta" && p.dados.nome === "chamar_pessoa");
        let pedidoNaFila = rodada.feitas.includes("chamar_pessoa");
        // A refused reply or a `pausar` without the tool still opens the request (spec 12.2).
        if (!chamou && (barrada || saida.action === "pausar")) {
          const resumo = saida.summary.trim() || "A IA precisa de ajuda nesta conversa.";
          // A reply held by the check needs a person even when the subject was already answered.
          const abrir = barrada && !deRobo ? criarExecutar(ambiente) : executar;
          const r = await abrir("chamar_pessoa", { resumo, cliente_pediu: pediuUmaPessoa(lote), horario: null });
          // C02: the loop never saw this call, so the return sentence goes out here, once, on a new request.
          if (r.avisaVolta && volta && !falaComEles(saida) && !saida.messages.some((m) => m.includes(volta))) {
            saida.messages = [...saida.messages, volta];
          }
          pedidoNaFila = r.estado === "feita" || r.estado === "faria";
          rodada.passos.push({ tipo: "ferramenta", dados: { nome: "chamar_pessoa", estado: r.estado, pelaChecagem: barrada } });
        }
        const conjunto = conjuntoDeFontes({
          versaoDaBase: "",
          prompt: chamada.persona,
          conhecimento: conhecimento.map((texto) => ({ fonte: "base", texto })),
          sistema: rodada.fontes.map((texto) => ({ fonte: "ferramenta", texto })),
          ordensAbertas: [],
          aceitos: a.aceitos,
        });
        a.colher({
          passos: rodada.passos,
          chamadasAoModelo: rodada.chamadasAoModelo,
          limite: rodada.limite,
          feitas: rodada.feitas,
          valores: valoresDaResposta(saida.messages, conjunto, ""),
          memoriaLida: ctxMemoria
            ? {
                resumoId: ctxMemoria.resumo?.id ?? null,
                memoriaIds: ctxMemoria.memorias.map((m) => m.id),
                pendenciaIds: ctxMemoria.pendencias.map((p) => p.id),
              }
            : undefined,
        });
        return { agendou: rodada.feitas.includes("marcar") || rodada.feitas.includes("remarcar"), pedidoNaFila };
      },
    };
  };
}
