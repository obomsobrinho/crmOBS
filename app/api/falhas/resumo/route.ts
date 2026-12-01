import { NextResponse } from "next/server";
import { segredoConfere } from "@/lib/segredo";
import { createServiceClient } from "@/lib/supabase/service";
import { envDoServidor } from "@/lib/env";
import { sendText } from "@/lib/evolution";
import { destinosDoDono } from "@/lib/admin";
import { textoDoResumoDeFalhas } from "@/lib/falhas-do-turno";
import { diaIsoSP, diaMesCurtoSP, inicioDoDiaSP, somarDias } from "@/lib/fuso";
import { agoraMs } from "@/lib/periodo";

// RESUMO DIÁRIO DAS FALHAS DO AGENTE (dono, 01/12/2026): uma vez por dia (Vercel Cron,
// `vercel.json`), as falhas gravadas em `agent_turns.falhas` no dia anterior, somadas no
// banco (`falhas_do_dia`), vão ao WhatsApp do dono (`destinosDoDono`). Só em dia com falha;
// nada na hora. Protegida por `CRON_SECRET` (a Vercel manda `Authorization: Bearer`).
// Sem leitura de corpo nem de consulta.
export async function GET(req: Request) {
  const recebido = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!segredoConfere(recebido, envDoServidor("CRON_SECRET"))) {
    return new NextResponse("Not Found", { status: 404 });
  }
  const svc = createServiceClient();
  const ontem = somarDias(diaIsoSP(agoraMs()), -1);
  const { data, error } = await svc.rpc("falhas_do_dia", { p_desde: new Date(inicioDoDiaSP(ontem)).toISOString() });
  if (error) return NextResponse.json({ error: "falha ao somar as falhas do dia" }, { status: 500 });
  const texto = textoDoResumoDeFalhas(
    (data ?? []).map((l) => ({ empresa: l.empresa, etapa: l.etapa, n: Number(l.n) })),
    diaMesCurtoSP(new Date(inicioDoDiaSP(ontem)).toISOString()),
  );
  if (!texto) return NextResponse.json({ enviados: 0 });
  const destinos = await destinosDoDono(svc);
  const r = await Promise.allSettled(destinos.map((d) => sendText(d.instancia, d.destino, texto)));
  return NextResponse.json({ enviados: r.filter((x) => x.status === "fulfilled" && x.value === true).length });
}
