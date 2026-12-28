"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { CampoBusca } from "@/components/ui/campo-busca";
import { ErroDoBloco } from "@/components/ui/erro-do-bloco";
import { Input } from "@/components/ui/input";
import { NOME_DO_ITEM_MAXIMO, dinheiro } from "@/lib/financeiro";
import { useDebounce } from "@/lib/use-debounce";
import { useFimDaLista } from "@/lib/use-fim-da-lista";
import type { Servico } from "../api/fonte";
import { useAtualizarFinanceiro, useServicos } from "../hooks/useFinanceiro";
import { fraseDoErro, useFinanceiro } from "./contexto";
import { Campo, CampoDeValor, Dialogo, useChave } from "./pecas";

/** The saved list of services (owner): search, rename, price, remove. 10 at a time. */
export default function ServicosDialogo({ onFechar }: { onFechar: () => void }) {
  const { fonte } = useFinanceiro();
  const [busca, setBusca] = useState("");
  const q = useServicos(fonte, useDebounce(busca.trim(), 300));
  const [editando, setEditando] = useState<number | null>(null);
  const fim = useFimDaLista(!!q.hasNextPage, q.isFetchingNextPage, () => void q.fetchNextPage());

  return (
    <Dialogo titulo="Serviços" descricao="Os nomes e preços sugeridos em Nova cobrança." onFechar={onFechar} rodape={null} data-financeiro="servicos-dialogo">
      <CampoBusca valor={busca} aoMudar={setBusca} placeholder="Buscar serviço" rotulo="Buscar serviço" className="max-md:h-11" />
      {q.isError ? (
        <ErroDoBloco frase="Não deu para carregar os serviços." aoTentar={() => void q.refetch()} tentando={q.isFetching} />
      ) : q.isPending ? (
        <p className="text-apoio text-ink-3">Carregando…</p>
      ) : q.itens.length === 0 ? (
        <p className="text-apoio text-ink-3">
          {busca.trim() ? "Nenhum serviço com esse nome." : "Nenhum serviço salvo. Eles entram aqui quando você lança uma cobrança."}
        </p>
      ) : (
        <ul className="flex flex-col divide-y divide-line-soft rounded-lg border border-line-soft">
          {q.itens.map((s) =>
            editando === s.id ? (
              <Edicao key={s.id} servico={s} onFechar={() => setEditando(null)} />
            ) : (
              <li key={s.id} className="flex items-center gap-2 px-3 py-2" data-financeiro="servico">
                <span className="min-w-0 flex-1 break-words text-apoio">{s.nome}</span>
                <span className="shrink-0 text-apoio tabular-nums text-ink-2">{s.preco === null ? "Sem preço" : dinheiro(s.preco)}</span>
                <Button variant="link" size="link" className="max-md:h-11" aria-label={`Editar ${s.nome}`} onClick={() => setEditando(s.id)}>
                  Editar
                </Button>
              </li>
            )
          )}
        </ul>
      )}
      {q.hasNextPage && <div ref={fim} className="h-6" aria-hidden />}
    </Dialogo>
  );
}

function Edicao({ servico, onFechar }: { servico: Servico; onFechar: () => void }) {
  const { fonte } = useFinanceiro();
  const atualizar = useAtualizarFinanceiro();
  const chave = useChave();
  const chaveDaRemocao = useChave();
  const [nome, setNome] = useState(servico.nome);
  const [preco, setPreco] = useState(servico.preco);
  const [enviando, setEnviando] = useState<"salvar" | "remover" | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  async function enviar(qual: "salvar" | "remover") {
    setEnviando(qual);
    setErro(null);
    try {
      if (qual === "salvar") await fonte.salvarServico(servico.id, { chave, nome: nome.trim(), preco });
      else await fonte.removerServico(servico.id, { chave: chaveDaRemocao });
      await atualizar();
      onFechar();
    } catch (e) {
      setErro(fraseDoErro(e));
      setEnviando(null);
    }
  }

  return (
    <li className="flex flex-col gap-2 bg-bloco px-3 py-2" data-financeiro="servico-edicao">
      <div className="flex flex-wrap gap-2">
        <div className="min-w-0 flex-1 basis-40">
          <Campo rotulo="Nome">
            <Input value={nome} onChange={(e) => setNome(e.target.value)} maxLength={NOME_DO_ITEM_MAXIMO} />
          </Campo>
        </div>
        <div className="w-28 shrink-0">
          <Campo rotulo="Preço (R$)">
            <CampoDeValor valor={preco} aoMudar={setPreco} />
          </Campo>
        </div>
      </div>
      {erro && (
        <p role="alert" className="text-apoio text-danger-ink">
          {erro}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="danger-ghost" size="control" className="mr-auto max-md:h-11" carregando={enviando === "remover"} onClick={() => void enviar("remover")}>
          Remover
        </Button>
        <Button variant="ghost" size="control" className="max-md:h-11" onClick={onFechar}>
          Cancelar
        </Button>
        <Button size="control" className="max-md:h-11" disabled={!nome.trim()} carregando={enviando === "salvar"} onClick={() => void enviar("salvar")}>
          Salvar
        </Button>
      </div>
    </li>
  );
}
