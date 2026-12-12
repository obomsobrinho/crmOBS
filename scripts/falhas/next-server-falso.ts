// `after` da conferência das falhas: guarda o trabalho e o script roda depois da
// resposta, como a Vercel faz (os avisos e as falhas tardias passam por aqui).
const fila: (() => unknown)[] = [];
export function after(fn: () => unknown): void {
  fila.push(fn);
}
/** `aoTerminar` runs after each callback: the golden trace records what each one did. */
export async function rodarDepois(aoTerminar?: () => void): Promise<void> {
  while (fila.length) {
    await fila.shift()!();
    aoTerminar?.();
  }
}
