import { NextResponse, type NextRequest } from "next/server";
import { erroDaRota, lerConsulta, lerCorpo, sessaoDaRota } from "@/lib/rota";
import { consultaDosAgentes, corpoDaAcaoDoAgente, corpoDoNovoAgente } from "@/lib/agent-schemas";
import { paginaDeAgentes } from "@/lib/agentes-servidor";
import { createServiceClient } from "@/lib/supabase/service";
import { ehAdminPeloAmbiente } from "@/lib/admin-acesso";
import { mudancaDoAgente, nomeDaCopia, nomeDoAgente } from "@/lib/agentes";

// AGENTES DA EMPRESA (27/11/2026, entrega 2 de docs/plano-agentes-por-campanha.md).
//
// POST  { nome?, duplicarDe? }           cria um agente extra em branco, ou a cópia do
//                                        padrão ("padrao") ou de outro agente (id).
// PATCH { agenteId, acao, nome? }        renomear, ligar, desligar, arquivar,
//                                        permitir_agenda, tirar_agenda ("Pode marcar na agenda").
//
// Só empresas do dono do produto por enquanto (dono, D5): o usuário tem de estar em
// `ADMIN_USER_IDS`; para qualquer outro a rota não existe (404). Dono da conta, conta
// ativa, sessão revalidada. Escrita por service_role (RLS de `agentes` só lê).
// O padrão: só renomeia aqui; a chave dele é `PUT publish` (clients.agent_enabled).
// Nunca apaga: arquivar (`arquivado_em`) desliga e tira das escolhas.

type Rota = RouteContext<"/api/clients/[id]/agentes">;

/** As colunas devolvidas à tela: sem o prompt (lista, nunca `persona`/`agent_config`). */
const COLUNAS = "id, nome, padrao, ativo, publicado_em, pode_agendar, criado_em, atualizado_em, arquivado_em";

async function sessao(id: string, escreve = true) {
  const r = await sessaoDaRota({ id, dono: "só o dono pode mudar os agentes", ativa: escreve, revalidar: escreve });
  if ("erro" in r) return r;
  if (!ehAdminPeloAmbiente(r.mine.userId)) return { erro: erroDaRota(404, "não encontrado") };
  return r;
}

/** A próxima página da lista (a primeira vem com a página `/agente`). */
export async function GET(req: NextRequest, ctx: Rota) {
  const { id } = await ctx.params;
  const r = await sessao(id, false);
  if ("erro" in r) return r.erro;
  const lido = lerConsulta(req, consultaDosAgentes, { motivo: true });
  if ("erro" in lido) return lido.erro;
  const { depois, id: ultimo } = lido.dados;
  const svc = createServiceClient();
  const { data: empresa } = await svc.from("clients").select("agent_enabled, agent_published_at").eq("id", id).maybeSingle();
  if (!empresa) return erroDaRota(404, "empresa não encontrada");
  try {
    const pagina = await paginaDeAgentes(svc, { clientId: id, empresa, depois: depois && ultimo ? { criadoEm: depois, id: ultimo } : null });
    return NextResponse.json(pagina);
  } catch {
    return erroDaRota(500, "falha ao ler os agentes");
  }
}

export async function POST(req: NextRequest, ctx: Rota) {
  const { id } = await ctx.params;
  const r = await sessao(id);
  if ("erro" in r) return r.erro;
  const lido = await lerCorpo(req, corpoDoNovoAgente, { motivo: true });
  if ("erro" in lido) return lido.erro;
  const { duplicarDe, nome: nomePedido } = lido.dados;
  const svc = createServiceClient();

  // A origem do prompt da cópia: o padrão mora em `clients`, um extra na própria linha.
  let base: { nome: string; persona: string | null; agent_config: unknown; prompt_mode: string | null; regras_salvas: unknown; pode_agendar: boolean } | null = null;
  if (duplicarDe === "padrao") {
    const [{ data: c }, { data: p }] = await Promise.all([
      svc.from("clients").select("persona, agent_config, prompt_mode, regras_salvas").eq("id", id).maybeSingle(),
      svc.from("agentes").select("nome").eq("client_id", id).eq("padrao", true).maybeSingle(),
    ]);
    if (!c) return erroDaRota(404, "empresa não encontrada");
    base = { nome: p?.nome ?? "Agente padrão", ...c, pode_agendar: true };
  } else if (duplicarDe) {
    const { data: a } = await svc
      .from("agentes")
      .select("nome, persona, agent_config, prompt_mode, regras_salvas, pode_agendar")
      .eq("id", duplicarDe)
      .eq("client_id", id)
      .maybeSingle();
    if (!a) return erroDaRota(404, "Esse agente não existe nesta empresa.");
    base = a;
  }

  const n = nomeDoAgente(nomePedido ?? (base ? nomeDaCopia(base.nome) : ""));
  if (!n.ok) return erroDaRota(400, n.error, "entrada_invalida");

  // A cópia nasce DESLIGADA (o dono liga quando quiser); em branco nasce no guiado.
  const { data, error } = await svc
    .from("agentes")
    .insert({
      client_id: id,
      nome: n.nome,
      padrao: false,
      ativo: false,
      persona: base?.persona ?? null,
      agent_config: (base?.agent_config ?? null) as never,
      prompt_mode: base?.prompt_mode === "avancado" ? "avancado" : "guiado",
      regras_salvas: (base?.regras_salvas ?? []) as never,
      pode_agendar: base?.pode_agendar ?? false,
    })
    .select(COLUNAS)
    .single();
  if (error || !data) return erroDaRota(500, "falha ao criar o agente");
  return NextResponse.json({ agente: data });
}

export async function PATCH(req: NextRequest, ctx: Rota) {
  const { id } = await ctx.params;
  const r = await sessao(id);
  if ("erro" in r) return r.erro;
  const lido = await lerCorpo(req, corpoDaAcaoDoAgente, { motivo: true });
  if ("erro" in lido) return lido.erro;
  const { agenteId, acao, nome } = lido.dados;
  const svc = createServiceClient();

  const [{ data: a }, { data: c }] = await Promise.all([
    svc
      .from("agentes")
      .select("id, client_id, nome, padrao, ativo, arquivado_em, pode_agendar, publicado_em, persona, agent_config, prompt_mode, regras_salvas")
      .eq("id", agenteId)
      .eq("client_id", id)
      .maybeSingle(),
    svc.from("clients").select("agent_published_at").eq("id", id).maybeSingle(),
  ]);
  if (!a) return erroDaRota(404, "Esse agente não existe nesta empresa.");

  const agora = new Date().toISOString();
  const m = mudancaDoAgente(a, acao, { nome, agora, empresaNoAr: !!c?.agent_published_at });
  if (!m.ok) return erroDaRota(m.status, m.error);
  // Nada a mudar (clique repetido): sucesso, relendo só as colunas da tela.
  const { data, error } = m.mudar
    ? await svc
        .from("agentes")
        .update({ ...m.mudar, atualizado_em: agora })
        .eq("id", agenteId)
        .eq("client_id", id)
        .select(COLUNAS)
        .single()
    : await svc.from("agentes").select(COLUNAS).eq("id", agenteId).eq("client_id", id).single();
  if (error || !data) return erroDaRota(500, "falha ao salvar o agente");
  return NextResponse.json({ agente: data });
}
