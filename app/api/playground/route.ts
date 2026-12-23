import { NextResponse, type NextRequest } from "next/server";
import { erroDaRota, lerCorpo, sessaoDaRota } from "@/lib/rota";
import { ehAdminPeloAmbiente } from "@/lib/admin-acesso";
import { agentePodeAgendar, type AgenteDaCampanha } from "@/lib/agente-do-turno";
import { corpoDaBancada } from "@/lib/agent-schemas";
import { AgentError } from "@/lib/agent";
import { processTurn, TurnError } from "@/lib/agent-turn";
import { turnoSilenciado } from "@/lib/agent-diagnostics";
import { createServiceClient } from "@/lib/supabase/service";
import { agendaAtivaDoTenant } from "@/lib/agenda-servidor";
import { normalizarConfigDaAgenda, problemaDosServicos } from "@/lib/agenda";
import { compilePersona, normalizarRegras, type BusinessHours } from "@/lib/agent-prompt";
import { horarioCadastrado } from "@/lib/horarios";
import { envDoServidor } from "@/lib/env";
import { lerConversaDeTeste } from "@/features/nucleo/regras/conversa-de-teste";
import { nucleoDaBancada } from "@/features/nucleo/server/bancada";
import { rpcDoSupabase } from "@/features/nucleo/server/deps";

// Bancada de teste (playground), dono-only. Fala direto com o cérebro REAL
// (processTurn com o núcleo, o mesmo que atende no WhatsApp) em modo dryRun: não
// persiste nada (nem chat_messages, nem qualificação, nem move o card) e o histórico,
// o estágio e a orientação vêm do corpo. O que o núcleo gravaria (pedido, horário
// marcado, oferta) vai para uma conversa em memória (features/nucleo/server/bancada.ts)
// que volta na resposta (`conversa`) e vem de novo no próximo turno. Autenticado pela
// sessão do dono, então NÃO usa segredo de máquina. client_id sempre vem da sessão.
//
// PERSONA EM EDIÇÃO: o corpo pode trazer a configuração que a pessoa está mexendo
// no `/agente` (`mode` mais `config` ou `persona`), e aí o teste roda contra ela
// em vez da que está salva. É o que resolve o problema real: salvar JÁ É publicar
// (a persona salva vira a base do que o turno monta), então testar salvando é mexer no agente
// que está atendendo cliente de verdade.
//
// Quem COMPILA é o servidor, sempre. O browser manda a configuração crua e aqui
// ela passa por `validateConfig` mais `buildPersona` (guiado) ou por
// `buildAdvancedPersona` (avançado, que tira do texto qualquer seção da base e
// recola o rabo invariante). Se o browser pudesse mandar a persona final, o teste
// poderia rodar sem o contrato de saída e mentiria sobre o agente real.

export const maxDuration = 120;

export async function POST(req: NextRequest) {
  const r = await sessaoDaRota({ dono: "acesso negado" });
  if ("erro" in r) return r.erro;
  const client = r.mine;

  // O corpo cruza o esquema (`lib/agent-schemas.ts`); o resto é conferido abaixo, como antes.
  const lido = await lerCorpo(req, corpoDaBancada, { motivo: true });
  if ("erro" in lido) return lido.erro;
  const body = lido.dados;

  const message = typeof body.message === "string" ? body.message.trim() : "";
  const retomada =
    typeof body.retomada?.instruction === "string" && body.retomada.instruction.trim()
      ? { instruction: body.retomada.instruction.trim().slice(0, 2000) }
      : null;
  if (!message && !retomada) {
    return NextResponse.json({ error: "mensagem obrigatória" }, { status: 400 });
  }

  // Persona da configuração em edição. Ausente = testa a que está salva, que é o
  // comportamento antigo e segue valendo.
  let personaOverride: string | null = null;
  // Horário em edição, que alimenta o `### CALENDÁRIO`. Só o guiado tem horário
  // no formulário; o avançado usa o salvo (undefined = o do tenant).
  let horarioOverride: BusinessHours | null | undefined = undefined;
  // ⚠️ MESMO despacho do save e do turno (`compilePersona`). Se a bancada
  // compilasse por conta própria, ela testaria um texto que o agente nunca vai
  // receber, que é o oposto do que ela existe para provar.
  // Regras salvas pelo time: as do corpo quando vierem (normalizadas aqui; as
  // suítes `ia` e `bateria` mandam `[]` para a configuração fixa continuar fixa),
  // senão as do tenant, lidas do banco (só quando há configuração em edição: sem
  // `mode`, o turno já monta tudo do banco).
  // AGENTE EXTRA EM TESTE (27/11/2026): só empresas do dono do produto (D5), 404 para
  // os outros. As regras e "Pode marcar na agenda" passam a ser as dele; o padrão (ou
  // sem `agenteId`) segue o caminho de sempre.
  let agenteDaBancada: AgenteDaCampanha | null = null;
  if (body.agenteId) {
    if (!ehAdminPeloAmbiente(client.userId)) return erroDaRota(404, "não encontrado");
    const { data: ag } = await createServiceClient()
      .from("agentes")
      .select("id, client_id, nome, padrao, ativo, arquivado_em, pode_agendar, persona, agent_config, prompt_mode, regras_salvas")
      .eq("id", body.agenteId)
      .eq("client_id", client.id)
      .is("arquivado_em", null)
      .maybeSingle();
    if (!ag) return erroDaRota(404, "Esse agente não existe nesta empresa.");
    if (!ag.padrao) agenteDaBancada = ag;
  }
  let regrasSalvas: string[] = [];
  if (body.mode === "guiado" || body.mode === "avancado") {
    if (body.regrasSalvas !== undefined) {
      regrasSalvas = normalizarRegras(body.regrasSalvas);
    } else if (agenteDaBancada) {
      regrasSalvas = normalizarRegras(agenteDaBancada.regras_salvas);
    } else {
      const { data } = await createServiceClient()
        .from("clients")
        .select("regras_salvas")
        .eq("id", client.id)
        .maybeSingle();
      regrasSalvas = normalizarRegras(data?.regras_salvas);
    }
  }
  // A bancada monta o prompt como o turno: com a agenda ligada, o texto de agenda (28/10/2026).
  // Agente extra sem "Pode marcar na agenda": como empresa sem agenda.
  // `semAgenda` (suítes pagas): como empresa sem agenda, qualquer que seja a do tenant.
  const semAgenda = body.semAgenda === true || !agentePodeAgendar(agenteDaBancada);
  const agendaOverride = semAgenda ? undefined : agendaDoCorpo(body.agendaTeste);
  const agendaAtiva = semAgenda ? false : agendaOverride ? true : await agendaAtivaDoTenant(client.id);
  if (body.mode === "guiado") {
    // Mesma validação do save. Config incompleta não é teste válido: uma persona
    // sem nome de empresa responde outra coisa, e o teste diria pouco. Devolve os
    // campos que faltam para a bancada apontar onde.
    const r = compilePersona({ mode: "guiado", config: body.config, regrasSalvas, agendaAtiva });
    if (!r.ok) {
      if (r.motivo === "campos") {
        return NextResponse.json(
          { error: "configuração incompleta", fields: r.fields },
          { status: 400 }
        );
      }
      return NextResponse.json({ error: "prompt muito longo" }, { status: 400 });
    }
    personaOverride = r.persona;
    horarioOverride = horarioCadastrado(r.config);
  } else if (body.mode === "avancado") {
    if (body.hours !== undefined) horarioOverride = horarioCadastrado({ hours: body.hours });
    // `buildAdvancedPersona` faz as duas coisas que importam: tira do texto dele
    // qualquer seção da base (para não duplicar) e RECOLA o rabo invariante. Sem
    // recolar, o teste rodaria sem contrato de saída e não provaria nada.
    const r = compilePersona({
      mode: "avancado",
      persona: body.persona,
      handoffNotice:
        typeof body.handoffNotice === "string" ? body.handoffNotice : undefined,
      regrasSalvas,
      agendaAtiva,
    });
    if (!r.ok) {
      return NextResponse.json(
        {
          error:
            r.motivo === "vazio"
              ? "o prompt não pode ficar vazio"
              : "prompt muito longo",
        },
        { status: 400 }
      );
    }
    personaOverride = r.persona;
  }

  const apiKey = envDoServidor("OPENAI_API_KEY");
  if (!apiKey) {
    return NextResponse.json(
      { error: "o agente precisa de OPENAI_API_KEY configurada no servidor" },
      { status: 501 }
    );
  }

  try {
    const svcDoTurno = createServiceClient();
    const phone = `playground:${client.userId}`;
    const bancada = nucleoDaBancada({
      svc: svcDoTurno,
      rpc: rpcDoSupabase(svcDoTurno),
      apiKey,
      clientId: client.id,
      phone,
      conversa: lerConversaDeTeste(body.conversa, textos(body.pedidosAbertos)),
      retomada: retomada ? { pedidoId: typeof body.pedidoId === "number" ? body.pedidoId : null } : null,
      mensagem: retomada ? null : message,
    });
    const result = await processTurn({
      nucleo: bancada.nucleo,
      clientId: client.id,
      phone,
      message,
      apiKey,
      // dryRun travado em true: esta rota nunca escreve conversa, nunca move
      // card e nunca manda nada no WhatsApp. É também o que autoriza o
      // personaOverride (processTurn só o honra em dryRun).
      dryRun: true,
      history: body.history,
      currentStage: body.currentStage ?? null,
      stageSource: body.stageSource ?? null,
      instruction: body.instruction ?? null,
      retomada,
      personaOverride,
      agoraTeste: typeof body.agoraTeste === "string" ? body.agoraTeste : null,
      horarioOverride,
      agendaOverride,
      semAgenda: body.semAgenda === true,
      agenteDaBancada,
    });

    // Marca `onboarding_tested_at` na primeira conversa que der certo.
    // Best-effort e só uma vez (a checagem evita escrita em toda mensagem); um
    // erro aqui não pode derrubar o teste do dono.
    //
    // ⚠️ Isto NÃO é mais pré-requisito para ativar (ver `publishBlockers`), mas
    // segue sendo gravado: é o único registro de que alguém falou com o agente
    // antes de soltá-lo. Turno SILENCIADO (assinatura vencida, teto de IA...) não
    // conta: o agente não respondeu (B9, 02/12/2026).
    if (!client.montagem.feito.testar && !turnoSilenciado(result.diagnostics)) {
      const svc = createServiceClient();
      const { error: markErr } = await svc
        .from("clients")
        .update({ onboarding_tested_at: new Date().toISOString() })
        .eq("id", client.id);
      if (markErr)
        console.error("falha ao marcar o teste do onboarding:", markErr.message);
    }

    return NextResponse.json({ ...result, conversa: bancada.conversa() });
  } catch (e) {
    if (e instanceof AgentError) {
      return NextResponse.json({ error: e.message }, { status: 502 });
    }
    if (e instanceof TurnError) {
      return NextResponse.json({ error: e.message }, { status: e.status });
    }
    console.error("erro inesperado no /api/playground:", e);
    return NextResponse.json({ error: "erro inesperado no agente" }, { status: 500 });
  }
}

const textos = (v: unknown): string[] => (Array.isArray(v) ? v.filter((t): t is string => typeof t === "string") : []);

/** A agenda de teste do corpo, normalizada pelas regras da agenda, ou undefined. */
function agendaDoCorpo(raw: { config?: unknown; servicos?: unknown } | undefined) {
  if (!raw || typeof raw !== "object") return undefined;
  const config = { ...normalizarConfigDaAgenda(raw.config), ativa: true };
  const lista = Array.isArray(raw.servicos) ? raw.servicos.slice(0, 20) : [];
  const servicos = lista
    .map((s: { nome?: unknown; duracaoMin?: unknown }, i: number) => ({
      id: -(i + 1),
      nome: typeof s?.nome === "string" ? s.nome.trim().slice(0, 80) : "",
      duracaoMin: typeof s?.duracaoMin === "number" ? s.duracaoMin : NaN,
    }))
    .filter((s) => s.nome && !problemaDosServicos(true, [s]));
  return servicos.length > 0 ? { config, servicos } : undefined;
}
