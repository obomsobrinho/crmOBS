import { NextResponse, type NextRequest } from "next/server";
import { lerCorpo, sessaoDaRota } from "@/lib/rota";
import { corpoDoPublicar } from "@/lib/agent-schemas";
import { createServiceClient } from "@/lib/supabase/service";
import type { TablesUpdate } from "@/lib/database.types";
import { publishBlockers } from "@/lib/onboarding";
import { horarioCadastrado } from "@/lib/horarios";
import { connectionState, ownerNumber } from "@/lib/evolution";
import { digitosDoJid, ehGrupo, mesmoTelefone } from "@/lib/avisos";

/**
 * Estado da instância na Evolution (`open`, `close`, `connecting`), ou `null`
 * quando não deu para saber. Mesma leitura da rota `whatsapp-status`.
 */
async function estadoDaInstancia(instancia: string): Promise<string | null> {
  try {
    const res = await connectionState(instancia);
    if (!res.ok) return null;
    const data = (await res.json()) as {
      instance?: { state?: string };
      state?: string;
    };
    return data.instance?.state ?? data.state ?? null;
  } catch {
    return null;
  }
}

// Liga e desliga o agente do tenant logado. É o interruptor real: desligado, o
// /api/agent responde em silêncio e nenhum cliente recebe mensagem da IA (as
// mensagens continuam sendo gravadas para a equipe responder na mão).
//
// DUAS COLUNAS, DOIS PAPÉIS:
//   agent_published_at  primeira ativação. Gravada uma vez e NUNCA limpa, porque
//                       é ela que diz ao onboarding que o trilho acabou. Zerar
//                       no desligar fazia a barra de onboarding voltar em toda
//                       página pedindo "Publicar o agente".
//   agent_enabled       o liga-desliga de verdade, o que o switch da tela move.
//
// Os pré-requisitos (conectar, com o número lido de verdade, e configurar) valem
// só na PRIMEIRA ativação. Depois disso ligar e desligar é livre. Testar deixou
// de ser pré-requisito em 28/08/2026.
//
// Write via service_role: a RLS de `clients` não dá UPDATE a `authenticated`
// (update do browser afetaria 0 linhas em silêncio). Por isso a checagem de
// linhas afetadas no fim.
export async function PUT(
  req: NextRequest,
  ctx: RouteContext<"/api/clients/[id]/publish">
) {
  const { id } = await ctx.params;

  const r = await sessaoDaRota({ id, dono: "só o dono pode publicar o agente", ativa: true, revalidar: true });
  if ("erro" in r) return r.erro;
  const { mine } = r;

  // O corpo cruza o esquema (`lib/agent-schemas.ts`), com as frases de antes.
  const lido = await lerCorpo(req, corpoDoPublicar, { motivo: true });
  if ("erro" in lido) return lido.erro;
  const body = lido.dados;

  const primeiraVez = !mine.agentPublishedAt;

  // Gate de pré-requisitos: mesma regra que a UI mostra (lib/onboarding), para
  // não existirem duas opiniões sobre quando dá para ativar. Vale só na primeira
  // ativação: religar depois não exige nada.
  if (body.enabled && primeiraVez) {
    // O horário é lido só aqui: `agent_config` nunca entra em `getMyClient`.
    const { data: config, error: erroDoHorario } = await createServiceClient()
      .from("clients")
      .select("hours:agent_config->hours, hoursConfirmed:agent_config->hoursConfirmed")
      .eq("id", id)
      .maybeSingle();
    if (erroDoHorario) {
      return NextResponse.json({ error: "não foi possível conferir o horário de atendimento. Tente de novo." }, { status: 500 });
    }
    const faltas = publishBlockers({
      hasInstance: !!mine.evolution_instance,
      agentConfigured: mine.montagem.feito.configurar,
      tested: mine.montagem.feito.testar,
      published: !!mine.agentPublishedAt,
      hasNotify: !!mine.avisos,
      hasHours: horarioCadastrado(config) !== null,
    });
    if (faltas.length > 0) {
      return NextResponse.json(
        { error: `antes de ativar, falta: ${faltas.join(", ")}.`, faltas },
        { status: 409 }
      );
    }

    // CONECTADO DE VERDADE (24/09/2026). `evolution_instance` nasce ao PEDIR o
    // QR ou o código, não ao conectar. Com a ordem nova da montagem, conectar e
    // ativar moram no mesmo passo, e sem esta checagem dava para ativar um
    // agente sobre uma instância criada e nunca lida.
    // ⚠️ Só bloqueia com um "não" CLARO da Evolution. Se ela não responder, ou
    // responder algo que não dá para ler, segue: dado faltando nunca derruba
    // quem está tentando ativar, e o `WhatsAppBanner` avisa a queda depois.
    const estado = await estadoDaInstancia(mine.evolution_instance!);
    if (estado && estado !== "open") {
      return NextResponse.json(
        {
          error:
            "antes de ativar, falta: conectar o WhatsApp. O número ainda não foi conectado.",
          faltas: ["conectar o WhatsApp"],
        },
        { status: 409 }
      );
    }

    // DESTINO NO PRÓPRIO NÚMERO DO AGENTE (23/10/2026). Desde que o número dos
    // avisos se escolhe no passo 1, ANTES de conectar, a rota do destino ainda
    // não sabe qual é o número do agente e não consegue recusar. Aqui, já
    // conectado, sabe: o aviso sairia dele para ele mesmo e o celular não toca.
    // Mesma regra de só bloquear com resposta clara da Evolution.
    const destino = mine.avisos;
    if (destino && !ehGrupo(destino)) {
      const dono = await ownerNumber(mine.evolution_instance!);
      const digitos = digitosDoJid(destino);
      if (dono && digitos && mesmoTelefone(dono, digitos)) {
        return NextResponse.json(
          {
            error:
              "antes de ativar, troque o destino dos avisos: ele é o número do próprio agente. Os avisos precisam ir para outro número, o de quem vai responder.",
            faltas: ["definir para onde vão os avisos"],
          },
          { status: 409 }
        );
      }
    }
  }

  // Desligar NÃO limpa agent_published_at (ver o comentário no topo).
  const update: TablesUpdate<"clients"> = { agent_enabled: body.enabled };
  if (body.enabled && primeiraVez) {
    update.agent_published_at = new Date().toISOString();
  }

  const svc = createServiceClient();
  const { data, error } = await svc
    .from("clients")
    .update(update)
    .eq("id", id)
    .select("id, agent_published_at, agent_enabled");

  if (error || !data?.length) {
    return NextResponse.json(
      { error: "falha ao salvar", detail: error?.message },
      { status: 500 }
    );
  }

  return NextResponse.json({
    ok: true,
    enabled: data[0].agent_enabled !== false,
    publishedAt: data[0].agent_published_at,
  });
}
