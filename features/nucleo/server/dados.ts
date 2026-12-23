// THE ONLY door of the core to the database (spec 14, tenant wall): every call is a SQL function with
// the company in its arguments. Production passes the service client (deps.ts); the tests, the local
// Postgres (testes/pg.ts).
import type { BusinessHours } from "@/lib/agent-prompt";
import type { ValorAceito } from "../regras/fontes";
import type { PedidoDaLista } from "../regras/lista-do-dia";
import type { EstadoDaParte, NucleoModo, TipoDeEvento, TipoDeMensagem } from "../regras/tipos";

export type Rpc = (fn: string, args: Record<string, unknown>) => Promise<unknown>;

/** A database call that failed: an outside failure (spec 6.5). */
export class ErroDeDados extends Error {
  constructor(fn: string, detalhe: string) {
    super(`${fn}: ${detalhe}`);
    this.name = "ErroDeDados";
  }
}

export type Escopo = { clientId: string; phone: string };
export type Empresa = {
  id: string;
  modo: NucleoModo;
  instancia: string | null;
  avisos: string | null;
  nome: string;
  real_desde: string | null;
};
export type Pega = { client_id: string; phone: string; trava_token: string; rodada_id: string; versao: number; reinicios: number };
export type Evento = {
  id: number;
  tipo: TipoDeEvento;
  modo: "observa" | "real";
  dados: Record<string, unknown>;
  media_path: string | null;
  chat_message_id: number | null;
  criado_em: string;
  tentativas: number;
  primeira_falha_em: string | null;
  texto: string | null;
  tipo_da_mensagem: TipoDeMensagem | null;
  whatsapp_id: string | null;
};
export type Rodada = {
  atendimento_ia: string | null;
  nome: string | null;
  midia_anterior_falhou: boolean;
  eventos: Evento[];
  /** `servico` and `inicio`: only a `cancelar` that was done carries them. */
  acoes: { tipo: string; resultado: { aviso?: string | null; handoffId?: number; servico?: string; inicio?: string } | null }[];
};
/** What a write function of the core answers: `resultado.motivo` says why it refused. */
export type Escrita = {
  estado: "feita" | "recusada";
  alvo_id: string | null;
  resultado: { motivo?: string; segurado?: boolean; handoffId?: number; novo?: boolean; aviso?: string | null } | null;
};
export type PropostaGravada = {
  id: number;
  estado: "aberta";
  expiraEm: string;
  opcoes: { id: number; servico: string; inicio: string; versaoDaConversa: number; expiraEm: string }[];
};
export type Midia = { url: string; path: string; tipo: string; mime: string; legenda: string; nomeArquivo: string };
export type NovaParte = {
  tipo: "texto" | "midia";
  conteudo: string;
  midia?: Midia;
  destino?: "cliente" | "aviso";
  sem_digitar?: boolean;
  /** A help request notice: the accepted send marks the request as told. */
  handoff_id?: number;
  /** The values the reply stated and where each came from (spec 10.2). */
  valores?: unknown[];
};
export type ParteDaSaida = {
  id: number;
  client_id: string;
  phone: string;
  parte: number;
  tipo: "texto" | "midia";
  conteudo: string;
  midia: Midia | null;
  destino: "cliente" | "aviso";
  sem_digitar: boolean;
  estado: EstadoDaParte;
  whatsapp_id: string | null;
  enviando_em: string | null;
};

export type MemoriaDoContextoBanco = {
  id: number;
  texto: string;
  categoria: string;
  quem_disse: "cliente" | "time";
  mensagem_id: number | null;
  dita_em: string | null;
  vale_ate: string | null;
  criado_em: string;
};
export type ContextoDaMemoria = {
  resumo: { id: number; texto: string; ate_mensagem_id: number; criado_em: string } | null;
  janela_inicio_id: number | null;
  tem_antigas: boolean;
  guarda_saude: boolean;
  pendencias: { id: number; quer: string; ja_fez: string; falta: string; vale_ate: string | null; resolvida_em: string | null; handoff_id: number | null }[];
  memorias: MemoriaDoContextoBanco[];
};
export type LeituraDaConsolidacao = {
  guarda_saude: boolean;
  consolidada_ate: number;
  resumo_anterior: { id: number; texto: string; ate_mensagem_id: number } | null;
  resumo_ate: number | null;
  novas: number;
  desde_resumo: number;
  max_mensagem_id: number;
  tentativas: number;
  memorias: { id: number; texto: string; categoria: string; quem_disse: string; vale_ate: string | null }[];
  ativas: number;
  pendencias: { id: number; quer: string; ja_fez: string; falta: string; vale_ate: string | null; handoff_id: number | null }[];
  pedidos_abertos: { id: number; summary: string | null; motivo: string | null }[];
  mensagens: {
    id: number;
    user_message: string | null;
    bot_message: string | null;
    message_type: string | null;
    created_at: string | null;
  }[];
};

const unico = <T>(x: unknown): T | undefined => (Array.isArray(x) ? (x[0] as T | undefined) : ((x ?? undefined) as T | undefined));
const lista = <T>(x: unknown): T[] => (Array.isArray(x) ? (x as T[]) : []);

export function criarDados(rpc: Rpc) {
  const escopo = (e: Escopo) => ({ p_client_id: e.clientId, p_phone: e.phone });
  const na = (e: Escopo, rodadaId: string, chave: string) => ({ ...escopo(e), p_rodada_id: rodadaId, p_chave: chave });
  return {
    async relogio() {
      return Number(await rpc("nucleo_relogio", {}));
    },
    async listasDevidas() {
      return lista<{ client_id: string }>(await rpc("nucleo_listas_devidas", {})).map((x) => x.client_id);
    },
    async listaDoDia(clientId: string) {
      return (await rpc("nucleo_lista_do_dia", { p_client_id: clientId })) as {
        hours: BusinessHours | null;
        hoursConfirmed: boolean | null;
        pedidos: PedidoDaLista[];
      } | null;
    },
    registrarLista: (clientId: string, dia: string, texto: string, motor: string) =>
      rpc("nucleo_lista_registrar", { p_client_id: clientId, p_dia: dia, p_texto: texto, p_motor: motor }),
    async horarioSegurado(e: Escopo, handoffId: number) {
      return (await rpc("nucleo_horario_segurado", { p_client_id: e.clientId, p_handoff_id: handoffId })) as string | Date | null;
    },
    adiar: (e: Escopo, token: string, eventos: number[], ate: number) =>
      rpc("nucleo_adiar", { ...escopo(e), p_token: token, p_eventos: eventos, p_ate: new Date(ate).toISOString() }),
    async falhasDeMidia(e: Escopo, rodadaId: string) {
      return Number(await rpc("nucleo_falhas_de_midia", { ...escopo(e), p_rodada_id: rodadaId }));
    },
    parouDePuxar: (e: Escopo) => rpc("nucleo_parou_de_puxar", escopo(e)),
    async valoresAceitos(e: Escopo) {
      return lista<ValorAceito>(await rpc("nucleo_valores_aceitos", escopo(e)));
    },
    async lerProposta(e: Escopo) {
      return ((await rpc("nucleo_proposta_ler", escopo(e))) as PropostaGravada | null) ?? null;
    },
    async acrescentarOpcoes(e: Escopo, opcoes: { servico: string; inicio: string; expiraEm: string }[], versao: number) {
      return ((await rpc("nucleo_proposta_acrescentar", { ...escopo(e), p_opcoes: opcoes, p_versao: versao })) as PropostaGravada | null) ?? null;
    },
    async marcar(e: Escopo, rodadaId: string, chave: string, a: { servicoId: number; inicio: string; resumo: string; propostaId: number | null }) {
      return (await rpc("nucleo_marcar", {
        ...na(e, rodadaId, chave),
        p_servico_id: a.servicoId,
        p_inicio: a.inicio,
        p_resumo: a.resumo,
        p_proposta_id: a.propostaId,
      })) as Escrita;
    },
    async remarcar(e: Escopo, rodadaId: string, chave: string, a: { agendamentoId: number; inicio: string; propostaId: number | null }) {
      return (await rpc("nucleo_remarcar", {
        ...na(e, rodadaId, chave),
        p_agendamento_id: a.agendamentoId,
        p_inicio: a.inicio,
        p_proposta_id: a.propostaId,
      })) as Escrita;
    },
    async cancelar(e: Escopo, rodadaId: string, chave: string, agendamentoId: number) {
      return (await rpc("nucleo_cancelar", { ...na(e, rodadaId, chave), p_agendamento_id: agendamentoId })) as Escrita;
    },
    async confirmarPresenca(e: Escopo, rodadaId: string, chave: string, agendamentoId: number) {
      return (await rpc("nucleo_confirmar_presenca", { ...na(e, rodadaId, chave), p_agendamento_id: agendamentoId })) as Escrita;
    },
    async chamarPessoa(
      e: Escopo,
      rodadaId: string,
      chave: string,
      a: {
        resumo: string;
        origem: "cliente" | "ia" | "falha";
        atualizarId: number | null;
        servicoId: number | null;
        inicio: string | null;
        agenteId: string | null;
        /** Notice text with `{id}` where the request's number goes; null = no notice. */
        aviso: string | null;
      },
    ) {
      return (await rpc("nucleo_chamar_pessoa", {
        ...na(e, rodadaId, chave),
        p_resumo: a.resumo,
        p_origem: a.origem,
        p_motivo: null,
        p_atualizar_id: a.atualizarId,
        p_servico_id: a.servicoId,
        p_inicio: a.inicio,
        p_agente_id: a.agenteId,
        p_aviso: a.aviso,
      })) as Escrita;
    },
    async confirmarSegurado(e: Escopo, handoffId: number, rodadaId: string, chave: string) {
      return (await rpc("nucleo_confirmar_segurado", {
        p_client_id: e.clientId,
        p_handoff_id: handoffId,
        p_rodada_id: rodadaId,
        p_chave: chave,
      })) as Escrita;
    },
    liberarSegurado: (e: Escopo, handoffId: number) =>
      rpc("nucleo_liberar_segurado", { p_client_id: e.clientId, p_handoff_id: handoffId }),
    async empresa(q: { instancia?: string; clientId?: string }): Promise<Empresa | null> {
      return ((await rpc("nucleo_empresa", { p_instancia: q.instancia ?? null, p_client_id: q.clientId ?? null })) as Empresa | null) ?? null;
    },
    async empresasReais() {
      return lista<{ id: string; instancia: string; avisos: string | null; real_desde: string }>(await rpc("nucleo_empresas_reais", {}));
    },
    async receber(
      e: Escopo,
      m: {
        modo: "observa" | "real";
        chave: string;
        dados: Record<string, unknown>;
        abreTurno: boolean;
        texto: string;
        nome: string | null;
        tipo: TipoDeMensagem;
        whatsappId: string | null;
        chatMessageId?: number | null;
        mediaPath?: string | null;
      },
    ) {
      return unico<{ novo: boolean; evento_id: number }>(
        await rpc("nucleo_receber", {
          ...escopo(e),
          p_modo: m.modo,
          p_chave: m.chave,
          p_dados: m.dados,
          p_abre_turno: m.abreTurno,
          p_texto: m.texto,
          p_nome: m.nome,
          p_tipo_da_mensagem: m.tipo,
          p_whatsapp_id: m.whatsappId,
          p_chat_message_id: m.chatMessageId ?? null,
          p_media_path: m.mediaPath ?? null,
        }),
      )!;
    },
    async mensagemDoTime(
      e: Escopo,
      m: { chave: string; texto: string; tipo: string; whatsappId: string | null; mediaPath?: string | null },
    ) {
      return (await rpc("nucleo_mensagem_do_time", {
        ...escopo(e),
        p_chave: m.chave,
        p_texto: m.texto,
        p_tipo_da_mensagem: m.tipo,
        p_whatsapp_id: m.whatsappId,
        p_media_path: m.mediaPath ?? null,
      })) as "repetida" | "eco" | "reativou" | "pausou";
    },
    observado: (e: Escopo, chave: string) => rpc("nucleo_observado", { ...escopo(e), p_chave: chave }),
    async orientacao(clientId: string, handoffId: number, instrucao: string, userId: string | null) {
      return (await rpc("nucleo_orientacao", {
        p_client_id: clientId,
        p_handoff_id: handoffId,
        p_instrucao: instrucao,
        p_user_id: userId,
      })) as string | null;
    },
    orientacaoFim: (e: Escopo, handoffId: number, erro: string | null) =>
      rpc("nucleo_orientacao_fim", { p_client_id: e.clientId, p_handoff_id: handoffId, p_erro: erro }),
    async proximaEm(e: Escopo): Promise<number | null> {
      const v = (await rpc("nucleo_proxima_em", escopo(e))) as string | Date | null;
      return v ? new Date(v).getTime() : null;
    },
    async pegarConversa(): Promise<Pega | null> {
      return unico<Pega>(await rpc("nucleo_pegar_conversa", {})) ?? null;
    },
    async renovar(e: Escopo, token: string) {
      return (await rpc("nucleo_renovar_trava", { ...escopo(e), p_token: token })) === true;
    },
    soltar: (e: Escopo, token: string) => rpc("nucleo_soltar", { ...escopo(e), p_token: token }),
    async lerRodada(e: Escopo, rodadaId: string) {
      return (await rpc("nucleo_ler_rodada", { ...escopo(e), p_rodada_id: rodadaId })) as Rodada;
    },
    gravarLeitura: (e: Escopo, eventoId: number, texto: string, semMidia: boolean) =>
      rpc("nucleo_gravar_leitura", { p_client_id: e.clientId, p_evento_id: eventoId, p_texto: texto, p_sem_midia: semMidia }),
    async iniciarExecucao(e: Escopo, rodadaId: string, motor: string, modo: "observa" | "real") {
      return (await rpc("nucleo_iniciar_execucao", { ...escopo(e), p_rodada_id: rodadaId, p_motor: motor, p_modo: modo })) as string;
    },
    encerrarExecucao: (
      id: string,
      r: {
        resultado: "enviou" | "quieta" | "descartada" | "pediu_pessoa" | "falhou";
        motivo?: string | null;
        tokens?: { entrada: number | null; saida: number | null; cache: number | null };
        custo?: number | null;
        agenteId?: string | null;
        copia?: Record<string, unknown> | null;
      },
    ) =>
      rpc("nucleo_encerrar_execucao", {
        p_execucao_id: id,
        p_resultado: r.resultado,
        p_motivo: r.motivo ?? null,
        p_tokens_entrada: r.tokens?.entrada ?? null,
        p_tokens_saida: r.tokens?.saida ?? null,
        p_tokens_cache: r.tokens?.cache ?? null,
        p_custo_usd: r.custo ?? null,
        p_agente_id: r.agenteId ?? null,
        p_copia: r.copia ?? null,
      }),
    passo: (id: string, tipo: "contexto" | "modelo" | "ferramenta" | "conferencia" | "saida", resumo: Record<string, unknown>, ms?: number) =>
      rpc("nucleo_passo", { p_execucao_id: id, p_tipo: tipo, p_resumo: resumo, p_ms: ms === undefined ? null : Math.round(ms) }),
    registrarAcao: (e: Escopo, rodadaId: string, chave: string, tipo: string, resultado: Record<string, unknown>) =>
      rpc("nucleo_registrar_acao", { ...escopo(e), p_rodada_id: rodadaId, p_chave: chave, p_tipo: tipo, p_resultado: resultado }),
    async fecharRodada(
      e: Escopo,
      a: { token: string; versao: number; eventos: number[]; execucaoId: string; partes: NovaParte[]; agenteExtra: boolean },
    ) {
      return (await rpc("nucleo_fechar_rodada", {
        ...escopo(e),
        p_token: a.token,
        p_versao_lida: a.versao,
        p_eventos: a.eventos,
        p_execucao_id: a.execucaoId,
        // A JSON string: an array argument would otherwise be read as a Postgres array.
        p_partes: a.partes,
        p_agente_extra: a.agenteExtra,
      })) as "perdeu_trava" | "repensar" | "pessoa" | "desligada" | "fechada";
    },
    registrarFalha: (e: Escopo, token: string, eventos: number[], esperaMs: number, erro: string, desistir: boolean) =>
      rpc("nucleo_registrar_falha", {
        ...escopo(e),
        p_token: token,
        p_eventos: eventos,
        p_espera_ms: esperaMs,
        p_erro: erro,
        p_desistir: desistir,
      }),
    async abrirPedidoDeFalha(e: Escopo, resumo: string) {
      return (await rpc("nucleo_abrir_pedido_de_falha", { ...escopo(e), p_resumo: resumo })) as number | null;
    },
    pedidoAvisado: (e: Escopo, handoffId: number) =>
      rpc("nucleo_pedido_avisado", { p_client_id: e.clientId, p_handoff_id: handoffId }),
    // R1: the immediate notice gave up (three tries); the company is marked so the
    // owner's central and the company banner say that notices are not arriving.
    avisosFalhando: (e: Escopo) => rpc("nucleo_marcar_avisos_falhando", { p_client_id: e.clientId }),
    async pegarParte() {
      return unico<ParteDaSaida>(await rpc("nucleo_pegar_parte", {})) ?? null;
    },
    async conferirParte(id: number) {
      return (await rpc("nucleo_conferir_parte", { p_parte_id: id })) as "enviar" | "descartar" | "repensar";
    },
    async marcarParte(
      id: number,
      resultado: "aceita" | "recusada" | "desconhecida" | "nao_achada",
      whatsappId?: string | null,
      erro?: string | null,
    ) {
      return unico<{ estado: EstadoDaParte; desistiu: boolean }>(
        await rpc("nucleo_marcar_parte", { p_parte_id: id, p_resultado: resultado, p_whatsapp_id: whatsappId ?? null, p_erro: erro ?? null }),
      )!;
    },
    async pegarDesconhecida() {
      return unico<ParteDaSaida>(await rpc("nucleo_pegar_desconhecida", {})) ?? null;
    },
    async respostasNaHora(e: Escopo) {
      return (await rpc("nucleo_respostas_na_hora", escopo(e))) as number;
    },
    // Phase 3 (plan T3-08 to T3-10): memory context, consolidation job, old search.
    async contarMemorias(e: Escopo) {
      return Number(await rpc("nucleo_memorias_contar", escopo(e)));
    },
    async contextoDaMemoria(e: Escopo, embedding: string | null) {
      return (await rpc("nucleo_contexto_da_memoria", { ...escopo(e), p_embedding: embedding })) as ContextoDaMemoria;
    },
    async consolidarLer(e: Escopo) {
      return (await rpc("nucleo_consolidar_ler", escopo(e))) as LeituraDaConsolidacao;
    },
    async consolidacoesDevidas(limite = 3) {
      return lista<{ client_id: string; phone: string; consolidada_ate: number; novas: number }>(
        await rpc("nucleo_consolidacoes_devidas", { p_limite: limite }),
      );
    },
    async consolidarGravar(a: {
      escopo: Escopo;
      modo: string;
      de: number;
      ate: number;
      memorias: unknown[];
      pendencias: unknown[];
      resolver: number[];
      resumoTexto: string | null;
      resumoAte: number | null;
      tokens: { entrada: number | null; cache: number | null; saida: number | null };
      custoUsd: number | null;
      ms: number;
      teto: boolean;
    }) {
      return (await rpc("nucleo_consolidar_gravar", {
        ...escopo(a.escopo),
        p_modo: a.modo,
        p_de: a.de,
        p_ate: a.ate,
        p_memorias: a.memorias,
        p_pendencias: a.pendencias,
        p_resolver: a.resolver,
        p_resumo_texto: a.resumoTexto,
        p_resumo_ate: a.resumoAte,
        p_tokens_entrada: a.tokens.entrada,
        p_tokens_cache: a.tokens.cache,
        p_tokens_saida: a.tokens.saida,
        p_custo_usd: a.custoUsd,
        p_ms: Math.round(a.ms),
        p_teto: a.teto,
      })) as { gravou: boolean; motivo?: string; memorias?: number; resumo?: boolean; teto?: boolean };
    },
    async consolidarFalhou(a: {
      escopo: Escopo;
      modo: string;
      de: number;
      ate: number | null;
      tentativas: number;
      erro: string;
      ms?: number | null;
      tokens?: { entrada: number | null; cache: number | null; saida: number | null };
      custoUsd?: number | null;
    }) {
      return (await rpc("nucleo_consolidar_falhou", {
        ...escopo(a.escopo),
        p_modo: a.modo,
        p_de: a.de,
        p_ate: a.ate,
        p_tentativas: a.tentativas,
        p_erro: a.erro,
        p_ms: a.ms ?? null,
        p_tokens_entrada: a.tokens?.entrada ?? null,
        p_tokens_cache: a.tokens?.cache ?? null,
        p_tokens_saida: a.tokens?.saida ?? null,
        p_custo_usd: a.custoUsd ?? null,
      })) as { estado: string; proxima_em: string };
    },
    consolidarPulou: (e: Escopo, modo: string, de: number, ate: number) =>
      rpc("nucleo_consolidar_pulou", { ...escopo(e), p_modo: modo, p_de: de, p_ate: ate }),
    async apagarMemoria(e: Escopo, id: number) {
      return (await rpc("nucleo_apagar_memoria", { ...escopo(e), p_id: id })) as { apagou: boolean };
    },
    async apagarMemorias(e: Escopo) {
      return Number(await rpc("nucleo_apagar_memorias", escopo(e)));
    },
    async apagarMemoriasDeSaude(clientId: string) {
      return Number(await rpc("nucleo_apagar_memorias_de_saude", { p_client_id: clientId }));
    },
    async buscarConversaAntiga(e: Escopo, texto: string, antesDe: number | null, limite = 5) {
      return lista<{
        id: number;
        phone: string;
        user_message: string | null;
        bot_message: string | null;
        message_type: string | null;
        created_at: string | null;
      }>(await rpc("nucleo_buscar_conversa_antiga", { ...escopo(e), p_texto: texto, p_antes_de: antesDe, p_limite: limite }));
    },
  };
}
export type Dados = ReturnType<typeof criarDados>;
