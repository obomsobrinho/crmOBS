import { NextResponse, type NextRequest } from "next/server";
import { lerCorpo, sessaoDaRota } from "@/lib/rota";
import { corpoDaAssinatura, corpoDoCancelamento } from "@/lib/billing-schemas";
import { createServiceClient } from "@/lib/supabase/service";
import { acessoAoCancelar, digitosDoDocumento, documentoCompleto } from "@/lib/billing-respostas";
import {
  PLANS,
  formaDePagamento,
  planFor,
  podeAtualizarPendentes,
  primeiroVencimento,
} from "@/lib/billing";
import { diaIsoSP } from "@/lib/fuso";
import { alinharMarcasDoMes } from "@/lib/consumo-ia";
import { agoraMs } from "@/lib/periodo";
import {
  AsaasError,
  createCustomer,
  createSubscription,
  deleteSubscription,
  erroDeCredencialDoAsaas,
  hojeISO,
  openPayment,
  subscriptionPayments,
  updateSubscription,
} from "@/lib/asaas";

// Assinar um plano, trocar de plano (POST) ou cancelar (DELETE).
//
// Esta rota é o motivo de a escolha do plano acontecer DENTRO do app e não numa
// página solta do site: aqui existe sessão, então o pagamento fica ligado ao
// tenant certo. Se a pessoa pagasse fora, sobraria casar por e-mail digitado no
// checkout, que é um texto que ela controla, e daria conta liberada errada.
//
// Devolve `invoiceUrl`, a página do Asaas onde ela paga com a forma escolhida aqui (Pix
// ou cartão), e `pagarAgora`: falso quando a primeira cobrança vence mais adiante (quem
// assina no teste paga no dia em que o teste acaba), e a tela não manda ninguém pagar antes.
// Write via service_role: `clients` não dá UPDATE a `authenticated`.

export async function POST(req: NextRequest) {
  const r = await sessaoDaRota({ dono: "só o dono pode contratar ou trocar o plano", revalidar: true });
  if ("erro" in r) return r.erro;
  const { mine } = r;

  // O corpo cruza o esquema (`lib/billing-schemas.ts`): JSON e plano, com as frases de antes.
  const lido = await lerCorpo(req, corpoDaAssinatura, { motivo: true });
  if ("erro" in lido) return lido.erro;
  const body = lido.dados;
  const plan = body.plan;
  const plano = PLANS[plan];

  const svc = createServiceClient();
  const { data: atual, error: readErr } = await svc
    .from("clients")
    .select("billing_customer_id, billing_subscription_id, billing_plan, vitalicio_desde")
    .eq("id", mine.id)
    .maybeSingle();
  if (readErr) {
    return NextResponse.json({ error: "falha ao ler a conta" }, { status: 500 });
  }
  // Conta vitalícia nunca é cobrada (central do dono): não há o que assinar.
  if (atual?.vitalicio_desde) {
    return NextResponse.json({ error: "esta conta é vitalícia: não há plano a contratar" }, { status: 409 });
  }

  const customerId = (atual?.billing_customer_id as string | null) ?? null;
  const subscriptionId = (atual?.billing_subscription_id as string | null) ?? null;

  try {
    // Já assina: é troca de plano, então muda o valor da assinatura existente
    // em vez de criar outra (duas assinaturas ativas cobrariam duas vezes). O valor
    // novo vale da próxima cobrança em diante, sem proporcional; as pendentes já
    // geradas só acompanham quando são todas futuras (`podeAtualizarPendentes`).
    // O plano (atendentes, teto de IA) muda aqui, na hora.
    if (subscriptionId) {
      const pendentes = await subscriptionPayments(subscriptionId);
      await updateSubscription(subscriptionId, {
        value: plano.priceBRL,
        description: `Plano ${plano.name}`,
        updatePendingPayments: podeAtualizarPendentes(pendentes, hojeISO()),
      });
      const { error: upErr, data: linhas } = await svc
        .from("clients")
        .update({
          billing_plan: plano.key,
          billing_updated_at: new Date().toISOString(),
        })
        .eq("id", mine.id)
        .select("id");
      if (upErr || !linhas?.length) {
        return NextResponse.json(
          { error: "plano alterado no gateway, mas falha ao salvar aqui" },
          { status: 500 }
        );
      }
      await alinharMarcasDoMes(svc, mine.id, agoraMs());
      return NextResponse.json({ ok: true, trocaDePlano: true, plan: plano.key });
    }

    // Assinatura nova: Pix ou cartão, escolhido na nossa tela (sem boleto).
    const forma = formaDePagamento(body.forma);
    if (!forma) {
      return NextResponse.json({ error: "escolha Pix ou cartão" }, { status: 400 });
    }

    // Reaproveita o cliente do Asaas se já existir (caso de quem cancelou e
    // voltou): criar de novo duplicaria a pessoa na conta do gateway, e o
    // documento e o e-mail já estão com ele.
    let cliente = customerId;
    if (!cliente) {
      // Primeira assinatura: precisa do documento, que é exigência do Asaas para
      // emitir a cobrança. Não é escolha nossa. O documento vai para o gateway
      // e NÃO é gravado no nosso banco.
      const cpfCnpj = digitosDoDocumento(body.cpfCnpj);
      if (!documentoCompleto(cpfCnpj)) {
        return NextResponse.json(
          { error: "informe um CPF (11 dígitos) ou CNPJ (14 dígitos)" },
          { status: 400 }
        );
      }
      const nome = (body.name ?? mine.name).trim().slice(0, 120);
      const email = (body.email ?? "").trim().toLowerCase();
      if (!email) {
        return NextResponse.json(
          { error: "informe o e-mail de cobrança" },
          { status: 400 }
        );
      }
      const criado = await createCustomer({
        name: nome,
        cpfCnpj,
        email,
        externalReference: mine.id,
      });
      cliente = criado.id;
    }

    // Primeira cobrança: hoje, ou no dia em que acaba o que a pessoa já tem (o teste
    // em curso, ou o período pago de quem cancelou). Só o `kind` decide qual data vale.
    const hoje = hojeISO();
    const { kind } = mine.access;
    const vencimento = primeiroVencimento({
      hoje,
      fimDoTeste: kind === "em_teste" && mine.trialEndsAt ? diaIsoSP(new Date(mine.trialEndsAt)) : null,
      fimDoPeriodoPago:
        kind === "cancelado_no_periodo" && mine.graceUntil ? diaIsoSP(new Date(mine.graceUntil)) : null,
    });

    const assinatura = await createSubscription({
      customer: cliente,
      value: plano.priceBRL,
      nextDueDate: vencimento,
      description: `Plano ${plano.name}`,
      externalReference: mine.id,
      billingType: forma,
    });

    // O estado da conta NÃO vira 'active' aqui: quem confirma pagamento é o
    // webhook. Assinar não é pagar, e liberar antes de o dinheiro entrar seria
    // dar o produto de graça para quem só clicou.
    const { error: upErr, data: linhas } = await svc
      .from("clients")
      .update({
        billing_provider: "asaas",
        billing_customer_id: cliente,
        billing_subscription_id: assinatura.id,
        billing_plan: plano.key,
        billing_updated_at: new Date().toISOString(),
      })
      .eq("id", mine.id)
      .select("id");
    if (upErr || !linhas?.length) {
      console.error(
        "assinatura criada no Asaas mas não salva:",
        assinatura.id,
        upErr?.message
      );
      return NextResponse.json(
        { error: "assinatura criada, mas falha ao salvar aqui. Fale com a gente." },
        { status: 500 }
      );
    }

    // A fatura só interessa quando a primeira cobrança vence hoje: a tela só manda pagar
    // com `pagarAgora` (quem assina no teste paga mais adiante e não precisa da listagem).
    const pagarAgora = vencimento <= hoje;
    const [, pagamento] = await Promise.all([
      alinharMarcasDoMes(svc, mine.id, agoraMs()),
      // A assinatura já existe e está salva: falhar ao listar a fatura não pode virar erro (a
      // pessoa clicaria de novo e cairia na troca de plano). Sem a fatura, a tela só confirma
      // e o Perfil mostra o botão de pagar.
      pagarAgora
        ? openPayment(assinatura.id).catch((e: unknown) => {
            console.error("assinatura criada, mas falhou ao listar a fatura:", assinatura.id, e instanceof Error ? e.message : e);
            return null;
          })
        : null,
    ]);
    return NextResponse.json({
      ok: true,
      plan: plano.key,
      subscriptionId: assinatura.id,
      invoiceUrl: pagamento?.invoiceUrl ?? null,
      vencimento,
      pagarAgora,
    });
  } catch (e) {
    if (e instanceof AsaasError) {
      // 401 e 403 são a nossa credencial: frase nossa, detalhe no log.
      const credencial = erroDeCredencialDoAsaas(e, "POST /api/billing/subscribe");
      if (credencial) return NextResponse.json({ error: credencial.error }, { status: credencial.status });
      // Outro 4xx do gateway costuma ser dado inválido (documento, e-mail): vale
      // mostrar. 5xx é problema do lado deles.
      const status = e.status >= 400 && e.status < 500 ? 400 : 502;
      return NextResponse.json({ error: e.message }, { status });
    }
    console.error("erro inesperado ao assinar:", e);
    return NextResponse.json({ error: "erro inesperado ao assinar" }, { status: 500 });
  }
}

// Cancelamento self-service (decisão do dono do produto: botão, não ligação).
export async function DELETE(req: NextRequest) {
  const r = await sessaoDaRota({ dono: "só o dono pode cancelar a assinatura", revalidar: true });
  if ("erro" in r) return r.erro;
  const { mine } = r;

  // Motivo é opcional: cancelar não pode depender de a pessoa explicar. Corpo ausente ou
  // torto vale motivo vazio (`corpoDoCancelamento`, `lib/billing-schemas.ts`), como antes.
  const lidoDoCancelamento = await lerCorpo(req, corpoDoCancelamento, { motivo: true });
  if ("erro" in lidoDoCancelamento) return lidoDoCancelamento.erro;
  const { motivo } = lidoDoCancelamento.dados;

  const svc = createServiceClient();
  const { data: atual } = await svc
    .from("clients")
    .select("billing_subscription_id")
    .eq("id", mine.id)
    .maybeSingle();
  const subscriptionId = (atual?.billing_subscription_id as string | null) ?? null;

  if (!subscriptionId) {
    return NextResponse.json(
      { error: "não há assinatura ativa para cancelar" },
      { status: 409 }
    );
  }

  // Quem cancela mantém o acesso até o fim do período já pago, ou do teste em curso
  // (decisões do dono, 02 e 03/12/2026): `acessoAoCancelar`, a MESMA conta que o resumo do
  // Perfil mostra antes do clique, lida do Asaas ANTES de remover e gravada em
  // `grace_until`; `accessState` libera até lá. Falhar a leitura não cancela (nunca cortar
  // um mês pago).
  let acessoAte: string | null = null;
  try {
    const acesso = acessoAoCancelar(
      await subscriptionPayments(subscriptionId),
      { kind: mine.access.kind, trialEndsAt: mine.trialEndsAt, graceUntil: mine.graceUntil },
      new Date(),
    );
    acessoAte = acesso?.ate ?? null;
    await deleteSubscription(subscriptionId);
  } catch (e) {
    if (e instanceof AsaasError) {
      const credencial = erroDeCredencialDoAsaas(e, "DELETE /api/billing/subscribe");
      return NextResponse.json({ error: credencial?.error ?? e.message }, { status: 502 });
    }
    console.error("erro inesperado ao cancelar:", e);
    return NextResponse.json({ error: "erro inesperado ao cancelar" }, { status: 500 });
  }

  const { error: upErr, data: linhas } = await svc
    .from("clients")
    .update({
      subscription_status: "canceled",
      grace_until: acessoAte,
      billing_subscription_id: null,
      billing_updated_at: new Date().toISOString(),
    })
    .eq("id", mine.id)
    .select("id");
  if (upErr || !linhas?.length) {
    return NextResponse.json(
      { error: "cancelado no gateway, mas falha ao salvar aqui" },
      { status: 500 }
    );
  }

  // O motivo é o que responde "por que perdi esse cliente". Best-effort: não
  // pode impedir o cancelamento.
  if (motivo) {
    const { error: evErr } = await svc.from("billing_events").insert({
      asaas_event_id: `cancelamento:${mine.id}:${Date.now()}`,
      event: "CANCELAMENTO_PELO_CLIENTE",
      client_id: mine.id,
      payload: { motivo, plano: planFor(mine.billingPlan)?.key ?? null },
      processed_at: new Date().toISOString(),
    });
    if (evErr)
      console.error("falha ao registrar o motivo do cancelamento:", evErr.message);
  }

  return NextResponse.json({ ok: true });
}
