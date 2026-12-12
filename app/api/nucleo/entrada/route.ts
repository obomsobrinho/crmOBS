// Where n8n hands the message over (spec 4.4). Machine caller: `x-lookup-secret`, like /api/agent.
// Answers at once; the worker is woken after the response and waits for the grouping time.
import { after, NextResponse, type NextRequest } from "next/server";
import { envDoServidor } from "@/lib/env";
import { lerCorpo } from "@/lib/rota";
import { segredoConfere } from "@/lib/segredo";
import { portasDeProducao } from "@/features/nucleo/server/deps";
import { corpoDaEntrada, receberEntrada } from "@/features/nucleo/server/entrada";
import { rodarNucleo } from "@/features/nucleo/server/rodar";

export const maxDuration = 300;

export async function POST(req: NextRequest) {
  if (!segredoConfere(req.headers.get("x-lookup-secret"), envDoServidor("N8N_LOOKUP_SECRET"))) {
    return NextResponse.json({ error: "não autorizado" }, { status: 401 });
  }
  const corpo = await lerCorpo(req, corpoDaEntrada);
  if ("erro" in corpo) return corpo.erro;

  const portas = portasDeProducao();
  const r = await receberEntrada(portas.rpc, corpo.dados);
  const conversa = r.acordar;
  if (conversa) {
    after(async () => {
      // The cron picks up whatever this run leaves behind.
      await rodarNucleo(portas, { esperar: conversa }).catch((e) => console.error("nucleo: rodada:", e));
    });
  }
  return NextResponse.json({ status: r.status });
}
