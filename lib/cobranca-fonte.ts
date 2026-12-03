import type { FormaDePagamento, PlanKey } from "./billing";
import type { LinhaDoHistorico, ResumoDaCobranca } from "./billing-respostas";

// De onde a cobrança do Perfil e o modal de cobrança leem e para onde escrevem, no
// browser. Uma interface só: a real fala com `/api/billing/*`, a das prévias
// (`/design/perfil`, `/design/regularizar`) devolve dados fictícios. Toda falha vira
// `Error` com a frase da rota, que a tela mostra.

export interface ResultadoDaAssinatura {
  invoiceUrl: string | null;
  /** A primeira cobrança vence hoje: a tela leva para pagar. Senão, só confirma. */
  pagarAgora: boolean;
  vencimento: string | null;
}

export interface FonteDaCobranca {
  resumo(): Promise<ResumoDaCobranca>;
  pagamentos(pagina: number): Promise<{ itens: LinhaDoHistorico[]; temMais: boolean }>;
  assinar(c: { plan: PlanKey; forma: FormaDePagamento; cpfCnpj: string; email: string; name: string }): Promise<ResultadoDaAssinatura>;
  trocarPlano(plan: PlanKey): Promise<void>;
  salvarDados(c: { forma?: FormaDePagamento; name?: string; email?: string; cpfCnpj?: string }): Promise<void>;
  cancelar(motivo: string): Promise<void>;
  /** A página do Asaas da fatura em aberto. */
  fatura(): Promise<string>;
}

async function chamar<T>(url: string, init?: { method: string; body?: unknown }): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: init?.method ?? "GET",
      headers: init?.body === undefined ? undefined : { "content-type": "application/json" },
      body: init?.body === undefined ? undefined : JSON.stringify(init.body),
    });
  } catch {
    throw new Error("falha de conexão. Tente de novo.");
  }
  const json = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(json.error ?? "não foi possível continuar.");
  return json;
}

export const fonteDaCobranca: FonteDaCobranca = {
  resumo: () => chamar<ResumoDaCobranca>("/api/billing/conta"),
  pagamentos: (pagina) => chamar(`/api/billing/pagamentos?pagina=${pagina}`),
  async assinar(c) {
    const r = await chamar<Partial<ResultadoDaAssinatura>>("/api/billing/subscribe", { method: "POST", body: c });
    return { invoiceUrl: r.invoiceUrl ?? null, pagarAgora: r.pagarAgora === true, vencimento: r.vencimento ?? null };
  },
  async trocarPlano(plan) {
    await chamar("/api/billing/subscribe", { method: "POST", body: { plan } });
  },
  async salvarDados(c) {
    await chamar("/api/billing/conta", { method: "PUT", body: c });
  },
  async cancelar(motivo) {
    await chamar("/api/billing/subscribe", { method: "DELETE", body: { motivo } });
  },
  async fatura() {
    const r = await chamar<{ invoiceUrl?: string }>("/api/billing/fatura");
    if (!r.invoiceUrl) throw new Error("não encontramos fatura em aberto.");
    return r.invoiceUrl;
  },
};
