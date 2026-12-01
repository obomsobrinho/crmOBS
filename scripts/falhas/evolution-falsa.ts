// A Evolution da conferência das falhas: nada sai; o cenário diz se o envio "deu certo".
export const envio = { aceita: true, enviados: 0 };
export async function sendText(): Promise<boolean> {
  envio.enviados++;
  return envio.aceita;
}
