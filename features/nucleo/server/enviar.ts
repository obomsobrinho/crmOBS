// The sender (spec 10.3): one part at a time per conversation, the check before each one, three outcomes.
import { telefoneImpossivel } from "@/lib/avisos";
import type { ConteudoDaParte } from "@/lib/evolution";
import { atrasoDaParte } from "../regras/envio";
import { ORCAMENTO_DA_CHAMADA_MS, TETO_DA_ETAPA_MS } from "../regras/falhas";
import { criarDados, type Midia, type ParteDaSaida } from "./dados";
import type { Portas } from "./portas";
import { chamarPorFalha } from "./worker";

const VIAS = 10;
const NAO_SAIU = "Não foi possível enviar a resposta pelo WhatsApp.";

function arquivoDa(m: Midia): ConteudoDaParte {
  const tipo = m.tipo === "video" ? "video" : m.tipo === "documento" ? "documento" : "imagem";
  return { arquivo: { tipo, url: m.url, mime: m.mime, nome: m.nomeArquivo, legenda: m.legenda } };
}

export async function enviarUma(p: Portas, parte: ParteDaSaida): Promise<void> {
  const d = criarDados(p.rpc);
  const e = { clientId: parte.client_id, phone: parte.phone };
  const empresa = await d.empresa({ clientId: parte.client_id });
  const destino = parte.destino === "aviso" ? empresa?.avisos : parte.phone;
  const atraso = atrasoDaParte({ indice: parte.parte, tipo: parte.tipo, deOrientacao: parte.sem_digitar });
  if (parte.destino === "cliente") {
    if (atraso.antesMs) await p.dormir(atraso.antesMs);
    if ((await d.conferirParte(parte.id)) !== "enviar") return;
  }
  // Test conversations (DDD 00) never reach WhatsApp, like n8n's "Telefone real?".
  if (telefoneImpossivel(parte.phone)) return void (await d.marcarParte(parte.id, "aceita"));
  const conteudo: ConteudoDaParte | null =
    parte.tipo === "texto" ? { texto: parte.conteudo } : parte.midia ? arquivoDa(parte.midia) : null;
  if (!empresa?.instancia || !destino || !conteudo) {
    return void (await d.marcarParte(parte.id, "recusada", null, "sem instância, destino ou conteúdo"));
  }
  const r = await p.enviar(empresa.instancia, destino, conteudo, parte.destino === "aviso" ? 0 : atraso.digitandoMs);
  const m = await d.marcarParte(parte.id, r.resultado, r.whatsappId, r.erro);
  if (m.desistiu && parte.destino === "cliente") await chamarPorFalha(p, d, e, NAO_SAIU, null, "");
}

/** Sends what is pending; `maisPorVir` keeps it alive while workers may still add parts. */
export async function enviarPendentes(
  p: Portas,
  o: { orcamentoMs?: number; maisPorVir?: () => boolean } = {},
): Promise<number> {
  const d = criarDados(p.rpc);
  const orcamento = o.orcamentoMs ?? ORCAMENTO_DA_CHAMADA_MS;
  const inicio = p.agora();
  const vivas = new Set<Promise<void>>();
  let enviadas = 0;
  for (;;) {
    const cabe = orcamento - (p.agora() - inicio) >= TETO_DA_ETAPA_MS.envio;
    // Read BEFORE the claim: parts written by a worker that just ended are still found.
    const podeChegar = o.maisPorVir?.() ?? false;
    const parte = cabe && vivas.size < VIAS ? await d.pegarParte() : null;
    if (parte) {
      enviadas++;
      const uma: Promise<void> = enviarUma(p, parte)
        // The part stays `enviando` and becomes `desconhecida` after 60 s (never resent).
        .catch((erro) => console.error("nucleo: envio sem resultado:", erro instanceof Error ? erro.message : erro))
        .finally(() => void vivas.delete(uma));
      vivas.add(uma);
      continue;
    }
    if (vivas.size > 0) await Promise.race(vivas);
    else if (cabe && podeChegar) await p.dormir(200);
    else return enviadas;
  }
}

/** Unknown sends are looked for in WhatsApp; not found = never repeated (D24). */
export async function resolverDesconhecidas(p: Portas, maximo = 20): Promise<void> {
  const d = criarDados(p.rpc);
  for (let i = 0; i < maximo; i++) {
    const parte = await d.pegarDesconhecida();
    if (!parte) return;
    const empresa = await d.empresa({ clientId: parte.client_id });
    const destino = parte.destino === "aviso" ? empresa?.avisos : parte.phone;
    if (!empresa?.instancia || !destino) {
      await d.marcarParte(parte.id, "nao_achada");
      continue;
    }
    const desde = parte.enviando_em ? new Date(parte.enviando_em).getTime() - 5_000 : p.agora() - 5 * 60_000;
    let achada;
    try {
      const r = await p.buscar(
        empresa.instancia,
        parte.whatsapp_id ? { id: parte.whatsapp_id } : { remoteJid: destino, fromMe: true, desdeMs: desde, ateMs: desde + 3 * 60_000 },
      );
      achada = r.mensagens.find((m) => (parte.whatsapp_id ? m.id === parte.whatsapp_id : m.fromMe && m.texto === parte.conteudo));
    } catch {
      return; // The instance did not answer: it stays unknown and is looked for again on the next call.
    }
    await d.marcarParte(parte.id, achada ? "aceita" : "nao_achada", achada?.id ?? null);
  }
}
