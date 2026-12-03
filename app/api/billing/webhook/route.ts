import { randomUUID } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";
import {
  EVENTOS_DO_ATRASO,
  cobrancasEmAtraso,
  decisaoDoEvento,
  eventoAindaPorAplicar,
  eventoDoHistorico,
} from "@/lib/billing";
import { segredoConfere } from "@/lib/segredo";
import type { Json, Tables } from "@/lib/database.types";
import { esquemaDoEventoAsaas } from "@/lib/asaas-esquema";
import { conferirNaSombra } from "@/lib/rota";
import { envDoServidor } from "@/lib/env";

// Webhook do Asaas: é ele que muda o estado da assinatura de um tenant.
//
// Rota PÚBLICA por natureza (o gateway precisa alcançar pela internet), então a
// autenticação é o `asaas-access-token`, o mesmo token cadastrado no painel do
// Asaas. Sem isso, qualquer um que descubra a URL manda "pagamento confirmado" e
// libera conta de graça.
//
// IDEMPOTENTE pelo id do evento, como a documentação do Asaas recomenda: o
// gateway reenvia em caso de falha, e `billing_events.asaas_event_id` é UNIQUE.
// O reenvio de um evento JÁ PROCESSADO bate na constraint e sai por 200 sem
// reprocessar; o de um evento gravado e nunca processado (a função caiu no meio)
// é aplicado agora (`eventoAindaPorAplicar`, decisão do dono de 03/12/2026).
//
// Só responde diferente de 200 o que pode dar certo na próxima tentativa (token,
// variável de ambiente, falha ao gravar). Com o envio SEQUENCIAL do Asaas, 15
// falhas seguidas param a fila de todas as empresas: um corpo malformado, que
// nunca vai dar certo, fica registrado e sai por 200 (decisão do dono, 03/12/2026).
// Também responde 200 quando não consegue casar o evento com um tenant.

interface PagamentoAsaas {
  id?: string;
  status?: string;
  value?: number;
  subscription?: string | null;
  customer?: string | null;
  externalReference?: string | null;
}

interface EventoAsaas {
  id?: string;
  event?: string;
  payment?: PagamentoAsaas;
}

/** As colunas que as três buscas do tenant trazem: o vitalício e o que a decisão do evento lê. */
const COLUNAS_DO_TENANT = "id, vitalicio_desde, subscription_status, billing_subscription_id";

type TenantDoEvento = Pick<
  Tables<"clients">,
  "id" | "vitalicio_desde" | "subscription_status" | "billing_subscription_id"
>;

/** Teto do texto cru guardado de um corpo que não é JSON. */
const TETO_DO_CORPO_INVALIDO = 20_000;

/**
 * As cobranças em atraso da assinatura atual, pelo histórico de `billing_events` do
 * tenant (sem o evento que está sendo processado). Leitura que falha devolve lista
 * vazia, ou seja, o comportamento de antes (o pagamento libera): perder o evento
 * seria pior, porque o reenvio do Asaas bate no UNIQUE e não reprocessa.
 */
async function historicoDoAtraso(
  svc: ReturnType<typeof createServiceClient>,
  clientId: string,
  assinatura: string,
  eventoAtual: number | null,
): Promise<string[]> {
  let q = svc
    .from("billing_events")
    .select("id, event, error, processed_at, cobranca:payload->payment->>id")
    .eq("client_id", clientId)
    .eq("payload->payment->>subscription", assinatura)
    .in("event", EVENTOS_DO_ATRASO);
  if (eventoAtual !== null) q = q.lt("id", eventoAtual);
  // eslint-disable-next-line no-restricted-syntax -- não é lista de tela: é o histórico de UMA assinatura (uns 3 eventos por mês), dobrado em ordem por `cobrancasEmAtraso`; o teto só protege de um histórico anômalo
  const { data, error } = await q.order("id", { ascending: true }).limit(500);
  if (error) {
    console.error("falha ao ler o histórico de atraso da cobrança:", error.message);
    return [];
  }
  return cobrancasEmAtraso((data ?? []).map(eventoDoHistorico));
}

/**
 * Corpo que nunca vai dar certo (não é JSON, ou falta `id` ou `event`): fica registrado
 * com um id nosso, para a investigação, e a rota responde 200 para não travar a fila
 * sequencial do Asaas. Falhar a gravação só vai para o log: o corpo continua inválido.
 */
async function registrarCorpoInvalido(
  svc: ReturnType<typeof createServiceClient>,
  motivo: string,
  payload: NonNullable<Json>,
): Promise<NextResponse> {
  console.error("webhook do Asaas com corpo inválido:", motivo);
  const { error } = await svc.from("billing_events").insert({
    asaas_event_id: `invalido:${randomUUID()}`,
    event: "CORPO_INVALIDO",
    client_id: null,
    payload,
    processed_at: new Date().toISOString(),
    error: `ignorado: ${motivo}`,
  });
  if (error) console.error("falha ao registrar o corpo inválido do webhook:", error.message);
  return NextResponse.json({ received: true, invalido: true });
}

export async function POST(req: NextRequest) {
  const esperado = envDoServidor("ASAAS_WEBHOOK_TOKEN");
  if (!esperado) {
    console.error("webhook do Asaas chamado sem ASAAS_WEBHOOK_TOKEN configurado");
    return NextResponse.json({ error: "não configurado" }, { status: 500 });
  }
  if (!segredoConfere(req.headers.get("asaas-access-token"), esperado)) {
    return NextResponse.json({ error: "não autorizado" }, { status: 401 });
  }

  const svc = createServiceClient();

  // Nunca nulo aqui: um corpo `null` quebra em `corpo.id` antes do insert (o gerador de tipos
  // passou a dizer `NonNullable<Json>` para colunas jsonb not null, 01/12/2026).
  const texto = await req.text();
  let bruto: NonNullable<Json>;
  try {
    const lido = JSON.parse(texto) as Json;
    if (lido === null || typeof lido !== "object" || Array.isArray(lido)) {
      return registrarCorpoInvalido(svc, "corpo sem objeto JSON", { corpo: lido });
    }
    bruto = lido;
  } catch {
    return registrarCorpoInvalido(svc, "JSON inválido", { texto: texto.slice(0, TETO_DO_CORPO_INVALIDO) });
  }
  // Modo sombra (2.9 do plano de dados): só registra o que fugir do esquema.
  conferirNaSombra(esquemaDoEventoAsaas, bruto, "/api/billing/webhook");
  const corpo = bruto as EventoAsaas;

  const eventoId = typeof corpo.id === "string" ? corpo.id : "";
  const evento = typeof corpo.event === "string" ? corpo.event : "";
  if (!eventoId || !evento) {
    return registrarCorpoInvalido(svc, "evento sem id ou tipo", bruto);
  }

  const pagamento = corpo.payment ?? {};

  // Acha o tenant: pela assinatura, pelo cliente do gateway, ou pelo
  // externalReference (que guarda o clients.id na criação). Três caminhos
  // porque perder um pagamento por causa de um id é pior que uma query a mais.
  // Cada busca já traz o que a decisão lê (`COLUNAS_DO_TENANT`): o vitalício
  // (nunca reescrito), o estado e a assinatura ATUAL (evento de assinatura
  // antiga não muda nada).
  let tenant: TenantDoEvento | null = null;
  if (pagamento.subscription) {
    const { data } = await svc
      .from("clients")
      .select(COLUNAS_DO_TENANT)
      .eq("billing_subscription_id", pagamento.subscription)
      .maybeSingle();
    tenant = data;
  }
  if (!tenant && pagamento.customer) {
    const { data } = await svc
      .from("clients")
      .select(COLUNAS_DO_TENANT)
      .eq("billing_customer_id", pagamento.customer)
      .maybeSingle();
    tenant = data;
  }
  if (!tenant && pagamento.externalReference) {
    const { data } = await svc
      .from("clients")
      .select(COLUNAS_DO_TENANT)
      .eq("id", pagamento.externalReference)
      .maybeSingle();
    tenant = data;
  }
  const clientId = tenant?.id ?? null;

  // Grava o evento ANTES de aplicar a regra (recomendação do Asaas). O UNIQUE
  // é o que garante que reenvio não reprocessa.
  const { data: inserido, error: insErr } = await svc
    .from("billing_events")
    .insert({
      asaas_event_id: eventoId,
      event: evento,
      client_id: clientId,
      payload: bruto,
    })
    .select("id")
    .maybeSingle();

  let registrado: { id: number } | null = inserido;
  if (insErr) {
    // 23505 = violação de unicidade, ou seja, evento repetido.
    if (insErr.code !== "23505") {
      console.error("falha ao gravar evento de cobrança:", insErr.message);
      return NextResponse.json({ error: "falha ao gravar o evento" }, { status: 500 });
    }
    const { data: existente, error: lerErr } = await svc
      .from("billing_events")
      .select("id, processed_at")
      .eq("asaas_event_id", eventoId)
      .maybeSingle();
    if (lerErr) {
      // Sem saber se foi processado, o reenvio do Asaas tenta de novo depois.
      console.error("falha ao ler o evento repetido:", lerErr.message);
      return NextResponse.json({ error: "falha ao ler o evento" }, { status: 500 });
    }
    // Já processado: sucesso, sem reprocessar. Gravado e nunca processado: aplica agora.
    if (!eventoAindaPorAplicar(existente)) {
      return NextResponse.json({ received: true, duplicado: true });
    }
    registrado = existente ? { id: existente.id } : null;
  }

  if (!clientId) {
    // Evento de alguém que não é nosso tenant (ou teste). Fica registrado com
    // client_id nulo, que já é a informação útil.
    return NextResponse.json({ received: true, semTenant: true });
  }

  const agora = new Date();

  // A DECISÃO é pura (`decisaoDoEvento`, lib/billing.ts). CONTA VITALÍCIA NUNCA
  // É REESCRITA PELO GATEWAY (o gatilho `clients_guarda_da_conta` recusa a
  // escrita no banco também). Evento de outra assinatura, ou de conta sem
  // assinatura (cancelada), só fica registrado (B4, 02/12/2026: o RECEIVED
  // tardio de dezembro reativou uma conta cancelada), menos o estorno depois de
  // cancelar, que corta o período (03/12/2026). Conta em atraso só sai do
  // atraso pela cobrança que está em atraso, que sai do NOSSO histórico de
  // eventos (sem chamar o Asaas), lido só quando a conta está em atraso.
  const conta = {
    vitalicio: !!tenant?.vitalicio_desde,
    subscription_status: tenant?.subscription_status ?? "",
    billing_subscription_id: tenant?.billing_subscription_id ?? null,
  };
  const emAtraso =
    !conta.vitalicio && conta.subscription_status === "past_due" && conta.billing_subscription_id
      ? await historicoDoAtraso(svc, clientId, conta.billing_subscription_id, registrado?.id ?? null)
      : [];
  const decisao = decisaoDoEvento(
    evento,
    agora,
    conta,
    { id: pagamento.id ?? null, subscription: pagamento.subscription ?? null },
    emAtraso,
  );
  let erro: string | null = decisao.motivo;
  if (decisao.update) {
    const { error: upErr, data: linhas } = await svc
      .from("clients")
      .update({ ...decisao.update, billing_updated_at: agora.toISOString() })
      .eq("id", clientId)
      .select("id");
    if (upErr || !linhas?.length) {
      erro = upErr?.message ?? "update não afetou nenhuma linha";
      console.error("falha ao aplicar evento de cobrança:", erro);
    }
  }

  if (registrado?.id) {
    await svc
      .from("billing_events")
      .update({ processed_at: new Date().toISOString(), error: erro, client_id: clientId })
      .eq("id", registrado.id);
  }

  return NextResponse.json({ received: true });
}
