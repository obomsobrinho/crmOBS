import type { ServicoDaAgenda } from "@/lib/agenda";

// A linha editável de um serviço nas telas da agenda (Configurações e montagem). Pura.
// O valor só vai no corpo quando a pessoa o MUDOU nesta tela: ausente é "não mexa no gravado".
// Assim a montagem (que não tem o campo), uma leitura de valores que falhou e um valor trocado
// no Financeiro enquanto esta tela estava aberta nunca são apagados por um salvar.

export type ServicoEditavel = {
  id: number | null;
  chave: string;
  nome: string;
  duracao: string;
  /** Centavos; null é "sem valor"; ausente é "esta tela não sabe o valor". */
  preco?: number | null;
  /** O valor como veio do banco. */
  precoLido?: number | null;
};

export function paraEditar(s: ServicoDaAgenda): ServicoEditavel {
  return { id: s.id, chave: `s${s.id}`, nome: s.nome, duracao: String(s.duracaoMin) };
}

/** A lista com os valores (por id), quando a leitura deles deu certo; null = sem valores. */
export function comPrecos(servicos: ServicoDaAgenda[], precos: Record<number, number | null> | null): ServicoEditavel[] {
  return servicos.map((s) => {
    const base = paraEditar(s);
    if (!precos) return base;
    const preco = precos[s.id] ?? null;
    return { ...base, preco, precoLido: preco };
  });
}

/** Linha nova com o valor vazio também não o envia: o nome pode ser o de um serviço que já tem preço. */
const mudouOValor = (s: ServicoEditavel) =>
  s.preco !== undefined && s.preco !== s.precoLido && !(s.id === null && s.preco === null);

export function paraSalvar(lista: ServicoEditavel[]): { id: number | null; nome: string; duracaoMin: number; preco?: number | null }[] {
  return lista.map((s) => ({
    id: s.id,
    nome: s.nome.trim(),
    duracaoMin: Number(s.duracao),
    ...(mudouOValor(s) ? { preco: s.preco } : {}),
  }));
}
