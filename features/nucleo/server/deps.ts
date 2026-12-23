// The production ports: service client, today's brain (`processTurn`), Evolution and OpenAI.
import { AGENT_MODEL, runAgent } from "@/lib/agent";
import { custoEstimadoUsd } from "@/lib/custo-ia";
import { z } from "zod";
import { executarConsolidacao } from "./consolidar";
import { saidaDaConsolidacaoSchema } from "../regras/memoria";
import { destinosDoDono } from "@/lib/admin";
import { ocupadosDoDia } from "@/lib/agenda-servidor";
import { textoDoAviso, telefoneImpossivel } from "@/lib/avisos";
import { embedTexts, toVector } from "@/lib/rag";
import { processTurn } from "@/lib/agent-turn";
import { enviarAvisoAoTime } from "@/lib/aviso-envio";
import { envDoServidor } from "@/lib/env";
import { baixarMidiaDaMensagem, buscarMensagens, enviarParte, sendText } from "@/lib/evolution";
import { fecharPedido } from "@/lib/handoffs";
import { descreverImagem, transcreverAudio } from "@/lib/openai-midia";
import { SOLUCAO_DA_PORTA } from "@/lib/solucoes";
import { createServiceClient } from "@/lib/supabase/service";
import { paraOModelo } from "../regras/entrada";
import { buscarConhecimento, lerConhecimento } from "./conhecimento";
import { criarDados, ErroDeDados, type Rpc } from "./dados";
import { criarModeloDoNucleo, lerContextoDaMemoria, type Colhido } from "./modelo-do-nucleo";
import type { LeituraDaMidia, Portas } from "./portas";
import { soGrava } from "./so-grava";

const MODELO_TIMEOUT_MS = 25_000;
const BUSCA_TIMEOUT_MS = 5_000;
const MIDIA_TIMEOUT_MS = 25_000;
const EXTENSAO: Record<string, string> = { "audio/mpeg": "mp3", "audio/mp4": "m4a", "audio/wav": "wav", "audio/webm": "webm" };

type Svc = ReturnType<typeof createServiceClient>;

export function rpcDoSupabase(svc: Svc): Rpc {
  // The nucleo_* functions enter the generated types when the migration is applied.
  // eslint-disable-next-line no-restricted-syntax -- the nucleo_* functions are typed only after the migration is applied
  const chamar = svc.rpc.bind(svc) as unknown as (
    f: string,
    a: Record<string, unknown>,
  ) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
  return async (fn, args) => {
    const { data, error } = await chamar(fn, args);
    if (error) throw new ErroDeDados(fn, error.message);
    return data;
  };
}

/** An OpenAI outage is retried (F5); a media it refuses is unreadable. */
function lido(r: { ok: true; texto: string } | { ok: false; status?: number | null }): LeituraDaMidia {
  if (r.ok) return r.texto.trim() ? { estado: "lida", texto: r.texto.trim() } : { estado: "ilegivel" };
  const status = r.status ?? 0;
  if (status === 0 || status === 429 || status >= 500) {
    throw Object.assign(new Error(`leitura de mídia indisponível (${status})`), { status: 503 });
  }
  return { estado: "ilegivel" };
}

export function portasDeProducao(): Portas {
  const svc = createServiceClient();
  const dominio = envDoServidor("VERCEL_PROJECT_PRODUCTION_URL") ?? null;
  const rpc = rpcDoSupabase(svc);
  const d = criarDados(rpc);
  const chaveDaOpenAI = () => {
    const chave = envDoServidor("OPENAI_API_KEY");
    if (!chave) throw new Error("sem OPENAI_API_KEY no servidor");
    return chave;
  };

  return {
    rpc,

    async cerebro(p) {
      const gravador = p.modo === "observa" ? soGrava(svc, p.historicoAte) : null;
      let colhido: Colhido | undefined;
      const escopo = { clientId: p.clientId, phone: p.phone };
      const chave = chaveDaOpenAI();
      const leitura = gravador?.svc ?? svc;
      const rpcDaLeitura = rpcDoSupabase(leitura);
      const embutir = (ms: number) => async (texto: string) => {
        try {
          const [vetor] = await embedTexts(chave, [texto], undefined, ms);
          return toVector(vetor);
        } catch {
          return null;
        }
      };
      const embedTexto = embutir(3_000);
      const embutirAPergunta = embutir(BUSCA_TIMEOUT_MS);
      // Phase 3 (TD10, TD6): read once per turn, before the turn, so the history
      // window can follow the summary watermark.
      const ctxMemoria = await lerContextoDaMemoria(d, escopo, p.mensagem || null, embedTexto);
      const modeloDoNucleo = criarModeloDoNucleo({
        d,
        e: escopo,
        modo: p.modo,
        rodadaId: p.rodadaId,
        versao: p.versao,
        temMensagem: p.temMensagem,
        ordem: p.ordem,
        mensagens: p.mensagens,
        aceitos: await d.valoresAceitos(escopo),
        aviso: (resumo, atualizacao) =>
          p.avisos && !telefoneImpossivel(p.phone)
            ? textoDoAviso({
                nome: p.nome,
                phone: p.phone,
                resumo,
                atualizacao,
                abrir: dominio ? `https://${dominio}/pedidos?abrir={id}` : null,
              })
            : null,
        async buscar(pergunta, agenteId, novo) {
          if (novo) return (await buscarConhecimento(rpcDaLeitura, embutirAPergunta, { clientId: p.clientId, agenteId, pergunta })).textos;
          const [vetor] = await embedTexts(chave, [pergunta], undefined, BUSCA_TIMEOUT_MS);
          // Knowledge of the company the agent may use (lib/acesso-do-agente.ts, same rule in SQL).
          const { data, error } = await leitura.rpc("match_knowledge_chunks_do_agente", {
            p_client_id: p.clientId,
            p_query_embedding: toVector(vetor),
            p_match_count: 5,
            p_agente_id: agenteId ?? undefined,
          });
          if (error) throw error;
          return (data ?? []).map((m) => m.content).filter((t) => t.trim() !== "");
        },
        ocupados: (dia) => ocupadosDoDia(leitura, p.clientId, dia),
        modelo: runAgent,
        agora: () => Date.now(),
        colher: (c) => (colhido = c),
        contextoMemoria: ctxMemoria,
        embedTexto,
        buscaAntiga: { antesDe: ctxMemoria?.janela_inicio_id ?? null, numeroDeAvisos: p.avisos },
      });
      const r = await processTurn({
        clientId: p.clientId,
        phone: p.phone,
        message: p.mensagem,
        apiKey: chave,
        retomada: p.retomada ? { instruction: p.retomada } : null,
        nucleo: {
          modeloTimeoutMs: MODELO_TIMEOUT_MS,
          buscaTimeoutMs: BUSCA_TIMEOUT_MS,
          prepararTexto: paraOModelo,
          modelo: modeloDoNucleo,
          lerConhecimento: (pergunta, agenteId) => lerConhecimento(rpcDaLeitura, embutirAPergunta, { clientId: p.clientId, agenteId, pergunta }),
          ...(ctxMemoria
            ? {
                janelaDoHistorico: ctxMemoria.resumo
                  ? { aposMensagemId: ctxMemoria.resumo.ate_mensagem_id, limite: 60 }
                  : { aposMensagemId: null, limite: 24 },
              }
            : {}),
          ...(gravador ? { svc: gravador.svc, semAvisos: true } : { respostasNaHora: () => d.respostasNaHora(p) }),
        },
      });
      const dg = r.diagnostics;
      const silencio = r.output.messages.length
        ? null
        : dg.notPublished
          ? "agente não publicado"
          : dg.subscriptionBlocked
            ? "assinatura"
            : dg.contaDesativada
              ? "conta desativada"
              : dg.numeroDeAvisos
                ? "número de avisos"
                : dg.limiteIa
                  ? "limite de IA do mês"
                  : dg.tetoDeRespostas !== undefined
                    ? "teto de respostas por hora"
                    : dg.pediuSair
                      ? "a pessoa pediu SAIR"
                      : dg.respostaAutomatica || dg.robo === "silencio" || dg.fraseFixaEmCampanha
                      ? "resposta automática do outro lado"
                      : "a IA não respondeu";
      return {
        mensagens: r.output.messages,
        action: r.output.action,
        resumo: r.output.summary,
        preferenciaHorario: r.output.preferencia_horario,
        midia: r.midia ?? null,
        motivoDoSilencio: silencio,
        recusadaPelaChecagem: dg.guardrail.blocked,
        agenteId: dg.agente?.id ?? null,
        modelo: r.uso?.model ?? null,
        tokens: {
          entrada: r.uso?.usage?.inputTokens ?? null,
          saida: r.uso?.usage?.outputTokens ?? null,
          cache: r.uso?.usage?.cachedInputTokens ?? null,
        },
        faria: gravador?.escritas ?? [],
        ferramentas: colhido,
        memoriaLida: colhido?.memoriaLida,
        parouDePuxar: r.output.parou_de_puxar === true,
      };
    },

    async lerMidia({ instancia, evento }) {
      let arquivo: { bytes: Buffer; mime: string } | null = null;
      if (evento.media_path) {
        const { data } = await svc.storage.from("whatsapp-media").download(evento.media_path);
        if (data) {
          arquivo = { bytes: Buffer.from(await data.arrayBuffer()), mime: data.type || String(evento.dados.mime ?? "") };
        }
      }
      if (!arquivo && instancia && evento.whatsapp_id) {
        const m = await baixarMidiaDaMensagem(instancia, evento.whatsapp_id);
        if (m) arquivo = { bytes: Buffer.from(m.base64, "base64"), mime: m.mime };
      }
      if (!arquivo) return { estado: "nao_obtida" };
      const mime = arquivo.mime.split(";")[0].trim();
      const sinal = AbortSignal.timeout(MIDIA_TIMEOUT_MS);
      if (evento.tipo_da_mensagem === "image") {
        return lido(await descreverImagem(arquivo.bytes.toString("base64"), mime || "image/jpeg", chaveDaOpenAI(), sinal));
      }
      const audio = new Blob([new Uint8Array(arquivo.bytes)], { type: mime || "audio/ogg" });
      return lido(await transcreverAudio(audio, `audio.${EXTENSAO[mime] ?? "ogg"}`, chaveDaOpenAI(), sinal));
    },

    async avisar(e, texto) {
      const empresa = await d.empresa({ clientId: e.clientId });
      if (!empresa?.instancia || !empresa.avisos) return false;
      const enviado = await enviarAvisoAoTime(empresa.instancia, empresa.avisos, texto);
      // R1 (O6): the notice gave up after its three tries. The next accepted notice
      // clears the mark inside `nucleo_pedido_avisado`; the mark is what the owner's
      // central alerts on and what the company's banner shows.
      if (!enviado.ok) await d.avisosFalhando(e);
      return enviado.ok;
    },

    async avisarDono(texto) {
      const envios = await Promise.allSettled((await destinosDoDono(svc)).map((x) => sendText(x.instancia, x.destino, texto)));
      return envios.some((r) => r.status === "fulfilled" && r.value);
    },

    async fecharPedido(e, handoffId, instrucao, userId) {
      await fecharPedido(svc, {
        clientId: e.clientId,
        phone: e.phone,
        id: handoffId,
        solucao: SOLUCAO_DA_PORTA.orientar,
        por: userId,
        instrucao,
      });
    },

    enviar: enviarParte,
    buscar: buscarMensagens,
    async consolidar(e) {
      const chave = chaveDaOpenAI();
      const esquema: Record<string, unknown> = { ...z.toJSONSchema(saidaDaConsolidacaoSchema) };
      delete esquema.$schema;
      return executarConsolidacao(
        {
          ler: (s) => d.consolidarLer(s),
          gravar: (a) => d.consolidarGravar(a),
          falhou: (a) => d.consolidarFalhou(a),
          pulou: (s, modo, de, ate) => d.consolidarPulou(s, modo, de, ate),
          async modelo({ instrucao, entrada }) {
            const res = await fetch("https://api.openai.com/v1/chat/completions", {
              method: "POST",
              signal: AbortSignal.timeout(25_000),
              headers: { "Content-Type": "application/json", Authorization: `Bearer ${chave}` },
              body: JSON.stringify({
                model: AGENT_MODEL,
                messages: [
                  { role: "system", content: instrucao },
                  { role: "user", content: entrada },
                ],
                response_format: {
                  type: "json_schema",
                  json_schema: { name: "consolidacao", strict: true, schema: esquema },
                },
                max_completion_tokens: 800,
              }),
            });
            if (!res.ok) throw new Error(`modelo de memória respondeu com erro (${res.status})`);
            const data = (await res.json()) as {
              choices?: { message?: { content?: string } }[];
              usage?: {
                prompt_tokens?: number;
                completion_tokens?: number;
                prompt_tokens_details?: { cached_tokens?: number };
              };
            };
            const conteudo = data.choices?.[0]?.message?.content;
            if (!conteudo) throw new Error("modelo de memória sem resposta");
            return {
              cru: JSON.parse(conteudo) as unknown,
              modelo: AGENT_MODEL,
              tokens: {
                entrada: data.usage?.prompt_tokens ?? null,
                cache: data.usage?.prompt_tokens_details?.cached_tokens ?? null,
                saida: data.usage?.completion_tokens ?? null,
              },
            };
          },
          async embeder(textos) {
            try {
              const vetores = await embedTexts(chave, textos, undefined, 10_000);
              return vetores.map((v) => toVector(v));
            } catch {
              return textos.map(() => null);
            }
          },
          custoUsd: (modelo, tokens) =>
            custoEstimadoUsd({ entrada: tokens.entrada ?? 0, cache: tokens.cache ?? 0, saida: tokens.saida ?? 0 }, modelo),
          agora: () => Date.now(),
        },
        { clientId: e.clientId, phone: e.phone },
        e.modo,
      );
    },
    agora: () => Date.now(),
    dormir: (ms) => new Promise((ok) => setTimeout(ok, ms)),
    motor: `nucleo-1-${(envDoServidor("VERCEL_GIT_COMMIT_SHA") ?? "local").slice(0, 7)}`,
    dominio,
  };
}
