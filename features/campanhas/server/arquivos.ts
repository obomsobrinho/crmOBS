import "server-only";
import { MAXIMO_DO_ARQUIVO, mimeConfere, type ParteDoLead, type TipoDeParte } from "../sequencia";
import type { ArquivoParaEnviar } from "@/lib/evolution";
import type { Supa } from "@/lib/supabase/tipos";

// OS ARQUIVOS DA SEQUÊNCIA (27/11/2026, D1b de docs/plano-agentes-por-campanha.md). Nada que
// vem de link é guardado: o cron baixa em memória, confere tipo e tamanho e entrega o
// conteúdo à Evolution em base64; o lead recebe o ARQUIVO, nunca o link. O arquivo enviado
// pelo dono (um para todos) mora no bucket privado `prospeccao-arquivos`.

export const BUCKET_DA_CAMPANHA = "prospeccao-arquivos";
const TEMPO_DO_DOWNLOAD_MS = 20_000;

/** O nome do arquivo quando a parte não deu um (o fim do link ou o tipo). */
function nomePadrao(tipo: Exclude<TipoDeParte, "texto">, link: string | null, mime: string): string {
  const doLink = link ? decodeURIComponent(new URL(link).pathname.split("/").pop() ?? "") : "";
  if (doLink && doLink.includes(".")) return doLink.slice(0, 120);
  const ext = mime.split("/")[1]?.split(";")[0] ?? "bin";
  return `${tipo}.${ext}`;
}

/**
 * Baixa o arquivo de uma parte e devolve o que a Evolution recebe, ou a frase do erro.
 * Um link do Google Drive privado devolve uma página (text/html): o tipo não confere e o
 * erro diz isso, em vez de mandar uma página como PDF.
 */
export async function baixarArquivo(svc: Supa, p: Extract<ParteDoLead, { link: string | null }>): Promise<ArquivoParaEnviar | string> {
  let bytes: ArrayBuffer;
  let mime = p.mime ?? "";
  try {
    if (p.arquivoPath) {
      const { data, error } = await svc.storage.from(BUCKET_DA_CAMPANHA).download(p.arquivoPath);
      if (error || !data) return "O arquivo enviado não foi encontrado";
      if (data.size > MAXIMO_DO_ARQUIVO) return "O arquivo passa de 16 MB";
      bytes = await data.arrayBuffer();
      mime = mime || data.type;
    } else if (p.link) {
      const res = await fetch(p.link, { redirect: "follow", signal: AbortSignal.timeout(TEMPO_DO_DOWNLOAD_MS) });
      if (!res.ok) return `O link do arquivo respondeu ${res.status}`;
      const tamanho = Number(res.headers.get("content-length") ?? "0");
      if (tamanho > MAXIMO_DO_ARQUIVO) return "O arquivo do link passa de 16 MB";
      mime = res.headers.get("content-type") ?? mime;
      bytes = await res.arrayBuffer();
      if (bytes.byteLength > MAXIMO_DO_ARQUIVO) return "O arquivo do link passa de 16 MB";
    } else {
      return "A parte não tem arquivo";
    }
  } catch {
    return "O arquivo não baixou (link fora do ar ou lento)";
  }
  if (!mimeConfere(p.tipo, mime)) {
    return mime.startsWith("text/html")
      ? "O link abre uma página, não o arquivo (no Drive, compartilhe como público)"
      : `O arquivo não é do tipo da parte (${mime || "tipo desconhecido"})`;
  }
  const limpo = mime.split(";")[0].trim();
  return {
    tipo: p.tipo,
    base64: Buffer.from(bytes).toString("base64"),
    mime: limpo,
    nome: p.nome ?? nomePadrao(p.tipo, p.link, limpo),
  };
}
