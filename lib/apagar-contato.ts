// Deleting ONE contact (D27, spec 16; plan T3-18, TD24). Pure list, like
// lib/admin-purga.ts: every table in delete order (children first) with the
// column that holds the phone. `nucleo_passos` has no phone column: its rows
// go by execution (coluna null, handled inside the SQL function).
// `agent_turns` is kept on purpose (accounting without content, spec 16).

export interface TabelaDoContato {
  tabela: string;
  coluna: "phone" | "telefone" | null;
}

export const TABELAS_DO_CONTATO: readonly TabelaDoContato[] = [
  { tabela: "nucleo_passos", coluna: null },
  { tabela: "nucleo_saida", coluna: "phone" },
  { tabela: "nucleo_propostas", coluna: "phone" },
  { tabela: "nucleo_memorias", coluna: "phone" },
  { tabela: "nucleo_pendencias", coluna: "phone" },
  { tabela: "nucleo_resumos", coluna: "phone" },
  { tabela: "nucleo_consolidacoes", coluna: "phone" },
  { tabela: "nucleo_acoes", coluna: "phone" },
  { tabela: "nucleo_execucoes", coluna: "phone" },
  { tabela: "nucleo_eventos", coluna: "phone" },
  { tabela: "nucleo_conversas", coluna: "phone" },
  { tabela: "conversation_qualifications", coluna: "phone" },
  { tabela: "agendamentos", coluna: "phone" },
  { tabela: "handoffs", coluna: "phone" },
  { tabela: "chat_messages", coluna: "phone" },
  { tabela: "conversations", coluna: "phone" },
  { tabela: "dados_cliente", coluna: "telefone" },
];

/**
 * Rows kept, listed so the guard knows them: `agent_turns` is accounting without content (spec 16),
 * `financeiro_cobrancas` keeps the money and is anonymized first by `apagar_contato_e_financeiro`
 * (docs/plano-financeiro.md, section 6).
 */
export const TABELAS_MANTIDAS_DO_CONTATO: readonly string[] = ["agent_turns", "financeiro_cobrancas"];

/** The plain table names the SQL function receives, in delete order. */
export function listaDeTabelasDoContato(): string[] {
  return TABELAS_DO_CONTATO.map((t) => t.tabela);
}
