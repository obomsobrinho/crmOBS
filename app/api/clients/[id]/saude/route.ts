import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { lerCorpo, sessaoDaRota } from "@/lib/rota";
import { createServiceClient } from "@/lib/supabase/service";
import { rpcDoSupabase } from "@/features/nucleo/server/deps";
import type { TablesUpdate } from "@/lib/database.types";

const corpoDaSaude = z.strictObject({ guarda: z.boolean() });

/**
 * Phase 3, T3-16 (D1, O3, business rows 1 and 6): the health-data switch,
 * owner only, enforced here on the server. Turning it OFF erases the health
 * memories already kept, in the same call (the SQL function blanks text and
 * embedding); turning it ON only allows future ones.
 */
export async function PUT(req: NextRequest, ctx: RouteContext<"/api/clients/[id]/saude">) {
  const { id } = await ctx.params;
  const r = await sessaoDaRota({ id, dono: "só o dono pode mudar os dados de saúde", ativa: true, revalidar: true });
  if ("erro" in r) return r.erro;

  const lido = await lerCorpo(req, corpoDaSaude, { motivo: true });
  if ("erro" in lido) return lido.erro;
  const { guarda } = lido.dados;

  const svc = createServiceClient();
  const update: TablesUpdate<"clients"> = { guarda_dado_de_saude: guarda };
  const { data, error } = await svc.from("clients").update(update).eq("id", id).select("id, guarda_dado_de_saude");
  if (error || !data?.length) {
    return NextResponse.json({ error: "falha ao salvar", detail: error?.message }, { status: 500 });
  }

  let apagadas = 0;
  if (!guarda) {
    try {
      apagadas = Number(await rpcDoSupabase(svc)("nucleo_apagar_memorias_de_saude", { p_client_id: id }));
    } catch {
      return NextResponse.json(
        { error: "a chave foi desligada, mas as memórias de saúde não foram apagadas; tente de novo" },
        { status: 500 },
      );
    }
  }
  return NextResponse.json({ ok: true, guarda, apagadas });
}
