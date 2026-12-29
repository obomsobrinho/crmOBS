"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { CampoBusca } from "@/components/ui/campo-busca";
import { ErroDoBloco } from "@/components/ui/erro-do-bloco";
import { Input } from "@/components/ui/input";
import { NOME_DO_ITEM_MAXIMO, dinheiro } from "@/lib/financeiro";
import { useDebounce } from "@/lib/use-debounce";
import type { Servico } from "../api/fonte";
import { useAtualizarFinanceiro, useServicos } from "../hooks/useFinanceiro";
import { useFinanceiro } from "./contexto";
import { useEnvio } from "./envio";
import { AvisoSemResposta, Campo, CampoDeValor, Dialogo, FimDaLista } from "./pecas";

/** The saved list of services (owner): search, rename, price, remove. 10 at a time. */
export default function ServicosDialogo({ onFechar }: { onFechar: () => void }) {
  const { fonte } = useFinanceiro();
  const [busca, setBusca] = useState("");
  const q = useServicos(fonte, useDebounce(busca.trim(), 300));
  const [editando, setEditando] = useState<number | null>(null);
  const [edicao, setEdicao] = useState({ sujo: false, travado: false });

  return (
    <Dialogo
      titulo="Serviços"
      descricao="Os nomes e preços sugeridos em Nova cobrança."
      onFechar={onFechar}
      {...edicao}
      rodape={null}
      data-financeiro="servicos-dialogo"
    >
      <CampoBusca valor={busca} aoMudar={setBusca} placeholder="Buscar serviço" rotulo="Buscar serviço" className="max-md:h-11" />
      {q.isError && !q.itens.length ? (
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
              <Edicao
                key={s.id}
                servico={s}
                onEstado={setEdicao}
                onFechar={() => {
                  setEditando(null);
                  setEdicao({ sujo: false, travado: false });
                }}
              />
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
      <FimDaLista q={q} />
    </Dialogo>
  );
}

function Edicao({
  servico,
  onFechar,
  onEstado,
}: {
  servico: Servico;
  onFechar: () => void;
  onEstado: (e: { sujo: boolean; travado: boolean }) => void;
}) {
  const { fonte, confirmar } = useFinanceiro();
  const atualizar = useAtualizarFinanceiro();
  const [nome, setNome] = useState(servico.nome);
  const [preco, setPreco] = useState(servico.preco);
  const { enviar: mandar, enviando, erro } = useEnvio<"salvar" | "remover">();
  const sujo = nome !== servico.nome || preco !== servico.preco;
  const travado = !!enviando;
  useEffect(() => onEstado({ sujo, travado }), [sujo, travado, onEstado]);

  async function enviar(qual: "salvar" | "remover") {
    const r = await mandar(
      `${qual}-servico:${servico.id}`,
      (chave) =>
        qual === "salvar"
          ? fonte.salvarServico(servico.id, { chave, nome: nome.trim(), preco })
          : fonte.removerServico(servico.id, { chave }),
      qual
    );
    if (!r.ok) return;
    await atualizar();
    confirmar(qual === "salvar" ? "Serviço salvo" : "Serviço removido");
    onFechar();
  }

  return (
    <li className="flex flex-col gap-2 bg-bloco px-3 py-2" data-financeiro="servico-edicao">
      {!erro && !enviando && (
        <>
          <AvisoSemResposta escopo={`salvar-servico:${servico.id}`} confira="Confira se a mudança já aparece antes de salvar de novo." />
          <AvisoSemResposta escopo={`remover-servico:${servico.id}`} confira="Confira se o serviço já saiu antes de remover de novo." />
        </>
      )}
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
