import "server-only";
import type { NucleoDoTurno } from "@/lib/turno-do-nucleo";
import type { Conhecimento } from "@/features/nucleo/regras/conhecimento";
import { createServiceClient } from "@/lib/supabase/service";
import { type BusinessHours } from "@/lib/agent-prompt";
import {
  agenteCompila,
  agentePodeAgendar,
  escolherAgente,
  personaDoAgente,
  TETO_DA_ORIGEM_MS,
  type AgenteDaCampanha,
  type AgenteEscolhido,
} from "@/lib/agente-do-turno";
import { agenteNoAviso } from "@/lib/agentes";
import { horarioCadastrado } from "@/lib/horarios";
import { motivoDoPedido, rotuloDoMotivo } from "@/lib/motivos";
import { atualizacaoDoPedido, avisoDoPedidoAberto, entraNaFila, type PedidoEmAberto } from "@/lib/fila-de-pedidos";
import {
  runAgent,
  type AgentOutput,
  type ChatTurn,
  type TurnUsage,
} from "@/lib/agent";
import { applyGuardrail } from "@/lib/guardrail";
import { embedTexts, toVector } from "@/lib/rag";
import { nextIaStage } from "@/lib/pipeline";
import { accessState } from "@/lib/billing";
import { after } from "next/server";
import { enviarAvisoAoTime } from "@/lib/aviso-envio";
import {
  avisoComAgente,
  ehNumeroDeAvisos,
  telefoneImpossivel,
  textoDoAviso,
  textoDoAvisoDeLeadDaCampanha,
} from "@/lib/avisos";
import { nomeDoContato } from "@/lib/inbox";
import { diaMesHoraSP } from "@/lib/fuso";
import {
  avisoPendente,
  estadoDoConsumo,
  limiteDaEmpresa,
  mesSP,
  tokensUsados,
} from "@/lib/custo-ia";
import {
  agendarAvisoDeConsumo,
  lerConsumoDoMes,
  somarConsumoDoTurno,
  type ConsumoDoMes,
} from "@/lib/consumo-ia";
import {
  comEnvioDaCampanha,
  ehMidiaDaIa,
  MIDIA_DA_IA,
  OR_DO_TIPO_DA_RESPOSTA_DA_IA,
  semLoteAtual,
} from "@/lib/mensagem";
import {
  SAIDA_DA_AGENDA_VAZIA,
  TEXTO_PEDE_DIA_E_PERIODO,
  textoPedeDia,
  textoPedePeriodo,
  travaSemAgenda,
  blocoDaAgenda,
  consultaDeSeguranca,
  consultaBarradaNaAbertura,
  saidaComODiaDaPessoa,
  decidirAgenda,
  horarioDaAgenda,
  diaDaSaida,
  diaFalado,
  periodoDe,
  preferenciaDoHorario,
  quandoFalado,
  textoDaConsulta,
  textoDoAvisoDaAgenda,
  textosDaEscalada,
  type AgendaConfig,
  type AgendamentoDaPessoa,
  type ServicoDaAgenda,
} from "@/lib/agenda";
import {
  agendaDoTurno,
  cancelarAgendamento,
  marcarAgendamento,
  ocupadosDoDia,
  remarcarAgendamento,
} from "@/lib/agenda-servidor";
import type {
  TurnDiagnostics,
  RagMatchDiag,
  PersonaOrigem,
} from "@/lib/agent-diagnostics";
import { blocoDeOrigem, respondeuSair, type OrigemDaCampanha } from "@/features/campanhas/regras";
import { origemDaCampanha } from "@/features/campanhas/server/origem";
import {
  blocoDoRobo,
  decisaoDoTurno,
  ehFraseDeNaoEntendi,
  ehPrimeiraRespostaAoEnvio,
  type DecisaoDoRobo,
} from "@/lib/resposta-automatica";
import {
  blocoDeMidias,
  catalogoDasLinhas,
  chavesParaOModelo,
  escolherMidia,
  marcaDeMidiaEnviada,
  MAX_MIDIAS_DA_EMPRESA,
  midiasDisponiveis,
  type MidiaDoCatalogo,
  type MidiaDoTurno,
} from "@/lib/midias";
import { liberadoParaOAgente, liberadosDaLigacao } from "@/lib/acesso-do-agente";
import { envDoServidor } from "@/lib/env";
import { chegouAoTeto, JANELA_DO_TETO_MS, resumoDoTeto, TETO_DE_RESPOSTAS_POR_HORA } from "@/lib/teto-de-respostas";
import { paraJson } from "@/lib/json";
import {
  coletorDeFalhas,
  semDadosDoContato,
  mensagemDoErro,
  type AnotarFalha,
  type AnotarFalhaTardia,
} from "@/lib/falhas-do-turno";

// Orquestração de um turno do agente. STATELESS por turno; reaproveitável pelas
// duas rotas: /api/agent (n8n, autenticado pelo segredo) e a bancada de teste
// (playground, dono-only) em modo dryRun. Devolve { output, diagnostics }.
//
// dryRun = true: não persiste NADA (nem chat_messages, nem qualificação, nem
// move o card). O histórico e o estágio atual vêm do chamador (o playground os
// mantém do lado dele e reseta quando quiser). RAG e modelo rodam de verdade
// (são só leitura), então o diagnóstico reflete o comportamento real.

// Quantas linhas de chat_messages carregar de contexto (produção). Cada linha
// tem user + bot, então ~10 linhas equivalem à janela de 20 mensagens.
// ⚠️ Era 10 quando uma linha era "pergunta + resposta". Desde 30/09/2026 cada
// mensagem recebida é uma linha e a resposta é outra, então 24 linhas cobrem
// mais ou menos o mesmo tanto de conversa que as 10 antigas.
const HISTORY_ROWS = 24;
const MAX_TURN_CHARS = 2000;
const RAG_PREVIEW_CHARS = 240;

// Erro do turno com status HTTP para a rota mapear. Falha do modelo continua
// sendo AgentError (a rota mapeia para 502).
export class TurnError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
    this.name = "TurnError";
  }
}

export interface ProcessTurnParams {
  /** Only the agent core passes this (lib/turno-do-nucleo.ts). */
  nucleo?: NucleoDoTurno;
  clientId: string;
  phone: string;
  message: string;
  apiKey: string;
  dryRun?: boolean;
  // Só no dryRun: histórico, estágio e orientação simulados vêm do chamador
  // (playground), sem tocar chat_messages / conversations.
  history?: ChatTurn[];
  currentStage?: string | null;
  stageSource?: string | null;
  instruction?: string | null;
  /**
   * Persona a usar NO LUGAR da que está salva em `clients.persona`.
   *
   * Existe para a bancada de teste dentro do `/agente` poder provar a
   * configuração que a pessoa está EDITANDO, sem salvar. Salvar já é publicar
   * (o n8n lê `clients.persona` ao vivo), então testar salvando significa mexer
   * no agente que está atendendo cliente de verdade.
   *
   * **Honrado SÓ no dryRun**, e a guarda é aqui e não na rota: uma persona que
   * chega de fora nunca pode atender no WhatsApp, mesmo que alguém erre a rota
   * um dia. Quem monta a persona é o servidor (o rabo da base é recolado lá),
   * então isto já chega compilado.
   */
  personaOverride?: string | null;
  /**
   * Hora fixa do turno (ISO), SÓ em `dryRun` (01/10/2026). Existe para a
   * bateria de testes provar as regras de data e horário ("às 22h, 18h de hoje
   * já passou") com o mesmo resultado a qualquer hora do dia. Em produção é
   * ignorada: o atendimento sempre usa o relógio de verdade.
   */
  agoraTeste?: string | null;
  /**
   * Horário da configuração EM EDIÇÃO (bancada no modo guiado), SÓ em `dryRun`,
   * pelo mesmo motivo do `personaOverride`: testar o horário que a pessoa está
   * mexendo sem salvar. `undefined` = usa o cadastrado no tenant.
   */
  horarioOverride?: BusinessHours | null;
  /**
   * Agenda ligada de teste (config e serviços), SÓ em `dryRun` (29/10/2026):
   * a suíte paga conversa com a agenda sem ligar a de um tenant real. Lê os
   * ocupados do tenant de verdade e não grava nada (dryRun).
   */
  agendaOverride?: { config: AgendaConfig; servicos: ServicoDaAgenda[] };
  /**
   * Agenda DESLIGADA, SÓ em `dryRun` (01/12/2026): as suítes pagas que supõem empresa sem
   * agenda (`e2e/horarios.ia.spec.ts`) não dependem da agenda gravada no tenant.
   */
  semAgenda?: boolean;
  /**
   * TURNO DE RETOMADA (27/09/2026, pedido do dono): o time orientou um pedido
   * de ajuda e a IA responde NA HORA, sem esperar o cliente escrever de novo.
   * `message` é ignorada (não existe mensagem nova) e a orientação vem daqui,
   * não de `pending_instruction`. Em produção quem chama é
   * `POST /api/conversations/orientar`, que já fechou o pedido e envia a resposta;
   * no dryRun, a bancada de teste (29/09/2026), que mostra o pedido de ajuda na
   * conversa de teste e deixa o dono orientar como faria no atendimento.
   */
  retomada?: { instruction: string } | null;
  /**
   * Só no dryRun: os pedidos de ajuda ainda abertos NA CONVERSA DE TESTE (a
   * bancada guarda do lado dela). Em produção a lista sai da tabela `handoffs`.
   */
  pedidosAbertos?: string[];
  /**
   * Só no dryRun: a origem de campanha da conversa de teste (o script de ensaio
   * do prompt, `scripts/ensaio-do-prompt.mjs`), para a seção ORIGEM DESTE
   * CONTATO; o envio no histórico vem no `history`, como a bancada manda o resto.
   * Em produção sai das tabelas de prospecção (`origemDaCampanha`).
   */
  origemOverride?: OrigemDaCampanha | null;
  /**
   * Só no dryRun: as chaves das mídias já enviadas na conversa de teste (o
   * script de ensaio guarda do lado dele). Em produção saem de `chat_messages`
   * (`message_type = 'midia_ia'`).
   */
  midiasEnviadas?: string[];
  /**
   * Só no dryRun: um catálogo de mídias de teste no lugar de `agent_midias`
   * (o script de ensaio, `--midias`). Passa pela mesma validação
   * (`catalogoDasLinhas`).
   */
  catalogoOverride?: Parameters<typeof catalogoDasLinhas>[1];
  /**
   * Só no dryRun, com `origemOverride`: quanto tempo depois da nossa última
   * mensagem a atual chegou (ms), para o script de ensaio provar a trava do robô
   * (`lib/resposta-automatica.ts`). Sem ele, 30 min: fora da janela da primeira
   * resposta (120 s) e da janela rápida.
   */
  intervaloDaRespostaMs?: number;
  /**
   * Só no dryRun, com `origemOverride`: o turno já pediu uma pessoa a um robô nesta conversa
   * de teste (o script de ensaio guarda do lado dele). Em produção sai de `agent_turns.robo`.
   */
  roboJaPediuPessoa?: boolean;
  /**
   * Só no dryRun (bancada, 27/11/2026): o agente extra em teste, no lugar do resolvedor.
   * O prompt dele (sem configuração em edição), as regras e "Pode marcar na agenda"
   * valem como num turno de verdade desse agente.
   */
  agenteDaBancada?: AgenteDaCampanha | null;
}

/**
 * Texto que vale alguma coisa, ou nada. Colunas de `clients` chegam como
 * `unknown` do Supabase, e o cuidado é sempre o mesmo: string em branco é tão
 * ausente quanto `null`, e persona ou nome só de espaço não pode virar prompt.
 */
const texto = (v: unknown): string | null =>
  typeof v === "string" && v.trim() ? v : null;

// A persona é MONTADA A CADA TURNO a partir da configuração (17/09/2026), pelo
// agente escolhido: `personaDoAgente` (lib/agente-do-turno.ts) guarda o caminho de
// sempre do padrão (`clients.persona` é registro e QUEDA) e o do agente extra.
// ⚠️ O preço da decisão, que é real: mudança na base entra em produção para
// todos os tenants na mensagem seguinte, sem revisão. O portão combinado com o
// dono é `npm run test:e2e:ia` verde antes de subir deploy que mexa na base.

/**
 * Quanto o turno espera uma sequência de campanha terminar de sair (a rota tem 60 s).
 * 25 s desde 02/12/2026 (eram 40 s): espera mais modelo cabem nos 60 s da rota.
 */
const ESPERA_DA_SEQUENCIA_MS = 25_000;

/** Espera a promessa até `ms`; depois disso, "lento" (a promessa segue valendo para quem aguardar depois). */
async function comTeto<T>(p: Promise<T>, ms: number): Promise<T | "lento"> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const teto = new Promise<"lento">((ok) => {
    timer = setTimeout(() => ok("lento"), ms);
  });
  try {
    return await Promise.race([p, teto]);
  } finally {
    clearTimeout(timer);
  }
}

export async function processTurn(
  params: ProcessTurnParams
): Promise<{
  output: AgentOutput;
  diagnostics: TurnDiagnostics;
  midia?: MidiaDoTurno | null;
  /** Only for the agent core: what the model call cost. */
  uso?: { model: string; usage: Awaited<ReturnType<typeof runAgent>>["usage"] };
}> {
  const { clientId, phone, apiKey } = params;
  const dryRun = params.dryRun === true;
  const retomada = params.retomada?.instruction?.trim() ? params.retomada : null;
  const message = retomada ? "" : params.message;
  const nucleo = params.nucleo;
  const svc = nucleo?.svc ?? createServiceClient();
  const t0 = Date.now();
  // FALHAS DO TURNO (01/12/2026, agente sólido A, lib/falhas-do-turno.ts): cada etapa
  // que degrada de propósito anota aqui; `registrarTurno` grava em `agent_turns.falhas`
  // e no diagnóstico devolvido. Nada fica só no console.
  const reg: RegistroDoTurno = { falhas: coletorDeFalhas(), id: null };
  const anotar = reg.falhas.anotar;
  const tarde = anotarTardia(reg);

  // Configuração do tenant. A persona é MONTADA NA LEITURA (ver
  // `personaDoTenant`), então o que importa aqui é `agent_config` +
  // `prompt_mode`; `persona` vem junto porque é a queda. As colunas de
  // assinatura vêm no mesmo select para o gate abaixo.
  // O mês de uso de IA (P1 item 6) é lido JUNTO, no mesmo Promise.all: a
  // checagem do teto não acrescenta ida e volta ao turno. O mês é o de São
  // Paulo, pelo relógio de verdade (nunca `agoraTeste`).
  const mes = mesSP(Date.now());
  // A ORIGEM DE CAMPANHA começa JUNTO com o tenant (27/11/2026): ela decide quem
  // atende (`escolherAgente`, lib/agente-do-turno.ts) antes da chave do agente, e é
  // a mesma promessa que a trava do robô e a seção ORIGEM aguardam lá embaixo, como
  // antes. Best-effort: falhar só tira a seção e deixa o padrão atendendo. No dryRun
  // a origem vem do chamador.
  const lerOrigem = () =>
    origemDaCampanha(svc, clientId, phone, anotar).then(
      (o) => ({ o, erro: null }),
      // Anotada uma vez, onde a origem é usada (`origem`), e em `origem_erro` como antes.
      (e: unknown) => ({ o: null, erro: mensagemDoErro(e) })
    );
  let origemP: Promise<{ o: OrigemDaCampanha | null; erro: string | null }> | null = dryRun ? null : lerOrigem();
  const [{ data: client, error: clientErr }, doMes] = await Promise.all([
    svc
      .from("clients")
      .select(
        "persona, agent_config, agenda_config, prompt_mode, regras_salvas, name, subscription_status, trial_ends_at, grace_until, agent_published_at, agent_enabled, notify_group_jid, evolution_instance, ia_limite_tokens, billing_plan, vitalicio_desde, bloqueado_em, desativada_em, nucleo_conhecimento_novo"
      )
      .eq("id", clientId)
      .maybeSingle(),
    lerConsumoDoMes(svc, clientId, mes, anotar),
  ]);
  if (clientErr) throw new TurnError(500, "falha ao carregar o tenant");
  if (!client) throw new TurnError(404, "tenant não encontrado");
  const avisos = (client.notify_group_jid as string | null) ?? null;

  // Gate de assinatura no servidor. Vem ANTES do modelo e do retrieval de
  // propósito: conta bloqueada não gasta token nosso e o agente fica em silêncio
  // (o nó do n8n recebe 402 e nada é enviado nem gravado). O layout do app cobre
  // as telas; este é o caminho que o n8n usa sem passar por layout nenhum.
  const access = accessState(
    {
      subscription_status: (client.subscription_status as string) ?? "",
      trial_ends_at: (client.trial_ends_at as string | null) ?? null,
      grace_until: (client.grace_until as string | null) ?? null,
      vitalicio_desde: client.vitalicio_desde,
      bloqueado_em: client.bloqueado_em,
      desativada_em: client.desativada_em,
    }
  );
  // CONTA DESATIVADA pelo dono do produto (central "Clientes", aba Ações): o tipo
  // `desativado` de `accessState` vem antes de tudo, e a IA para ANTES de
  // qualquer outro gate, também na bancada, sem gastar nada. Mesmo silêncio dos
  // outros gates (200, mensagens vazias): o n8n segue gravando o que chega, e
  // nada se apaga até o "Apagar de vez".
  if (access.kind === "desativado") {
    const t = silentTurn(t0, { contaDesativada: true });
    await logTurn(svc, {
      reg,
      clientId,
      phone,
      dryRun,
      diagnostics: t.diagnostics,
      messagesSent: 0,
      silenced: "desativada",
      model: null,
      usage: null,
    });
    return t;
  }

  // O NÚMERO DE AVISOS NUNCA É ATENDIDO (29/09/2026, docs/plano-avisos.md). O
  // aviso de pedido de ajuda sai do número do agente para o número do time; se
  // alguém do time responder por ali, a troca chega aqui como se fosse um
  // cliente, e sem esta regra a IA atenderia o próprio time. Vem ANTES dos
  // outros gates: não importa se a conta está em dia, esse número nunca é
  // conversa. Grupo nunca cai aqui (o n8n recusa `@g.us` no nó `Rotas`).
  if (!dryRun && ehNumeroDeAvisos(phone, avisos)) {
    const t = silentTurn(t0, { numeroDeAvisos: true });
    await logTurn(svc, {
      reg,
      clientId,
      phone,
      dryRun,
      diagnostics: t.diagnostics,
      messagesSent: 0,
      silenced: "numero_de_avisos",
      model: null,
      usage: null,
    });
    return t;
  }

  // DOIS gates, mesma resposta: turno silencioso, 200 e NÃO erro. O n8n segue o
  // fluxo e GRAVA a mensagem que o cliente mandou, então a conversa continua
  // aparecendo no inbox (como um WhatsApp Web aberto) e nada se perde. O que
  // para é o trabalho: nada de modelo, nada de RAG, nada de token gasto, nada de
  // qualificação nem de card se movendo.
  //
  // 1. Assinatura não está em dia (decisão de produto: em vez de derrubar a
  //    execução do n8n com erro, a IA emudece e as mensagens seguem chegando).
  // 2. Agente não publicado. Vale só fora do dryRun: o playground TEM que
  //    funcionar antes de publicar, senão o passo "testar" seria impossível.
  // Os dois silêncios também são registrados: "quantas mensagens chegaram
  // enquanto o agente estava pausado" é informação que o dono quer ver, e custa
  // uma linha (não houve chamada ao modelo).
  if (access.blocked) {
    const t = silentTurn(t0, { subscriptionBlocked: true });
    await logTurn(svc, {
      reg,
      clientId,
      phone,
      dryRun,
      diagnostics: t.diagnostics,
      messagesSent: 0,
      silenced: "assinatura",
      model: null,
      usage: null,
    });
    return t;
  }
  // QUEM ATENDE (27/11/2026, docs/adr/2026-11-27-turn-agent-resolver.md): o agente da
  // campanha que fez o contato nascer, senão o padrão. A leitura da origem tem teto
  // (`TETO_DA_ORIGEM_MS`): lenta ou falha, o padrão atende este turno; a mesma
  // promessa segue valendo para a trava e a ORIGEM lá embaixo.
  let lida = origemP ? await comTeto(origemP, TETO_DA_ORIGEM_MS) : null;
  // ROBÔ NO MEIO DA SEQUÊNCIA (02/12/2026, dono): com a sequência ainda saindo, a regra da
  // primeira resposta (`decisaoDoTurno`: 120 s do envio, nada nosso antes, sem áudio, cara
  // de automação) já vale para o lote, então roda ANTES da espera. Robô = silêncio na hora,
  // sem espera e sem modelo (o silêncio sai depois das chaves, lá embaixo). SÓ com a
  // sequência saindo: uma resposta depois dela é atendida como sempre. Uma leitura a mais do
  // histórico, só neste caso; falhar aqui é falhar a leitura do histórico (o turno cai,
  // como cairia lá embaixo).
  let roboNaSequencia = false;
  if (!retomada && lida && lida !== "lento" && lida.o?.enviando) {
    const { data: cedo, error: cedoErr } = await svc
      .from("chat_messages")
      .select("user_message, bot_message, created_at, media_url, message_type")
      .eq("client_id", clientId)
      .eq("phone", phone)
      .order("created_at", { ascending: false })
      .limit(HISTORY_ROWS);
    if (cedoErr) throw new TurnError(500, "falha ao carregar o histórico");
    const linhas = comEnvioDaCampanha(cedo ?? [], lida.o, HISTORY_ROWS);
    const lote = linhas.length - semLoteAtual(linhas, Date.now(), message).length;
    roboNaSequencia = decisaoDoTurno(linhas, lote, lida.o.enviadoEm) === "silenciar";
  }
  // A SEQUÊNCIA AINDA SAINDO (27/11/2026, dono): quem responde no meio dela espera a
  // sequência acabar antes do modelo, relendo a origem, no máximo `ESPERA_DA_SEQUENCIA_MS`
  // (a rota tem 60 s). Passou disso, atende assim mesmo: nunca silêncio.
  for (let esperou = 0; !roboNaSequencia && lida && lida !== "lento" && lida.o?.enviando && esperou < ESPERA_DA_SEQUENCIA_MS; esperou += 4_000) {
    await new Promise((ok) => setTimeout(ok, 4_000));
    origemP = lerOrigem();
    lida = await origemP;
  }
  const leitura = lida === "lento" ? null : lida;
  // Na bancada o dono escolhe o agente testado ("campanha": é como ele atenderia o lead).
  const escolhido: AgenteEscolhido =
    dryRun && params.agenteDaBancada
      ? { extra: params.agenteDaBancada, motivo: "campanha" }
      : escolherAgente({
          clientId,
          origem: leitura?.o ?? null,
          lento: lida === "lento",
          erro: !!leitura?.erro,
          compila: agenteCompila,
        });
  const agenteDoTurno = { id: escolhido.extra?.id ?? null, motivo: escolhido.motivo };

  // Duas condições, um silêncio: nunca foi ao ar (`agent_published_at` nulo) ou
  // está desligado na chave. São colunas separadas de propósito: a primeira é o
  // marco do onboarding e nunca é limpa, a segunda é o switch da tela. `!== false`
  // porque a coluna é NOT NULL default true, e na dúvida atender é melhor que
  // emudecer quem já estava no ar. A chave é a do agente ESCOLHIDO (dono, D8): o
  // padrão usa `clients.agent_enabled`; um extra só é escolhido ligado
  // (`escolherAgente`), então desligar o padrão silencia só quem cai nele.
  const desligado = !client.agent_published_at || (!escolhido.extra && client.agent_enabled === false);
  if (!dryRun && desligado) {
    const t = silentTurn(t0, { notPublished: true, agente: agenteDoTurno });
    await logTurn(svc, {
      reg,
      clientId,
      phone,
      dryRun,
      diagnostics: t.diagnostics,
      messagesSent: 0,
      silenced: "nao_publicado",
      model: null,
      usage: null,
    });
    return t;
  }

  // O robô que respondeu no meio da sequência (lá em cima): silêncio, com o agente da
  // campanha. `robo = silencio` faz o cron contar o lead como "Robô", nunca "respondeu".
  // Não é `pediu_pessoa`: a próxima mensagem do robô depois da sequência ainda ganha o
  // turno que pede uma pessoa, uma vez.
  if (roboNaSequencia) {
    const t = silentTurn(t0, { respostaAutomatica: "silenciar", agente: agenteDoTurno, robo: "silencio" });
    await logTurn(svc, {
      reg,
      clientId,
      phone,
      dryRun,
      diagnostics: t.diagnostics,
      messagesSent: 0,
      silenced: "resposta_automatica",
      model: null,
      usage: null,
      robo: "silencio",
    });
    return t;
  }

  // TETO DE IA DO MÊS (P1 item 6, docs/plano-custo-ia.md). Mesmo silêncio da
  // chave do agente, ANTES do modelo e do RAG: nada de token gasto. Vale também
  // na bancada (dryRun), porque o teste gasta o mesmo token (decisão do dono,
  // 13/10/2026). Custo no caminho do turno: UMA leitura pela chave primária de
  // `consumo_ia_mensal`, lida junto com o tenant lá em cima. Leitura que falha
  // ATENDE (`null`): emudecer a empresa por um erro de leitura seria pior que
  // passar do teto por um turno.
  const limite = limiteDaEmpresa(client.ia_limite_tokens, client.billing_plan);
  if (doMes && estadoDoConsumo(tokensUsados(doMes), limite) === "parado") {
    const t = silentTurn(t0, { limiteIa: true, agente: agenteDoTurno });
    await logTurn(svc, {
      reg,
      clientId,
      phone,
      dryRun,
      diagnostics: t.diagnostics,
      messagesSent: 0,
      silenced: "limite_ia",
      model: null,
      usage: null,
      mes,
    });
    // O aviso de 100% PENDENTE sai também daqui (cobre o teto que o admin
    // BAIXOU abaixo do uso, e a bancada que cruzou a linha sem poder avisar).
    // Já avisado, nada é escrito: a marca veio na leitura.
    if (avisoPendente("parado", doMes) && !nucleo?.semAvisos) {
      agendarAvisoDeConsumo({
        clientId,
        empresa: texto(client.name) ?? "",
        phone,
        dryRun,
        mes,
        nivel: "parado",
        usados: tokensUsados(doMes),
        limite,
        instancia: client.evolution_instance ?? null,
        destino: avisos,
        anotar: tarde,
      });
    }
    return t;
  }

  // Mídias do agente (lib/midias.ts): o catálogo e as já enviadas nesta conversa
  // correm junto com o resto do turno, só depois dos gates (turno silenciado não
  // gasta leitura). Best-effort: falhar só tira as mídias.
  const midiasP =
    dryRun && params.catalogoOverride
      ? Promise.resolve({ catalogo: catalogoDasLinhas(clientId, params.catalogoOverride), enviadas: params.midiasEnviadas ?? [] })
      : lerMidias(svc, clientId, phone, dryRun ? (params.midiasEnviadas ?? []) : null, anotar, agenteDoTurno.id);

  // ⚠️ O CADASTRADO, nunca o padrão: sem horário salvo o calendário sai só
  // com datas (`horarioCadastrado`). O avançado também tem horário salvo
  // (`agent_config.hours`, gravado à parte do prompt).
  const horasDoTurno =
    dryRun && params.horarioOverride !== undefined
      ? params.horarioOverride
      : horarioCadastrado(client.agent_config);
  const agoraDoTurno =
    dryRun && params.agoraTeste && Number.isFinite(Date.parse(params.agoraTeste))
      ? new Date(params.agoraTeste)
      : undefined;

  // AGENDA PRÓPRIA (28/10/2026, lib/agenda.ts): com a agenda ligada, o turno
  // leva o contrato `### AGENDA` (serviços e agendamentos da pessoa, sem
  // horários: quem oferece, no máximo 3, é o código depois do dia e período).
  // Sem migration, sem horário ou desligada: `null`, e o turno segue como antes.
  const agoraMsAgenda = (agoraDoTurno ?? new Date()).getTime();
  // A suíte paga (`e2e/agenda.ia.spec.ts`) manda a agenda no corpo, SÓ em
  // dryRun, para conversar com a agenda ligada sem mexer na de um tenant real.
  const agendaTeste = dryRun ? params.agendaOverride : undefined;
  const horasDaAgendaTeste = agendaTeste ? horarioDaAgenda(agendaTeste.config, horasDoTurno) : null;
  // Um agente extra sem "Pode marcar na agenda" segue o caminho de hoje de uma
  // empresa sem agenda (nem leitura): sem contrato `### AGENDA`, sem `agendar`.
  const agenda = !agentePodeAgendar(escolhido.extra) || (dryRun && params.semAgenda === true)
    ? null
    : agendaTeste && horasDaAgendaTeste && agendaTeste.servicos.length > 0
      ? { ...agendaTeste, daPessoa: [], hours: horasDaAgendaTeste, atendimento: horasDoTurno }
      : await agendaDoTurno({
          svc,
          clientId,
          phone,
          agora: agoraMsAgenda,
          hours: horasDoTurno,
          configGravada: client.agenda_config,
          anotar,
        });

  // Persona em edição (bancada dentro do /agente) tem precedência, mas SÓ no
  // dryRun: fora dele a única fonte é o banco.
  const emEdicao = dryRun ? texto(params.personaOverride) : null;
  // ⚠️ A ORIGEM da persona entra no diagnóstico, e não é enfeite: as quedas de
  // `personaDoTenant` são silenciosas por construção (servir o prompt antigo é
  // melhor que emudecer), e sem registrar isso uma regressão em que TODO tenant
  // volta para a persona salva seria invisível. "salva" em produção é ALARME.
  // A agenda ligada (e valendo para este turno) muda o prompt: o objetivo
  // "Agendar" antigo saiu (decisão do dono, 28/10/2026).
  // O padrão monta da linha de `clients` pelo código de antes (Tony idêntico); o
  // extra, da linha dele em `agentes` (`personaDoAgente`, lib/agente-do-turno.ts).
  const doTenant = emEdicao ? null : personaDoAgente({ padrao: client, extra: escolhido.extra }, agenda !== null);
  const persona = emEdicao ?? doTenant!.persona;
  if (doTenant?.erro) anotar("persona", doTenant.erro);
  if (doTenant?.erroDoExtra) anotar("agente_extra", doTenant.erroDoExtra);
  const personaOrigem: PersonaOrigem = emEdicao ? "override" : doTenant!.origem;

  // Histórico: no dryRun vem do chamador (playground); em produção sai de
  // chat_messages (escopo client_id + phone). A mensagem atual ainda não está
  // salva (o n8n grava depois), então o histórico é só o passado.
  // Orientação do operador (handoff coach): no dryRun vem do chamador; em
  // produção sai de conversations.pending_instruction e é consumida uma vez.
  let history: ChatTurn[];
  let instruction: string | null;
  // Handoff já aberto nesta conversa (conversations.handoff_at). Serve para NÃO
  // sobrescrever o primeiro handoff em aberto: é o primeiro que dá a espera real
  // ("esperando há 6h"); o último só troca o resumo.
  let handoffAt: string | null = null;
  // Pedidos de ajuda ainda abertos, do mais antigo para o mais novo (a fila).
  let abertos: PedidoEmAberto[] = [];
  let resolvidos: string[] = [];
  // A campanha que abriu esta conversa, se houve (`### ORIGEM DESTE CONTATO`).
  let origem: OrigemDaCampanha | null = null;
  // A conversa de campanha caiu num robô de menu (`decisaoDoTurno`): "atender" é o turno normal.
  let robo: DecisaoDoRobo = "atender";
  // A leitura da origem falhou (best-effort): o motivo vai ao diagnóstico do turno.
  // De 07 a 23/11/2026 ela falhou em TODO turno só no console, e a trava nunca rodou.
  let origemErro: string | null = null;
  // A primeira resposta de uma pessoa a um envio de campanha: o aviso ao dono.
  let primeiraAoEnvio = false;
  // Já pediu uma pessoa ao robô depois deste envio? E as respostas da IA na última hora
  // (o teto)? Fora do dryRun as duas vêm no MESMO lote de leituras do histórico.
  let jaPediuLido = false;
  let respostasDaHora: number | null = null;
  // O lote de agora tem áudio? (a frase "não entendi" vale para áudio: é sempre pessoa)
  let audioNoLote = /\[Áudio/.test(message);
  if (dryRun) {
    // O histórico do chamador já traz o envio (o script de ensaio o põe primeiro).
    origem = params.origemOverride ?? null;
    history = sanitizeHistory(params.history);
    if (origem && !retomada) {
      const ensaio = linhasDeEnsaio(history, message, params.intervaloDaRespostaMs);
      // O envio é a linha mais antiga (o script o põe primeiro), com a hora inventada do ensaio.
      const envio = ensaio[ensaio.length - 1];
      robo = decisaoDoTurno(ensaio, 1, envio?.bot_message ? envio.created_at : null);
    }
    instruction = retomada
      ? retomada.instruction.trim()
      : typeof params.instruction === "string" && params.instruction.trim()
        ? params.instruction.trim()
        : null;
    abertos = (Array.isArray(params.pedidosAbertos) ? params.pedidosAbertos : [])
      .filter((t): t is string => typeof t === "string" && t.trim() !== "")
      .slice(0, 10)
      .map((summary, i) => ({ id: -1 - i, summary: summary.slice(0, 500), motivo: null }));
  } else {
    // As leituras do turno de uma vez: histórico, conversa, pedidos já fechados
    // (`pedidosResolvidos`, best-effort), a fila aberta e a origem de campanha
    // (best-effort: falhar ali só tira a seção, nunca o atendimento).
    const [
      { data: rows, error: histErr },
      { data: conv, error: convErr },
      { data: pedidos, error: pedErr },
      { data: fila, error: filaErr },
      daCampanha,
      jaPediu,
      respostas,
    ] = await Promise.all([
      // Phase 3 (TD6): with a summary the core history is every message newer
      // than the summary watermark, capped; absent the hook, today's 24 rows.
      (() => {
        const janela = nucleo?.janelaDoHistorico;
        if (!janela) {
          return svc
            .from("chat_messages")
            .select("user_message, bot_message, created_at, media_url, message_type")
            .eq("client_id", clientId)
            .eq("phone", phone)
            .order("created_at", { ascending: false })
            .limit(HISTORY_ROWS);
        }
        let consulta = svc
          .from("chat_messages")
          .select("id, user_message, bot_message, created_at, media_url, message_type")
          .eq("client_id", clientId)
          .eq("phone", phone);
        if (janela.aposMensagemId != null) consulta = consulta.gt("id", janela.aposMensagemId);
        return consulta.order("created_at", { ascending: false }).limit(janela.limite);
      })(),
      svc
        .from("conversations")
        .select("pending_instruction, handoff_at")
        .eq("client_id", clientId)
        .eq("phone", phone)
        .maybeSingle(),
      svc
        .from("handoffs")
        .select("summary, closed_at")
        .eq("client_id", clientId)
        .eq("phone", phone)
        .not("closed_at", "is", null)
        .order("closed_at", { ascending: false })
        .limit(HISTORY_ROWS),
      svc
        .from("handoffs")
        .select("id, summary, motivo, avisado_em")
        .eq("client_id", clientId)
        .eq("phone", phone)
        .is("closed_at", null)
        .order("opened_at", { ascending: true }),
      // A MESMA leitura que escolheu o agente (começou junto com o tenant).
      origemP ?? Promise.resolve({ o: null, erro: null }),
      // Depende só do envio da origem, que já foi lida: entra no mesmo lote.
      !retomada && origemP
        ? origemP.then(({ o }) => (o ? jaPediuPessoaDesde(svc, clientId, phone, o.enviadoEm, anotar) : false))
        : Promise.resolve(false),
      !retomada && TETO_DE_RESPOSTAS_POR_HORA !== null
        ? (nucleo?.respostasNaHora?.() ?? respostasNaUltimaHora(svc, clientId, phone, anotar))
        : Promise.resolve(null),
    ]);
    jaPediuLido = jaPediu;
    respostasDaHora = respostas;
    if (histErr) throw new TurnError(500, "falha ao carregar o histórico");
    // As outras leituras degradam de propósito (lib/falhas-do-turno.ts diz como) e ficam gravadas.
    if (convErr) anotar("conversa", convErr);
    if (pedErr) anotar("pedidos_resolvidos", pedErr);
    if (filaErr) anotar("fila_de_pedidos", filaErr);
    origem = daCampanha.o;
    origemErro = daCampanha.erro;
    if (origemErro) anotar("origem", origemErro);
    // O envio da campanha não é linha de chat_messages (o cron manda direto pela
    // Evolution): entra no histórico no lugar dele, para a IA ver o que a empresa disse.
    const linhas = origem
      ? comEnvioDaCampanha(rows ?? [], origem, nucleo?.janelaDoHistorico?.limite ?? HISTORY_ROWS)
      : (rows ?? []);
    // As mensagens do lote que está sendo respondido já estão gravadas e vêm no
    // `message`: sem o corte a IA leria cada uma duas vezes (`semLoteAtual`).
    // A mídia que a IA já mandou entra no histórico como uma linha da empresa
    // (`marcaDeMidiaEnviada`): sem ela a IA não saberia que o vídeo foi.
    const { catalogo: doCatalogo } = await midiasP;
    const passado = retomada ? linhas : semLoteAtual(linhas, Date.now(), message);
    // Resposta automática (`lib/resposta-automatica.ts`): só em conversa de campanha.
    if (origem && !retomada) {
      robo = decisaoDoTurno(linhas, linhas.length - passado.length, origem.enviadoEm);
      primeiraAoEnvio = robo === "atender" && ehPrimeiraRespostaAoEnvio(linhas, origem.enviadoEm, jaPediuLido);
    }
    audioNoLote ||= linhas.slice(0, linhas.length - passado.length).some((l) => "message_type" in l && l.message_type === "audio");
    history = buildHistory(passado, doCatalogo);
    const preparar = nucleo?.prepararTexto;
    if (preparar) history = history.map((t) => ({ ...t, content: preparar(t.content) }));
    resolvidos = pedidosResolvidos(rows, pedidos);
    abertos = fila ?? [];
    const pend = conv?.pending_instruction ?? null;
    instruction = retomada
      ? retomada.instruction.trim()
      : pend && pend.trim()
        ? pend.trim()
        : null;
    handoffAt = conv?.handoff_at ?? null;
  }

  // DIANTE DE UM ROBÔ (01/12/2026, dono; de 24/11 a 30/11/2026 era silêncio sempre): numa
  // conversa de campanha o turno pede uma pessoa UMA vez (a IA escreve, sem "não entendi")
  // e, se o robô responder de novo, fica em silêncio. Quem diz se é robô: a trava de código
  // (`decisaoDoTurno`, antes do modelo) ou a própria IA (`resposta_automatica`). Já pediu
  // depois deste envio = silêncio aqui mesmo, sem gastar modelo. Nunca abre pedido de
  // ajuda, nunca mexe no card; o cron da campanha segue sem contar o robô como "respondeu".
  const jaPediuPessoa =
    origem && !retomada
      ? dryRun
        ? params.roboJaPediuPessoa === true
        : jaPediuLido
      : false;
  if (robo !== "atender" && jaPediuPessoa) {
    const t = silentTurn(t0, { respostaAutomatica: robo, agente: agenteDoTurno, robo: "silencio" });
    await logTurn(svc, {
      reg,
      clientId,
      phone,
      dryRun,
      diagnostics: t.diagnostics,
      messagesSent: 0,
      silenced: "resposta_automatica",
      model: null,
      usage: null,
      robo: "silencio",
    });
    return t;
  }

  // SAIR (20/12/2026, dono): quem responde SAIR a uma campanha não recebe mais nada, nem a
  // confirmação. Tem que ser código: a saída do modelo exige pelo menos uma mensagem. O n8n
  // já gravou a mensagem, e o cron da campanha tira o lead da lista (`ehPedidoParaParar`).
  if (origem && !retomada && respondeuSair(message)) {
    const t = silentTurn(t0, { pediuSair: true, agente: agenteDoTurno });
    await logTurn(svc, {
      reg,
      clientId,
      phone,
      dryRun,
      diagnostics: t.diagnostics,
      messagesSent: 0,
      silenced: "pediu_sair",
      model: null,
      usage: null,
    });
    return t;
  }

  // TETO DE RESPOSTAS POR HORA (01/12/2026, agente sólido C, lib/teto-de-respostas.ts):
  // 30 por hora (null = desligado, nada é lido; a contagem veio no lote do histórico). No
  // teto: sem modelo, a conversa vai ao time pelo pedido de ajuda de sempre (um só, se já
  // não houver aberto) e o diagnóstico leva a contagem. Só no WhatsApp, nunca na retomada.
  if (!dryRun && !retomada && TETO_DE_RESPOSTAS_POR_HORA !== null) {
    const respostas = respostasDaHora;
    if (respostas !== null && chegouAoTeto(respostas)) {
      const t = silentTurn(t0, { tetoDeRespostas: respostas, agente: agenteDoTurno });
      // A fila é quem diz se já há pedido aberto (o `handoff_at` vem de uma leitura que
      // pode ter falhado e voltado nulo: abriria um pedido novo a cada mensagem).
      if (abertos.length === 0) {
        const abertoEm = new Date().toISOString();
        const resumo = resumoDoTeto(respostas);
        const { data: novo, error: pErr } = await svc
          .from("handoffs")
          .insert({ client_id: clientId, phone, opened_at: abertoEm, summary: resumo, motivo: null, agente_id: agenteDoTurno.id })
          .select("id")
          .maybeSingle();
        if (pErr) anotar("pedido_abrir", pErr);
        if (!handoffAt) {
          const { error: hErr } = await svc.from("conversations").update({ handoff_at: abertoEm }).eq("client_id", clientId).eq("phone", phone);
          if (hErr) anotar("handoff_at", hErr);
        }
        t.diagnostics.handoffOpened = true;
        t.diagnostics.pedidoNaFila = true;
        t.diagnostics.avisoAgendado = !nucleo?.semAvisos && agendarAviso({
          anotar,
          tarde,
          clientId,
          phone,
          pedidoId: novo?.id ?? null,
          resumo,
          motivo: null,
          instancia: (client.evolution_instance as string | null) ?? null,
          destino: avisos,
          agenteId: agenteDoTurno.id,
          tipo: "novo",
        });
      }
      await logTurn(svc, {
        reg,
        clientId,
        phone,
        dryRun,
        diagnostics: t.diagnostics,
        messagesSent: 0,
        silenced: "teto_por_hora",
        model: null,
        usage: null,
      });
      return t;
    }
  }

  // Retrieval da base de conhecimento (RAG). Best-effort e só leitura, então
  // roda igual no dryRun. Só embeda a pergunta quando existe pelo menos um chunk.
  let ragSearched = false;
  let ragMatches: RagMatchDiag[] = [];
  let knowledge: string[] = [];
  let conhecimento: Conhecimento | null = null;
  // Na retomada não há mensagem do cliente: o que diz o assunto é a orientação.
  const consulta = (retomada ? retomada.instruction : message).slice(0, MAX_TURN_CHARS);
  try {
    if (nucleo?.lerConhecimento && client.nucleo_conhecimento_novo) {
      conhecimento = await nucleo.lerConhecimento(consulta, agenteDoTurno.id);
      knowledge = conhecimento.textos;
      // A base inteira no prompt não é busca: a medição do turno só conta trecho buscado.
      ragSearched = conhecimento.modo === "busca";
      ragMatches = conhecimento.similaridades.map((similarity, i) => ({ similarity, preview: knowledge[i].slice(0, RAG_PREVIEW_CHARS) }));
    } else {
      // QUEM PODE USAR CADA DOCUMENTO (01/12/2026, lib/acesso-do-agente.ts): a contagem dos
      // documentos restritos corre JUNTO com a dos trechos (nenhuma ida e volta a mais). Sem
      // nenhum restrito na empresa, o caminho é o de sempre (`match_knowledge_chunks`); com
      // algum, a busca do agente do turno. Sem saber se há restrito, nenhum trecho: um
      // documento de outro agente nunca vaza.
      const [{ count, error: contErr }, { count: restritos, error: restErr }] = await Promise.all([
        svc.from("knowledge_chunks").select("id", { count: "exact", head: true }).eq("client_id", clientId),
        svc
          .from("knowledge_documents")
          .select("id", { count: "exact", head: true })
          .eq("client_id", clientId)
          .eq("todos_os_agentes", false),
      ]);
      if (contErr) throw contErr;
      if (restErr) throw restErr;
      if ((count ?? 0) > 0) {
        ragSearched = true;
        const [queryVec] = await embedTexts(apiKey, [consulta], undefined, nucleo?.buscaTimeoutMs);
        const busca = { p_client_id: clientId, p_query_embedding: toVector(queryVec), p_match_count: 5 };
        const { data: matches, error: matchErr } =
          (restritos ?? 0) > 0
            ? await svc.rpc("match_knowledge_chunks_do_agente", { ...busca, p_agente_id: agenteDoTurno.id ?? undefined })
            : await svc.rpc("match_knowledge_chunks", busca);
        if (matchErr) throw matchErr;
        const rows = (matches ?? []).filter(
          (m) => typeof m.content === "string" && m.content.trim() !== ""
        );
        knowledge = rows.map((m) => m.content);
        ragMatches = rows.map((m) => ({
          similarity: typeof m.similarity === "number" ? m.similarity : 0,
          preview: m.content.trim().slice(0, RAG_PREVIEW_CHARS),
        }));
      }
    }
  } catch (e) {
    // Sem os trechos o modelo responde só com o prompt (a regra de honestidade vale).
    anotar("conhecimento", e);
  }

  // A lista PEDIDOS DE AJUDA EM ABERTO como o modelo a vê (numerada a partir de
  // 1, sem resumo vazio). `pedido_aberto` aponta para ESTA lista, então a
  // decisão de atualizar usa a mesma (`atualizacaoDoPedido`).
  const listaDoModelo = abertos.filter((p) => (p.summary ?? "").trim() !== "");


  // As mídias que ainda podem ir nesta conversa (`### MÍDIAS PARA ENVIAR`).
  const { catalogo, enviadas } = await midiasP;
  const disponiveis = retomada ? [] : midiasDisponiveis(catalogo, enviadas, message);
  const blocoMidias = blocoDeMidias(disponiveis, enviadas);

  // Modelo. Lança AgentError em falha (a rota mapeia para 502).
  const chamada: Parameters<typeof runAgent>[0] = {
    persona,
    history,
    // The core cuts at 4,000 for the model (F11); the current engine at MAX_TURN_CHARS.
    message: retomada ? null : nucleo?.prepararTexto ? nucleo.prepararTexto(message) : message.slice(0, MAX_TURN_CHARS),
    timeoutMs: nucleo?.modeloTimeoutMs,
    apiKey,
    knowledge,
    blocoDoConhecimento: conhecimento?.bloco,
    operatorInstruction: instruction,
    pedidosResolvidos: resolvidos,
    pedidosAbertos: listaDoModelo.map((p) => (p.summary ?? "").trim()),
    now: agoraDoTurno,
    hours: horasDoTurno,
    agenda: agenda
      ? blocoDaAgenda({ agora: agoraMsAgenda, daPessoa: agenda.daPessoa, servicos: agenda.servicos, config: agenda.config, hours: agenda.hours })
      : null,
    origem: origem ? blocoDeOrigem(origem) : null,
    // Só em campanha: a IA diz se é robô e, se for, pede uma pessoa (`blocoDoRobo`).
    robo: origem && !retomada ? blocoDoRobo(robo !== "atender") : null,
    // Na retomada a resposta sai pelo "CRM Envio IA", que não manda mídia.
    midias: blocoMidias ? { bloco: blocoMidias, chaves: chavesParaOModelo(disponiveis) } : null,
  };
  const doNucleo = nucleo?.modelo
    ? await nucleo.modelo(chamada, {
        agenda,
        pedidos: listaDoModelo,
        midias: disponiveis,
        agoraMs: agoraMsAgenda,
        agenteId: agenteDoTurno.id,
        conhecimento,
      })
    : null;
  const run = doNucleo ?? (await runAgent(chamada));
  const raw = run.output;

  // Guardrail: checa a resposta pronta antes de sair. Se reprovar, degrada com
  // segurança (pausar) e marca o diagnóstico. Nunca lança. A orientação do
  // operador também vale como fonte autorizada deste turno.
  const guarded = applyGuardrail(raw, { persona, knowledge: doNucleo ? [...knowledge, ...doNucleo.fontes] : knowledge, instruction, nucleo: doNucleo?.acoes });
  const guardrail = guarded.guardrail;
  if (guarded.erro) anotar("guardrail", guarded.erro);

  // A FRASE FIXA NUNCA SAI EM CAMPANHA (01/12/2026, agente sólido B, dono): na conversa
  // de campanha, "Não consegui entender direito, pode repetir?" é a IA diante de um robô
  // que a trava não pegou. Silêncio, como a trava: nada sai, nenhum pedido, nenhum card
  // (`ehFraseDeNaoEntendi`, lib/resposta-automatica.ts). O token já foi gasto: soma no mês.
  // O robô que a trava de código não pegou, a IA pegou (`resposta_automatica`), ou a trava
  // pegou e ainda não tinha pedido uma pessoa: a mensagem única pedindo alguém da equipe,
  // sem pedido de ajuda, sem card, sem mídia. Já tinha pedido: silêncio.
  const ehRobo = !!origem && !retomada && (robo !== "atender" || raw.resposta_automatica === true);
  if (ehRobo) {
    // O guardrail segurou a resposta (dono, 01/12/2026: a que quebra fica segura): nada sai
    // e não conta como pedido feito, para o próximo turno do robô pedir de verdade.
    const pedir = !jaPediuPessoa && !guardrail.blocked;
    const t = silentTurn(t0, { respostaAutomatica: "silenciar", agente: agenteDoTurno, personaOrigem, robo: pedir ? "pediu_pessoa" : "silencio" });
    if (pedir) t.output = { ...t.output, messages: guarded.output.messages };
    t.diagnostics.guardrail = guardrail;
    await logTurn(svc, {
      reg,
      clientId,
      phone,
      dryRun,
      diagnostics: t.diagnostics,
      messagesSent: t.output.messages.length,
      silenced: pedir ? null : "resposta_automatica",
      model: run.model,
      usage: run.usage,
      mes,
      robo: pedir ? "pediu_pessoa" : "silencio",
    });
    return t;
  }

  // A frase fixa ainda escapou numa conversa de campanha: silêncio (rede). Áudio fica de
  // fora (dono, 01/12/2026): áudio é sempre pessoa, e "não entendi" ali faz sentido.
  if (origem && !retomada && !guardrail.blocked && !audioNoLote && raw.messages.some(ehFraseDeNaoEntendi)) {
    const t = silentTurn(t0, { fraseFixaEmCampanha: true, agente: agenteDoTurno, personaOrigem });
    await logTurn(svc, {
      reg,
      clientId,
      phone,
      dryRun,
      diagnostics: t.diagnostics,
      messagesSent: 0,
      silenced: "frase_fixa_campanha",
      model: run.model,
      usage: run.usage,
      mes,
    });
    return t;
  }

  // LEAD DA CAMPANHA RESPONDEU (24/11/2026, decisão do dono): a primeira resposta
  // de uma pessoa a um envio de campanha avisa o destino de avisos da empresa que
  // enviou, uma vez por lead e envio (`ehPrimeiraRespostaAoEnvio`: depois da
  // resposta da IA não vale mais). A IA segue atendendo; quem decide entrar é o
  // dono. Desde 01/12/2026 só DEPOIS do modelo: um robô que a IA reconheceu não avisa.
  // Só em produção (o ramo do dryRun nunca liga `primeiraAoEnvio`), nunca DDD 00.
  let avisoLeadAgendado = false;
  if (primeiraAoEnvio && origem && !nucleo?.semAvisos) {
    const empresaDoLead = origem.empresa ?? null;
    avisoLeadAgendado = avisarLeadDaCampanha({
      anotar,
      tarde,
      clientId,
      agenteId: agenteDoTurno.id,
      phone,
      instancia: (client.evolution_instance as string | null) ?? null,
      destino: avisos,
      texto: (agente) =>
        textoDoAvisoDeLeadDaCampanha({
          empresa: empresaDoLead,
          phone,
          mensagem: message,
          abrir: linkDaConversa(phone),
          agente,
        }),
    });
  }

  // Política de handoff (decisão de produto, vale para todos os tenants):
  // HANDOFF NÃO PAUSA A IA E NÃO EMUDECE A IA.
  //
  // A versão anterior fazia as duas coisas: em action=pausar ela zerava
  // `messages` e pausava `dados_cliente.atendimento_ia`. Produção mostrou os dois
  // defeitos juntos numa conversa real: a pessoa perguntou de horário, a IA abriu
  // o handoff em silêncio, a pessoa perguntou "tem alguma vaga pra hoje?" 26
  // segundos depois e, com a IA pausada, esse pedido novo foi gravado mas nunca
  // classificado. Ficou 6h36 sem resposta. E a pausa é porta de mão única (alguém
  // precisa reativar na mão), então 46 dos 47 contatos da OBM estavam com a IA
  // desligada para sempre.
  //
  // Agora: a IA responde uma frase dizendo o que vai verificar (regra e texto
  // base no prompt, ver `handoffNotice` em lib/agent-prompt.ts), marca
  // `handoff_at` e SEGUE ATENDENDO. Cada mensagem nova gera um handoff novo, com
  // o resumo do último pedido. Pausa passa a significar só o que deveria: um
  // humano assumiu (nó "Pausar IA (Franck digitou)" do n8n) ou alguém desligou a
  // IA na chave.
  //
  // O guardrail continua protegido: quando ele reprova, ele mesmo já troca as
  // mensagens pela frase neutra antes de chegar aqui, então nada inventado sai.
  // Sem agenda ligada ninguém marca: `agendar` que escapar vira pedido de ajuda.
  let output = travaSemAgenda(guarded.output, agenda !== null);

  // AGENDA PRÓPRIA: o código marca, remarca ou cancela ANTES de responder,
  // então a resposta nunca afirma um horário que não ficou gravado. A regra é
  // `decidirAgenda` (lib/agenda.ts); aqui só banco e aviso.
  let diagAgenda: TurnDiagnostics["agenda"];
  let agendou = false;
  // A pessoa disse o dia e o modelo não consultou (perguntou o período ou
  // passou para o time "para ver horário"): o código consulta no lugar dele
  // (`consultaDeSeguranca`, lib/agenda.ts). Nunca com o guardrail barrando.
  if (agenda && !guardrail.blocked && !doNucleo) {
    // Primeira resposta a um lead de campanha que não pediu horário: nada de
    // lista de horários (`consultaBarradaNaAbertura`, lib/agenda.ts). Decidido
    // ANTES da rede, para um pedido de ajuda do modelo seguir intacto.
    const barrada = consultaBarradaNaAbertura({
      daCampanha: origem !== null,
      // O envio da campanha entra no histórico como fala da empresa (`comEnvioDaCampanha`).
      respostasAntes: Math.max(0, history.filter((t) => t.role === "assistant").length - 1),
      mensagem: retomada ? null : message || null,
      agora: agoraMsAgenda,
    });
    const rede = !barrada && consultaDeSeguranca({
      mensagem: message || null,
      resposta: output.messages.join(" "),
      action: output.action,
      motivo: output.motivo,
      acao: output.agenda.acao,
      dia: output.agenda.dia,
      periodo: output.agenda.periodo,
      agora: agoraMsAgenda,
    });
    if (rede) {
      output = { ...output, action: "none", summary: "", agenda: { ...output.agenda, acao: "consultar", dia: rede.dia, periodo: rede.periodo } };
    }
    output = { ...output, agenda: saidaComODiaDaPessoa(output.agenda, message || null, agoraMsAgenda) };
    if (barrada && output.agenda.acao === "consultar") output = { ...output, agenda: { ...output.agenda, acao: "" } };
  }
  // Pedido de ajuda (do modelo ou do guardrail que barrou) ganha da agenda: o
  // turno segue como pausar, sem marcar nem oferecer, e o time assume.
  if (agenda && output.action !== "pausar" && !guardrail.blocked && !doNucleo) {
    const r = await aplicarAgenda({
      svc,
      semAvisos: nucleo?.semAvisos,
      clientId,
      phone,
      dryRun,
      retomada: !!retomada,
      agora: agoraMsAgenda,
      output,
      agenda,
      instancia: (client.evolution_instance as string | null) ?? null,
      destino: avisos,
      anotar,
      tarde,
    });
    output = r.output;
    diagAgenda = r.diag;
    agendou = r.agendou;
  }

  // Consumo único: em produção, limpa a orientação depois de usada (best-effort;
  // um erro aqui não pode derrubar a resposta).
  // Na retomada a orientação não veio da coluna, e o pedido já foi fechado por
  // quem chamou: nada a consumir aqui.
  if (!dryRun && instruction && !retomada) {
    const { error: clrErr } = await svc
      .from("conversations")
      .update({
        pending_instruction: null,
        pending_instruction_at: null,
        pending_instruction_by: null,
      })
      .eq("client_id", clientId)
      .eq("phone", phone);
    if (clrErr) anotar("orientacao", clrErr);

    // ⚠️ A orientação NÃO fecha mais pedido aqui (27/09/2026). Quem fecha é a
    // porta que o time usou (`POST /api/conversations/orientar`), na hora, e só
    // o pedido que ele respondeu. Fechar "todos os abertos" neste ponto, como
    // era antes da fila, resolveria de brinde pedidos que ninguém respondeu.
  }

  // FILA DE PEDIDOS (27/09/2026, decisão do dono). Sem pedido aberto, este
  // abre o primeiro e marca `handoff_at` (a espera conta dele). Com pedido
  // aberto, só entra na fila se a IA disse que o assunto é NOVO
  // (`pedido_novo`, que ela decide vendo a lista PEDIDOS DE AJUDA EM
  // ABERTO); o cliente insistindo no mesmo assunto não gera pedido repetido.
  // O guardrail que degrada para `pausar` só abre quando não há nenhum.
  // ⚠️ REDE DE SEGURANÇA (28/09/2026, teste ao vivo): a IA às vezes dizia
  // "mesmo pedido" para assunto novo (orçamento do site com a nota fiscal
  // aberta), e o pedido sumia sem ninguém ver. Se o resumo não divide
  // nenhuma palavra de assunto com os pedidos abertos, entra na fila mesmo
  // assim. Errar para o lado da duplicata é de propósito: pedido repetido o
  // time fecha em um clique, pedido engolido ninguém vê.
  // Calculado FORA do ramo de produção porque a bancada (dryRun) mostra o
  // pedido pela mesma regra; regra copiada nos dois lugares divergiria.
  // "Sem pedido aberto": no dryRun só existe a lista que a bancada mandou
  // (`handoff_at` é da conversa de verdade e não vale para o teste).
  const semPedido = dryRun ? abertos.length === 0 : !handoffAt || abertos.length === 0;
  // ⚠️ A RETOMADA NUNCA ABRE PEDIDO (29/09/2026, achado do dono): ela é a IA
  // cumprindo a orientação que acabou de fechar o pedido, sem mensagem nova do
  // cliente. Num assunto sério ela ainda devolve `pausar`, e como a fila tinha
  // acabado de esvaziar, o mesmo assunto voltava como pedido novo na hora.
  // ⚠️ SÓ PEDIDO DE AJUDA ENTRA NA FILA (30/09/2026, achado do dono: "agendou
  // mas abriu um handoff"). Conversa marcada (`agendar`) não é a IA precisando
  // do time: quem avisa é o "Notifica grupo" do n8n, e se o horário não servir o
  // dono entra em contato. Antes, todo `agendar` virava pedido aberto também.
  // A regra (com a rede e a exceção do pedido apontado pelo modelo) é pura e
  // testada: `entraNaFila`, lib/fila-de-pedidos.ts.
  // The core's tools already wrote what there was to write; here the turn writes no request.
  const doFim = doNucleo ? await doNucleo.fechar(output, guardrail.blocked) : null;
  if (doFim?.agendou) agendou = true;
  const naFila = entraNaFila({
    retomada: !!retomada || !!doNucleo,
    action: output.action,
    guardrailBarrou: guardrail.blocked,
    semPedido,
    pedidoNovo: output.pedido_novo,
    summary: output.summary,
    abertos,
    pedidoAberto: output.pedido_aberto,
    informacaoNova: output.informacao_nova,
    listaDoModelo,
  });

  // Estágio que a IA moveria; em produção, também aplica (best-effort).
  let stageWouldMove: string | null = null;
  let avisoAgendado = false;
  // POR QUE a IA chamou o time (lib/motivos.ts). Só existe quando a ação é
  // pausar; o guardrail que barrou ganha de tudo ("seguranca").
  const motivo =
    output.action === "pausar" ? motivoDoPedido(output.motivo, guardrail.blocked) : null;
  // PEDIDO EM ABERTO ATUALIZADO (08/10/2026, pedido do dono): o cliente
  // trouxe informação nova para um pedido que ainda espera. O MODELO diz qual
  // (`pedido_aberto`) e se é informação nova (`informacao_nova`); a regra pura
  // (lib/fila-de-pedidos.ts) só valida. NUNCA avisa no WhatsApp: só pedido novo.
  const atualizacao = atualizacaoDoPedido({
    retomada: !!retomada || !!doNucleo,
    action: output.action,
    guardrailBarrou: guardrail.blocked,
    entraNaFila: naFila,
    summary: output.summary,
    motivo,
    pedidoAberto: output.pedido_aberto,
    informacaoNova: output.informacao_nova,
    abertos: listaDoModelo,
  });
  if (output.action !== "none") {
    if (dryRun) {
      const canonical = await loadCanonical(svc, clientId).catch((e: unknown) => {
        anotar("funil", e);
        return [];
      });
      stageWouldMove = nextIaStage({
        action: output.action,
        currentStage: params.currentStage ?? null,
        stageSource: params.stageSource ?? null,
        canonical,
        agendou,
      });
    } else {
      // Persiste a qualificação (alimenta a lista "Precisa de você" e o resumo
      // da IA) e, em paralelo, atualiza o pedido aberto (`atualizacao`): só um
      // aberto (`closed_at is null`), pedido fechado nunca muda, e sem aviso.
      // Best-effort os dois: um erro aqui não derruba a resposta ao cliente.
      const [{ error: qErr }, uErr] = await Promise.all([
        svc.from("conversation_qualifications").insert({
          client_id: clientId,
          phone,
          action: output.action,
          summary: output.summary,
          preferencia_horario: output.preferencia_horario,
        }),
        atualizacao.tipo === "atualizar"
          ? svc
              .from("handoffs")
              .update({
                summary: atualizacao.summary,
                atualizado_em: new Date().toISOString(),
                ...(atualizacao.motivo ? { motivo: atualizacao.motivo } : {}),
              })
              .eq("id", atualizacao.id)
              .eq("client_id", clientId)
              .eq("phone", phone)
              .is("closed_at", null)
              .then((r) => r.error)
          : Promise.resolve(null),
      ]);
      if (qErr) anotar("qualificacao", qErr);
      if (uErr) anotar("pedido_atualizar", uErr);
      stageWouldMove = await advanceStage(svc, clientId, phone, output.action, agendou, anotar);

      // A fila (`entraNaFila`, calculada acima). Best-effort: um erro aqui não
      // pode derrubar a resposta ao cliente.
      if (naFila) {
        const abertoEm = new Date().toISOString();
        // O id volta porque o link do aviso abre ESTE pedido na página.
        const { data: novoPedido, error: rErr } = await svc
          .from("handoffs")
          .insert({ client_id: clientId, phone, opened_at: abertoEm, summary: output.summary, motivo, agente_id: agenteDoTurno.id })
          .select("id")
          .maybeSingle();
        // Sem a linha, o aviso ao time sai mesmo assim (link para a página de pedidos).
        if (rErr) anotar("pedido_abrir", rErr);

        // AVISO NO WHATSAPP DO TIME (29/09/2026). Só pedido de ajuda entra na
        // fila; a reunião marcada (`agendar`) é avisada pelo "Notifica grupo"
        // do n8n, para o MESMO destino.
        {
          avisoAgendado = !nucleo?.semAvisos && agendarAviso({
            anotar,
            tarde,
            clientId,
            phone,
            pedidoId: (novoPedido?.id as number | undefined) ?? null,
            resumo: output.summary,
            motivo,
            instancia: (client.evolution_instance as string | null) ?? null,
            destino: avisos,
            agenteId: agenteDoTurno.id,
            tipo: "novo",
          });
        }
        if (!handoffAt) {
          const { error: hErr } = await svc
            .from("conversations")
            .update({ handoff_at: abertoEm })
            .eq("client_id", clientId)
            .eq("phone", phone);
          if (hErr) anotar("handoff_at", hErr);
        }
      }
    }
  }

  // AVISO DE PEDIDO JÁ ABERTO (06/12/2026, pedido do dono): o aviso que a Evolution recusou
  // (`avisado_em` nulo) sai no próximo turno do contato, e um pedido que ganhou informação nova
  // avisa de novo, no máximo uma vez a cada 30 minutos (`avisoDoPedidoAberto`). Só turno real do
  // cliente (nem dryRun nem retomada) que não abriu pedido novo (esse já avisou).
  if (!dryRun && !retomada && !naFila && !doNucleo) {
    const devido = avisoDoPedidoAberto({
      abertos,
      atualizadoId: atualizacao.tipo === "atualizar" ? atualizacao.id : null,
      agora: agoraMsAgenda,
    });
    const alvo = devido ? abertos.find((p) => p.id === devido.id) : undefined;
    // O pedido que este turno acabou de reescrever (o aviso leva o resumo novo).
    const reescrito = atualizacao.tipo === "atualizar" && atualizacao.id === alvo?.id ? atualizacao : null;
    if (devido && alvo && !nucleo?.semAvisos) {
      avisoAgendado =
        agendarAviso({
          anotar,
          tarde,
          clientId,
          phone,
          pedidoId: alvo.id,
          resumo: (reescrito?.summary ?? alvo.summary) ?? "",
          motivo: alvo.motivo ?? reescrito?.motivo ?? null,
          instancia: (client.evolution_instance as string | null) ?? null,
          destino: avisos,
          agenteId: agenteDoTurno.id,
          tipo: devido.tipo,
        }) || avisoAgendado;
    }
  }

  // MÍDIA DO TURNO (lib/midias.ts): o código confere a chave contra o catálogo
  // e contra as já enviadas, e assina a URL que o n8n manda à Evolution (1 hora,
  // como no envio manual). No dryRun nada é assinado nem enviado.
  const pedida = output.midia;
  const escolhida = escolherMidia({
    escolhida: pedida,
    catalogo: disponiveis,
    enviadas,
    mensagem: message,
    guardrailBarrou: guardrail.blocked,
    retomada: !!retomada,
  });
  output = { ...output, midia: escolhida?.chave ?? "" };
  const midia = escolhida && !dryRun ? await midiaParaEnviar(svc, escolhida, anotar) : null;

  const diagnostics: TurnDiagnostics = {
    personaOrigem,
    latencyMs: Date.now() - t0,
    ...(blocoMidias ? { midia: { pedida, enviada: escolhida?.chave ?? null } } : {}),
    action: output.action,
    summary: output.summary,
    preferenciaHorario: output.preferencia_horario,
    motivo,
    ragSearched,
    ragMatches,
    stageWouldMove,
    guardrail,
    handoffOpened: output.action === "pausar" || guardrail.blocked,
    pedidoNaFila: naFila || (doFim?.pedidoNaFila ?? false),
    ...(atualizacao.tipo === "atualizar" ? { pedidoAtualizado: true } : {}),
    ...(avisoAgendado ? { avisoAgendado: true } : {}),
    ...(diagAgenda ? { agenda: diagAgenda } : {}),
    ...(origemErro ? { origemErro } : {}),
    ...(avisoLeadAgendado ? { avisoLeadDaCampanha: true } : {}),
    agente: agenteDoTurno,
  };

  // Registro do turno. Inclui o dryRun (o token foi gasto de verdade), marcado
  // para o painel filtrar. Best-effort de propósito: medição nunca pode derrubar
  // o atendimento de um cliente. Soma o turno ao mês (`consumo_ia_mensal`) e
  // devolve o total, que decide o aviso de 80% ou 100% (uma vez no mês).
  const total = await logTurn(svc, {
    reg,
    clientId,
    phone,
    dryRun,
    diagnostics,
    messagesSent: output.messages.length,
    silenced: null,
    model: run.model,
    usage: run.usage,
    mes,
  });
  const usados = total ? tokensUsados(total) : 0;
  const pendente = total ? avisoPendente(estadoDoConsumo(usados, limite), total) : null;
  if (pendente && !nucleo?.semAvisos) {
    agendarAvisoDeConsumo({
      clientId,
      empresa: texto(client.name) ?? "",
      phone,
      dryRun,
      mes,
      nivel: pendente,
      usados,
      limite,
      instancia: client.evolution_instance ?? null,
      destino: avisos,
      anotar: tarde,
    });
  }

  return { output, diagnostics, midia, ...(nucleo ? { uso: { model: run.model, usage: run.usage } } : {}) };
}

const BUCKET_DAS_MIDIAS = "whatsapp-media";

/**
 * O catálogo de mídias da empresa (`agent_midias`, ativas) e o que já foi
 * enviado nesta conversa: no dryRun as chaves vêm do chamador; em produção os
 * caminhos das linhas `midia_ia` de `chat_messages`. Best-effort: tabela
 * ausente ou erro de leitura = sem mídia, e o atendimento segue.
 */
async function lerMidias(
  svc: ReturnType<typeof createServiceClient>,
  clientId: string,
  phone: string,
  enviadasDoTeste: string[] | null,
  anotar: AnotarFalha,
  agenteId: string | null
): Promise<{ catalogo: MidiaDoCatalogo[]; enviadas: string[] }> {
  try {
    // As liberadas para o agente do turno (lib/acesso-do-agente.ts; `agenteId` null = o
    // padrão): a ligação vem embutida na MESMA leitura, com a marca de padrão do agente.
    const { data: linhas, error } = await svc
      .from("agent_midias")
      .select(
        "chave, tipo, path, mime, nome_arquivo, descricao, quando_enviar, legenda, todos_os_agentes, agent_midia_agentes(agente_id, agentes(padrao))"
      )
      .eq("client_id", clientId)
      .eq("ativo", true)
      .order("created_at", { ascending: true })
      .limit(MAX_MIDIAS_DA_EMPRESA);
    if (error) throw error;
    const liberadas = (linhas ?? []).filter((l) =>
      liberadoParaOAgente({ todos: l.todos_os_agentes, liberados: liberadosDaLigacao(l.agent_midia_agentes) }, agenteId)
    );
    const catalogo = catalogoDasLinhas(clientId, liberadas);
    // Sem catálogo não há o que conferir: a empresa sem mídia paga só a leitura acima.
    if (catalogo.length === 0 || enviadasDoTeste) return { catalogo, enviadas: enviadasDoTeste ?? [] };
    const { data: jaEnviadas, error: envErr } = await svc
      .from("chat_messages")
      .select("media_url")
      .eq("client_id", clientId)
      .eq("phone", phone)
      .eq("message_type", MIDIA_DA_IA)
      .limit(20);
    // Sem saber o que já foi, a mídia poderia sair de novo: o turno vai sem mídia.
    if (envErr) throw envErr;
    const enviadas = (jaEnviadas ?? [])
      .map((r) => r.media_url)
      .filter((v): v is string => typeof v === "string" && v !== "");
    return { catalogo, enviadas };
  } catch (e) {
    anotar("midias", e);
    return { catalogo: [], enviadas: [] };
  }
}

/** Assina o arquivo para a Evolution baixar. Falhar = não manda a mídia (as mensagens seguem). */
async function midiaParaEnviar(
  svc: ReturnType<typeof createServiceClient>,
  m: MidiaDoCatalogo,
  anotar: AnotarFalha
): Promise<MidiaDoTurno | null> {
  const { data, error } = await svc.storage.from(BUCKET_DAS_MIDIAS).createSignedUrl(m.path, 3600);
  if (error || !data?.signedUrl) {
    anotar("midia_assinatura", error ?? "sem url assinada");
    return null;
  }
  return {
    chave: m.chave,
    tipo: m.tipo,
    path: m.path,
    mime: m.mime,
    nomeArquivo: m.nomeArquivo,
    legenda: m.legenda,
    url: data.signedUrl,
  };
}

/**
 * Link do "Abrir" do aviso: a página de pedidos com ESTE pedido já aberto
 * (decisão do dono, 29/09/2026), e não a conversa: quem abre pelo celular
 * resolve este e já vê o que mais espera. Sem o id, a página sem nada aberto.
 * `VERCEL_PROJECT_PRODUCTION_URL` é a variável que a
 * própria Vercel preenche com o domínio de produção (sem protocolo), então não
 * existe env nossa para esquecer de configurar. Fora da Vercel ela não existe, e
 * o aviso sai sem a linha "Abrir" em vez de apontar para lugar nenhum.
 */
function linkDoPedido(pedidoId: number | null): string | null {
  const origem = origemDoSite();
  if (!origem) return null;
  const base = `${origem}/pedidos`;
  return pedidoId ? `${base}?abrir=${pedidoId}` : base;
}

/** O domínio de produção (`VERCEL_PROJECT_PRODUCTION_URL`, ver `linkDoPedido`), ou null fora da Vercel. */
function origemDoSite(): string | null {
  const host = envDoServidor("VERCEL_PROJECT_PRODUCTION_URL")?.trim();
  return host ? `https://${host.replace(/^https?:\/\//, "")}` : null;
}

/** A conversa aberta no CRM (`/inbox/[id]`, o id é o JID), ou null fora da Vercel. */
function linkDaConversa(phone: string): string | null {
  const origem = origemDoSite();
  return origem ? `${origem}/inbox/${encodeURIComponent(phone)}` : null;
}

/**
 * O nome do agente nos avisos (D7, 27/11/2026, `agenteNoAviso`): uma leitura curta dos
 * agentes da empresa, DENTRO do `after` (nunca atrasa a resposta). Falhar tira a linha.
 */
async function agenteDoAviso(
  clientId: string,
  agenteId: string | null,
  falhou: (e: unknown) => Promise<void>
): Promise<string | null> {
  try {
    const { data, error } = await createServiceClient()
      .from("agentes")
      .select("id, nome, padrao, arquivado_em")
      .eq("client_id", clientId)
      .limit(50);
    if (error) throw error;
    return agenteNoAviso(data ?? [], agenteId);
  } catch (e) {
    // O aviso sai sem a linha "Agente:" de propósito; a falha fica na linha do turno.
    await falhou(e);
    return null;
  }
}

/**
 * O aviso "lead da campanha respondeu" (24/11/2026), DEPOIS da resposta (`after`),
 * no molde de `avisarAgenda`: best-effort, nunca derruba o turno, e a conversa de
 * teste (DDD 00) nunca avisa ninguém. Remetente único deste aviso. Devolve se agendou
 * (o diagnóstico `avisoLeadDaCampanha` diz isso, não só que era a primeira resposta).
 */
function avisarLeadDaCampanha(a: {
  anotar: AnotarFalha;
  tarde: AnotarFalhaTardia;
  clientId: string;
  agenteId: string | null;
  phone: string;
  instancia: string | null;
  destino: string | null;
  texto: (agente: string | null) => string;
}): boolean {
  if (!a.instancia || !a.destino) return false;
  if (telefoneImpossivel(a.phone)) return false;
  const { instancia, destino } = a;
  try {
    after(async () => {
      try {
        const texto = a.texto(await agenteDoAviso(a.clientId, a.agenteId, (e) => a.tarde("aviso_lead", e)));
        const envio = await enviarAvisoAoTime(instancia, destino, texto);
        if (!envio.ok) await a.tarde("aviso_lead", envio.erro ?? "recusado pela Evolution");
      } catch (e) {
        await a.tarde("aviso_lead", e);
      }
    });
    return true;
  } catch (e) {
    a.anotar("aviso_lead", e);
    return false;
  }
}

/**
 * Agenda o aviso de pedido de ajuda para DEPOIS da resposta (`after`, do
 * next/server). O aviso nasce dentro do `/api/agent`, que o n8n espera
 * responder para mandar a resposta ao cliente: chamar a Evolution antes disso
 * atrasaria o cliente pelo tempo de um envio que não é para ele.
 * Devolve se agendou (há destino e instância). Se a mensagem de fato saiu só se
 * sabe depois da resposta, então o resultado vai para o log do servidor.
 * NUNCA lança: aviso que falha não pode derrubar o atendimento.
 */
function agendarAviso(a: {
  anotar: AnotarFalha;
  tarde: AnotarFalhaTardia;
  clientId: string;
  phone: string;
  pedidoId: number | null;
  resumo: string;
  motivo: string | null;
  instancia: string | null;
  destino: string | null;
  /** O agente extra que atendia (null = o padrão). */
  agenteId: string | null;
  /** `novo` (pedido aberto agora), `pendente` (o aviso anterior falhou) ou `atualizacao` (pedido que ganhou informação). */
  tipo: "novo" | "pendente" | "atualizacao";
}): boolean {
  if (!a.instancia || !a.destino) return false;
  // A conversa de teste da suíte (DDD 00) nunca avisa ninguém (ver
  // `telefoneImpossivel`): senão cada rodada mandaria WhatsApp real.
  if (telefoneImpossivel(a.phone)) return false;
  const { instancia, destino } = a;
  try {
    after(async () => {
      try {
        const svc = createServiceClient();
        const [{ data: contato }, agente] = await Promise.all([
          svc
            .from("dados_cliente")
            .select("display_name, nomewpp")
            .eq("client_id", a.clientId)
            .eq("telefone", a.phone)
            .maybeSingle(),
          agenteDoAviso(a.clientId, a.agenteId, (e) => a.tarde("aviso_pedido", e)),
        ]);
        const nome = nomeDoContato(contato);
        const envio = await enviarAvisoAoTime(
          instancia,
          destino,
          avisoComAgente(
            textoDoAviso({
              nome,
              phone: a.phone,
              resumo: a.resumo,
              motivo: a.motivo ? rotuloDoMotivo(a.motivo) : null,
              abrir: linkDoPedido(a.pedidoId),
              atualizacao: a.tipo === "atualizacao",
            }),
            agente
          )
        );
        if (!envio.ok) {
          // Depois das tentativas: o pedido fica sem `avisado_em` (pendente) e o aviso sai no próximo turno do contato.
          await a.tarde("aviso_pedido", envio.erro ?? "recusado pela Evolution");
        } else if (a.pedidoId !== null) {
          // `avisado_em` só existe quando o aviso SAIU: é ele que segura o pendente e o intervalo de 30 minutos.
          const { error } = await svc
            .from("handoffs")
            .update({ avisado_em: new Date().toISOString() })
            .eq("id", a.pedidoId)
            .eq("client_id", a.clientId);
          if (error) await a.tarde("aviso_pedido", `o aviso saiu, mas a marca avisado_em não foi gravada: ${error.message}`);
        }
      } catch (e) {
        await a.tarde("aviso_pedido", e);
      }
    });
    return true;
  } catch (e) {
    // `after` fora de um request (não acontece nas rotas de hoje).
    a.anotar("aviso_pedido", e);
    return false;
  }
}

// Grava o turno em agent_turns. NUNCA lança: um erro de medição não pode virar
// erro de atendimento. O `rag_top_similarity` guarda o melhor trecho recuperado,
// que é o que diz se a base de conhecimento está sendo útil.
async function logTurn(
  svc: ReturnType<typeof createServiceClient>,
  t: {
    reg: RegistroDoTurno;
    clientId: string;
    phone: string;
    dryRun: boolean;
    diagnostics: TurnDiagnostics;
    messagesSent: number;
    /**
     * Por que o turno não passou pelo modelo. `resposta_automatica` (07/11/2026)
     * é a trava do robô: silêncio (`messages_sent` 0). Até 23/11/2026 o 1 era o
     * pedido fixo a uma pessoa, que saiu (24/11/2026).
     */
    silenced:
      | "nao_publicado"
      | "assinatura"
      | "numero_de_avisos"
      | "limite_ia"
      | "desativada"
      | "resposta_automatica"
      | "frase_fixa_campanha"
      | "teto_por_hora"
      | "pediu_sair"
      | null;
    /** Diante de robô em campanha (01/12/2026): o que o turno fez (`agent_turns.robo`). */
    robo?: "pediu_pessoa" | "silencio";
    model: string | null;
    usage: TurnUsage | null;
    /** Mês de São Paulo do turno (`mesSP`): com `usage`, o turno soma no mês. */
    mes?: string;
  }
): Promise<ConsumoDoMes | null> {
  // A SOMA DO MÊS (P1 item 6): uma chamada atômica, em paralelo com o registro
  // do turno. Conta a entrada inteira (com o cache) mais a saída; o cache vai à
  // parte só para o custo estimado. Turno silencioso não chamou o modelo (sem
  // `usage`) e não soma. O dryRun soma: o token da bancada é gasto de verdade.
  const u = t.usage;
  const soma =
    t.mes && u && (u.inputTokens != null || u.outputTokens != null)
      ? somarConsumoDoTurno(
          svc,
          t.clientId,
          t.mes,
          {
            entrada: u.inputTokens ?? 0,
            cache: u.cachedInputTokens ?? 0,
            saida: u.outputTokens ?? 0,
          },
          t.reg.falhas.anotar
        )
      : Promise.resolve(null);
  // A soma entra antes do registro: uma falha dela vai na mesma linha.
  const total = await soma;
  await registrarTurno(svc, t);
  return total;
}

async function registrarTurno(
  svc: ReturnType<typeof createServiceClient>,
  t: {
    reg: RegistroDoTurno;
    clientId: string;
    phone: string;
    dryRun: boolean;
    diagnostics: TurnDiagnostics;
    messagesSent: number;
    silenced: string | null;
    robo?: "pediu_pessoa" | "silencio";
    model: string | null;
    usage: TurnUsage | null;
  }
): Promise<void> {
  // As falhas do turno vão à linha e ao diagnóstico devolvido (n8n, bancada).
  const falhas = t.reg.falhas.lista();
  if (falhas.length > 0) t.diagnostics.falhas = falhas;
  try {
    const top = t.diagnostics.ragMatches.reduce(
      (max, m) => (m.similarity > max ? m.similarity : max),
      0
    );
    const { data, error } = await svc.from("agent_turns").insert({
      client_id: t.clientId,
      phone: t.phone,
      dry_run: t.dryRun,
      action: t.diagnostics.action,
      messages_sent: t.messagesSent,
      silenced: t.silenced,
      rag_searched: t.diagnostics.ragSearched,
      rag_matches: t.diagnostics.ragMatches.length,
      rag_top_similarity: t.diagnostics.ragMatches.length > 0 ? top : null,
      guardrail_blocked: t.diagnostics.guardrail.blocked,
      guardrail_reason: t.diagnostics.guardrail.reason,
      latency_ms: t.diagnostics.latencyMs,
      model: t.model,
      input_tokens: t.usage?.inputTokens ?? null,
      output_tokens: t.usage?.outputTokens ?? null,
      // Quanto da entrada veio do cache. É o que separa margem medida de margem
      // chutada: sem ele, input_tokens cobra todo turno como entrada nova.
      // `?? null` cobre os dois casos sem número: turno silencioso (não chama o
      // modelo) e resposta que não trouxe o campo.
      cached_input_tokens: t.usage?.cachedInputTokens ?? null,
      // A leitura da origem de campanha falhou (24/11/2026): sem a coluna ela falhou 16
      // dias só no console. Vai só quando há erro (a mensagem, nunca dado do contato).
      ...(t.diagnostics.origemErro ? { origem_erro: t.diagnostics.origemErro.slice(0, 500) } : {}),
      // Quem atendeu (27/11/2026): null = o padrão; sem motivo = silenciado antes da escolha.
      ...(t.diagnostics.agente ? { agente_id: t.diagnostics.agente.id, agente_motivo: t.diagnostics.agente.motivo } : {}),
      // As degradações do turno (01/12/2026, lib/falhas-do-turno.ts): null = nenhuma.
      ...(falhas.length > 0 ? { falhas: paraJson(falhas) } : {}),
      ...(t.robo ? { robo: t.robo } : {}),
    }).select("id").maybeSingle();
    if (error) throw error;
    t.reg.id = data?.id ?? null;
  } catch (e) {
    // Medição nunca derruba o atendimento: a falha volta no diagnóstico devolvido.
    t.reg.falhas.anotar("registro", e);
    t.diagnostics.falhas = t.reg.falhas.lista();
  }
}

/** O registro de UM turno: as falhas anotadas e o id da linha em `agent_turns`. */
interface RegistroDoTurno {
  falhas: ReturnType<typeof coletorDeFalhas>;
  /** Preenchido por `registrarTurno`; os avisos (`after`) rodam depois dele. */
  id: number | null;
}

/**
 * Uma falha DEPOIS da resposta (os avisos, por `after`): anota e regrava
 * `agent_turns.falhas` da linha do turno, que já existe nessa hora.
 */
function anotarTardia(reg: RegistroDoTurno): AnotarFalhaTardia {
  return async (etapa, erro) => {
    reg.falhas.anotar(etapa, erro);
    try {
      if (reg.id === null) throw new Error("turno sem linha em agent_turns");
      const { error } = await createServiceClient()
        .from("agent_turns")
        .update({ falhas: paraJson(reg.falhas.lista()) })
        .eq("id", reg.id);
      if (error) throw error;
    } catch (e) {
      // eslint-disable-next-line no-restricted-syntax -- última instância: a linha do turno recusou a falha tardia, só o log do servidor sobra
      console.error(semDadosDoContato(`falha depois da resposta (${etapa}): ${mensagemDoErro(erro)}; não gravada: ${mensagemDoErro(e)}`));
    }
  };
}

// Turno que não acontece: a IA fica muda mas o contrato de saída é o normal, com
// 200, para o n8n seguir gravando a mensagem do cliente. A flag no diagnóstico
// diz qual gate silenciou (aparece no playground e no log do n8n).
function silentTurn(
  t0: number,
  flags: {
    subscriptionBlocked?: boolean;
    notPublished?: boolean;
    numeroDeAvisos?: boolean;
    limiteIa?: boolean;
    contaDesativada?: boolean;
    respostaAutomatica?: TurnDiagnostics["respostaAutomatica"];
    fraseFixaEmCampanha?: boolean;
    pediuSair?: boolean;
    tetoDeRespostas?: number;
    robo?: TurnDiagnostics["robo"];
    agente?: TurnDiagnostics["agente"];
    /** O turno que chegou ao modelo diz de onde veio o prompt. */
    personaOrigem?: PersonaOrigem;
  }
): { output: AgentOutput; diagnostics: TurnDiagnostics } {
  return {
    output: {
      messages: [],
      action: "none",
      summary: "",
      preferencia_horario: "",
      pedido_novo: false,
      motivo: "",
      pedido_aberto: 0,
      informacao_nova: false,
      agenda: SAIDA_DA_AGENDA_VAZIA,
      midia: "",
    },
    diagnostics: {
      // Turno silenciado não chega a montar persona: nada foi lido do tenant e
      // nenhum prompt foi para o modelo. "fallback" seria mentira, então a
      // origem aqui é a que descreve o que houve.
      personaOrigem: "nenhuma",
      latencyMs: Date.now() - t0,
      action: "none",
      summary: "",
      preferenciaHorario: "",
      ragSearched: false,
      ragMatches: [],
      stageWouldMove: null,
      guardrail: { blocked: false, reason: null, draft: null },
      handoffOpened: false,
      ...flags,
    },
  };
}

/**
 * As linhas que `decisaoDoTurno` lê, montadas do histórico do dryRun (que não tem
 * hora): uma linha por minuto, e a mensagem atual `intervaloMs` depois da última
 * (30 min sem ele: uma pessoa, fora das janelas da trava). Da mais NOVA para a
 * mais antiga, como `chat_messages`.
 */
function linhasDeEnsaio(history: ChatTurn[], message: string, intervaloMs: number | undefined) {
  const base = Date.UTC(2026, 0, 1);
  const passadas = history.map((t, i) => ({
    user_message: t.role === "user" ? t.content : null,
    bot_message: t.role === "assistant" ? t.content : null,
    created_at: new Date(base + i * 60_000).toISOString(),
  }));
  const ultima = base + Math.max(0, history.length - 1) * 60_000;
  const atual = { user_message: message, bot_message: null, created_at: new Date(ultima + (intervaloMs ?? 30 * 60_000)).toISOString() };
  return [atual, ...passadas.reverse()];
}

// Normaliza o histórico vindo do chamador (dryRun): mantém só papéis válidos e
// conteúdo não vazio, trunca por turno e limita a janela.
function sanitizeHistory(input: ChatTurn[] | undefined): ChatTurn[] {
  if (!Array.isArray(input)) return [];
  const out: ChatTurn[] = [];
  for (const t of input.slice(-2 * HISTORY_ROWS)) {
    if (!t || (t.role !== "user" && t.role !== "assistant")) continue;
    const content = typeof t.content === "string" ? t.content.trim() : "";
    if (content) out.push({ role: t.role, content: content.slice(0, MAX_TURN_CHARS) });
  }
  return out;
}

// Reconstrói o histórico a partir das linhas de chat_messages (produção). Exportada para o teste
// de O9 provar o que o modelo lê de uma figurinha, localização, contato e reação.
export function buildHistory(
  rows: { user_message: string | null; bot_message: string | null; media_url?: string | null; message_type?: string | null }[] | null,
  catalogo: MidiaDoCatalogo[] = []
): ChatTurn[] {
  const history: ChatTurn[] = [];
  for (const r of (rows ?? []).slice().reverse()) {
    // Mídia que a IA mandou (lib/midias.ts): a linha não tem texto, então vira
    // uma fala da empresa dizendo o que foi (pela descrição do catálogo).
    if (ehMidiaDaIa(r.message_type ?? null)) {
      const m = catalogo.find((c) => c.path === r.media_url) ?? null;
      history.push({ role: "assistant", content: marcaDeMidiaEnviada(m) });
      continue;
    }
    const um = typeof r.user_message === "string" ? r.user_message.trim() : "";
    const bm = typeof r.bot_message === "string" ? r.bot_message.trim() : "";
    if (um) history.push({ role: "user", content: um.slice(0, MAX_TURN_CHARS) });
    // O bot_message é gravado como "msg1 | msg2"; volta a virar linhas.
    if (bm)
      history.push({
        role: "assistant",
        content: bm.replace(/\s*\|\s*/g, "\n").slice(0, MAX_TURN_CHARS),
      });
  }
  return history;
}

// ⚠️ OS PEDIDOS JÁ RESOLVIDOS, COM A HORA (27/09/2026, achado do dono): a IA
// abria um pedido, o time resolvia, o cliente respondia "ok, fico no aguardo" e
// a IA pedia ajuda DE NOVO pelo mesmo assunto, porque nada dizia a ela que o time
// já tinha respondido. Cada pedido fechado dentro da janela do histórico vira uma
// linha com a hora em que fechou (seção PEDIDOS DE AJUDA JÁ RESOLVIDOS).
// ⚠️ NÃO como nota no meio do histórico: essa foi a primeira versão, e as notas
// abafavam a ORIENTAÇÃO DO OPERADOR (medido: com 8 notas na conversa de teste a
// IA ignorou o desconto orientado 2 de 2 vezes; sem elas, usou 2 de 2).
function pedidosResolvidos(
  rows: { created_at?: string | null }[] | null,
  pedidos: { summary: string | null; closed_at: string | null }[] | null
): string[] {
  const tempos = (rows ?? [])
    .map((r) => Date.parse(r.created_at ?? ""))
    .filter((t) => Number.isFinite(t));
  // Só o que cabe na janela do histórico: pedido anterior à primeira mensagem
  // lida falaria de um assunto que a IA não enxerga.
  const inicio = tempos.length > 0 ? Math.min(...tempos) : -Infinity;
  return (pedidos ?? [])
    .map((p) => ({ p, t: Date.parse(p.closed_at ?? "") }))
    .filter(({ t }) => Number.isFinite(t) && t >= inicio)
    .sort((x, y) => x.t - y.t)
    // Os dois mais recentes bastam para a IA não reabrir o assunto de agora, e
    // lista longa de pedidos velhos só disputa atenção com a orientação do time.
    .slice(-2)
    .map(({ p, t }) => {
      const hora = diaMesHoraSP(t);
      // ⚠️ Sem a palavra "orientação" aqui: com ela, a IA lia a ORIENTAÇÃO DO
      // OPERADOR do turno como já usada e a ignorava (medido, 0 de 3).
      return `${hora}: ${p.summary?.trim() || "pedido sem resumo"} (já respondido pelo time)`;
    });
}

// Canônicos ativos do tenant (para calcular o estágio que a IA moveria).
async function loadCanonical(
  svc: ReturnType<typeof createServiceClient>,
  clientId: string
): Promise<{ key: string; position: number }[]> {
  const { data: stages, error } = await svc
    .from("pipeline_stages")
    .select("key, position, is_canonical, archived")
    .eq("client_id", clientId);
  if (error) throw error;
  return (stages ?? [])
    .filter((s) => s.is_canonical && !s.archived)
    .map((s) => ({ key: s.key, position: s.position }));
}

// Avança o card da conversa no pipeline quando a IA decide algo. Só toca os
// estágios canônicos do tenant, só avança e nunca sobrescreve um stage que um
// humano definiu (stage_source='human'). No-op seguro se o tenant não tem
// pipeline ou a conversa ainda não existe. Retorna o estágio movido (ou null).
async function advanceStage(
  svc: ReturnType<typeof createServiceClient>,
  clientId: string,
  phone: string,
  action: string,
  agendou: boolean,
  anotar: AnotarFalha
): Promise<string | null> {
  try {
    const canonical = await loadCanonical(svc, clientId);
    if (canonical.length === 0) return null;

    const { data: conv, error: convErr } = await svc
      .from("conversations")
      .select("stage, stage_source")
      .eq("client_id", clientId)
      .eq("phone", phone)
      .maybeSingle();
    if (convErr) throw convErr;
    if (!conv) return null;

    const target = nextIaStage({
      action,
      currentStage: (conv.stage as string | null) ?? null,
      stageSource: (conv.stage_source as string | null) ?? null,
      canonical,
      agendou,
    });
    if (!target) return null;

    const { error: updErr } = await svc
      .from("conversations")
      .update({
        stage: target,
        stage_source: "ia",
        stage_changed_at: new Date().toISOString(),
      })
      .eq("client_id", clientId)
      .eq("phone", phone);
    if (updErr) throw updErr;
    return target;
  } catch (e) {
    // O card não andar nunca derruba a resposta ao cliente.
    anotar("funil", e);
    return null;
  }
}

/**
 * AGENDA PRÓPRIA (28/10/2026): aplica a decisão do turno (`decidirAgenda`,
 * lib/agenda.ts). Consultar: o CÓDIGO escreve a resposta com até 3 horários do
 * dia e período pedidos. Marcar e remarcar: gravados ANTES de a resposta sair;
 * se o horário não vale mais, o código oferece outros do mesmo período. Dentro
 * da antecedência mínima: pedido de ajuda ao time (action pausar), nunca
 * marcado. O aviso de marcar e remarcar continua sendo o "Notifica grupo" do
 * n8n (action agendar); só o cancelamento avisa daqui. No dryRun nada é
 * gravado nem avisado: o diagnóstico diz o que aconteceria. NUNCA lança.
 */
async function aplicarAgenda(a: {
  svc: ReturnType<typeof createServiceClient>;
  semAvisos?: boolean;
  clientId: string;
  phone: string;
  dryRun: boolean;
  /** Turno de retomada: o time autorizou, a antecedência mínima não barra a marcação. */
  retomada: boolean;
  agora: number;
  output: AgentOutput;
  agenda: {
    config: AgendaConfig;
    servicos: ServicoDaAgenda[];
    daPessoa: AgendamentoDaPessoa[];
    hours: BusinessHours;
    atendimento: BusinessHours | null;
  };
  instancia: string | null;
  destino: string | null;
  anotar: AnotarFalha;
  tarde: AnotarFalhaTardia;
}): Promise<{ output: AgentOutput; diag: NonNullable<TurnDiagnostics["agenda"]>; agendou: boolean }> {
  const { config, servicos, daPessoa, hours } = a.agenda;
  const saida = a.output.agenda;
  const responder = (texto: string, extra: Partial<AgentOutput> = {}): AgentOutput => ({
    ...a.output,
    messages: [texto],
    action: "none",
    summary: "",
    preferencia_horario: "",
    ...extra,
  });
  const diag: NonNullable<TurnDiagnostics["agenda"]> = { decisao: "nada" };

  try {
    // Só lê a agenda do dia em jogo (sem limite de dias à frente).
    const diaEmJogo = diaDaSaida(saida.dia, a.agora);
    const ocupados = diaEmJogo ? await ocupadosDoDia(a.svc, a.clientId, diaEmJogo) : [];
    if (ocupados === null) {
      diag.falhou = "erro";
      a.anotar("agenda", "os horários ocupados do dia não foram lidos");
      return { output: a.output, diag, agendou: false };
    }
    const decisao = decidirAgenda({
      action: a.output.action,
      saida,
      agora: a.agora,
      hours,
      ocupados,
      config,
      servicos,
      daPessoa,
      liberadoPeloTime: a.retomada,
    });
    diag.decisao = decisao.tipo;

    switch (decisao.tipo) {
      case "nada":
        return { output: a.output, diag, agendou: false };
      case "invalido":
        return { output: responder(TEXTO_PEDE_DIA_E_PERIODO), diag, agendou: false };
      case "pedeDia":
        return { output: responder(textoPedeDia(hours)), diag, agendou: false };
      case "pedePeriodo":
        return { output: responder(textoPedePeriodo(decisao.dia, decisao.periodos, a.agora)), diag, agendou: false };
      case "consultar":
      case "indisponivel": {
        const texto = textoDaConsulta({
          dia: decisao.dia,
          periodo: decisao.periodo,
          resultado: decisao.resultado,
          agora: a.agora,
          antecedenciaMin: config.antecedenciaMin,
          indisponivel: decisao.tipo === "indisponivel",
        });
        if (decisao.resultado.tipo === "antecedencia") {
          // Livre só em cima da hora: o time decide (pedido de ajuda).
          const e = textosDaEscalada({
            servico: decisao.servico.nome,
            inicio: decisao.resultado.inicios[0],
            agora: a.agora,
            antecedenciaMin: config.antecedenciaMin,
          });
          return {
            output: responder(texto, { action: "pausar", summary: e.resumo, motivo: "fechar", pedido_novo: true }),
            diag,
            agendou: false,
          };
        }
        diag.ofertas = decisao.resultado.tipo === "ofertas" ? decisao.resultado.inicios.length : 0;
        return { output: responder(texto), diag, agendou: false };
      }
      case "escalar": {
        const e = textosDaEscalada({
          servico: decisao.servico.nome,
          inicio: decisao.inicio,
          agora: a.agora,
          antecedenciaMin: config.antecedenciaMin,
        });
        diag.marcado = `${quandoFalado(decisao.inicio, a.agora)} (${decisao.servico.nome})`;
        return {
          output: responder(e.mensagem, { action: "pausar", summary: e.resumo, motivo: "fechar", pedido_novo: true }),
          diag,
          agendou: false,
        };
      }
      case "confirmar": {
        const g = decisao.agendamento;
        diag.marcado = `${quandoFalado(g.inicio, a.agora)} (${g.servicoNome})`;
        if (a.dryRun) return { output: a.output, diag, agendou: false };
        // Só grava; a resposta curta ("Perfeito, te espero...") é da IA.
        const { error } = await a.svc
          .from("agendamentos")
          .update({ confirmado_em: new Date().toISOString() })
          .eq("id", g.id)
          .eq("client_id", a.clientId)
          .eq("status", "confirmado")
          .is("confirmado_em", null);
        if (error) {
          diag.falhou = "erro";
          a.anotar("agenda", error);
        }
        return { output: a.output, diag, agendou: false };
      }
      case "cancelar": {
        const g = decisao.agendamento;
        diag.marcado = `${quandoFalado(g.inicio, a.agora)} (${g.servicoNome})`;
        if (a.dryRun) return { output: a.output, diag, agendou: false };
        const ok = await cancelarAgendamento(a.svc, a.clientId, g.id, "cliente");
        if (!ok) {
          diag.falhou = "erro";
          a.anotar("agenda", "o cancelamento não foi gravado");
          return {
            output: responder("Não consegui cancelar agora. Vou pedir para alguém do time confirmar com você."),
            diag,
            agendou: false,
          };
        }
        if (!a.semAvisos) avisarAgenda({
          ...a,
          texto: (nome) => textoDoAvisoDaAgenda({ nome, servico: g.servicoNome, antes: g.inicio, agora: a.agora }),
        });
        return { output: a.output, diag, agendou: false };
      }
      case "marcar":
      case "remarcar": {
        const { servico, inicio, fim } = decisao;
        diag.marcado = `${quandoFalado(inicio, a.agora)} (${servico.nome})`;
        const remarcando = decisao.tipo === "remarcar" ? decisao.agendamento : null;
        const resumo = remarcando
          ? `Remarcou ${remarcando.servicoNome} de ${quandoFalado(remarcando.inicio, a.agora)} para ${quandoFalado(inicio, a.agora)}. ${a.output.summary}`.trim()
          : a.output.summary;
        const certo: AgentOutput = {
          ...a.output,
          action: "agendar",
          preferencia_horario: preferenciaDoHorario(servico.nome, inicio, a.agora),
          summary: resumo,
        };
        if (a.dryRun) return { output: certo, diag, agendou: true };
        const res = remarcando
          ? await remarcarAgendamento(a.svc, {
              clientId: a.clientId,
              id: remarcando.id,
              inicio,
              fim,
              servicoId: servico.id,
              servicoNome: servico.nome,
              origem: "ia",
              por: "cliente",
              resumo,
            })
          : await marcarAgendamento(a.svc, {
              clientId: a.clientId,
              phone: a.phone,
              // O nome só serve à marcação nova (remarcar copia o da linha antiga).
              nome: await nomeDoTelefone(a.svc, a.clientId, a.phone),
              servicoId: servico.id,
              servicoNome: servico.nome,
              inicio,
              fim,
              origem: "ia",
              resumo,
            });
        if (res.ok) return { output: certo, diag, agendou: true };
        diag.falhou = res.motivo;
        // Conflito é a agenda funcionando (outro levou o horário); erro é falha.
        if (res.motivo === "erro") a.anotar("agenda", "a marcação não foi gravada");
        // Outra conversa levou o horário no mesmo instante: oferece outros do período.
        const outros = (diaEmJogo && (await ocupadosDoDia(a.svc, a.clientId, diaEmJogo))) || ocupados;
        const nova = decidirAgenda({
          action: "none",
          saida: { ...saida, acao: "consultar", periodo: saida.periodo || periodoDe(inicio) },
          agora: a.agora,
          hours,
          ocupados: outros,
          config,
          servicos,
          daPessoa,
        });
        const texto =
          nova.tipo === "consultar"
            ? textoDaConsulta({
                dia: nova.dia,
                periodo: nova.periodo,
                resultado: nova.resultado,
                agora: a.agora,
                antecedenciaMin: config.antecedenciaMin,
                indisponivel: true,
              })
            : `Esse horário acabou de ser preenchido. Quer que eu veja outro horário para ${diaFalado(inicio, a.agora)}?`;
        return { output: responder(texto), diag, agendou: false };
      }
    }
  } catch (e) {
    a.anotar("agenda", e);
    diag.falhou = "erro";
    const queriaMarcar = saida.acao === "marcar" || saida.acao === "remarcar" || a.output.action === "agendar";
    return queriaMarcar
      ? {
          output: responder("Não consegui confirmar o horário agora. Vou pedir para alguém do time falar com você."),
          diag,
          agendou: false,
        }
      : { output: a.output, diag, agendou: false };
  }
}

/** Aviso ao time de um cancelamento feito na conversa. Mesmo cano do pedido de ajuda. */
function avisarAgenda(a: {
  clientId: string;
  phone: string;
  instancia: string | null;
  destino: string | null;
  texto: (nome: string) => string;
  anotar: AnotarFalha;
  tarde: AnotarFalhaTardia;
}): void {
  if (!a.instancia || !a.destino) return;
  // A conversa de teste (DDD 00) nunca avisa ninguém.
  if (telefoneImpossivel(a.phone)) return;
  const { instancia, destino } = a;
  try {
    after(async () => {
      try {
        const nome = await nomeDoTelefone(createServiceClient(), a.clientId, a.phone);
        const envio = await enviarAvisoAoTime(instancia, destino, a.texto(nome ?? ""));
        if (!envio.ok) await a.tarde("aviso_agenda", envio.erro ?? "recusado pela Evolution");
      } catch (e) {
        await a.tarde("aviso_agenda", e);
      }
    });
  } catch (e) {
    a.anotar("aviso_agenda", e);
  }
}

/**
 * Quantas respostas da IA esta conversa recebeu na última hora (`JANELA_DO_TETO_MS`),
 * pela regra de `respostaDaIa` (lib/mensagem.ts, o filtro `OR_DO_TIPO_DA_RESPOSTA_DA_IA`
 * mora ao lado dela). Uma contagem
 * HEAD pelo índice `(client_id, phone, created_at)`. Falhar = null: o turno atende.
 */
async function respostasNaUltimaHora(
  svc: ReturnType<typeof createServiceClient>,
  clientId: string,
  phone: string,
  anotar: AnotarFalha
): Promise<number | null> {
  const { count, error } = await svc
    .from("chat_messages")
    .select("id", { count: "exact", head: true })
    .eq("client_id", clientId)
    .eq("phone", phone)
    .gt("created_at", new Date(Date.now() - JANELA_DO_TETO_MS).toISOString())
    .not("bot_message", "is", null)
    .neq("bot_message", "")
    .or(OR_DO_TIPO_DA_RESPOSTA_DA_IA);
  if (error) {
    anotar("teto", error);
    return null;
  }
  return count ?? 0;
}

/**
 * O turno já pediu uma pessoa a um robô nesta conversa depois do envio da campanha?
 * (`agent_turns.robo = 'pediu_pessoa'`, só turnos reais.) Falhar = false: pedir de novo
 * uma vez é melhor que calar uma pessoa.
 */
async function jaPediuPessoaDesde(
  svc: ReturnType<typeof createServiceClient>,
  clientId: string,
  phone: string,
  desde: string,
  anotar: AnotarFalha
): Promise<boolean> {
  const { data, error } = await svc
    .from("agent_turns")
    .select("id")
    .eq("client_id", clientId)
    .gte("created_at", desde)
    .eq("phone", phone)
    .eq("dry_run", false)
    .eq("robo", "pediu_pessoa")
    .limit(1);
  if (error) {
    anotar("robo", error);
    return false;
  }
  return (data ?? []).length > 0;
}

/** O nome do contato (`nomeDoContato`) pelo telefone, para a agenda; null sem nome. */
async function nomeDoTelefone(
  svc: ReturnType<typeof createServiceClient>,
  clientId: string,
  phone: string
): Promise<string | null> {
  const { data } = await svc
    .from("dados_cliente")
    .select("display_name, nomewpp")
    .eq("client_id", clientId)
    .eq("telefone", phone)
    .maybeSingle();
  return nomeDoContato(data);
}
