import { after, NextResponse } from "next/server";
import { lerCorpo, sessaoDaRota } from "@/lib/rota";
import { corpoDoOrientar } from "@/features/pedidos/schemas";
import { createServiceClient } from "@/lib/supabase/service";
import { estadoDaEmpresaNoMes } from "@/lib/consumo-ia";
import { TEXTO_ORIENTAR_NO_LIMITE } from "@/lib/custo-ia";
import { criarDados } from "@/features/nucleo/server/dados";
import { portasDeProducao, rpcDoSupabase } from "@/features/nucleo/server/deps";
import { rodarNucleo } from "@/features/nucleo/server/rodar";

// ORIENTAR UM PEDIDO DE AJUDA É RESOLVÊ-LO, E A IA RESPONDE NA HORA (27/09/2026, pedido
// do dono testando com o chip: "se eu já orientei, esse handoff está resolvido"). A
// orientação vira um evento na fila do núcleo (docs/plano-core-agente-v6.md, 12.3): o
// worker roda o turno de retomada, manda a resposta e só então fecha o pedido, devolve a
// conversa à IA e larga o responsável. Se algo falhar no meio, a fila tenta de novo.
//
// Qualquer MEMBRO do tenant orienta, como no Resolvido.
export const maxDuration = 300;

export async function POST(req: Request) {
  const r = await sessaoDaRota({ ativa: true });
  if ("erro" in r) return r.erro;
  const client = r.mine;

  // O corpo cruza o esquema (docs/plano-dados-e-estado.md, 2.9), com a frase de antes.
  const lido = await lerCorpo(req, corpoDoOrientar, { motivo: true });
  if ("erro" in lido) return lido.erro;
  const { phone, instruction, pedidoId } = lido.dados;

  const svc = createServiceClient();

  // TETO DE IA DO MÊS (P1 item 6): com a IA parada no limite, a retomada não
  // aconteceria e o pedido fecharia sem resposta a ninguém. Recusa ANTES de
  // fechar: o pedido continua aberto e a tela diz o que fazer.
  if ((await estadoDaEmpresaNoMes(svc, client.id, Date.now())) === "parado") {
    return NextResponse.json({ error: TEXTO_ORIENTAR_NO_LIMITE, motivo: "limite_ia" }, { status: 409 });
  }

  // O pedido que a caixa mostrava: o `pedidoId` da tela, ou o mais antigo da fila. O
  // tenant vem da sessão, nunca do corpo.
  let alvo = pedidoId ?? null;
  if (alvo == null) {
    const { data, error } = await svc
      .from("handoffs")
      .select("id")
      .eq("client_id", client.id)
      .eq("phone", phone)
      .is("closed_at", null)
      .order("opened_at", { ascending: true })
      .limit(1)
      .maybeSingle();
    if (error) return NextResponse.json({ error: "falha ao ler o pedido", detail: error.message }, { status: 500 });
    alvo = data?.id ?? null;
  }
  let fone: string | null;
  try {
    fone = alvo == null ? null : await criarDados(rpcDoSupabase(svc)).orientacao(client.id, alvo, instruction, client.userId);
  } catch (e) {
    return NextResponse.json({ error: "falha ao guardar a orientação", detail: (e as Error).message }, { status: 500 });
  }
  // Sem pedido aberto não há o que resolver (outra aba já resolveu, ou a IA nunca pediu).
  // A orientação sem pedido segue pela pílula da caixa de escrita.
  if (fone == null) return NextResponse.json({ error: "nenhum pedido de ajuda aberto" }, { status: 409 });

  const portas = portasDeProducao();
  after(async () => {
    await rodarNucleo(portas, { esperar: { clientId: client.id, phone: fone } }).catch((e) =>
      console.error("nucleo: orientação:", e),
    );
  });
  return NextResponse.json({ ok: true, enviado: false, naFila: true });
}
