import type { NextRequest } from "next/server";
import { lerCorpo } from "@/lib/rota";
import { ehNumeroDeAvisos } from "@/lib/avisos";
import { cleanName, nomeDoContato } from "@/lib/inbox";
import { corpoDaCobranca } from "@/features/financeiro/schemas";
import { erroDoFinanceiro, falhaDoBanco, quemEscreve, resposta } from "@/features/financeiro/server/rota";

// Create a charge (any member). The contact is one of this company (by `phone`) or the one of a past
// appointment; the notices number never gets a charge (lib/avisos.ts).
export async function POST(req: NextRequest) {
  const r = await quemEscreve();
  if ("erro" in r) return r.erro;
  const { mine, svc } = r;
  const lido = await lerCorpo(req, corpoDaCobranca, { motivo: true });
  if ("erro" in lido) return lido.erro;
  const d = lido.dados;

  let phone = d.phone ?? null;
  let nomeDoHorario: string | null = null;
  if (d.agendamentoId !== undefined) {
    const { data, error } = await svc
      .from("agendamentos")
      .select("phone, nome")
      .eq("client_id", mine.id)
      .eq("id", d.agendamentoId)
      .maybeSingle();
    if (error) return falhaDoBanco(error);
    if (!data) return erroDoFinanceiro("nao_encontrado");
    phone = data.phone;
    nomeDoHorario = cleanName(data.nome);
  }
  if (!phone) return erroDoFinanceiro("contato_obrigatorio");
  if (ehNumeroDeAvisos(phone, mine.avisos)) return erroDoFinanceiro("numero_de_avisos");

  const { data: contato, error } = await svc
    .from("dados_cliente")
    .select("display_name, nomewpp")
    .eq("client_id", mine.id)
    .eq("telefone", phone)
    .maybeSingle();
  if (error) return falhaDoBanco(error);
  if (!contato && d.agendamentoId === undefined) return erroDoFinanceiro("contato_nao_encontrado");

  return resposta(await svc.rpc("financeiro_criar_cobranca", {
    ...r.autor,
    p_chave: d.chave,
    p_phone: phone,
    p_contato_nome: nomeDoContato(contato) ?? nomeDoHorario,
    p_itens: d.itens,
    p_parcelas: d.parcelas,
    p_desconto: d.desconto ?? 0,
    p_desconto_motivo: d.descontoMotivo ?? null,
    p_referencia: d.referencia ?? null,
    p_agendamento_id: d.agendamentoId ?? null,
    p_exito_percentual: d.exitoPercentual ?? null,
  }));
}
