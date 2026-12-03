import { NextResponse, type NextRequest } from "next/server";
import { erroDaRota, lerCorpo, sessaoDaRota } from "@/lib/rota";
import { corpoDaContaDeCobranca } from "@/lib/billing-schemas";
import { createServiceClient } from "@/lib/supabase/service";
import { cobrancaEmAberto, formaDePagamento } from "@/lib/billing";
import {
  acessoAoCancelar,
  digitosDoDocumento,
  documentoCompleto,
  documentoEscondido,
  faturaEmAberto,
  type ResumoDaCobranca,
} from "@/lib/billing-respostas";
import {
  AsaasError,
  erroDeCredencialDoAsaas,
  getCustomer,
  getSubscription,
  subscriptionPayments,
  updateCustomer,
  updateSubscription,
} from "@/lib/asaas";

// A cobrança da aba "Plano e pagamento" do Perfil (decisão do dono, 02/12/2026: pagar,
// trocar de plano e de forma acontecem no Perfil).
//
// GET  = o resumo (assinatura, quem paga, fatura em aberto), lido do Asaas sob demanda
//        quando a aba abre. Só leitura, sem `ativa`: a conta bloqueada precisa ver.
// PUT  = trocar a forma de pagamento (Pix ou cartão) e os dados de quem paga.
//
// Só o dono. O documento nunca é gravado aqui nem volta inteiro para a tela.

async function idsDaConta(clientId: string) {
  const { data, error } = await createServiceClient()
    .from("clients")
    .select("billing_customer_id, billing_subscription_id")
    .eq("id", clientId)
    .maybeSingle();
  if (error) return null;
  return {
    cliente: data?.billing_customer_id ?? null,
    assinatura: data?.billing_subscription_id ?? null,
  };
}

function erroDoGateway(e: unknown, onde: string): NextResponse {
  if (e instanceof AsaasError) {
    const credencial = erroDeCredencialDoAsaas(e, onde);
    if (credencial) return erroDaRota(credencial.status, credencial.error);
    if (e.status >= 400 && e.status < 500) return erroDaRota(400, e.message);
    console.error(`erro do Asaas em ${onde}:`, e.status, e.message);
    return erroDaRota(502, "não foi possível falar com o meio de pagamento agora. Tente de novo em alguns minutos.");
  }
  console.error(`erro inesperado em ${onde}:`, e);
  return erroDaRota(500, "erro inesperado");
}

export async function GET() {
  const r = await sessaoDaRota({ dono: "só o dono vê a cobrança" });
  if ("erro" in r) return r.erro;

  const ids = await idsDaConta(r.mine.id);
  if (!ids) return erroDaRota(500, "falha ao ler a conta");

  try {
    const [assinatura, cliente, cobrancas] = await Promise.all([
      ids.assinatura ? getSubscription(ids.assinatura) : null,
      ids.cliente ? getCustomer(ids.cliente) : null,
      ids.assinatura ? subscriptionPayments(ids.assinatura) : [],
    ]);
    const resumo: ResumoDaCobranca = {
      assinatura: assinatura
        ? {
            valor: assinatura.value,
            proximoVencimento: assinatura.nextDueDate,
            forma: formaDePagamento(assinatura.billingType),
          }
        : null,
      pagador: cliente
        ? {
            nome: cliente.name,
            email: cliente.email ?? null,
            documento: documentoEscondido(cliente.cpfCnpj),
          }
        : null,
      fatura: faturaEmAberto(cobrancaEmAberto(cobrancas)),
      acessoAoCancelar: assinatura
        ? acessoAoCancelar(
            cobrancas,
            { kind: r.mine.access.kind, trialEndsAt: r.mine.trialEndsAt, graceUntil: r.mine.graceUntil },
            new Date(),
          )
        : null,
    };
    return NextResponse.json(resumo);
  } catch (e) {
    return erroDoGateway(e, "GET /api/billing/conta");
  }
}

export async function PUT(req: NextRequest) {
  const r = await sessaoDaRota({ dono: "só o dono pode mudar a cobrança", revalidar: true });
  if ("erro" in r) return r.erro;

  const lido = await lerCorpo(req, corpoDaContaDeCobranca, { motivo: true });
  if ("erro" in lido) return lido.erro;
  const body = lido.dados;

  const forma = body.forma === undefined ? null : formaDePagamento(body.forma);
  if (body.forma !== undefined && !forma) return erroDaRota(400, "escolha Pix ou cartão");

  const dados: { name?: string; email?: string; cpfCnpj?: string } = {};
  if (typeof body.name === "string") {
    const nome = body.name.trim().slice(0, 120);
    if (!nome) return erroDaRota(400, "informe o nome ou a razão social");
    dados.name = nome;
  }
  if (typeof body.email === "string") {
    const email = body.email.trim().toLowerCase();
    if (!email) return erroDaRota(400, "informe o e-mail de cobrança");
    dados.email = email;
  }
  if (typeof body.cpfCnpj === "string" && body.cpfCnpj.trim() !== "") {
    const doc = digitosDoDocumento(body.cpfCnpj);
    if (!documentoCompleto(doc)) return erroDaRota(400, "CPF ou CNPJ incompleto");
    dados.cpfCnpj = doc;
  }
  if (!forma && Object.keys(dados).length === 0) return erroDaRota(400, "nada para mudar");

  const ids = await idsDaConta(r.mine.id);
  if (!ids) return erroDaRota(500, "falha ao ler a conta");
  if (forma && !ids.assinatura) return erroDaRota(409, "não há assinatura para mudar a forma de pagamento");
  if (Object.keys(dados).length > 0 && !ids.cliente) return erroDaRota(409, "ainda não há dados de pagamento");

  try {
    // A forma vale também para as cobranças já geradas e ainda em aberto (a pessoa
    // trocou para pagar de outro jeito, inclusive a que está vencida).
    if (forma && ids.assinatura) {
      await updateSubscription(ids.assinatura, { billingType: forma, updatePendingPayments: true });
    }
    if (Object.keys(dados).length > 0 && ids.cliente) {
      await updateCustomer(ids.cliente, dados);
    }
    return NextResponse.json({ ok: true });
  } catch (e) {
    return erroDoGateway(e, "PUT /api/billing/conta");
  }
}
