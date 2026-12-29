import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { erroDaRota, lerCorpo, sessaoDaRota } from "@/lib/rota";
import { createServiceClient } from "@/lib/supabase/service";
import { rpcDoSupabase } from "@/features/nucleo/server/deps";
import { digitosDoJid } from "@/lib/avisos";
import { listaDeTabelasDoContato, TABELAS_MANTIDAS_DO_CONTATO } from "@/lib/apagar-contato";
import { BUCKET_DE_COMPROVANTES } from "@/lib/financeiro";

const corpoDoApagar = z.strictObject({ confirmacao: z.string().trim().min(1) });

/**
 * Phase 3, T3-19 (D27): delete ONE contact and its memory. Owner only,
 * enforced here; another company's contact is a 404. The confirmation typed
 * in the dialog (phone or name) must match this contact. Media files of the
 * deleted messages are removed after the rows, by their stored paths.
 * No audit row is written: there is no tenant audit table for this, and none
 * is invented (recorded in docs/nucleo-progresso.md). Money received stays,
 * anonymized, in the same transaction (docs/plano-financeiro.md, section 6);
 * the receipt files are removed afterwards, like the media.
 */
export async function POST(req: NextRequest, ctx: RouteContext<"/api/contacts/[id]/apagar">) {
  const { id } = await ctx.params;
  const contatoId = Number(id);
  if (!Number.isInteger(contatoId) || contatoId <= 0) {
    return erroDaRota(400, "contato inválido", "entrada_invalida");
  }
  const r = await sessaoDaRota({ dono: "só o dono pode apagar um contato", ativa: true, revalidar: true });
  if ("erro" in r) return r.erro;
  const { mine } = r;

  const lido = await lerCorpo(req, corpoDoApagar, { motivo: true });
  if ("erro" in lido) return lido.erro;
  const confirmacao = lido.dados.confirmacao;

  const svc = createServiceClient();
  const { data: contato, error } = await svc
    .from("dados_cliente")
    .select("telefone, display_name, nomewpp")
    .eq("id", contatoId)
    .eq("client_id", mine.id)
    .maybeSingle();
  if (error) return erroDaRota(500, "falha ao abrir o contato");
  if (!contato) return erroDaRota(404, "contato não encontrado", "nao_encontrado");

  const digitosConfirmacao = confirmacao.replace(/\D/g, "");
  const digitosTelefone = digitosDoJid(contato.telefone) ?? contato.telefone.replace(/\D/g, "");
  const nomes = [contato.display_name, contato.nomewpp]
    .filter((n): n is string => !!n?.trim())
    .map((n) => n.trim().toLowerCase());
  const confere =
    (digitosConfirmacao.length >= 10 && digitosConfirmacao === digitosTelefone) ||
    nomes.includes(confirmacao.trim().toLowerCase());
  if (!confere) {
    return erroDaRota(400, "confirmação não confere com este contato", "confirmacao_invalida");
  }

  const { data: midias, error: erroMidias } = await svc
    .from("chat_messages")
    .select("media_url")
    .eq("client_id", mine.id)
    .eq("phone", contato.telefone)
    .not("media_url", "is", null);
  if (erroMidias) return erroDaRota(500, "falha ao apagar o contato");

  let comprovantes: string[] = [];
  try {
    const apagado = (await rpcDoSupabase(svc)("apagar_contato_e_financeiro", {
      p_client_id: mine.id,
      p_phone: contato.telefone,
      p_lista: listaDeTabelasDoContato(),
      p_mantidas: [...TABELAS_MANTIDAS_DO_CONTATO],
    })) as { comprovantes?: string[] } | null;
    comprovantes = apagado?.comprovantes ?? [];
  } catch {
    return erroDaRota(500, "falha ao apagar o contato; nada foi apagado");
  }

  const caminhos = [...new Set((midias ?? []).map((m) => m.media_url).filter((p): p is string => !!p))];
  let midiasPendentes = 0;
  if (caminhos.length > 0) {
    const { error: erroRemocao } = await svc.storage.from("whatsapp-media").remove(caminhos);
    if (erroRemocao) {
      midiasPendentes = caminhos.length;
      // Counts only: a media path can carry the phone.
      console.error("apagar contato: mídias não removidas, empresa", mine.id, caminhos.length);
    }
  }
  if (comprovantes.length > 0) {
    const { error: erroRemocao } = await svc.storage.from(BUCKET_DE_COMPROVANTES).remove(comprovantes);
    if (erroRemocao) {
      midiasPendentes += comprovantes.length;
      console.error("apagar contato: comprovantes não removidos, empresa", mine.id, comprovantes.length);
    }
  }
  return NextResponse.json({ ok: true, midiasPendentes });
}
