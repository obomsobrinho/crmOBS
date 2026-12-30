import { NextResponse } from "next/server";
import { lerCorpo, sessaoDaRota } from "@/lib/rota";
import { corpoDaConfigDaAgenda } from "@/features/agenda/schemas";
import { createServiceClient } from "@/lib/supabase/service";
import { SEM_SERVICO_PARA_LIGAR, normalizarConfigDaAgenda } from "@/lib/agenda";
import { horarioCadastrado } from "@/lib/horarios";
import { paraJson } from "@/lib/json";

// Configuração da agenda: regras (`clients.agenda_config`) e a coluna "Agendado" do funil
// (`agenda_etapa_do_funil`). Só o DONO (D14). Os serviços NÃO passam por aqui: são da página
// Serviços (`/api/financeiro/servicos`), e esta rota só confere que há um para ligar a agenda.

export async function PUT(req: Request) {
  const r = await sessaoDaRota({ dono: "só o dono configura a agenda", ativa: true, revalidar: true });
  if ("erro" in r) return r.erro;
  const mine = r.mine;

  // O corpo cruza o esquema (`features/agenda/schemas.ts`); os campos são conferidos abaixo, como antes.
  const lido = await lerCorpo(req, corpoDaConfigDaAgenda, { motivo: true });
  if ("erro" in lido) return lido.erro;
  const config = normalizarConfigDaAgenda(lido.dados.config);

  const svc = createServiceClient();
  if (config.ativa) {
    const { data, error } = await svc
      .from("agenda_servicos")
      .select("id")
      .eq("client_id", mine.id)
      .eq("ativo", true)
      .eq("na_agenda", true)
      .limit(1);
    if (error) {
      console.error("falha ao conferir os serviços da agenda:", error.message);
      return NextResponse.json({ error: "agenda indisponível" }, { status: 503 });
    }
    if (!data?.length) return NextResponse.json({ error: SEM_SERVICO_PARA_LIGAR }, { status: 400 });
  }
  // Primeira ativação sem horário próprio: vem a CÓPIA do horário de atendimento
  // (decisão do dono, 28/10/2026). Depois disso, os dois andam separados.
  if (config.ativa && !config.horario) {
    const { data: c } = await svc.from("clients").select("agent_config").eq("id", mine.id).maybeSingle();
    config.horario = horarioCadastrado(c?.agent_config ?? null);
  }
  const erros: string[] = [];
  const { error: cErr } = await svc.from("clients").update({ agenda_config: paraJson(config) }).eq("id", mine.id);
  if (cErr) erros.push(cErr.message);
  // A coluna "Agendado" do funil existe só com a agenda ligada (decisão do dono).
  const { error: eErr } = await svc.rpc("agenda_etapa_do_funil", { p_client: mine.id, p_ativa: config.ativa });
  if (eErr) erros.push(eErr.message);
  if (erros.length > 0) {
    console.error("falha ao salvar a agenda:", erros.join("; "));
    return NextResponse.json({ error: "não foi possível salvar tudo" }, { status: 500 });
  }
  return NextResponse.json({ ok: true, config });
}
