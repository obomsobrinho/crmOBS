// `after` da conferência das falhas: guarda o trabalho e o script roda depois da
// resposta, como a Vercel faz (os avisos e as falhas tardias passam por aqui).
const fila: (() => unknown)[] = [];
export function after(fn: () => unknown): void {
  fila.push(fn);
}
export async function rodarDepois(): Promise<void> {
  while (fila.length) await fila.shift()!();
}
