// ⚠️ TODA data na tela sai em America/Sao_Paulo, nunca no fuso da máquina.
// O componente é renderizado primeiro no servidor (Vercel, em UTC), e o
// `suppressHydrationWarning` MANTÉM o texto do servidor: sem o fuso fixo, a
// mensagem das 17:47 aparecia como 20:47 no celular (achado do dono, 27/09/2026).
import { FUSO } from "./fuso";

// Reexporta: o fuso mora em lib/fuso.ts, quem já importava daqui continua igual.
export { FUSO };

const NUMERO_BR = new Intl.NumberFormat("pt-BR");

/** Número na tela no formato brasileiro (1.234 e 2,5). Um formatador só, reaproveitado. */
export function numeroBR(n: number): string {
  return NUMERO_BR.format(n);
}

const REAIS_BR = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

/** Valor em reais com centavos (`R$ 347,00`), com espaço comum depois do símbolo. */
export function reais(v: number): string {
  return REAIS_BR.format(v).replace(/ /g, " ");
}

/** Porcentagem inteira de `parte` em `todo` (0 quando não há todo). Uma conta só para o painel e a central. */
export function pct(parte: number, todo: number): number {
  return todo > 0 ? Math.round((parte / todo) * 100) : 0;
}

/** `1 dia`, `2 dias`: o singular só para exatamente 1. Uma função só para toda a casa. */
export function plural(n: number, um: string, muitos: string): string {
  return n === 1 ? um : muitos;
}

/**
 * Frase que vem de uma rota da casa, para a tela: as mensagens de erro das rotas
 * começam em minúscula (convenção), e na tela a frase começa em maiúscula.
 */
export function primeiraMaiuscula(t: string): string {
  return t.charAt(0).toUpperCase() + t.slice(1);
}

export function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: FUSO,
  });
}

// Quanto tempo a conversa está esperando por um humano, em texto curto: "agora",
// "12 min", "6h", "2 d". Grosso de propósito (não existe "6h 36min"): quem olha
// a lista decide por ordem de grandeza, e o minuto exato só ocuparia a linha.
// `agora` é parâmetro para o teste ser determinístico.
export function formatEspera(iso: string, agora: number = Date.now()): string {
  const min = Math.floor((agora - new Date(iso).getTime()) / 60000);
  if (!Number.isFinite(min) || min < 1) return "agora";
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h}h`;
  return `${Math.floor(h / 24)} d`;
}

/** A mesma espera por extenso, para uma frase: "há 12 min", "há 6 h", "há 1 dia". */
export function haQuantoTempo(iso: string, agora: number = Date.now()): string {
  const min = Math.floor((agora - new Date(iso).getTime()) / 60000);
  if (!Number.isFinite(min) || min < 1) return "agora há pouco";
  if (min < 60) return `há ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `há ${h} h`;
  const d = Math.floor(h / 24);
  return `há ${d} ${plural(d, "dia", "dias")}`;
}

// Só os dígitos do JID (para links wa.me e afins). Ex.: "553584774753".
export function phoneDigits(jid: string): string {
  return jid.split("@")[0].replace(/\D/g, "");
}

// Telefone formatado para exibição. BR: +55 (35) 98477-4753.
// Fallback (outros países / formato inesperado): "+<dígitos>".
export function prettyPhone(jid: string): string {
  const d = phoneDigits(jid);
  if (d.startsWith("55") && (d.length === 12 || d.length === 13)) {
    const ddd = d.slice(2, 4);
    const rest = d.slice(4);
    const mid = rest.length === 9 ? rest.slice(0, 5) : rest.slice(0, 4);
    const end = rest.length === 9 ? rest.slice(5) : rest.slice(4);
    return `+55 (${ddd}) ${mid}-${end}`;
  }
  return d ? `+${d}` : jid;
}

/**
 * Máscara de telefone do Brasil enquanto a pessoa digita: `(11) 91234-5678`
 * ou `(11) 1234-5678`. O 55 é automático no produto, então quem cola
 * `+55 11 ...` tem o 55 tirado aqui (achado do dono, 30/09/2026: "colocar um
 * número precisa de máscara").
 */
export function mascaraTelefoneBR(v: string): string {
  let d = v.replace(/\D/g, "");
  if (d.length > 11 && d.startsWith("55")) d = d.slice(2);
  d = d.slice(0, 11);
  if (!d) return "";
  if (d.length <= 2) return `(${d}`;
  const ddd = d.slice(0, 2);
  const resto = d.slice(2);
  if (resto.length <= 4) return `(${ddd}) ${resto}`;
  const corte = resto.length === 9 ? 5 : 4;
  return `(${ddd}) ${resto.slice(0, corte)}-${resto.slice(corte)}`;
}

/**
 * Máscara de CPF ou CNPJ enquanto a pessoa digita (Plano e pagamento do Perfil, pedido do dono em
 * 02/12/2026): até 11 dígitos é CPF (`000.000.000-00`), de 12 a 14 vira CNPJ
 * (`00.000.000/0000-00`). Só formata: quem envia manda os dígitos, como antes.
 */
export function mascaraCpfCnpj(v: string): string {
  const d = v.replace(/\D/g, "").slice(0, 14);
  const partes = (cortes: number[], seps: string[]) => {
    let out = "";
    let i = 0;
    cortes.forEach((fim, k) => {
      const pedaco = d.slice(i, fim);
      if (!pedaco) return;
      out += (k > 0 ? seps[k - 1] : "") + pedaco;
      i = fim;
    });
    return out;
  };
  return d.length <= 11
    ? partes([3, 6, 9, 11], [".", ".", "-"])
    : partes([2, 5, 8, 12, 14], [".", ".", "/", "-"]);
}
