"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { CampoData } from "@/components/ui/campo-data";
import { ErroDoBloco } from "@/components/ui/erro-do-bloco";
import { Input } from "@/components/ui/input";
import {
  FORMAS,
  ROTULO_DA_FORMA,
  dinheiro,
  distribuirPagamento,
  valorNoCampo,
  type Forma,
} from "@/lib/financeiro";
import { diaBR } from "@/lib/fuso";
import type { CobrancaCompleta } from "../api/fonte";
import { useCobranca, useReceber } from "../hooks/useFinanceiro";
import { useFinanceiro } from "./contexto";
import { Campo, CampoDeValor, Dialogo, centavosDe, nomeNaTela, ordemNaCobranca, rotuloDaParcela, useChave } from "./pecas";

/**
 * "Receber": one tap on the method, then Confirmar. The value comes filled with the balance of the
 * chosen installment (or the first open one by due date), never of the whole charge, and the box
 * below shows where each part goes before confirming.
 */
export default function Receber({
  cobrancaId,
  parcelaId,
  onFechar,
}: {
  cobrancaId: number;
  parcelaId?: number;
  onFechar: () => void;
}) {
  const { fonte } = useFinanceiro();
  const q = useCobranca(fonte, cobrancaId);
  if (!q.data) {
    return (
      <Dialogo titulo="Receber" onFechar={onFechar} rodape={null} data-financeiro="receber">
        {q.isError ? (
          <ErroDoBloco frase="Não deu para abrir a cobrança." aoTentar={() => void q.refetch()} tentando={q.isFetching} />
        ) : (
          <p className="text-apoio text-ink-3">Carregando…</p>
        )}
      </Dialogo>
    );
  }
  return <Formulario dados={q.data} parcelaId={parcelaId} onFechar={onFechar} />;
}

function Formulario({ dados, parcelaId, onFechar }: { dados: CobrancaCompleta; parcelaId?: number; onFechar: () => void }) {
  const { fonte, hoje, avisar, limpar } = useFinanceiro();
  const chave = useChave();
  const { cobranca, parcelas } = dados;
  // The open installments as they were when the dialog opened: the preview does not move under the person.
  const [alvo] = useState(() => distribuirPagamento(parcelas, 1, hoje, parcelaId)?.partes[0]?.parcela);
  const [texto, setTexto] = useState(() => (alvo ? valorNoCampo(alvo.saldo) : ""));
  const [forma, setForma] = useState<Forma | null>(null);
  const [data, setData] = useState(hoje);
  const [observacao, setObservacao] = useState("");
  const enviar = useReceber(fonte, avisar);

  const valor = centavosDe(texto);
  const d = valor ? distribuirPagamento(parcelas, valor, hoje, alvo?.id) : null;
  const falta = d && d.excesso > 0 ? d.cabe : null;

  function confirmar() {
    if (!alvo || !valor || !forma || !d || d.excesso > 0) return;
    limpar();
    enviar.mutate({
      chave,
      cobrancaId: cobranca.id,
      parcelaId: alvo.id,
      valor,
      forma,
      pagoEm: data,
      observacao: observacao.trim() || null,
      partes: d.partes,
    });
    onFechar();
  }

  return (
    <Dialogo
      titulo="Receber"
      descricao={`${nomeNaTela(cobranca.contatoNome, cobranca.phone)}, ${cobranca.descricao}`}
      onFechar={onFechar}
      data-financeiro="receber"
      rodape={
        <Button size="field" className="px-5 max-md:h-11" disabled={!alvo || !valor || !forma || falta !== null} onClick={confirmar}>
          Confirmar
        </Button>
      }
    >
      {!alvo && <p className="text-apoio text-ink-2">Não há saldo em aberto.</p>}
      <Campo rotulo="Valor recebido (R$)" erro={falta !== null ? `O valor passa do que falta: ${dinheiro(falta)}.` : null}>
        <CampoDeValor valor={texto} aoMudar={setTexto} />
      </Campo>
      <div role="group" aria-label="Como foi pago">
        <p className="mb-1 text-rotulo text-ink-3">Como foi pago</p>
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
          {FORMAS.map((f) => (
            <Button
              key={f}
              variant="alternavel"
              size="control"
              className="justify-center max-md:h-11"
              aria-pressed={forma === f}
              onClick={() => setForma(f)}
            >
              {ROTULO_DA_FORMA[f]}
            </Button>
          ))}
        </div>
      </div>
      <Campo rotulo="Data do pagamento">
        <CampoData value={data} max={hoje} onValueChange={setData} />
      </Campo>
      <Campo rotulo="Observação (opcional)">
        <Input value={observacao} onChange={(e) => setObservacao(e.target.value)} maxLength={200} />
      </Campo>
      {d && d.excesso === 0 && (
        <div className="rounded-lg border border-line-soft bg-bloco px-3 py-2" data-financeiro="destino">
          <p className="text-rotulo text-ink-3">Para onde vai</p>
          <ul className="mt-1 space-y-0.5 text-apoio">
            {d.partes.map(({ parcela, valor: parte }) => {
              const p = parcelas.find((x) => x.id === parcela.id)!;
              const [i, n] = ordemNaCobranca(parcelas, p);
              const resta = parcela.saldo - parte;
              return (
                <li key={parcela.id}>
                  {rotuloDaParcela(p, i, n)}, vence {diaBR(p.vencimento)}: <strong className="tabular-nums">{dinheiro(parte)}</strong>
                  {resta > 0 ? `, fica faltando ${dinheiro(resta)}` : ", quitada"}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </Dialogo>
  );
}
