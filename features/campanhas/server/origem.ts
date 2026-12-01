import "server-only";
import { ACTOR_APIFY } from "../apify-campos";
import { grafiasDeDigitos } from "@/lib/avisos";
import { FONTE_PLANILHA } from "../planilha-de-leads";
import { textoParaLead, type OrigemDaCampanha, type OrigemDoContato } from "../regras";
import type { AgenteDaCampanha, NascimentoDaCampanha } from "@/lib/agente-do-turno";
import type { AnotarFalha } from "@/lib/falhas-do-turno";
import type { Supa } from "@/lib/supabase/tipos";

// A ORIGEM DE UM CONTATO para o turno do agente (03/11/2026): se a empresa mandou
// uma mensagem de campanha a este telefone, o envio mais recente, com o texto
// exato que saiu. Desde 11/11/2026 o texto é gravado no envio (o nome limpo e a
// saudação da hora mudam o texto, e a linha de saída mudou); os envios de antes
// foram gravados pela migração com o texto da época. Sem texto gravado, ele é
// refeito pela mesma função do cron (`textoParaLead`), na hora do envio.
// Desde 07/11/2026 também de onde veio o contato (a fonte da lista do lead): a IA
// responde "de onde tirou meu número?" pelo fato, não pelo texto enviado.
// Desde 27/11/2026 também o NASCIMENTO (quem atende, `escolherAgente`): o envio mais
// recente antes da primeira mensagem do contato nesta empresa, com o agente que a
// campanha escolheu (embed pela FK composta `prospeccao_campanhas_agente_fkey`).
// Só leitura; quem decide o que fazer com isso é a persona e o resolvedor.
//
// Roda em TODO turno de toda empresa, e quase nenhum telefone é lead: começa pelo
// índice único do telefone e para ali quando não é (uma leitura). Para um lead, a
// primeira mensagem é UMA leitura a mais (índice `client_id, phone, created_at`),
// em paralelo com a do envio.

/** A fonte gravada na lista do lead, como a IA a conhece. Fonte desconhecida = null (nunca um palpite). */
export function origemDoContato(fonte: string | null | undefined): OrigemDoContato | null {
  if (fonte === ACTOR_APIFY) return "google";
  if (fonte === FONTE_PLANILHA) return "planilha";
  return null;
}

/** Uma reserva sem texto mais nova que isto é uma sequência ainda saindo (o tick dura até 120 s). */
const SEQUENCIA_EM_ANDAMENTO_MS = 3 * 60_000;

/** As colunas do agente da campanha que o turno precisa (prompt incluído: só para lead). */
const COLUNAS_DO_AGENTE =
  "id, client_id, nome, padrao, ativo, arquivado_em, pode_agendar, persona, agent_config, prompt_mode, regras_salvas";
// ⚠️ O embed pela FK NOMEADA, como o das buscas abaixo: nunca deixar o PostgREST adivinhar.
const CAMPANHA = `prospeccao_campanhas!inner(id, client_id, prospeccao_variantes(ordem, texto), agentes!prospeccao_campanhas_agente_fkey(${COLUNAS_DO_AGENTE}))`;

/**
 * O envio de campanha mais recente da empresa para este telefone, ou null. Lança o
 * erro da leitura do envio; a falha da primeira mensagem vai a `anotar` (o turno).
 */
export async function origemDaCampanha(
  svc: Supa,
  clientId: string,
  phone: string,
  anotar?: AnotarFalha
): Promise<OrigemDaCampanha | null> {
  const { data: leads, error } = await svc
    .from("prospeccao_leads")
    // ⚠️ O embed DESAMBIGUADO pela FK (23/11/2026): existem dois caminhos entre as
    // tabelas (a FK `busca_id`, a busca de entrada do lead, e a ligação
    // `prospeccao_busca_leads`). Sem o `!fk` o PostgREST devolve erro em TODO turno
    // e a trava de robô nunca rodou (docs/adr/2026-11-24-campaign-origin-embed-and-first-reply-window.md).
    .select("id, nome, cidade, parou_em, prospeccao_buscas!prospeccao_leads_busca_id_fkey(fonte)")
    .in("telefone", grafiasDeDigitos(phone.replace(/\D/g, "")));
  if (error) throw error;
  if (!leads || leads.length === 0) return null;
  const ids = leads.map((l) => l.id);
  const envios = () =>
    svc
      .from("prospeccao_campanha_leads")
      .select(`lead_id, variante, enviado_em, texto, ${CAMPANHA}`)
      .in("lead_id", ids)
      .eq("prospeccao_campanhas.client_id", clientId)
      .not("enviado_em", "is", null)
      .order("enviado_em", { ascending: false })
      .limit(1);
  const [{ data: envio, error: eErr }, { data: primeira, error: pErr }] = await Promise.all([
    envios().maybeSingle(),
    svc
      .from("chat_messages")
      .select("created_at")
      .eq("client_id", clientId)
      .eq("phone", phone)
      .not("user_message", "is", null)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle(),
  ]);
  if (eErr) throw eErr;
  // A primeira mensagem só serve para escolher o agente: falhar aqui nunca tira a
  // origem (a trava do robô e a seção ORIGEM). Sem ela, o envio mais recente vale.
  if (pErr) anotar?.("primeira_mensagem", pErr);
  const lead = leads.find((l) => l.id === envio?.lead_id);
  const variante = envio?.prospeccao_campanhas.prospeccao_variantes.find((v) => v.ordem === envio.variante);
  if (!envio?.enviado_em || !lead) return null;
  const em = Date.parse(envio.enviado_em);
  const texto = envio.texto ?? (variante ? textoParaLead(variante.texto, lead.nome, { em, cidade: lead.cidade }) : null);
  if (!texto) return null;

  // NASCIMENTO: o envio mais recente ANTES da primeira mensagem. Quase sempre é o
  // mesmo envio; só um lead que recebeu outra campanha depois de já ter conversado
  // paga uma leitura a mais.
  const primeiraEm = primeira?.created_at ?? null;
  const nascimentoDe = (e: { enviado_em: string | null; prospeccao_campanhas: { id: string; agentes: AgenteDaCampanha | null } }): NascimentoDaCampanha | null =>
    e.enviado_em ? { campanhaId: e.prospeccao_campanhas.id, enviadoEm: e.enviado_em, agente: e.prospeccao_campanhas.agentes } : null;
  let nascimento: NascimentoDaCampanha | null;
  if (!primeiraEm || em <= Date.parse(primeiraEm)) {
    nascimento = nascimentoDe(envio);
  } else {
    const { data: antes, error: aErr } = await envios().lt("enviado_em", primeiraEm).maybeSingle();
    if (aErr) throw aErr;
    nascimento = antes ? nascimentoDe(antes) : null;
  }

  return {
    enviadoEm: envio.enviado_em,
    empresa: lead.nome,
    texto,
    parouEm: lead.parou_em,
    deOnde: origemDoContato(lead.prospeccao_buscas?.fonte),
    nascimento,
    // A sequência ainda saindo (27/11/2026): o cron reservou o lead (`enviado_em` da
    // reserva) e só grava o texto depois da última parte. Um envio sem texto e recente é
    // isso; os antigos têm texto desde a migração de 11/11/2026.
    enviando: envio.texto === null && em > Date.now() - SEQUENCIA_EM_ANDAMENTO_MS,
  };
}
