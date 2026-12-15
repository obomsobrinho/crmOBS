import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { erroDaRota, lerCorpo, sessaoDaRota } from "@/lib/rota";
import { createServiceClient } from "@/lib/supabase/service";
import { rpcDoSupabase } from "@/features/nucleo/server/deps";

const corpoDaMemoria = z.strictObject({
  memoriaId: z.number().int().positive().nullable(),
  todas: z.boolean(),
});

/**
 * Phase 3, T3-17 (business row 1 recommendation: deleting memories is owner
 * only). `[id]` is the contact (`dados_cliente.id`); the phone comes from the
 * tenant-scoped row, never from the body. One memory or all of them.
 */
export async function DELETE(req: NextRequest, ctx: RouteContext<"/api/contacts/[id]/memorias">) {
  const { id } = await ctx.params;
  const contatoId = Number(id);
  if (!Number.isInteger(contatoId) || contatoId <= 0) {
    return erroDaRota(400, "contato inválido", "entrada_invalida");
  }
  const r = await sessaoDaRota({ dono: "só o dono pode apagar lembranças", ativa: true, revalidar: true });
  if ("erro" in r) return r.erro;
  const { mine } = r;

  const lido = await lerCorpo(req, corpoDaMemoria, { motivo: true });
  if ("erro" in lido) return lido.erro;
  const { memoriaId, todas } = lido.dados;
  if (!todas && memoriaId === null) {
    return erroDaRota(400, "informe a lembrança ou todas", "entrada_invalida");
  }

  const svc = createServiceClient();
  const { data: contato, error } = await svc
    .from("dados_cliente")
    .select("telefone")
    .eq("id", contatoId)
    .eq("client_id", mine.id)
    .maybeSingle();
  if (error) return erroDaRota(500, "falha ao abrir o contato");
  if (!contato) return erroDaRota(404, "contato não encontrado", "nao_encontrado");

  const rpc = rpcDoSupabase(svc);
  try {
    if (todas) {
      const n = Number(await rpc("nucleo_apagar_memorias", { p_client_id: mine.id, p_phone: contato.telefone }));
      return NextResponse.json({ ok: true, apagadas: n });
    }
    const res = (await rpc("nucleo_apagar_memoria", {
      p_client_id: mine.id,
      p_phone: contato.telefone,
      p_id: memoriaId,
    })) as { apagou: boolean };
    return NextResponse.json({ ok: true, apagou: res.apagou === true });
  } catch {
    return erroDaRota(500, "falha ao apagar a lembrança");
  }
}
