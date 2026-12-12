// A Evolution da conferência das falhas: nada sai; o cenário diz se o envio "deu certo".
export const envio = { aceita: true, enviados: 0, chamadas: [] as unknown[][] };
export async function sendText(...args: unknown[]): Promise<boolean> {
  envio.chamadas.push(args);
  envio.enviados++;
  return envio.aceita;
}
/** O mesmo envio, devolvendo o porquê quando recusa (o texto traz um JID de propósito: não pode ir para `falhas`). */
export async function enviarTexto(...args: unknown[]): Promise<{ ok: boolean; erro?: string }> {
  envio.chamadas.push(args);
  envio.enviados++;
  return envio.aceita ? { ok: true } : { ok: false, erro: "HTTP 400: Bad Request; exists: false, jid: 5531999990000@s.whatsapp.net" };
}
