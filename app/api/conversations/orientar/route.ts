import { NextResponse } from "next/server";
import { lerCorpo, sessaoDaRota } from "@/lib/rota";
import { corpoDoOrientar } from "@/features/pedidos/schemas";
import { headersN8n } from "@/lib/n8n";
import { processTurn } from "@/lib/agent-turn";
import { fecharPedido } from "@/lib/handoffs";
import { createServiceClient } from "@/lib/supabase/service";
import { telefoneImpossivel } from "@/lib/avisos";
import { SOLUCAO_DA_PORTA } from "@/lib/solucoes";
import { estadoDaEmpresaNoMes } from "@/lib/consumo-ia";
import { TEXTO_ORIENTAR_NO_LIMITE } from "@/lib/custo-ia";
import { envDoServidor } from "@/lib/env";
import { after } from "next/server";
import { criarDados } from "@/features/nucleo/server/dados";
import { portasDeProducao, rpcDoSupabase } from "@/features/nucleo/server/deps";
import { rodarNucleo } from "@/features/nucleo/server/rodar";

// ORIENTAR UM PEDIDO DE AJUDA É RESOLVÊ-LO, E A IA RESPONDE NA HORA
// (27/09/2026, pedido do dono testando com o chip: "se eu já orientei, esse
// handoff está resolvido"). Antes a orientação ficava em
// `conversations.pending_instruction` esperando o cliente escrever de novo, e o
// pedido só fechava depois disso. Agora, num gesto só:
//
// 1. FECHA o pedido (`handoffs` com a solução `orientou_ia`, com a orientação guardada) e a
//    pendência (`handoff_at`), devolve a conversa à IA e larga o responsável,
//    pela mesma regra do Resolvido (IA e pessoa não atendem juntas).
// 2. Roda o cérebro num TURNO DE RETOMADA (`processTurn` com `retomada`), sem
//    mensagem nova do cliente, com a orientação como instrução do operador.
// 3. Manda a resposta pelo n8n (`N8N_IA_SEND_WEBHOOK_URL`, fluxo "CRM Envio IA"),
//    que envia pela Evolution e grava a linha em `chat_messages` como resposta
//    DA IA. ⚠️ Não é o envio manual: aquele grava como `manual` (resposta de
//    gente) e pausa a IA.
//
// Se o passo 2 ou 3 não acontecer (agente desligado, n8n fora, modelo falhou),
// a orientação vai para `pending_instruction` e a IA usa na próxima mensagem do
// cliente, que era o comportamento de antes. O pedido continua fechado: quem
// orientou fez a parte do time. `enviado` diz à tela qual dos dois aconteceu.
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
  const agora = new Date().toISOString();

  // TETO DE IA DO MÊS (P1 item 6): com a IA parada no limite, a retomada não
  // aconteceria e o pedido fecharia sem resposta a ninguém. Recusa ANTES de
  // fechar: o pedido continua aberto e a tela diz o que fazer.
  if ((await estadoDaEmpresaNoMes(svc, client.id, Date.now())) === "parado") {
    return NextResponse.json({ error: TEXTO_ORIENTAR_NO_LIMITE, motivo: "limite_ia" }, { status: 409 });
  }

  // EMPRESA EM `real` NO NÚCLEO (docs/plano-core-agente-v6.md, 12.3): a orientação vira um evento na
  // fila e o pedido só fecha depois que o worker a executar. Antes da migration, ou fora de `real`,
  // vale o caminho abaixo.
  const nucleo = criarDados(rpcDoSupabase(svc));
  const empresa = await nucleo.empresa({ clientId: client.id }).catch(() => null);
  if (empresa?.modo === "real") {
    let alvo = pedidoId ?? null;
    if (alvo == null) {
      const { data } = await svc
        .from("handoffs")
        .select("id")
        .eq("client_id", client.id)
        .eq("phone", phone)
        .is("closed_at", null)
        .order("opened_at", { ascending: true })
        .limit(1)
        .maybeSingle();
      alvo = data?.id ?? null;
    }
    const fone = alvo == null ? null : await nucleo.orientacao(client.id, alvo, instruction, client.userId);
    if (fone == null) return NextResponse.json({ error: "nenhum pedido de ajuda aberto" }, { status: 409 });
    const portas = portasDeProducao();
    after(async () => {
      await rodarNucleo(portas, { esperar: { clientId: client.id, phone: fone } }).catch((e) =>
        console.error("nucleo: orientação:", e),
      );
    });
    return NextResponse.json({ ok: true, enviado: false, naFila: true });
  }

  // 1. Fecha O pedido que a caixa mostrava (o mais antigo da fila, ou o
  // `pedidoId` que veio da tela). O tenant vem da sessão, nunca do corpo.
  let fechado: Awaited<ReturnType<typeof fecharPedido>>;
  try {
    fechado = await fecharPedido(svc, {
      clientId: client.id,
      phone,
      id: pedidoId,
      solucao: SOLUCAO_DA_PORTA.orientar,
      por: client.userId,
      instrucao: instruction,
    });
  } catch (e) {
    return NextResponse.json(
      { error: "falha ao fechar o pedido", detail: (e as Error).message },
      { status: 500 }
    );
  }
  if (fechado == null) {
    // Sem pedido aberto não há o que resolver (outra aba já resolveu, ou a IA
    // nunca pediu). A orientação sem pedido segue pela pílula da caixa de escrita.
    return NextResponse.json({ error: "nenhum pedido de ajuda aberto" }, { status: 409 });
  }

  const [conv, ia] = await Promise.all([
    svc
      .from("conversations")
      .update({
        assigned_user_id: null,
        pending_instruction: null,
        pending_instruction_at: null,
        pending_instruction_by: null,
      })
      .eq("client_id", client.id)
      .eq("phone", phone),
    svc
      .from("dados_cliente")
      .update({ atendimento_ia: "ativa" })
      .eq("client_id", client.id)
      .eq("telefone", phone),
  ]);
  if (conv.error) console.error("falha ao fechar a pendência:", conv.error.message);
  if (ia.error) console.error("falha ao devolver o atendimento à IA:", ia.error.message);

  // 2 e 3. A IA responde agora. Qualquer falha cai na orientação pendente.
  const enviado = await responderAgora(client.id, client.evolution_instance, phone, instruction);
  if (!enviado.ok) {
    const { error } = await svc
      .from("conversations")
      .update({
        pending_instruction: instruction,
        pending_instruction_at: agora,
        pending_instruction_by: client.userId,
      })
      .eq("client_id", client.id)
      .eq("phone", phone);
    if (error) console.error("falha ao guardar a orientação pendente:", error.message);
    return NextResponse.json({ ok: true, enviado: false, motivo: enviado.motivo, solucao: fechado.solucao });
  }
  return NextResponse.json({ ok: true, enviado: true, solucao: fechado.solucao });
}

async function responderAgora(
  clientId: string,
  instance: string | null,
  phone: string,
  instruction: string
): Promise<{ ok: true } | { ok: false; motivo: string }> {
  const webhookUrl = envDoServidor("N8N_IA_SEND_WEBHOOK_URL");
  const apiKey = envDoServidor("OPENAI_API_KEY");
  if (!webhookUrl) return { ok: false, motivo: "envio_nao_configurado" };
  if (!apiKey) return { ok: false, motivo: "modelo_nao_configurado" };
  if (!instance) return { ok: false, motivo: "sem_whatsapp" };
  // Telefone de teste nunca vai à Evolution (03/10/2026, `telefoneImpossivel`).
  if (telefoneImpossivel(phone)) return { ok: false, motivo: "telefone_de_teste" };

  let messages: string[];
  let limiteIa = false;
  try {
    const { output, diagnostics } = await processTurn({
      clientId,
      phone,
      message: "",
      apiKey,
      retomada: { instruction },
    });
    messages = output.messages;
    limiteIa = diagnostics.limiteIa === true;
  } catch (e) {
    console.error("falha no turno de retomada:", e);
    return { ok: false, motivo: "modelo_falhou" };
  }
  // Turno silencioso: teto de IA do mês (P1 item 6), agente desligado ou conta bloqueada.
  if (limiteIa) return { ok: false, motivo: "limite_ia" };
  if (messages.length === 0) return { ok: false, motivo: "agente_desligado" };

  try {
    const res = await fetch(webhookUrl, {
      method: "POST",
      headers: headersN8n(),
      body: JSON.stringify({ phone, instance, client_id: clientId, messages }),
    });
    if (!res.ok) return { ok: false, motivo: `n8n_${res.status}` };
  } catch {
    return { ok: false, motivo: "n8n_fora" };
  }
  return { ok: true };
}
