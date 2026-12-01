import { NextResponse, type NextRequest } from "next/server";
import { erroDaRota, lerCorpo } from "@/lib/rota";
import { corpoDaMidiaNova, corpoDaMudancaDaMidia } from "@/lib/agent-schemas";
import { sessaoDoDonoDoProduto } from "@/lib/agentes-servidor";
import { createServiceClient } from "@/lib/supabase/service";
import { caminhoDaMidiaValido, FORMATOS_DA_MIDIA, MAX_MIDIAS_DA_EMPRESA, PASTA_DAS_MIDIAS, problemaDaMidia } from "@/lib/midias";
import { lerMidiaDaTela } from "@/lib/midias-servidor";
import { RESPOSTA_DO_ACESSO } from "@/lib/acesso-do-agente";

// MÍDIAS DO AGENTE PELA TELA (01/12/2026). Antes as linhas de `agent_midias` só entravam
// pelo banco. O arquivo já subiu por URL assinada (`.../midias/upload-url`); aqui:
//
// POST  a mídia nova (chave, tipo, arquivo, descrição, quando enviar, legenda, nome no
//       WhatsApp, ativa, quem pode usar). "Só estes": a linha nasce restrita a ninguém e a
//       ligação entra em seguida (`definir_acesso_por_agente`); se a segunda escrita falhar,
//       a mídia fica sem ninguém (nunca vaza para outro agente) e a tela diz para escolher de novo.
// PATCH os textos e o liga/desliga (o arquivo e a chave não mudam: o histórico aponta para eles).
//
// Nunca apaga: o histórico das conversas aponta para o arquivo; desligar tira do turno.
// Só o dono, nas empresas do dono do produto (404 para os outros), conta ativa, sessão revalidada.

type Rota = RouteContext<"/api/clients/[id]/midias">;
const BUCKET = "whatsapp-media";

export async function POST(req: NextRequest, ctx: Rota) {
  const { id } = await ctx.params;
  const r = await sessaoDoDonoDoProduto(id, { escreve: true, frase: "só o dono cadastra mídia do agente" });
  if ("erro" in r) return r.erro;
  const lido = await lerCorpo(req, corpoDaMidiaNova, { motivo: true });
  if ("erro" in lido) return lido.erro;
  const b = lido.dados;
  const conferido = problemaDaMidia(b);
  if (!conferido.ok) return erroDaRota(400, conferido.erro, conferido.campo);
  if (!FORMATOS_DA_MIDIA[b.tipo][b.mime]) return erroDaRota(400, "Formato inválido.");
  // O caminho é desta empresa, na pasta das mídias, e o arquivo está lá de fato.
  if (!caminhoDaMidiaValido(id, b.path)) return erroDaRota(400, "Arquivo inválido.");
  const svc = createServiceClient();
  const nome = b.path.slice(`${id}/${PASTA_DAS_MIDIAS}/`.length);
  const { data: achados, error: listErr } = await svc.storage.from(BUCKET).list(`${id}/${PASTA_DAS_MIDIAS}`, { search: nome, limit: 1 });
  if (listErr) return erroDaRota(500, "Não foi possível conferir o arquivo.");
  if (!(achados ?? []).some((o) => o.name === nome)) return erroDaRota(400, "O arquivo não chegou. Envie de novo.");

  const { count, error: contErr } = await svc.from("agent_midias").select("id", { count: "exact", head: true }).eq("client_id", id);
  if (contErr) return erroDaRota(500, "Não foi possível conferir as mídias.");
  if ((count ?? 0) >= MAX_MIDIAS_DA_EMPRESA) return erroDaRota(409, `A empresa já tem ${MAX_MIDIAS_DA_EMPRESA} mídias, o máximo.`);

  const c = conferido.campos;
  const { data: nova, error } = await svc
    .from("agent_midias")
    .insert({
      client_id: id,
      chave: c.chave,
      tipo: b.tipo,
      path: b.path,
      mime: b.mime,
      nome_arquivo: c.nomeArquivo,
      descricao: c.descricao,
      quando_enviar: c.quandoEnviar,
      legenda: c.legenda,
      ativo: b.ativo,
      todos_os_agentes: b.acesso.todos,
    })
    .select("id")
    .single();
  if (error?.code === "23505") return erroDaRota(409, "Já existe uma mídia com essa chave.", "chave");
  if (error || !nova) return erroDaRota(500, "Não foi possível gravar a mídia.");
  if (!b.acesso.todos) {
    const { data: resp, error: acErr } = await svc.rpc("definir_acesso_por_agente", {
      p_client: id,
      p_tipo: "midia",
      p_item: String(nova.id),
      p_todos: false,
      p_agentes: b.acesso.agentes,
    });
    if (acErr || resp !== "ok") {
      const frase = !acErr && resp && resp in RESPOSTA_DO_ACESSO ? RESPOSTA_DO_ACESSO[resp as keyof typeof RESPOSTA_DO_ACESSO] : null;
      // A linha existe (restrita a ninguém): ela volta junto, para a tela mostrar e deixar escolher de novo.
      const midia = await lerMidiaDaTela(svc, id, nova.id);
      return NextResponse.json(
        { error: `A mídia foi gravada sem nenhum agente. ${frase ?? "Escolha de novo quem pode usar."}`, codigo: "acesso", midia },
        { status: 409 }
      );
    }
  }
  const midia = await lerMidiaDaTela(svc, id, nova.id);
  return NextResponse.json({ midia });
}

export async function PATCH(req: NextRequest, ctx: Rota) {
  const { id } = await ctx.params;
  const r = await sessaoDoDonoDoProduto(id, { escreve: true, frase: "só o dono muda mídia do agente" });
  if ("erro" in r) return r.erro;
  const lido = await lerCorpo(req, corpoDaMudancaDaMidia, { motivo: true });
  if ("erro" in lido) return lido.erro;
  const b = lido.dados;
  const svc = createServiceClient();
  const { data: atual } = await svc.from("agent_midias").select("chave").eq("id", b.id).eq("client_id", id).maybeSingle();
  if (!atual) return erroDaRota(404, "Essa mídia não existe nesta empresa.");
  const conferido = problemaDaMidia({ ...b, chave: atual.chave });
  if (!conferido.ok) return erroDaRota(400, conferido.erro, conferido.campo);
  const c = conferido.campos;
  const { error } = await svc
    .from("agent_midias")
    .update({ descricao: c.descricao, quando_enviar: c.quandoEnviar, legenda: c.legenda, nome_arquivo: c.nomeArquivo, ativo: b.ativo })
    .eq("id", b.id)
    .eq("client_id", id);
  if (error) return erroDaRota(500, "Não foi possível gravar a mídia.");
  const midia = await lerMidiaDaTela(svc, id, b.id);
  return NextResponse.json({ midia });
}
