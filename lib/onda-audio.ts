// A onda e a duração de um áudio, lidas do PRÓPRIO arquivo (nunca desenhadas de enfeite).
// Só no navegador. Guardado por chave: reabrir a conversa não baixa nem decodifica de novo.

export type Onda = { picos: number[]; segundos: number };

/** Quantas barras a onda tem. */
export const BARRAS = 36;
/** Acima disto (uns 10 minutos de voz) não vale decodificar: o player usa a barra lisa. */
const TETO_BYTES = 1_500_000;
/** Taxa baixa de propósito: para desenhar 36 barras basta, e a memória cai seis vezes. */
const TAXA = 8000;

const guardadas = new Map<string, Promise<Onda | null>>();

/** O pico de cada faixa, de 0 a 1, em relação ao mais alto do áudio. Pura. */
export function picosDe(amostras: Float32Array, barras = BARRAS): number[] {
  const faixa = amostras.length / barras;
  const picos = Array.from({ length: barras }, (_, i) => {
    let maior = 0;
    for (let j = Math.floor(i * faixa); j < Math.floor((i + 1) * faixa); j++) maior = Math.max(maior, Math.abs(amostras[j]));
    return maior;
  });
  const topo = Math.max(...picos);
  return topo > 0 ? picos.map((p) => p / topo) : picos;
}

async function ler(url: string): Promise<Onda | null> {
  const r = await fetch(url);
  if (!r.ok || Number(r.headers.get("content-length") ?? 0) > TETO_BYTES) {
    void r.body?.cancel();
    return null;
  }
  const bytes = await r.arrayBuffer();
  if (bytes.byteLength > TETO_BYTES) return null;
  const audio = await new OfflineAudioContext(1, 1, TAXA).decodeAudioData(bytes);
  return { picos: picosDe(audio.getChannelData(0)), segundos: audio.duration };
}

/** `null` quando o arquivo é grande demais ou o navegador não decodifica o formato. */
export function ondaDoAudio(chave: string, url: string): Promise<Onda | null> {
  const pronta = guardadas.get(chave);
  if (pronta) return pronta;
  const lendo = ler(url).catch(() => null);
  guardadas.set(chave, lendo);
  // Falha não fica guardada: a próxima abertura tenta de novo.
  void lendo.then((o) => o === null && guardadas.delete(chave));
  return lendo;
}
