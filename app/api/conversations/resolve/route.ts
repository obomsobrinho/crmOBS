import { NextResponse } from "next/server";
import { lerCorpo, sessaoDaRota } from "@/lib/rota";
import { corpoDoResolver } from "@/features/pedidos/schemas";
import { createServiceClient } from "@/lib/supabase/service";
import { fecharPedido } from "@/lib/handoffs";
import { SOLUCAO_DA_PORTA } from "@/lib/solucoes";

// Resolve o handoff de uma conversa: fecha a pendência, LARGA O RESPONSÁVEL e
// devolve o atendimento para a IA. Um gesto, três escritas, de propósito.
//
// POR QUE ESTA ROTA EXISTE: antes o handoff só era fechado como efeito colateral
// do envio manual (`POST /api/send`). Isso deixava dois casos sem saída: quem
// resolveu por fora (ligou para a pessoa, o pedido perdeu sentido) não tinha como
// fechar, e quem respondeu pelo CRM fechava sem querer, mesmo com o pedido ainda
// pendente. Agora responder é ASSUMIR e resolver é FECHAR.
//
// POR QUE DEVOLVE PARA A IA: se resolver apenas limpasse o handoff e deixasse a
// IA pausada, a gente reconstruiria os 46 contatos travados da OBM, que é
// exatamente o defeito que a pausa como porta de mão única já produziu uma vez.
// Quem quer segurar a conversa não resolve, ou desliga a IA na chave.
//
// POR QUE LARGA O RESPONSÁVEL (19/09/2026): pela regra nova, IA e pessoa nunca
// atendem a mesma conversa, e devolver o atendimento para a IA deixando a
// conversa marcada como de alguém reporia o estado contraditório pela porta dos
// fundos, exatamente como a chave da IA faria se não limpasse o responsável.
// Quem quer continuar dono da conversa não resolve: desliga a IA na chave.
//
// POR QUE SERVICE_ROLE: `conversations.handoff_at` não tem grant de UPDATE para
// `authenticated` (migration `mt_conversations_column_grants`), justamente para
// ninguém esconder conversa da fila "Precisa de você" pelo browser. O caminho
// para fechar é este, e fica auditável.
//
// Qualquer MEMBRO do tenant pode resolver, não só o dono: quem atendeu é quem
// sabe que acabou.
export async function POST(req: Request) {
  // Conta bloqueada fica em modo leitura, e resolver é trabalho.
  const r = await sessaoDaRota({ ativa: true });
  if ("erro" in r) return r.erro;
  const client = r.mine;

  // O corpo cruza o esquema (docs/plano-dados-e-estado.md, 2.9), com a frase de antes.
  const lido = await lerCorpo(req, corpoDoResolver, { motivo: true });
  if ("erro" in lido) return lido.erro;
  const { phone, pedidoId } = lido.dados;

  const svc = createServiceClient();

  // O tenant vem SEMPRE da sessão, nunca do corpo: é o que impede resolver
  // conversa de outro tenant mandando um phone qualquer.
  // FILA (27/09/2026): "Resolvido" fecha UM pedido, o que a caixa mostra (o
  // mais antigo, ou `pedidoId`). O `handoff_at` passa para o próximo da fila,
  // ou nulo se não sobrou nenhum (`fecharPedido`).
  let fechado: Awaited<ReturnType<typeof fecharPedido>>;
  try {
    fechado = await fecharPedido(svc, {
      clientId: client.id,
      phone,
      id: pedidoId,
      solucao: SOLUCAO_DA_PORTA.resolver,
      por: client.userId,
    });
  } catch (e) {
    return NextResponse.json(
      { error: "falha ao resolver o handoff", detail: (e as Error).message },
      { status: 500 }
    );
  }
  const { error: convErr } = await svc
    .from("conversations")
    .update({ assigned_user_id: null })
    .eq("client_id", client.id)
    .eq("phone", phone);
  if (convErr) {
    return NextResponse.json(
      { error: "falha ao resolver o handoff", detail: convErr.message },
      { status: 500 }
    );
  }


  // Devolve o atendimento para a IA. Best-effort: se falhar, o handoff já está
  // fechado (que é o que a pessoa pediu) e a chave da IA continua na tela.
  // Agent core (O12, T2-52): resolving never switches back on an AI paused by the button.
  const { data: empresa, error: modoErr } = await svc.from("clients").select("nucleo_modo").eq("id", client.id).maybeSingle();
  if (modoErr) console.error("falha ao ler o motor da empresa:", modoErr.message);
  const religar = svc.from("dados_cliente").update({ atendimento_ia: "ativa" }).eq("client_id", client.id).eq("telefone", phone);
  const { error: iaErr } = await (empresa?.nucleo_modo === "real"
    ? religar.or("ia_pausa_origem.is.null,ia_pausa_origem.neq.botao")
    : religar);
  if (iaErr) console.error("falha ao devolver o atendimento à IA:", iaErr.message);

  // `limpou` é CONTRATO, e não enfeite: é o único jeito de um teste com login
  // afirmar que resolver larga o responsável junto. Provar o efeito no banco
  // exigiria semear um handoff, e `handoff_at` não tem grant de UPDATE para o
  // browser de propósito (ver `e2e/resolver.auth.spec.ts`).
  return NextResponse.json({
    ok: true,
    limpou: ["handoff_at", "assigned_user_id"],
    iaReativada: !iaErr,
    // A solução GRAVADA (null = não havia pedido aberto para fechar).
    solucao: fechado?.solucao ?? null,
  });
}
