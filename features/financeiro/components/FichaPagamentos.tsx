"use client";

import { useRef, useState } from "react";
import { Paperclip } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ErroDoBloco } from "@/components/ui/erro-do-bloco";
import { Input } from "@/components/ui/input";
import { COMPROVANTE_MAX_BYTES, EXTENSAO_DO_COMPROVANTE, dinheiro, rotuloDaForma, rotuloDasPartes } from "@/lib/financeiro";
import { diaBR } from "@/lib/fuso";
import { ErroDaApi } from "@/lib/query/erro";
import type { DonoDosPagamentos, Pagamento } from "../api/fonte";
import { useAtualizarFinanceiro, usePagamentos } from "../hooks/useFinanceiro";
import AcoesDaCobranca from "./AcoesDaCobranca";
import { useFinanceiro } from "./contexto";
import { comChave } from "./envio";
import { FimDaLista } from "./pecas";

/** The payments made: date and method, value, service; receipt and undo as quiet links. */
export default function Pagamentos({ de, podeAgir }: { de: DonoDosPagamentos; podeAgir: boolean }) {
  const { fonte, dono } = useFinanceiro();
  const q = usePagamentos(fonte, de);
  const [desfazendo, setDesfazendo] = useState<Pagamento | null>(null);
  if (q.isError && !q.itens.length) return <ErroDoBloco frase="Não deu para carregar os pagamentos." aoTentar={() => void q.refetch()} tentando={q.isFetching} />;
  if (q.isPending) return <p className="text-apoio text-ink-3">Carregando…</p>;
  if (!q.itens.length) return <p className="text-apoio text-ink-3">Nenhum pagamento registrado.</p>;
  return (
    <>
      <ul className="flex flex-col divide-y divide-line-soft">
        {q.itens.map((p) => (
          <LinhaDoPagamento
            key={p.id}
            p={p}
            podeAgir={podeAgir}
            onDesfazer={podeAgir && dono && !p.estornadoEm ? () => setDesfazendo(p) : undefined}
          />
        ))}
      </ul>
      <FimDaLista q={q} />
      {desfazendo && (
        <AcoesDaCobranca
          cobrancaId={desfazendo.cobrancaId}
          acao={{ tipo: "estornar", recebimentoId: desfazendo.recebimentoId, valor: desfazendo.valor }}
          onFechar={() => setDesfazendo(null)}
        />
      )}
    </>
  );
}

function LinhaDoPagamento({ p, podeAgir, onDesfazer }: { p: Pagamento; podeAgir: boolean; onDesfazer?: () => void }) {
  const { fonte, dono, avisar, limpar, confirmar } = useFinanceiro();
  const atualizar = useAtualizarFinanceiro();
  const arquivo = useRef<HTMLInputElement>(null);
  const [enviando, setEnviando] = useState(false);

  async function anexar(f: File | undefined) {
    if (!f) return;
    limpar();
    if (!(f.type in EXTENSAO_DO_COMPROVANTE) || f.size > COMPROVANTE_MAX_BYTES) {
      return avisar(new ErroDaApi(422, "Use uma imagem (JPG, PNG, WebP) ou um PDF de até 10 MB."));
    }
    setEnviando(true);
    try {
      await comChave(`comprovante:${p.comprovanteDe}:${f.name}:${f.size}:${f.lastModified}`, (chave) =>
        fonte.anexarComprovante(p.comprovanteDe, f, chave)
      );
      await atualizar();
      confirmar("Comprovante anexado");
    } catch (e) {
      avisar(e);
    } finally {
      setEnviando(false);
    }
  }

  async function abrir() {
    limpar();
    // Opened before the request: after an await the browser would block the new tab.
    const aba = window.open("", "_blank");
    try {
      const url = await fonte.abrirComprovante(p.comprovanteDe);
      if (aba) aba.location.href = url;
    } catch (e) {
      aba?.close();
      avisar(e);
    }
  }

  return (
    <li className="px-1 py-3" data-financeiro="pagamento" data-desfeito={p.estornadoEm ? "sim" : undefined}>
      <div className="flex items-baseline justify-between gap-2">
        <span className={p.estornadoEm ? "text-apoio text-ink-3 line-through" : "text-apoio"}>
          {diaBR(p.pagoEm)}, {rotuloDaForma(p.forma, p.vezes, p.formaNome)}
        </span>
        <span className={p.estornadoEm ? "text-apoio tabular-nums text-ink-3 line-through" : "text-apoio font-semibold tabular-nums"}>
          {dinheiro(p.valor)}
        </span>
      </div>
      <p className="line-clamp-2 break-words text-legenda text-ink-3">{p.descricao}</p>
      {rotuloDasPartes(p.ordens, p.ordemTotal, p.comExito) && (
        <p className="text-legenda text-ink-2" data-financeiro="partes">
          {rotuloDasPartes(p.ordens, p.ordemTotal, p.comExito)}
        </p>
      )}
      {p.observacao && <p className="text-legenda text-ink-3">{p.observacao}</p>}
      {p.estornadoEm && <p className="text-legenda text-ink-3">Desfeito. Motivo: {p.motivoEstorno}</p>}
      <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 empty:hidden">
        {p.temComprovante && (
          <Button variant="link" size="link" className="max-md:h-11" onClick={() => void abrir()}>
            <Paperclip size={13} />
            Abrir comprovante
          </Button>
        )}
        {/* Replacing a file is the owner's: a replaced one is gone. */}
        {podeAgir && !p.estornadoEm && (dono || !p.temComprovante) && (
          <>
            <Input
              ref={arquivo}
              type="file"
              hidden
              accept={Object.keys(EXTENSAO_DO_COMPROVANTE).join(",")}
              aria-label="Arquivo do comprovante"
              onChange={(e) => {
                void anexar(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            <Button variant="link-discreto" size="link" className="max-md:h-11" carregando={enviando} onClick={() => arquivo.current?.click()}>
              {p.temComprovante ? "Trocar arquivo" : "Anexar comprovante"}
            </Button>
          </>
        )}
        {onDesfazer && (
          <Button variant="link-discreto" size="link" className="max-md:h-11" onClick={onDesfazer}>
            Desfazer pagamento
          </Button>
        )}
      </div>
    </li>
  );
}

