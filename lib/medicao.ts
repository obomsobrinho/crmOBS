// MEDIÇÃO DO FUNIL no app (spec de 07/12/2026, contrato com o site): GA4 e Meta Pixel só depois
// do aceite, só nas telas públicas e na montagem, nunca onde aparece conversa, contato ou dado
// de cliente. Módulo PURO (sem I/O): as regras (qual tela mede, o cookie do aceite, os scripts
// dos dois) moram aqui para o teste e para o componente `components/Medicao.tsx`.
//
// O aceite é o cookie `obs-consent` (`accepted` | `rejected`), o MESMO do site: aceitar ou
// recusar em um vale para o outro (domínio `.obomsobrinho.com.br` em produção).

export const COOKIE_DO_ACEITE = "obs-consent";
export type EscolhaDeCookies = "accepted" | "rejected";

/** 180 dias, em segundos (contrato com o site). */
export const VALIDADE_DO_ACEITE_S = 180 * 24 * 60 * 60;

const DOMINIO_RAIZ = "obomsobrinho.com.br";

const PADRAO_GA = /^G-[A-Z0-9]{6,}$/;
const PADRAO_PIXEL = /^\d{8,20}$/;

function escolher(valor: string | undefined, padrao: RegExp): string | null {
  const v = valor?.trim();
  return v && padrao.test(v) ? v : null;
}

/** O ID do GA4 ou `null` (vazio ou malformado conta como "não configurado": nada carrega). */
export function idDoGa(valor: string | undefined): string | null {
  return escolher(valor, PADRAO_GA);
}

/** O ID do Pixel ou `null`, pela mesma regra. */
export function idDoPixel(valor: string | undefined): string | null {
  return escolher(valor, PADRAO_PIXEL);
}

/**
 * As telas em que o rastreador pode carregar: as públicas e a montagem (o assistente de
 * configuração, onde o funil continua). LISTA DE PERMITIDAS, de propósito: uma tela nova nasce
 * sem medição, e conversa, contato e painel nunca entram por esquecimento. `/definir-senha` e
 * `/auth/*` ficam de fora (a URL e o fragmento deles podem carregar o token do link).
 */
const TELAS_COM_MEDICAO = ["/login", "/cadastro", "/recuperar-senha", "/termos", "/privacidade", "/montagem", "/connect"];

export function telaComMedicao(caminho: string): boolean {
  return TELAS_COM_MEDICAO.some((t) => caminho === t || caminho.startsWith(`${t}/`));
}

/**
 * CONTAGEM DE VISITAS SEM COOKIE (Vercel Web Analytics, `components/ContagemSemCookie.tsx`): o
 * `beforeSend` do contador. Não depende do aceite (não grava cookie nem identifica ninguém), mas
 * conta SÓ as telas de `telaComMedicao`, e só o caminho: query e hash saem (carregam código de
 * login e token). Fora da lista (conversa, contato, painel, `/definir-senha`, `/auth/*`, e a
 * navegação do app para elas) devolve `null` e nada sai do navegador. O caminho é lido já
 * normalizado pelo `URL` (`/login/../inbox` vira `/inbox` e cai fora); URL ilegível também cai fora.
 */
export function contagemSemCookie<E extends { url: string }>(evento: E): E | null {
  let url: URL;
  try {
    url = new URL(evento.url);
  } catch {
    return null;
  }
  if (!telaComMedicao(url.pathname)) return null;
  return { ...evento, url: `${url.origin}${url.pathname}` };
}

/** Lê o aceite do texto de `document.cookie`. Qualquer outro valor é "sem escolha". */
export function escolhaDoCookie(cookies: string): EscolhaDeCookies | null {
  for (const parte of cookies.split(";")) {
    const i = parte.indexOf("=");
    if (i < 0) continue;
    if (parte.slice(0, i).trim() !== COOKIE_DO_ACEITE) continue;
    const v = parte.slice(i + 1).trim();
    return v === "accepted" || v === "rejected" ? v : null;
  }
  return null;
}

/**
 * O cookie do aceite, como o contrato manda: `path=/`, 180 dias, `SameSite=Lax`, `Secure` em
 * https, e `domain=.obomsobrinho.com.br` só quando o host termina nele (em localhost e nas
 * prévias o cookie fica no próprio host).
 */
export function cookieDoAceite(escolha: EscolhaDeCookies, host: string, https: boolean): string {
  const h = host.toLowerCase();
  const doDominio = h === DOMINIO_RAIZ || h.endsWith(`.${DOMINIO_RAIZ}`);
  return [
    `${COOKIE_DO_ACEITE}=${escolha}`,
    "path=/",
    `max-age=${VALIDADE_DO_ACEITE_S}`,
    "SameSite=Lax",
    ...(doDominio ? [`domain=.${DOMINIO_RAIZ}`] : []),
    ...(https ? ["Secure"] : []),
  ].join("; ");
}

/** GA4 com Consent Mode v2: tudo negado por padrão, só `analytics_storage` liberado, `ad_*` negados. */
export function scriptDoGa(id: string): string {
  return `window.dataLayer=window.dataLayer||[];
function gtag(){dataLayer.push(arguments);}
window.gtag=gtag;
gtag('consent','default',{ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied',analytics_storage:'denied'});
gtag('js',new Date());
gtag('consent','update',{analytics_storage:'granted'});
gtag('config',${JSON.stringify(id)});`;
}

/**
 * O código base do Pixel da Meta, em modo "só manual" (`autoConfig` falso, antes do `init`): o
 * Pixel não manda cliques de botão nem metadados da página por conta própria. Só vai o que o
 * código dispara, sem dado pessoal (contrato). `disablePushState`: o Pixel também não conta sozinho
 * a troca de URL do app (ele contaria a tela de destino, uma conversa por exemplo, antes de o
 * componente desligar a medição); a visita de cada tela medida sai à mão em `components/Medicao.tsx`.
 */
export function scriptDoPixel(id: string): string {
  return `!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');
fbq.disablePushState=true;
fbq('set','autoConfig',false,${JSON.stringify(id)});
fbq('init',${JSON.stringify(id)});
fbq('track','PageView');`;
}

/** Os eventos do funil no app (contrato). Nunca levam dado pessoal: nem nome, e-mail, telefone ou empresa. */
export type EventoDoFunil =
  | { tipo: "cadastro" }
  | { tipo: "passo_da_montagem"; passo: number; nome: string }
  | { tipo: "whatsapp_conectado" };

/** O que cada evento manda ao GA4 e ao Pixel (`null` = aquele lado não recebe). Uma regra só. */
export function chamadasDoEvento(e: EventoDoFunil): {
  ga: { nome: string; parametros: Record<string, string | number> } | null;
  pixel: { modo: "track" | "trackCustom"; nome: string } | null;
} {
  switch (e.tipo) {
    case "cadastro":
      return { ga: { nome: "sign_up", parametros: { method: "email" } }, pixel: { modo: "track", nome: "CompleteRegistration" } };
    case "passo_da_montagem":
      return { ga: { nome: "montagem_passo", parametros: { passo: e.passo, nome: e.nome } }, pixel: null };
    case "whatsapp_conectado":
      return { ga: { nome: "whatsapp_conectado", parametros: {} }, pixel: { modo: "trackCustom", nome: "WhatsAppConectado" } };
  }
}
