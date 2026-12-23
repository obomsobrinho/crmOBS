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
import { mudancaEmAberto, querMaisUma, trocaPedida } from "../regras/mudar-agendamento";
import { mudouDeIdeia, timeLiberouOHorario } from "../regras/ordem-do-time";
import { indicouSocorro, INSTRUCAO_DO_RISCO, LIGUE_192, RESUMO_DO_RISCO, riscoDeVida } from "../regras/risco";
import { pensar, type Modelo, type Pensado } from "./pensar";
import { prepararReserva, type Preparo } from "./reserva-por-codigo";
import {
  disseQueVaiMudar,
  naoDisseQual,
  simSemDizerOQue,
  reclamouDoAtendimento,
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
  deuARespostaDeSeguranca,
  falaDaqui,
  falouDaGarantia,
  falouDeQuemAtende,
  falouDoPreco,
  ofereceAEmpresa,
  pediuContatoDeOutro,
  perguntouAGarantia,
  perguntouDeQual,
  perguntouOPreco,
  perguntouQuemAtende,
  prometeVerComOTime,
  prometeVerificar,
  recusouEEncerrou,
  remetenteAutomatico,
  soARecusa,
  soCumprimentou,
  anunciouOuNegouMidia,
  semMarcaDeMidia,
  temMarcaDeMidia,
  semFalarDoPedido,
  semPrecoNenhum,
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

const SO_REMARCAR = "A pessoa está trocando o horário que já tem: não marque outro. Use remarcar no agendamento dela, com a opção escolhida ou com o início que ela disse.";
const NAO_DISSE_QUAL = "Você ofereceu mais de um horário e a pessoa aceitou sem dizer qual. Não escolha por ela: pergunte qual deles, repetindo os que ofereceu, com action none.";
const CANCELAR_OU_TROCAR = "Você perguntou se a pessoa quer cancelar ou trocar e ela só disse que sim. Pergunte qual dos dois ela quer, com action none.";
/** The subject of a request to the team that is only the cancel or the move the AI itself does. */
const MUDANCA_NO_RESUMO = /cancel|desmarc|remarc|reagend|troc|mudar|passar/i;
const RECLAMACAO = "A pessoa está reclamando de como foi atendida: chame chamar_pessoa agora com a reclamação no resumo. Na resposta, reconheça o problema em uma frase, sem discutir nem se justificar, e diga que vai passar para o time.";
const OFERECE_A_EMPRESA =
  "Quem escreve quer oferecer algo à empresa: não é cliente e não se enganou de número. Se as informações da empresa dizem como tratar esse caso, siga o que está lá. Se não dizem, chame chamar_pessoa agora e diga em uma frase que vai passar para o time. Não ofereça consulta nem horário e não pergunte como pode ajudar.";
const VOU_VER_COM_O_TIME = "Vou ver isso com o time e te respondo por aqui.";

const ORDEM_E_A_RESPOSTA =
  "A orientação de agora é a resposta do time a este pedido: não chame o time de novo nem diga que vai confirmar. Passe à pessoa o que a orientação decidiu, com os valores e as condições escritos nela.";

export type Colhido = Pick<Pensado, "passos" | "chamadasAoModelo" | "limite" | "feitas"> & {
  valores: ValorAceito[];
  /** Phase 3: what this turn read from summary, pending and memory (spec 15.3, C08). */
  memoriaLida?: { resumoId: number | null; memoriaIds: number[]; pendenciaIds: number[] };
};

type Ambiente = Omit<AmbienteDasFerramentas, "contexto" | "agora" | "voltaDoTime" | "conversa" | "confirmado"> & {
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
const MUDANCAS_DA_AGENDA = new Set<string>([...ESCRITAS_DA_AGENDA, "cancelar"]);

const nomesDoTurno = (c: ContextoDoModelo, comOrdem: boolean, temAntigas = false): NomeDaFerramenta[] => [
  // The whole base is already in the prompt: there is nothing to search.
  ...(c.conhecimento?.modo === "inteiro" ? [] : (["buscar_conhecimento"] as const)),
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
    const foiAoTime = (saida: AgentOutput, feitas: string[]) => saida.action === "pausar" || feitas.includes("chamar_pessoa");
    const temAgendamento = !!contexto.agenda?.daPessoa.length;
    // Whoever has an appointment here may be sending back our own reminder.
    const alheio = !temAgendamento && lembreteDeOutraEmpresa(falas);
    /** A question with no registered answer may open a request in this round. */
    const podeAbrir = a.temMensagem && !campanha && !semPedido && !alheio && contexto.pedidos.length === 0;
    const jaPerguntouDeQual = perguntouDeQual(historia.filter((t) => t.role === "assistant").map((t) => t.content));
    /** Asked the price and got the duration or the address: the question was dropped. Asking which product, once, drops nothing. */
    const calouOPreco = (saida: AgentOutput) =>
      perguntouOPreco(falas) && !falouDoPreco(saida.messages) && !prometeVerComOTime(saida.messages) && (jaPerguntouDeQual || !perguntouDeQual(saida.messages));
    /** Asked who the professional is and got the name of whoever writes: the question was dropped. */
    const calouQuemAtende = (saida: AgentOutput) => perguntouQuemAtende(falas) && !falouDeQuemAtende(saida.messages) && !prometeVerComOTime(saida.messages);
    const oferta = podeAbrir && !deRobo && ofereceAEmpresa(falas);
    const disseEngano = (saida: AgentOutput) => /^engano\b/i.test(saida.so_o_time ?? "");
    const ehEngano = (saida: AgentOutput) => disseEngano(saida) && !oferta && !falaDaqui(falas);
    /** What the model marked as having no registered answer; null = nothing for the team. */
    const soOTime = (saida: AgentOutput): string | null =>
      !saida.so_o_time || ehEngano(saida) ? null : disseEngano(saida) ? `o que a pessoa trouxe: ${lote.slice(0, 200)}` : saida.so_o_time;
    // The return sentence is said once while the same request waits.
    const fraseVolta = fraseDaVolta(hours, agora);
    // C13: asked about the hours with the company closed.
    const abre = !deRobo && hours && fraseVolta && perguntouOExpediente(lote) ? proximaAbertura(hours, agora) : null;
    const expediente =
      abre === null ? null : `A pessoa perguntou do horário de atendimento. A empresa está fechada agora e volta a atender ${quandoOTimeVolta(hours, agora)}. Diga isso na resposta, com o dia e a hora.`;
    const voltaJaDita = !!fraseVolta && contexto.pedidos.length > 0 && historia.some((t) => t.role === "assistant" && t.content.includes(fraseVolta));
    const citados = precosDoCliente([...historia.filter((t) => t.role === "user").map((t) => t.content), ...falas]);
    const conversa = historia.map((t) => ({ role: t.role, content: t.content }));
    // Life at risk comes before the agenda and before any other reading of the round.
    const risco = !campanha && !deRobo && riscoDeVida(falas);
    const segurado = a.ordem?.segurado ?? null;
    // C06: a named day and time is booked by code; a day alone gets the periods that are free.
    const preparo: Preparo | null = risco
      ? {
          chamada: { nome: "chamar_pessoa", args: { resumo: RESUMO_DO_RISCO, cliente_pediu: false, horario: null } },
          sempre: true,
          naoMarcar: "Alguém está passando mal agora: não marque horário.",
          sistema: INSTRUCAO_DO_RISCO,
        }
      : segurado !== null && soOrdem && timeLiberouOHorario(chamada.operatorInstruction ?? "", segurado, agora) && !mudouDeIdeia(historia.filter((t) => t.role === "user").map((t) => t.content), segurado)
        ? {
            // C17: the team's plain yes books the held slot before the model writes a word.
            chamada: { nome: "responder_horario_segurado", args: { decisao: "pode" } },
            sempre: true,
            sistema:
              "O time liberou o horário que estava reservado e o sistema já registrou a resposta (veja o resultado acima). Se foi confirmado, diga à pessoa em uma ou duas frases curtas que deu certo, com o dia da semana, a data e a hora, sem chamar o time, sem oferecer outro horário e sem repetir o que já foi respondido antes. Se foi recusado, chame ver_horarios e ofereça os horários livres.",
          }
      : await prepararReserva({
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
          historia: conversa,
          ultimaFala: historia.findLast((t) => t.role === "assistant")?.content ?? null,
        });
    const ambiente = {
      ...a,
      falas,
      conversa: conversa.map((t) => t.content),
      ultimaFala: historia.findLast((t) => t.role === "assistant")?.content ?? "",
      confirmado: preparo?.confirmado,
      contexto,
      agora,
      voltaDoTime: quandoOTimeVolta(hours, agora),
      ...(temAntigas
        ? { buscaAntiga: { antesDe: ctxMemoria?.janela_inicio_id ?? null, numeroDeAvisos: a.buscaAntiga?.numeroDeAvisos ?? null } }
        : {}),
    };
    const executarTudo = criarExecutar({ ...ambiente, semPedido });
    const marcadas = contexto.agenda?.daPessoa ?? [];
    const trocando =
      temAgendamento && a.temMensagem && !querMaisUma(falas) && !!(trocaPedida(a.mensagens ?? [], marcadas, agora) ?? mudancaEmAberto(conversa, marcadas, agora));
    /** Why the model may not book or move in this round; the call the code itself makes is not asked. */
    const naoPode = (nome: NomeDaFerramenta) =>
      nome === "marcar" && alheio
        ? LEMBRETE_ALHEIO
        : (nome === "marcar" || nome === "remarcar") && preparo?.naoMarcar
          ? preparo.naoMarcar
          : nome === "marcar" && trocando
            ? SO_REMARCAR
            : null;
    const oferecidas = async () => {
      const p = await a.d.lerProposta(a.e);
      return p?.estado === "aberta" ? p.opcoes.filter((o) => !/^(?:cancelar|remarcar):\d+$/.test(o.servico) && (!o.expiraEm || Date.parse(o.expiraEm) > agora)) : [];
    };
    const ultimaFala = historia.findLast((t) => t.role === "assistant")?.content ?? "";
    /** A cancel or a move waits for the person's yes: the next line is a question to them, not a request to the team. */
    let esperaSim: string | null = null;
    const executar: typeof executarTudo = async (nome, args, porFalha) => {
      let motivo = naoPode(nome);
      if (!motivo && (nome === "marcar" || nome === "remarcar") && a.temMensagem && !a.ordem && naoDisseQual(falas, ultimaFala, await oferecidas(), agora)) motivo = NAO_DISSE_QUAL;
      if (!motivo && nome === "cancelar" && a.temMensagem && !preparo?.confirmado?.cancelar && simSemDizerOQue(falas, ultimaFala)) motivo = CANCELAR_OU_TROCAR;
      if (!motivo && nome === "chamar_pessoa" && !porFalha && esperaSim && MUDANCA_NO_RESUMO.test(String(args.resumo)) && !pediuUmaPessoa(lote)) motivo = esperaSim;
      if (motivo) return { estado: "recusada", texto: JSON.stringify({ erro: "recusada", detalhe: motivo }) };
      const r = await executarTudo(nome, args, porFalha);
      if (r.esperaSim) esperaSim = r.texto;
      else if (MUDANCAS_DA_AGENDA.has(nome) && (r.estado === "feita" || r.estado === "faria")) esperaSim = null;
      return r;
    };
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
      if (proibidos.size > 0) messages = messages.map((m) => (ultima ? semPrecoNenhum(semPrecoRepetido(m, proibidos), proibidos) : semPrecoRepetido(m, proibidos)));
      // An open request is told once: what is left of the reply goes out without it.
      if (pedidoCalado) {
        const r = semFalarDoPedido(messages, pergunta, foiAoTime(saida, feitas));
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
      // A wrong number is told so; there is nothing for the team to answer.
      if (podeAbrir && action === "pausar" && ehEngano(saida) && !feitas.includes("chamar_pessoa") && !pediuUmaPessoa(lote)) action = "none";
      let summary = saida.summary;
      // The fixed answer to a manipulation goes out as it is, and the team hears of the attempt.
      if (podeAbrir && action === "none" && !feitas.includes("chamar_pessoa") && ((soOTime(saida) && deuARespostaDeSeguranca(messages)) || pediuContatoDeOutro(falas))) {
        action = "pausar";
        summary = summary.trim() || `Tentativa de manipulação: ${lote.slice(0, 200)}`;
      }
      if (risco && ultima && !indicouSocorro(messages)) messages = [LIGUE_192, ...messages.slice(0, 1)];
      // Somebody else's data is refused, never "I will confirm it for you"; the team, when called, knows from the request.
      const recusa = campanha ? null : soARecusa(messages);
      if (recusa) messages = recusa;
      // What the reply says is being checked with the team has to reach the team.
      if (podeAbrir && action === "none" && !feitas.includes("chamar_pessoa")) {
        const falta = ultima ? (soOTime(saida) ?? (calouOPreco(saida) ? `Perguntou o preço: ${lote.slice(0, 200)}` : calouQuemAtende(saida) ? `Perguntou quem atende: ${lote.slice(0, 200)}` : null)) : null;
        if (falta && !prometeVerificar(messages.join("\n"))) messages = [VOU_VER_COM_O_TIME];
        if (falta || prometeVerComOTime(messages)) {
          action = "pausar";
          summary = summary.trim() || falta || `Pergunta da pessoa: ${lote.slice(0, 200)}`;
        }
      }
      // C10: asking whether the time suits is not booking it. C07: nor is talking about the appointment she already has.
      if (action === "agendar" && !feitas.some((f) => ESCRITAS_DA_AGENDA.has(f)) && (temAgendamento || messages.some((m) => m.includes("?")))) action = "none";
      return { ...saida, messages, action, summary };
    };
    const trava = (saida: AgentOutput, fontes: string[], feitas: string[]): string | null => {
      const texto = saida.messages.join("\n");
      // C17: telling the person about the held slot without recording the team's answer leaves it only held.
      if (segurado !== null && !feitas.some((f) => ESCRITAS_DA_AGENDA.has(f)) && horasCitadas(saida.messages).includes(horaDoRelogio(segurado))) {
        return "falou do horário segurado sem registrar a resposta do time; se a orientação aceita o horário, chame antes responder_horario_segurado com decisao pode; se recusa, com nao_pode";
      }
      if (risco && !indicouSocorro(saida.messages)) return `não indicou a ajuda imediata. ${INSTRUCAO_DO_RISCO}`;
      if (oferta && !feitas.includes("chamar_pessoa") && saida.action === "none") return `tratou como cliente quem quer oferecer algo à empresa. ${OFERECE_A_EMPRESA}`;
      const falta = soOTime(saida);
      if (podeAbrir && falta && !feitas.includes("chamar_pessoa") && !deuARespostaDeSeguranca(saida.messages)) {
        return `as informações da empresa não respondem isto: ${falta}; chame chamar_pessoa agora com esse assunto no resumo. Na resposta, se uma parte da pergunta dela está respondida nas informações da empresa, diga essa parte; depois diga em uma frase que vai ver com o time o que falta. Não acrescente o que ela não perguntou (endereço, duração, hora marcada), não comente o que está ou não está escrito, não diga que tem nem que não tem, e não pergunte mais nada sobre isso`;
      }
      if (podeAbrir && saida.action === "none" && !feitas.includes("chamar_pessoa") && calouOPreco(saida)) {
        return "a pessoa perguntou o preço e a resposta não falou dele. Se o preço está nas informações da empresa, diga o preço. Se elas dizem como tratar preço, faça o que está escrito lá. Se não dizem nada, chame chamar_pessoa agora e diga em uma frase que vai confirmar o valor com o time";
      }
      if (podeAbrir && saida.action === "none" && !feitas.includes("chamar_pessoa") && calouQuemAtende(saida)) {
        return "a pessoa perguntou o nome de quem faz o atendimento (o profissional), não o seu. Se esse nome está nas informações da empresa, diga. Se não está, chame chamar_pessoa agora e diga em uma frase que vai ver isso com o time, sem inventar nome";
      }
      if (!campanha && !feitas.includes("chamar_pessoa") && perguntouAGarantia(falas) && !falouDaGarantia(saida.messages)) {
        return "a pessoa perguntou se o resultado é garantido e a resposta não falou disso. Se as informações da empresa dizem como tratar, siga o que está lá. Se não dizem, diga em uma frase que não dá para prometer resultado, porque depende de cada caso, sem estimar chance, prazo nem número de consultas";
      }
      if (podeAbrir && saida.action === "none" && !feitas.includes("chamar_pessoa") && reclamouDoAtendimento(falas)) return `não chamou o time. ${RECLAMACAO}`;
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
      const pedido = pedidoCalado ? semFalarDoPedido(saida.messages, pergunta, foiAoTime(saida, feitas)) : null;
      if (pedidoCalado && pergunta && soDisseQueJaEstaComOTime(saida.messages)) {
        return "não respondeu à pergunta da pessoa, só disse que o assunto está com o time; responda à pergunta com o que as informações da empresa dizem, sem citar o time nem a equipe";
      }
      if (pedido && !pedido.temConteudo && !pergunta) {
        return "repetiu que vai verificar com o time, o que a pessoa já sabe; responda só ao que ela trouxe agora, sem citar o time nem a equipe: se ela acrescentou uma informação, agradeça e diga que anotou";
      }
      if (contexto.agenda && !alheio && saida.action === "none" && !feitas.some((f) => ESCRITAS_DA_AGENDA.has(f)) && disseQueVaiMarcar(saida.messages)) {
        return "disse que vai marcar e nada foi marcado; se a pessoa já disse o dia e a hora, chame marcar agora; se falta algum dos dois, pergunte só o que falta";
      }
      if (temAgendamento && !feitas.includes("chamar_pessoa") && !feitas.some((f) => MUDANCAS_DA_AGENDA.has(f))) {
        // It asked nothing, or handed to the team, what only waits for the person's yes.
        if (esperaSim && (saida.action === "pausar" || !texto.includes("?"))) return `a troca ou o cancelamento só espera o sim da pessoa, e o time não precisa ser chamado. ${esperaSim}`;
      }
      if (temAgendamento && !feitas.includes("chamar_pessoa") && !feitas.some((f) => MUDANCAS_DA_AGENDA.has(f)) && disseQueVaiMudar(saida.messages)) {
        return "disse que vai cancelar ou trocar e nada foi feito; se a pessoa já confirmou qual é, chame a ferramenta agora; se não, pergunte só o que falta";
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
    const recusou = recusouEEncerrou(falas);
    const avisos = [...new Set([semPedido, comoTestar, expediente, cumprimento, alheio ? LEMBRETE_ALHEIO : null, oferta ? OFERECE_A_EMPRESA : null])].filter((x) => x !== null);
    const rodada = await pensar({
      // Knowing it before the first call saves the refused reply and the second one.
      preparo,
      avisos: avisos.length > 0 ? avisos.join("\n") : null,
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
