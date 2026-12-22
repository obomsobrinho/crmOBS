// Destino de volta (`next`) dos links de e-mail: só caminho da MESMA origem.
// Módulo puro, usado por `/auth/confirm` (servidor) e `/auth/concluir` (navegador).
//
// `//outro.site` e `/\outro.site` viram outro host no navegador (a barra invertida
// conta como barra), e o parser de URL apaga tab e quebra de linha antes de ler,
// então `/<tab>/outro.site` também vira `//outro.site`. Por isso, além das duas
// recusas explícitas, o caminho é resolvido contra uma origem fixa e só passa se
// continuar nela (auditoria de segurança de 04/12/2026, redirecionamento aberto).
const ORIGEM_DE_TESTE = "https://origem.invalid";

export function caminhoInterno(next: string | null | undefined): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return "/";
  if (/[\u0000-\u001f\u007f\\]/.test(next)) return "/";
  try {
    const url = new URL(next, ORIGEM_DE_TESTE);
    if (url.origin !== ORIGEM_DE_TESTE) return "/";
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return "/";
  }
}
