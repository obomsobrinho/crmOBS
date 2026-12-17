// B3 of docs/nucleo-plano-fase-3b.md: nothing leaves the machine except the model calls of a paid run.
// promptfoo 0.128.0 still POSTs a "telemetry disabled" event to r.promptfoo.app on every evaluate, even with
// PROMPTFOO_DISABLE_TELEMETRY=1 (telemetry module: `recordTelemetryDisabled` -> `sendEvent` -> R_ENDPOINT,
// checked 2026-12-17), and no variable turns it off. It goes through the global fetch, so this guard answers
// every request to a promptfoo host locally with an empty 204 and lets every other request through.
// Importing this module installs the guard once.

const HOSTS_DO_PROMPTFOO = /(^|\.)promptfoo\.(app|dev)$/i;
const MARCA = Symbol.for("nucleo.bancada.semRedeDoPromptfoo");

function urlDe(entrada: RequestInfo | URL): string {
  if (typeof entrada === "string") return entrada;
  if (entrada instanceof URL) return entrada.href;
  return entrada.url;
}

export function ehHostDoPromptfoo(url: string): boolean {
  try {
    return HOSTS_DO_PROMPTFOO.test(new URL(url).hostname);
  } catch {
    return false;
  }
}

const global = globalThis as typeof globalThis & { [MARCA]?: true };
if (!global[MARCA]) {
  const original = globalThis.fetch;
  globalThis.fetch = (entrada: RequestInfo | URL, init?: RequestInit) =>
    ehHostDoPromptfoo(urlDe(entrada)) ? Promise.resolve(new Response(null, { status: 204 })) : original(entrada, init);
  global[MARCA] = true;
}
