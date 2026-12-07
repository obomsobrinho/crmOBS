// TENTATIVAS DO AVISO AO TIME (06/12/2026, dono): a Evolution recusou o aviso de pedido de
// ajuda da Giovanna Karolynna (05/12/2026, pedido 917) e o time nunca soube. O aviso passa a
// tentar de novo, com espera curta, dentro do mesmo `after`, e a falha guarda o PORQUE (status
// HTTP e a mensagem da Evolution, ou o tempo esgotado). Puro: sem I/O; quem manda é o chamador.
// (why: docs/adr/2026-12-06-help-request-notice-retry-pending-and-update.md)

/** O resultado de UM envio de texto: `erro` só quando não saiu, já sem dado do contato. */
export interface ResultadoDoEnvio {
  ok: boolean;
  erro?: string;
}

/** Quantas vezes o aviso tenta no total: a primeira e mais duas (dono, 06/12/2026). */
export const ESPERA_ENTRE_TENTATIVAS_MS: readonly number[] = [3_000, 6_000];

/** O texto que sobra de um corpo de erro da Evolution (a mensagem, nunca o corpo inteiro). */
const TAMANHO_DA_MENSAGEM_DA_EVOLUTION = 200;

function textoDe(v: unknown): string | null {
  if (typeof v === "string") return v.trim() || null;
  if (Array.isArray(v)) {
    const partes = v.map(textoDe).filter((p): p is string => p !== null);
    return partes.length > 0 ? partes.join("; ") : null;
  }
  if (typeof v === "object" && v !== null) {
    // `response.message` da Evolution v2 às vezes é um objeto (`{ exists: false, jid: ... }`).
    try {
      return JSON.stringify(v);
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * Por que a Evolution recusou: `HTTP 400: Bad Request; Error: ...`. Lê o corpo como a v2 o
 * devolve (`{ error, response: { message } }` ou `{ message }`); corpo que não é JSON entra cortado.
 * Telefones e JIDs saem depois, em `falhaDoTurno` (`semDadosDoContato`).
 */
export function descricaoDaRecusa(status: number, corpo: string): string {
  let detalhe: string | null = null;
  try {
    const j: unknown = JSON.parse(corpo);
    if (typeof j === "object" && j !== null) {
      const o = j as { error?: unknown; message?: unknown; response?: { message?: unknown } };
      detalhe = [textoDe(o.error), textoDe(o.response?.message) ?? textoDe(o.message)]
        .filter((p): p is string => p !== null)
        .join("; ");
    } else {
      detalhe = textoDe(j);
    }
  } catch {
    detalhe = corpo.trim() || null;
  }
  const cortado = detalhe ? detalhe.slice(0, TAMANHO_DA_MENSAGEM_DA_EVOLUTION) : "";
  return cortado ? `HTTP ${status}: ${cortado}` : `HTTP ${status}`;
}

/** O erro lançado pelo envio (rede caiu, tempo esgotado) em uma frase. */
export function descricaoDoErroDeRede(e: unknown): string {
  if (e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError")) return "tempo esgotado (timeout)";
  if (e instanceof Error) return e.message || "falha de rede";
  return typeof e === "string" && e ? e : "falha de rede";
}

/**
 * Tenta `enviar` até `esperaMs.length + 1` vezes, esperando `esperaMs[i]` antes da tentativa
 * seguinte, e para na primeira que sai. O erro devolvido é o da ÚLTIMA tentativa, dizendo
 * quantas foram. `enviar` não deve lançar (um lançamento conta como falha daquela tentativa).
 */
export async function enviarComTentativas(
  enviar: () => Promise<ResultadoDoEnvio>,
  opcoes: {
    esperaMs?: readonly number[];
    dormir?: (ms: number) => Promise<void>;
  } = {}
): Promise<ResultadoDoEnvio & { tentativas: number }> {
  const esperas = opcoes.esperaMs ?? ESPERA_ENTRE_TENTATIVAS_MS;
  const dormir = opcoes.dormir ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const total = esperas.length + 1;
  let ultimo = "recusado pela Evolution";
  for (let i = 0; i < total; i++) {
    if (i > 0) await dormir(esperas[i - 1]);
    let r: ResultadoDoEnvio;
    try {
      r = await enviar();
    } catch (e) {
      r = { ok: false, erro: descricaoDoErroDeRede(e) };
    }
    if (r.ok) return { ok: true, tentativas: i + 1 };
    ultimo = r.erro ?? ultimo;
  }
  return { ok: false, erro: total > 1 ? `${ultimo} (${total} tentativas)` : ultimo, tentativas: total };
}
