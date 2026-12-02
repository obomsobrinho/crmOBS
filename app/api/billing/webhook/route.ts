import { NextResponse, type NextRequest } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";
import { cobrancasEmAtraso, decisaoDoEvento, type EventoDoHistorico } from "@/lib/billing";
import { segredoConfere } from "@/lib/segredo";
import type { Json } from "@/lib/database.types";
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
// gateway reenvia em caso de falha, e `billing_events.asaas_event_id` é UNIQUE,
// então o reenvio bate na constraint e sai por 200 sem reprocessar.
//
// Responde 200 mesmo quando não consegue casar o evento com um tenant. Devolver
// erro faria o Asaas reenviar para sempre um evento que nunca vai resolver.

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

interface TenantDoEvento {
  id: string;
  vitalicio_desde: string | null;
  subscription_status: string;
  billing_subscription_id: string | null;
}

/** Os eventos que dizem se uma cobrança entrou ou saiu do atraso (`cobrancasEmAtraso`). */
const EVENTOS_DO_ATRASO = ["PAYMENT_OVERDUE", "PAYMENT_CONFIRMED", "PAYMENT_RECEIVED", "PAYMENT_DELETED"];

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
    .select("id, event, error, cobranca:payload->payment->>id")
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
  const historico: EventoDoHistorico[] = (data ?? []).map((l) => ({
    event: l.event,
    cobranca: typeof l.cobranca === "string" ? l.cobranca : null,
    aplicado: l.error === null,
  }));
  return cobrancasEmAtraso(historico);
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

  // Nunca nulo aqui: um corpo `null` quebra em `corpo.id` antes do insert (o gerador de tipos
  // passou a dizer `NonNullable<Json>` para colunas jsonb not null, 01/12/2026).
  let bruto: NonNullable<Json>;
  let corpo: EventoAsaas;
  try {
    bruto = (await req.json()) as NonNullable<Json>;
    corpo = bruto as EventoAsaas;
    // Modo sombra (2.9 do plano de dados): só registra o que fugir do esquema.
    conferirNaSombra(esquemaDoEventoAsaas, bruto, "/api/billing/webhook");
  } catch {
    return NextResponse.json({ error: "JSON inválido" }, { status: 400 });
  }

  const eventoId = typeof corpo.id === "string" ? corpo.id : "";
  const evento = typeof corpo.event === "string" ? corpo.event : "";
  if (!eventoId || !evento) {
    return NextResponse.json({ error: "evento sem id ou tipo" }, { status: 400 });
  }

  const svc = createServiceClient();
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
  const { data: registrado, error: insErr } = await svc
    .from("billing_events")
    .insert({
      asaas_event_id: eventoId,
      event: evento,
      client_id: clientId,
      payload: bruto,
    })
    .select("id")
    .maybeSingle();

  if (insErr) {
    // 23505 = violação de unicidade, ou seja, evento repetido. É sucesso.
    if (insErr.code === "23505") {
      return NextResponse.json({ received: true, duplicado: true });
    }
    console.error("falha ao gravar evento de cobrança:", insErr.message);
    return NextResponse.json({ error: "falha ao gravar o evento" }, { status: 500 });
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
  // tardio de dezembro reativou uma conta cancelada). Conta em atraso só sai do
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
      .update({ processed_at: new Date().toISOString(), error: erro })
      .eq("id", registrado.id);
  }

  return NextResponse.json({ received: true });
}
