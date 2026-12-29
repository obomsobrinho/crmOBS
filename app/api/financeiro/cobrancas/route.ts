import type { NextRequest } from "next/server";
import { lerCorpo } from "@/lib/rota";
import { ehNumeroDeAvisos, grafiasDeDigitos } from "@/lib/avisos";
import { cleanName, nomeDoContato } from "@/lib/inbox";
import { corpoDaCobranca } from "@/features/financeiro/schemas";
import { erroDoFinanceiro, falhaDoBanco, quemEscreve, resposta, type Escritor } from "@/features/financeiro/server/rota";

// Create a charge (any member; with a discount, owner only), with its payment when the person paid at once. The contact is one of this company (by
// `phone`) or the one of a past appointment, found by the ninth digit spellings when the appointment
// has another one; the notices number never gets a charge (lib/avisos.ts).
/**
 * The appointment's number as the existing contact writes it (with or without the ninth digit), only
 * when exactly one contact matches; otherwise the appointment's own.
 */
async function contatoDoHorario(svc: Escritor["svc"], clientId: string, fone: string) {
  const [numero, dominio] = fone.split("@");
  if (dominio !== undefined && dominio !== "s.whatsapp.net") return { erro: null, phone: fone };
  const grafias = grafiasDeDigitos(numero.replace(/\D/g, "")).flatMap((g) => [g, `${g}@s.whatsapp.net`]);
  const { data, error } = await svc.from("dados_cliente").select("telefone").eq("client_id", clientId).in("telefone", grafias).limit(2);
  if (error) return { erro: error, phone: fone };
  return { erro: null, phone: data?.length === 1 ? data[0].telefone : fone };
}

export async function POST(req: NextRequest) {
  const r = await quemEscreve();
  if ("erro" in r) return r.erro;
  const { mine, svc } = r;
  const lido = await lerCorpo(req, corpoDaCobranca, { motivo: true });
  if ("erro" in lido) return lido.erro;
  const d = lido.dados;
  if ((d.desconto ?? 0) > 0) {
    if (mine.role !== "dono") return erroDoFinanceiro("desconto_so_dono");
    const dono = await quemEscreve("só o dono pode dar desconto");
    if ("erro" in dono) return dono.erro;
  }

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
    const achado = await contatoDoHorario(svc, mine.id, data.phone);
    if (achado.erro) return falhaDoBanco(achado.erro);
    phone = achado.phone;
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
  // SQL repeats the contact check under the lock that contact deletion takes.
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
    p_pagamento: d.pagamento ? { ...d.pagamento, pagoEm: d.pagamento.pagoEm ?? null, vezes: d.pagamento.vezes ?? null, formaId: d.pagamento.formaId ?? null } : null,
  }));
}
