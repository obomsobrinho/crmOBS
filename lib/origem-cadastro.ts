// A ORIGEM DO CADASTRO (spec de medição do funil, 07/12/2026): de onde veio a empresa que se
// cadastrou. Primeiro toque: gravada UMA vez na empresa, no servidor, e nunca sobrescrita.
// Não depende do aceite de cookies (é dado sobre o próprio cadastro, usado só para saber o
// canal; a política de privacidade diz isso).
//
// Sem I/O próprio (só o import de TIPO do cliente do banco, apagado na compilação): a tela de
// /cadastro lê a URL por ele, a rota valida o corpo por ele e o teste cobre os dois lados. A
// gravação recebe o cliente do banco como argumento (`gravarOrigemDoCadastro`), e quem chama
// decide o que fazer com a falha.
import type { Supa } from "@/lib/supabase/tipos";

/** Os parâmetros que o site repassa no link para /cadastro (contrato site e app). */
export const PARAMETROS_DE_ORIGEM = [
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_content",
  "utm_term",
  "gclid",
  "fbclid",
] as const;

export type ParametroDeOrigem = (typeof PARAMETROS_DE_ORIGEM)[number];

/** Tetos de tamanho. Valor maior que o teto é DESCARTADO (lixo), nunca cortado ao meio. */
export const TETO_DO_PARAMETRO = 200;
export const TETO_DO_CLICK_ID = 300;
export const TETO_DO_REFERRER = 500;

const TETO_POR_PARAMETRO: Record<ParametroDeOrigem, number> = {
  utm_source: TETO_DO_PARAMETRO,
  utm_medium: TETO_DO_PARAMETRO,
  utm_campaign: TETO_DO_PARAMETRO,
  utm_content: TETO_DO_PARAMETRO,
  utm_term: TETO_DO_PARAMETRO,
  gclid: TETO_DO_CLICK_ID,
  fbclid: TETO_DO_CLICK_ID,
};

/** O que a tela manda e a rota recebe: só strings; `referrer` é a página de onde a pessoa veio. */
export type OrigemDoCadastro = Partial<Record<ParametroDeOrigem, string>> & { referrer?: string };

/** O que vai para as colunas de `clients` (nulo = a pessoa não trouxe aquele dado). */
export interface LinhaDeOrigem {
  utm_source: string | null;
  utm_medium: string | null;
  utm_campaign: string | null;
  utm_content: string | null;
  utm_term: string | null;
  gclid: string | null;
  fbclid: string | null;
  origem_referrer: string | null;
  origem_em: string;
}

// Caractere de controle em valor vindo da URL é lixo ou ataque; o valor inteiro cai.
const CONTROLE = /[\u0000-\u001f\u007f]/;

function textoLimpo(valor: unknown, teto: number): string | null {
  if (typeof valor !== "string") return null;
  const v = valor.trim();
  if (!v || v.length > teto || CONTROLE.test(v)) return null;
  return v;
}

/** A página de origem sem consulta nem fragmento (podem carregar dado de outro site). Inválida = nula. */
export function referrerLimpo(valor: unknown): string | null {
  const bruto = textoLimpo(valor, TETO_DO_REFERRER * 2);
  if (!bruto) return null;
  try {
    const u = new URL(bruto);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    return textoLimpo(`${u.origin}${u.pathname}`, TETO_DO_REFERRER);
  } catch {
    return null;
  }
}

/** Lê a origem da URL de /cadastro (`location.search`). Só os parâmetros do contrato. */
export function origemDaUrl(busca: string, referrer?: string | null): OrigemDoCadastro {
  const params = new URLSearchParams(busca);
  const origem: OrigemDoCadastro = {};
  for (const nome of PARAMETROS_DE_ORIGEM) {
    const v = textoLimpo(params.get(nome), TETO_POR_PARAMETRO[nome]);
    if (v) origem[nome] = v;
  }
  const ref = referrerLimpo(referrer);
  if (ref) origem.referrer = ref;
  return origem;
}

/** O corpo do cadastro até as colunas: valida cada campo, descarta o que não presta, nunca lança. */
export function limparOrigem(bruto: unknown, agoraMs: number): LinhaDeOrigem {
  const o = bruto && typeof bruto === "object" && !Array.isArray(bruto) ? (bruto as Record<string, unknown>) : {};
  const pega = (nome: ParametroDeOrigem) => textoLimpo(o[nome], TETO_POR_PARAMETRO[nome]);
  return {
    utm_source: pega("utm_source"),
    utm_medium: pega("utm_medium"),
    utm_campaign: pega("utm_campaign"),
    utm_content: pega("utm_content"),
    utm_term: pega("utm_term"),
    gclid: pega("gclid"),
    fbclid: pega("fbclid"),
    origem_referrer: referrerLimpo(o.referrer),
    origem_em: new Date(agoraMs).toISOString(),
  };
}


/**
 * Grava a origem na empresa recém-criada, UMA vez: `origem_em is null` no filtro faz uma segunda
 * chamada não mudar nada (primeiro toque, nunca sobrescreve). A falha NUNCA derruba o cadastro: a
 * origem é medição, a conta é o produto. Devolve `false` (e o motivo no log) quando não gravou.
 */
export async function gravarOrigemDoCadastro(
  svc: Supa,
  clientId: string,
  bruto: unknown,
  agoraMs: number
): Promise<boolean> {
  try {
    const { error } = await svc.from("clients").update(limparOrigem(bruto, agoraMs)).eq("id", clientId).is("origem_em", null);
    if (error) {
      console.error("cadastro: a origem não foi gravada:", error.message);
      return false;
    }
    return true;
  } catch (e) {
    console.error("cadastro: a origem não foi gravada:", e instanceof Error ? e.message : e);
    return false;
  }
}

/** A chave do navegador onde a origem do primeiro toque espera o envio do formulário. */
export const CHAVE_DA_ORIGEM = "atenda-origem";

/**
 * Primeiro toque no navegador: a URL de agora, se trouxe algum parâmetro; senão o que ficou
 * guardado na sessão (quem foi de /cadastro a /login e voltou não perde a campanha). `guardado`
 * é o texto da sessão, `null` se não há.
 */
export function origemDoPrimeiroToque(
  busca: string,
  referrer: string | null | undefined,
  guardado: string | null
): OrigemDoCadastro {
  const agora = origemDaUrl(busca, referrer);
  const temCampanha = PARAMETROS_DE_ORIGEM.some((p) => agora[p]);
  if (temCampanha) return agora;
  if (guardado) {
    try {
      const antes = JSON.parse(guardado) as unknown;
      const limpa = limparOrigem(antes, 0);
      const origem: OrigemDoCadastro = {};
      for (const p of PARAMETROS_DE_ORIGEM) if (limpa[p]) origem[p] = limpa[p]!;
      if (limpa.origem_referrer) origem.referrer = limpa.origem_referrer;
      if (Object.keys(origem).length > 0) return origem;
    } catch {
      /* texto estragado: vale a URL de agora */
    }
  }
  return agora;
}
