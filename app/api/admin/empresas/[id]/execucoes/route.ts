import { NextResponse } from "next/server";
import { execucoesDoCliente, rotaDoAdmin } from "@/lib/admin";
import { createServiceClient } from "@/lib/supabase/service";
import { erroDaRota, lerConsulta } from "@/lib/rota";
import { consultaDasExecucoes } from "@/features/central/schemas";
import { FRASE_SEM_EXECUCOES } from "@/features/central/api/fonte";

// GET /api/admin/empresas/[id]/execucoes?conversa=&em=&id=: as execuções do núcleo de UM cliente para
// a aba "Execuções" da central do dono, 10 por vez, da mais nova para a mais antiga, com os passos e os
// envios. `conversa` é o id de uma execução da conversa a filtrar (o telefone nunca vai na URL).
// Só o admin (guarda `rotaDoAdmin`). Só leitura. Banco sem a migração do núcleo: 503 com a frase.
export const GET = rotaDoAdmin(async ({ req, id }) => {
  const lido = lerConsulta(req, consultaDasExecucoes, { motivo: true });
  if ("erro" in lido) return lido.erro;
  try {
    const execucoes = await execucoesDoCliente(createServiceClient(), id, lido.dados);
    if (execucoes === "indisponivel") return erroDaRota(503, FRASE_SEM_EXECUCOES, "nao_disponivel");
    if (execucoes) return NextResponse.json({ execucoes });
  } catch (e) {
    console.error("admin, execuções do núcleo:", e);
  }
  return erroDaRota(500, "Não deu para ler as execuções agora.");
});
