import { NextResponse, type NextRequest } from "next/server";
import { erroDaRota, lerConsulta, sessaoDaRota } from "@/lib/rota";
import { consultaDosPagamentos } from "@/lib/billing-schemas";
import { createServiceClient } from "@/lib/supabase/service";
import { linhaDoHistorico } from "@/lib/billing-respostas";
import { AsaasError, customerPayments, erroDeCredencialDoAsaas } from "@/lib/asaas";

// O histórico de pagamentos do Perfil: 10 por vez, do mais recente para o mais antigo,
// lido do Asaas pelo PAGADOR (continua depois de cancelar e assinar de novo). Só leitura,
// só o dono, sem `ativa` (a conta bloqueada precisa ver o que deve).

const POR_PAGINA = 10;

export async function GET(req: NextRequest) {
  const r = await sessaoDaRota({ dono: "só o dono vê os pagamentos" });
  if ("erro" in r) return r.erro;

  const lido = lerConsulta(req, consultaDosPagamentos);
  if ("erro" in lido) return lido.erro;
  const { pagina } = lido.dados;

  const { data, error } = await createServiceClient()
    .from("clients")
    .select("billing_customer_id")
    .eq("id", r.mine.id)
    .maybeSingle();
  if (error) return erroDaRota(500, "falha ao ler a conta");
  const cliente = data?.billing_customer_id ?? null;
  if (!cliente) return NextResponse.json({ itens: [], temMais: false });

  try {
    const { itens, temMais } = await customerPayments(cliente, pagina * POR_PAGINA, POR_PAGINA);
    return NextResponse.json({ itens: itens.map(linhaDoHistorico), temMais });
  } catch (e) {
    if (e instanceof AsaasError) {
      const credencial = erroDeCredencialDoAsaas(e, "GET /api/billing/pagamentos");
      if (credencial) return erroDaRota(credencial.status, credencial.error);
      console.error("erro do Asaas ao listar pagamentos:", e.status, e.message);
      return erroDaRota(502, "não foi possível ler os pagamentos agora. Tente de novo em alguns minutos.");
    }
    console.error("erro inesperado ao listar pagamentos:", e);
    return erroDaRota(500, "erro inesperado ao listar os pagamentos");
  }
}
