// The worker and the sender, called by the database cron only when there is work (F6), and every
// 5 minutes with `?reconciliar=1` (F8). Answers at once: the caller does not wait for the rounds.
import { after, NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { envDoServidor } from "@/lib/env";
import { lerConsulta } from "@/lib/rota";
import { segredoConfere } from "@/lib/segredo";
import { portasDeProducao } from "@/features/nucleo/server/deps";
import { rodarNucleo } from "@/features/nucleo/server/rodar";

export const maxDuration = 300;

const consulta = z.object({ reconciliar: z.literal("1").optional() });

export async function POST(req: NextRequest) {
  const segredo = envDoServidor("NUCLEO_SECRET");
  if (!segredoConfere(req.headers.get("authorization"), segredo ? `Bearer ${segredo}` : null)) {
    return NextResponse.json({ error: "não autorizado" }, { status: 401 });
  }
  const q = lerConsulta(req, consulta);
  if ("erro" in q) return q.erro;

  const portas = portasDeProducao();
  after(async () => {
    await rodarNucleo(portas, { reconciliar: q.dados.reconciliar === "1" }).catch((e) =>
      console.error("nucleo: rodada:", e),
    );
  });
  return NextResponse.json({ ok: true }, { status: 202 });
}
