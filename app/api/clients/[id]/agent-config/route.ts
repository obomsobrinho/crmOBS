import { NextResponse, type NextRequest } from "next/server";
import { erroDaRota, lerCorpo, sessaoDaRota } from "@/lib/rota";
import { ehAdminPeloAmbiente } from "@/lib/admin-acesso";
import { corpoDaConfigDoAgente } from "@/lib/agent-schemas";
import { createServiceClient } from "@/lib/supabase/service";
import type { Json, TablesUpdate } from "@/lib/database.types";
import { paraJson } from "@/lib/json";
import { compilePersona, LIMITS, normalizarRegras, normalizeHours } from "@/lib/agent-prompt";
import { numeroBR } from "@/lib/format";
import { registrarPublicacao } from "@/lib/publicacoes";

// Salva a configuração do agente do tenant logado.
// - modo "guiado": grava agent_config + a persona compilada.
// - modo "avancado": grava a persona escrita à mão, sem tocar em agent_config.
// A compilação é a de `compilePersona`, a MESMA que o playground e o turno usam.
// ⚠️ Desde 17/09/2026 quem atende NÃO lê esta coluna: a persona é montada na
// leitura, dentro do processTurn. O que se grava aqui é o registro publicado
// (e a queda, se a montagem falhar), não o que vai ao modelo.
// Write via service_role: a RLS de `clients` não tem policy de UPDATE para
// `authenticated` (um update do browser afetaria 0 linhas em silêncio).
export async function PUT(
  req: NextRequest,
  ctx: RouteContext<"/api/clients/[id]/agent-config">
) {
  const { id } = await ctx.params;

  // Só o dono edita o agente (atendente não tem acesso ao /agente).
  const r = await sessaoDaRota({ id, dono: "só o dono pode editar o agente", ativa: true, revalidar: true });
  if ("erro" in r) return r.erro;
  const { mine } = r;

  // O corpo cruza o esquema (`lib/agent-schemas.ts`): JSON e modo, com as frases de antes.
  const lido = await lerCorpo(req, corpoDaConfigDoAgente, { motivo: true });
  if ("erro" in lido) return lido.erro;
  const body = lido.dados;

  const svc = createServiceClient();

  // AGENTE EXTRA (27/11/2026, docs/plano-agentes-por-campanha.md): com `agenteId` de um
  // agente que não é o padrão, o prompt lido e gravado é o da linha dele em `agentes`.
  // Só empresas do dono do produto (D5); para os outros a opção não existe (404). Sem
  // `agenteId`, com o id do padrão, ou no horário (dado da empresa): `clients`, como sempre.
  let extraId: string | null = null;
  if (body.agenteId && body.mode !== "horario") {
    if (!ehAdminPeloAmbiente(mine.userId)) return erroDaRota(404, "não encontrado");
    const { data: ag } = await svc.from("agentes").select("id, padrao, arquivado_em").eq("id", body.agenteId).eq("client_id", id).maybeSingle();
    if (!ag) return erroDaRota(404, "Esse agente não existe nesta empresa.");
    if (ag.arquivado_em) return erroDaRota(409, "Esse agente está arquivado.");
    if (!ag.padrao) extraId = ag.id;
  }

  // Estado atual (para a guarda anti-destruição do prompt manual).
  const { data: current, error: readErr } = extraId
    ? await svc.from("agentes").select("persona, agent_config, regras_salvas").eq("id", extraId).maybeSingle()
    : await svc.from("clients").select("persona, agent_config, regras_salvas").eq("id", id).maybeSingle();
  if (readErr) {
    return NextResponse.json(
      { error: "falha ao ler a configuração", detail: readErr.message },
      { status: 500 }
    );
  }

  // As regras salvas pelo time (`clients.regras_salvas`) entram no prompt e no
  // teto de tamanho, mas esta rota não as escreve: só a rota `agent-rules` muda a lista.
  const regrasSalvas = normalizarRegras(current?.regras_salvas);

  let update: TablesUpdate<"clients">;
  // Seções que a base tomou de volta no modo avançado. Vai na resposta para a
  // tela poder AVISAR em vez de o texto do tenant sumir em silêncio.
  let removidos: string[] = [];

  // Horário de atendimento salvo SOZINHO. Existe porque no modo avançado a
  // persona é escrita à mão, e salvar pelo formulário guiado a substituiria.
  // Faz merge no agent_config e não toca em persona nem em prompt_mode: o
  // horário é dado da empresa, não do prompt.
  if (body.mode === "horario") {
    const hours = normalizeHours(body.hours);
    const anterior = (current?.agent_config as Record<string, Json | undefined> | null) ?? {};
    update = {
      // Salvar o horário à mão é conferir (`hoursConfirmed`, 23/10/2026).
      agent_config: { ...anterior, hours: paraJson(hours), hoursConfirmed: true },
      agent_config_updated_at: new Date().toISOString(),
    };
  } else if (body.mode === "guiado") {
    // ⚠️ `compilePersona` é o MESMO despacho que o playground e o `processTurn`
    // usam. Era código copiado nos três, e como a leitura passou a montar a
    // persona a cada turno (17/09/2026), duas cópias divergindo significaria o
    // agente atendendo com um texto que o Salvar nunca produziria.
    const result = compilePersona({ mode: "guiado", config: body.config, regrasSalvas });
    if (!result.ok) {
      if (result.motivo === "campos") {
        return NextResponse.json(
          { error: "configuração incompleta", fields: result.fields },
          { status: 400 }
        );
      }
      return NextResponse.json({ error: result.motivo === "longo" ? longoDemais(result.persona.length, regrasSalvas.length) : "prompt muito longo" }, { status: 400 });
    }
    const persona = result.persona;

    // Existe persona manual (nunca configurada pela UI) → exige confirmação.
    const hasManual =
      current?.agent_config == null &&
      typeof current?.persona === "string" &&
      current.persona.trim().length > 0;
    if (hasManual && !body.confirmOverwrite) {
      return NextResponse.json(
        { error: "já existe um prompt manual; confirme a substituição" },
        { status: 409 }
      );
    }

    update = {
      agent_config: result.config ? paraJson(result.config) : undefined,
      persona,
      prompt_mode: "guiado",
      agent_config_updated_at: new Date().toISOString(),
    };
  } else {
    // avancado: o tenant escreve o que quiser, e o RABO DA BASE é sempre
    // recolado no fim (precedência, quando chamar humano, anti-manipulação,
    // OUTPUT). Sem isso, quem está no avançado nunca mais recebe melhoria nossa,
    // que foi exatamente o que aconteceu com a regra de handoff.
    // O handoffNotice do tenant, quando ele tem agent_config. Sem config vale o
    // padrão: o rabo não pode depender de dado que o tenant talvez não tenha.
    const cfgAtual = current?.agent_config as { handoffNotice?: string } | null;
    const result = compilePersona({
      mode: "avancado",
      persona: body.persona,
      handoffNotice: cfgAtual?.handoffNotice,
      regrasSalvas,
    });
    if (!result.ok) {
      return NextResponse.json(
        {
          error:
            result.motivo === "longo"
              ? longoDemais(result.persona.length, regrasSalvas.length)
              : "o prompt não pode ficar vazio",
        },
        { status: 400 }
      );
    }
    update = { persona: result.persona, prompt_mode: "avancado" };
    removidos = result.removed ?? [];
  }

  const { data, error } = extraId
    ? await svc
        .from("agentes")
        .update({
          ...(update.persona !== undefined ? { persona: update.persona } : {}),
          ...(update.agent_config !== undefined ? { agent_config: update.agent_config } : {}),
          ...(update.prompt_mode !== undefined ? { prompt_mode: update.prompt_mode } : {}),
          atualizado_em: new Date().toISOString(),
        })
        .eq("id", extraId)
        .eq("client_id", id)
        .select("id")
    : await svc.from("clients").update(update).eq("id", id).select("id");
  if (error || !data?.length) {
    return NextResponse.json(
      { error: "falha ao salvar a configuração", detail: error?.message },
      { status: 500 }
    );
  }

  // No mode "horario" não existe persona no update (de propósito): a resposta
  // não pode assumir que ela está lá.
  const persona = typeof update.persona === "string" ? update.persona : null;

  // Registra a versão. Como salvar JÁ É publicar (o n8n lê clients.persona ao
  // vivo), todo save que muda a persona é uma versão nova.
  //
  // Guarda a persona COMPILADA, e não só a config: é ela que responde "o cliente
  // reclamou de uma resposta na terça, o que o agente estava dizendo na terça?".
  // Cruzando com agent_turns fecha o diagnóstico.
  //
  // O mode "horario" NÃO gera versão: ele não toca a persona, só faz merge do
  // horário no agent_config.
  //
  // Best-effort e nunca lança (`registrarPublicacao`, a mesma da rota das regras).
  if (persona) {
    await registrarPublicacao(svc, {
      client_id: id,
      config: update.agent_config ?? null,
      persona,
      prompt_mode: update.prompt_mode ?? "guiado",
      published_by: mine.userId,
      agente_id: extraId,
    });
  }

  return NextResponse.json({
    ok: true,
    persona,
    chars: persona ? persona.length : 0,
    removed: removidos,
  });
}

/**
 * Mensagem de prompt acima do `LIMITS.persona`. Com regras salvas, diz que elas
 * contam e que apagar alguma libera espaço (o dono não as vê neste formulário).
 */
function longoDemais(tamanho: number, regras: number): string {
  if (regras === 0) return "prompt muito longo";
  return `O prompt ficaria com ${numeroBR(tamanho)} caracteres, acima do limite de ${numeroBR(LIMITS.persona)}, contando ${regras === 1 ? "a regra salva" : `as ${regras} regras salvas`} pelo time. Apague alguma em "Regras salvas pelo time" para liberar espaço.`;
}
