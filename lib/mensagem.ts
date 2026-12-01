// Quem respondeu uma linha de chat_messages.
//
// Módulo PURO (zero imports), igual a lib/delta.ts e lib/billing.ts: existe
// porque a regra estava escrita DUAS vezes, em lib/valor.ts e lib/metrics.ts,
// e as duas erravam igual.
//
// O DEFEITO QUE ISTO CONSERTA (medido em 27/08/2026, na OBM): as duas diziam
// "resposta da IA é bot_message com message_type <> 'manual'". Só que
// `imported` também não é 'manual', então as respostas que o PRÓPRIO DONO
// digitou à mão no WhatsApp, antes de a IA existir, entravam como trabalho da
// IA. Eram 84 das 94 linhas que a OBM contava como IA. Na tela isso virava
// "31 mensagens respondidas em fim de semana" quando a IA mandou 3, e
// "46 de 47 conversas atendidas sem intervenção do time" quando eram 2.
//
// É exatamente o erro que o produto não pode cometer: o cliente confere no
// WhatsApp dele em dez segundos, e "a IA não inventa" é o nosso eixo.
//
// ⚠️ CÓPIAS EM SQL (R-18, auditoria de 01/10/2026). O painel agrega no banco
// porque o "Max rows" do PostgREST corta qualquer conjunto de linhas em 1000, e
// por isso a regra existe TAMBÉM em SQL, nestes lugares e só nestes:
//   - public.painel_janelas e public.painel_series
//     (supabase/migrations/20261001225553_painel_agregados_janelas_series.sql)
//   - public.painel_verbatim (mesma migration)
//   - as cinco consultas de docs/instrumentacao-uso.md
// A tradução, que as três funções repetem igual:
//   ehImportada(t)     <=>  message_type = 'imported'
//   respostaDaIa(m)    <=>  coalesce(bot_message, '') <> ''
//                           and message_type is distinct from 'manual'
//                           and message_type is distinct from 'imported'
//                           and message_type is distinct from 'lembrete'
//   respostaHumana(m)  <=>  coalesce(bot_message, '') <> ''
//                           and message_type in ('manual', 'imported')
//   `!!m.user_message` <=>  coalesce(user_message, '') <> ''   (sem btrim)
// Quem acrescentar um `message_type` novo (agendamento, template...) muda ESTE
// arquivo e essas funções juntos. O teste que prova que os dois lados concordam
// é e2e/painel-agregado.serial.spec.ts (semeia todas as combinações de tipo e
// texto e compara o banco com `agregarLinhas`, que usa as funções abaixo).
// Única diferença declarada: `painel_verbatim` exige texto não vazio DEPOIS do
// btrim, porque `escolherVerbatim` (lib/painel.ts) faz o mesmo `trim()` em
// seguida; a linha só de espaços é resposta da IA para a contagem e nunca vira
// frase de vitrine.

/** Histórico do WhatsApp trazido no onboarding. Aconteceu ANTES da IA. */
export const IMPORTADA = "imported";
/** Alguém do time respondeu pelo CRM. */
export const MANUAL = "manual";
/**
 * Lembrete automático da agenda (28/10/2026, `/api/agenda/lembretes`): o
 * PRODUTO mandou, sem IA e sem gente. Não é resposta da IA nem do time, e não
 * entra em nenhuma conta de quem respondeu.
 */
export const LEMBRETE = "lembrete";
/**
 * Mídia que a IA mandou (04/11/2026, `lib/midias.ts`): o n8n grava a linha com
 * `media_url` e SEM `bot_message`, então ela não é resposta da IA nem do time em
 * nenhuma conta (a frase que acompanha já é a resposta). Na conversa vira balão
 * enviado da IA (`features/conversas/components/thread/bolhas.ts`), e na ficha não entra em Arquivos
 * (que lista os tipos recebidos). As cópias em SQL não mudam: todas exigem
 * `bot_message` não vazio.
 */
export const MIDIA_DA_IA = "midia_ia";

/** A linha é uma mídia que a IA mandou (vídeo ou imagem do catálogo da empresa). */
export function ehMidiaDaIa(messageType: string | null): boolean {
  return messageType === MIDIA_DA_IA;
}

/** A linha veio do histórico importado (portanto é anterior ao agente). */
export function ehImportada(messageType: string | null): boolean {
  return messageType === IMPORTADA;
}

/** A linha é o lembrete automático da agenda (nem IA nem time). */
export function ehLembrete(messageType: string | null): boolean {
  return messageType === LEMBRETE;
}

/** A linha foi enviada por alguém do time pelo CRM (balão enviado, não da IA). */
export function ehManual(messageType: string | null): boolean {
  return messageType === MANUAL;
}

/**
 * A linha carrega uma resposta DA IA?
 *
 * Note que uma linha só é resposta quando tem `bot_message`: a mesma linha pode
 * ter a mensagem recebida e a resposta juntas, porque é assim que o n8n grava.
 */
export function respostaDaIa(m: {
  bot_message: string | null;
  message_type: string | null;
}): boolean {
  return (
    !!m.bot_message && m.message_type !== MANUAL && m.message_type !== IMPORTADA && m.message_type !== LEMBRETE
  );
}

/**
 * `respostaDaIa` como filtro do PostgREST (a contagem do teto, lib/agent-turn.ts): a linha
 * com `bot_message` não vazio e este `.or()` no `message_type`. Mude junto com a regra acima.
 */
export const OR_DO_TIPO_DA_RESPOSTA_DA_IA = `message_type.is.null,message_type.not.in.(${MANUAL},${IMPORTADA},${LEMBRETE})`;

/**
 * A linha carrega uma resposta de GENTE?
 *
 * São dois casos, e o segundo é o que faltava: o envio manual pelo CRM, e o
 * histórico importado com `bot_message`, que é o dono respondendo à mão no
 * celular dele antes de existir agente nenhum.
 */
export function respostaHumana(m: {
  bot_message: string | null;
  message_type: string | null;
}): boolean {
  if (!m.bot_message) return false;
  return m.message_type === MANUAL || m.message_type === IMPORTADA;
}

/** Até quanto tempo atrás uma mensagem sem resposta conta como parte do lote atual. */
export const JANELA_DO_LOTE_MS = 10 * 60_000;

/**
 * Tira do histórico as mensagens do LOTE que está sendo respondido agora.
 *
 * ⚠️ Por que existe (30/09/2026, achado do dono: áudio, texto e imagem de uma vez).
 * O n8n passou a gravar CADA mensagem recebida na hora, com a própria mídia, e a
 * resposta da IA numa linha separada. Então, quando o cérebro roda, as mensagens
 * do lote JÁ estão em `chat_messages` e TAMBÉM chegam juntas no `message` do
 * pedido; sem este corte a IA leria cada uma duas vezes.
 *
 * O lote são as linhas mais recentes, em sequência, que têm mensagem do cliente,
 * NÃO têm resposta, chegaram há menos de `JANELA_DO_LOTE_MS` E cujo texto está
 * no `mensagem` do pedido. A última condição é o que torna o corte exato: uma
 * mensagem sem resposta que NÃO veio no pedido (a que chegou com a IA pausada,
 * por exemplo) continua no histórico e a IA não a esquece. `linhas` vem do
 * banco da mais NOVA para a mais antiga. Na retomada (orientar) não se corta
 * nada: não há mensagem nova, e o que o cliente disse sem resposta é o assunto.
 */
export function semLoteAtual<
  T extends { user_message: string | null; bot_message: string | null; created_at: string | null },
>(linhas: T[], agora: number, mensagem: string): T[] {
  let i = 0;
  while (i < linhas.length) {
    const l = linhas[i];
    const t = Date.parse(l.created_at ?? "");
    const texto = l.user_message?.trim() ?? "";
    const doLote =
      !!texto &&
      mensagem.includes(texto) &&
      !l.bot_message?.trim() &&
      Number.isFinite(t) &&
      agora - t <= JANELA_DO_LOTE_MS;
    if (!doLote) break;
    i++;
  }
  return linhas.slice(i);
}

/**
 * As linhas do histórico (da mais NOVA para a mais antiga) com o envio da campanha
 * no lugar dele, como fala da empresa (03/11/2026). O envio não é linha de
 * `chat_messages`: o cron da prospecção manda direto pela Evolution. Se a janela
 * já está cheia de linhas mais novas que o envio, ele fica de fora (a seção
 * ORIGEM DESTE CONTATO do prompt já traz o texto).
 */
export function comEnvioDaCampanha<T extends { user_message: string | null; bot_message: string | null; created_at: string | null }>(
  linhas: T[],
  envio: { enviadoEm: string; texto: string },
  janela: number
): (T | { user_message: null; bot_message: string; created_at: string })[] {
  const t = Date.parse(envio.enviadoEm);
  // A primeira linha que não é mais nova que o envio; -1 = todas são.
  const i = linhas.findIndex((l) => !(Date.parse(l.created_at ?? "") > t));
  if (i === -1 && linhas.length >= janela) return linhas;
  const linha = { user_message: null, bot_message: envio.texto, created_at: envio.enviadoEm };
  return i === -1 ? [...linhas, linha] : [...linhas.slice(0, i), linha, ...linhas.slice(i)];
}

/**
 * Quantas mensagens a conversa aberta traz por vez (01/10/2026,
 * docs/plano-carregamento.md, fase 4): as mais recentes ao abrir, e as
 * anteriores de tantas em tantas ao rolar para cima.
 */
export const PAGINA_MENSAGENS = 30;
