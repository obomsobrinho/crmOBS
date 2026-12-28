"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { CampoData } from "@/components/ui/campo-data";
import { ErroDoBloco } from "@/components/ui/erro-do-bloco";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  FORMAS,
  ROTULO_DA_FORMA,
  VEZES_MAXIMO,
  dinheiro,
  distribuirPagamento,
  ordemNaCobranca,
  rotuloDaParcela,
  type Forma,
} from "@/lib/financeiro";
import { diaBR } from "@/lib/fuso";
import type { Lancamento } from "../api/fonte";
import { useLancamento, useReceber } from "../hooks/useFinanceiro";
import { useFinanceiro } from "./contexto";
import { Campo, CampoDeValor, Dialogo, nomeNaTela, useChave } from "./pecas";

const TITULO = "Registrar pagamento";

/**
 * One tap on the method, then Confirmar. The value comes filled with the balance of the chosen
 * installment (or the first open one by due date), never of the whole charge, and the box below shows
 * where each part goes before confirming. A card split in installments is ONE payment.
 */
export default function RegistrarPagamento({
  cobrancaId,
  parcelaId,
  onFechar,
}: {
  cobrancaId: number;
  parcelaId?: number;
  onFechar: () => void;
}) {
  const { fonte } = useFinanceiro();
  const q = useLancamento(fonte, cobrancaId);
  if (!q.data) {
    return (
      <Dialogo titulo={TITULO} onFechar={onFechar} rodape={null} data-financeiro="receber">
        {q.isError ? (
          <ErroDoBloco frase="Não deu para abrir a cobrança." aoTentar={() => void q.refetch()} tentando={q.isFetching} />
        ) : (
          <p className="text-apoio text-ink-3">Carregando…</p>
        )}
      </Dialogo>
    );
  }
  return <Formulario lancamento={q.data} parcelaId={parcelaId} onFechar={onFechar} />;
}

function Formulario({ lancamento, parcelaId, onFechar }: { lancamento: Lancamento; parcelaId?: number; onFechar: () => void }) {
  const { fonte, hoje, avisar, limpar } = useFinanceiro();
  const chave = useChave();
  const { parcelas } = lancamento;
  // The open installment as it was when the dialog opened: the preview does not move under the person.
  const [alvo] = useState(() => distribuirPagamento(parcelas, 1, parcelaId)?.partes[0]?.parcela);
  const [valor, setValor] = useState<number | null>(alvo?.saldo ?? null);
  const [forma, setForma] = useState<Forma | null>(null);
  const [vezes, setVezes] = useState(1);
  const [data, setData] = useState(hoje);
  const [observacao, setObservacao] = useState("");
  const enviar = useReceber(fonte, avisar);

  const d = valor ? distribuirPagamento(parcelas, valor, alvo?.id) : null;
  const falta = d && d.excesso > 0 ? d.cabe : null;

  function confirmar() {
    if (!alvo || !valor || !forma || !d || d.excesso > 0) return;
    limpar();
    enviar.mutate({
      chave,
      cobrancaId: lancamento.id,
      parcelaId: alvo.id,
      valor,
      forma,
      ...(forma === "cartao_credito" && vezes > 1 ? { vezes } : {}),
      pagoEm: data,
      observacao: observacao.trim() || null,
      partes: d.partes,
    });
    onFechar();
  }

  return (
    <Dialogo
      titulo={TITULO}
      descricao={`${nomeNaTela(lancamento.contatoNome, lancamento.phone)}, ${lancamento.descricao}`}
      onFechar={onFechar}
      data-financeiro="receber"
      rodape={
        <Button size="field" className="px-5 max-md:h-11" disabled={!alvo || !valor || !forma || falta !== null} onClick={confirmar}>
          Confirmar pagamento
        </Button>
      }
    >
      {!alvo && <p className="text-apoio text-ink-2">Não há saldo em aberto.</p>}
      <Campo rotulo="Valor (R$)" erro={falta !== null ? `O valor passa do que falta: ${dinheiro(falta)}.` : null}>
        <CampoDeValor valor={valor} aoMudar={setValor} />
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
      {forma === "cartao_credito" && (
        <Campo rotulo="Em quantas vezes">
          <Select value={String(vezes)} onValueChange={(v) => setVezes(Number(v))}>
            <SelectTrigger size="field" className="w-full max-md:h-11" aria-label="Em quantas vezes">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Array.from({ length: VEZES_MAXIMO }, (_, i) => i + 1).map((n) => (
                <SelectItem key={n} value={String(n)}>
                  {n}x
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Campo>
      )}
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
              const rotulo = rotuloDaParcela(p.tipo, ...ordemNaCobranca(parcelas, p));
              const resta = parcela.saldo - parte;
              return (
                <li key={parcela.id}>
                  {rotulo ? `${rotulo}, v` : "V"}ence {diaBR(p.vencimento)}: <strong className="tabular-nums">{dinheiro(parte)}</strong>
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
