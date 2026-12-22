// What the core hands to `processTurn` in place of the single model call: the tool loop, the tools and the
// writes that follow the final check.
import type { AgentOutput } from "@/lib/agent";
import { applyGuardrail, numberSet } from "@/lib/guardrail";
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
  "A pessoa só cumprimentou: é uma pessoa, não um robô (resposta_automatica = false). Cumprimente de volta, diga em uma frase por que a empresa escreveu, usando só a mensagem de ORIGEM DESTE CONTATO e as informações da empresa, e pergunte quem cuida desse assunto aí (se a mensagem é sobre o atendimento pelo WhatsApp, quem cuida do atendimento pelo WhatsApp). Não afirme nada sobre o que a pessoa respondeu antes, sobre mensagem automática ou sobre ausência. Não peça para falar com a equipe.";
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
    const cumprimento = !deRobo && !!chamada.robo && soCumprimentou(falas) ? SO_CUMPRIMENTO : null;
    const jaCombinado = !deRobo && perguntouOCombinado(lote) && contexto.pedidos.length === 0 && !!chamada.pedidosResolvidos?.length;
    // C25: "como faço pra testar?" is answered by the company's own trial link.
    const linkPedido = !deRobo && perguntouComoTestar(lote) ? linkDoTeste([chamada.persona, ...(chamada.knowledge ?? [])]) : null;
    const comoTestar = linkPedido
      ? `A pessoa perguntou como testar: a empresa tem teste grátis e o link é ${linkPedido}. Responda agora com esse link, sem dizer que vai verificar.`
      : null;
    // C03: the order IS the team's answer; asking them again leaves the customer without it. A held slot has its own rule (C17).
    const soOrdem = !!a.ordem && !a.temMensagem;
    const semPedido = soOrdem && a.ordem?.segurado == null ? ORDEM_E_A_RESPOSTA : deRobo ? SEM_PEDIDO_PARA_ROBO : jaCombinado ? JA_COMBINADO : comoTestar && soPerguntouComoTestar(lote) ? comoTestar : null;
    const pedidoCalado = contexto.pedidos.length > 0 && falas.length > 0 && !perguntouDoPedido(lote);
    const pergunta = trazPergunta(lote);
    const historia = chamada.history ?? [];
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
    const executar = criarExecutar({ ...ambiente, semPedido });
    const conhecimento = chamada.knowledge ?? [];
    const digitados = a.aceitos.filter((v) => v.origem === "pessoa").map((v) => v.valor);
    const temAgendamento = !!contexto.agenda?.daPessoa.length;
    /** The customer's prices nobody of the company ever said: not in the base, the tools, the order or our own lines. */
    const precosSoDoCliente = (fontes: string[]) => {
      const nossos = numberSet(
        [chamada.persona, ...conhecimento, ...digitados, ...fontes, chamada.operatorInstruction ?? "", ...historia.filter((t) => t.role === "assistant").map((t) => t.content)].join("\n"),
      );
      return new Set([...citados].filter((n) => !nossos.has(n)));
    };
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
      if (abre !== null && !disseAVolta(messages, horaDoRelogio(abre))) messages = [...messages, fraseVolta!];
      let action = saida.action;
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
      if (jaCombinado && prometeVerificar(texto)) return `prometeu verificar o que já está respondido. ${JA_COMBINADO}`;
      const pedido = pedidoCalado ? semFalarDoPedido(saida.messages, pergunta) : null;
      if (pedido && !pedido.temConteudo && !pergunta) {
        return "repetiu que vai verificar com o time, o que a pessoa já sabe; responda só ao que ela trouxe agora, sem citar o time nem a equipe: se ela acrescentou uma informação, agradeça e diga que anotou";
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
    const avisos = [...new Set([semPedido, comoTestar, expediente, cumprimento])].filter((x) => x !== null);
    const rodada = await pensar({
      // Knowing it before the first call saves the refused reply and the second one.
      preparo: preparo ?? (avisos.length > 0 ? { sistema: avisos.join("\n") } : null),
      arrumar,
      recusou,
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
          if (r.avisaVolta && volta && !saida.messages.some((m) => m.includes(volta))) {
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
