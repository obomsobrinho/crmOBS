/**
 * O que dizer quando uma chamada de autenticação falha nas telas de entrada. Puro.
 *
 * Sem internet, o Supabase devolve erro como outro qualquer: a tela dizia "senha inválida"
 * para quem tinha a senha certa, e "e-mail enviado" sem ter pedido nada (23/12/2026).
 */
export const SEM_CONEXAO = "Sem conexão. Confira a internet e tente de novo.";
const MUITAS_TENTATIVAS = "Muitas tentativas. Tente novamente mais tarde.";

export type ErroDeAutenticacao = { name?: string; status?: number; code?: string };

/**
 * A frase do erro, ou `null` quando ele não é de conexão nem de excesso de tentativas.
 *
 * O limite de ENVIO por e-mail (`over_email_send_rate_limit`) fica de fora de propósito: ele só
 * acontece com e-mail cadastrado, e avisar revelaria quem tem conta.
 */
export function fraseDoErroDeEntrada(erro: ErroDeAutenticacao): string | null {
  if (erro.name === "AuthRetryableFetchError") return SEM_CONEXAO;
  if (erro.code === "over_request_rate_limit") return MUITAS_TENTATIVAS;
  return null;
}

// O e-mail digitado no login segue para "Recuperar senha" pela aba, nunca pela URL.
const CHAVE = "entrada-email";

export function guardarEmailDaEntrada(email: string) {
  try {
    sessionStorage.setItem(CHAVE, email.trim());
  } catch {
    // Navegador sem armazenamento: a pessoa digita de novo.
  }
}

/** Lê e apaga: o e-mail serve uma vez. */
export function lerEmailDaEntrada(): string {
  try {
    const email = sessionStorage.getItem(CHAVE) ?? "";
    sessionStorage.removeItem(CHAVE);
    return email;
  } catch {
    return "";
  }
}
