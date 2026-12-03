import "server-only";
import { envDoServidor } from "@/lib/env";
import { cobrancaEmAberto } from "@/lib/billing";
import { diaIsoSP } from "@/lib/fuso";

// Cliente da API do Asaas. SÓ NO SERVIDOR: a chave é um segredo de conta
// inteira (cria cobrança, move dinheiro), então nunca pode chegar no browser.
//
// Ambiente: qualquer valor diferente de "producao" cai no sandbox, de
// propósito. Errar para o lado do sandbox é gratuito; errar para o lado da
// produção cobra dinheiro de alguém.
//
// ⚠️ A chave do Asaas começa com "$". No `.env.local` ela precisa ser escrita
// com contrabarra (`\$aact_...`), senão o Next expande como referência a outra
// variável e ela chega VAZIA aqui, sem erro nenhum. Na Vercel vai crua, sem a
// contrabarra.

const SANDBOX = "https://api-sandbox.asaas.com/v3";
const PRODUCAO = "https://api.asaas.com/v3";

export class AsaasError extends Error {
  status: number;
  code: string | null;
  constructor(status: number, message: string, code: string | null = null) {
    super(message);
    this.name = "AsaasError";
    this.status = status;
    this.code = code;
  }
}

/** A frase da tela quando o Asaas recusa a NOSSA credencial (nunca a mensagem dele). */
export const FRASE_GATEWAY_FORA =
  "Não conseguimos falar com o meio de pagamento agora. Tente de novo em alguns minutos.";

/**
 * 401 e 403 do Asaas são configuração NOSSA (chave errada, desabilitada ou sem
 * permissão), não dado inválido do cliente (B6 do relatório de 02/12/2026: o dono
 * veria "A chave de API fornecida é inválida"). Viram 502 com a frase nossa e o
 * detalhe vai para o log do servidor. Outro erro: `null`, e a rota segue com o
 * mapeamento que já tinha.
 */
export function erroDeCredencialDoAsaas(
  e: AsaasError,
  onde: string
): { status: 502; error: string } | null {
  if (e.status !== 401 && e.status !== 403) return null;
  console.error(`o Asaas recusou a credencial (${e.status}) em ${onde}:`, e.code ?? "sem código", e.message);
  return { status: 502, error: FRASE_GATEWAY_FORA };
}

export function asaasBaseUrl(): string {
  return envDoServidor("ASAAS_ENV") === "producao" ? PRODUCAO : SANDBOX;
}

export function asaasIsSandbox(): boolean {
  return envDoServidor("ASAAS_ENV") !== "producao";
}

async function call<T>(
  path: string,
  init?: { method?: string; body?: unknown }
): Promise<T> {
  const key = envDoServidor("ASAAS_API_KEY");
  if (!key) {
    throw new AsaasError(500, "o pagamento precisa de ASAAS_API_KEY no servidor");
  }

  let res: Response;
  try {
    res = await fetch(`${asaasBaseUrl()}${path}`, {
      method: init?.method ?? "GET",
      headers: {
        access_token: key,
        accept: "application/json",
        "content-type": "application/json",
      },
      body: init?.body === undefined ? undefined : JSON.stringify(init.body),
    });
  } catch {
    // Não repassa a mensagem de rede crua: ela pode conter a URL com dados.
    throw new AsaasError(502, "falha de rede ao contatar o Asaas");
  }

  const texto = await res.text();
  let json: unknown = null;
  try {
    json = texto ? JSON.parse(texto) : null;
  } catch {
    json = null;
  }

  if (!res.ok) {
    // Formato de erro do Asaas: { errors: [{ code, description }] }. Lido com
    // cuidado porque um formato diferente não pode virar exceção de leitura.
    const erro = (json as { errors?: { code?: string; description?: string }[] })
      ?.errors?.[0];
    throw new AsaasError(
      res.status,
      erro?.description || `o Asaas respondeu com erro (${res.status})`,
      erro?.code ?? null
    );
  }

  return json as T;
}

// ---------------------------------------------------------------------------
// Tipos (só o que a gente usa; a resposta do Asaas tem muito mais campo)
// ---------------------------------------------------------------------------

export interface AsaasCustomer {
  id: string;
  name: string;
  cpfCnpj: string;
}

export interface AsaasSubscription {
  id: string;
  customer: string;
  value: number;
  cycle: string;
  status: string;
  nextDueDate: string;
  externalReference: string | null;
}

/**
 * Uma cobrança gerada pela assinatura. `invoiceUrl` é a página do Asaas onde a
 * pessoa escolhe a forma e paga: é para lá que o app manda o
 * cliente. Confirmado no sandbox (GET /subscriptions/{id}/payments).
 */
export interface AsaasPayment {
  id: string;
  status: string;
  value: number;
  dueDate: string;
  invoiceUrl: string;
  bankSlipUrl: string | null;
  subscription: string | null;
  customer: string;
  externalReference: string | null;
}

/**
 * Cria o cliente no Asaas. Aqui "cliente" é a EMPRESA QUE PAGA A GENTE (o
 * tenant), não o lead que manda mensagem no WhatsApp dela (isso é
 * `dados_cliente`). O `externalReference` guarda o `clients.id` para o webhook
 * conseguir voltar ao tenant mesmo se algum id se perder.
 *
 * `notificationDisabled: true` desliga TODAS as notificações de cobrança do Asaas
 * (e-mail, SMS, voz, WhatsApp) para este cliente (decisão do dono, 02/12/2026): o
 * aviso de atraso sai do próprio Atenda. Campo do `POST /v3/customers` na doc atual.
 */
export function createCustomer(params: {
  name: string;
  cpfCnpj: string;
  email: string;
  externalReference: string;
  mobilePhone?: string;
}): Promise<AsaasCustomer> {
  return call<AsaasCustomer>("/customers", {
    method: "POST",
    body: { ...params, notificationDisabled: true },
  });
}

/**
 * Cria a assinatura mensal. `billingType: UNDEFINED` deixa a pessoa escolher a
 * forma na fatura do Asaas. O dono quer só Pix ou cartão (02/12/2026), mas a
 * assinatura aceita UM valor (`UNDEFINED`, `BOLETO`, `CREDIT_CARD`, `PIX`, doc de
 * `POST /v3/subscriptions`): não existe "Pix ou cartão". Com `UNDEFINED` a fatura
 * ainda oferece boleto; as opções reais estão no relatório de 02/12/2026 e a
 * escolha é do dono. A tela já não promete boleto.
 */
export function createSubscription(params: {
  customer: string;
  value: number;
  nextDueDate: string; // YYYY-MM-DD
  description: string;
  externalReference: string;
}): Promise<AsaasSubscription> {
  return call<AsaasSubscription>("/subscriptions", {
    method: "POST",
    body: {
      billingType: "UNDEFINED",
      cycle: "MONTHLY",
      ...params,
    },
  });
}

/** Troca de plano: muda o valor da assinatura existente. */
export function updateSubscription(
  id: string,
  params: { value?: number; description?: string }
): Promise<AsaasSubscription> {
  return call<AsaasSubscription>(`/subscriptions/${id}`, {
    method: "PUT",
    body: params,
  });
}

/** Cancelamento pedido pelo cliente. */
export function deleteSubscription(id: string): Promise<{ deleted: boolean }> {
  return call<{ deleted: boolean }>(`/subscriptions/${id}`, { method: "DELETE" });
}

/**
 * Cobranças de uma assinatura, da mais recente para a mais antiga. Usado para
 * pegar a `invoiceUrl` da cobrança em aberto e mandar a pessoa para lá.
 */
export async function subscriptionPayments(
  id: string
): Promise<AsaasPayment[]> {
  const r = await call<{ data?: AsaasPayment[] }>(`/subscriptions/${id}/payments`);
  return Array.isArray(r?.data) ? r.data : [];
}

/**
 * A cobrança que a pessoa tem que pagar: a em atraso mais antiga, senão a a
 * vencer de menor vencimento (`cobrancaEmAberto`, lib/billing.ts). Sem nenhuma
 * em aberto, a mais recente da lista, como antes.
 */
export async function openPayment(id: string): Promise<AsaasPayment | null> {
  const pagamentos = await subscriptionPayments(id);
  return cobrancaEmAberto(pagamentos) ?? pagamentos[0] ?? null;
}

/**
 * Hoje em YYYY-MM-DD (formato que o Asaas espera), no dia civil de SÃO PAULO
 * (`diaIsoSP`, lib/fuso.ts). Em UTC, quem assinava depois das 21h ganhava
 * vencimento de amanhã (B7 do relatório de 02/12/2026).
 */
export function hojeISO(now: Date = new Date()): string {
  return diaIsoSP(now);
}
