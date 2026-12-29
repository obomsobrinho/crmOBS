"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ErroDoBloco } from "@/components/ui/erro-do-bloco";
import { Input } from "@/components/ui/input";
import {
  dinheiro,
  distribuirPagamento,
  ordemNaCobranca,
  rotuloDaParcela,
} from "@/lib/financeiro";
import { diaBR } from "@/lib/fuso";
import type { Lancamento, Parcela } from "../api/fonte";
import { useAtualizarFinanceiro, useLancamento } from "../hooks/useFinanceiro";
import ComoFoiPago, { meioNoEnvio, useMeioDoPagamento } from "./ComoFoiPago";
import { useFinanceiro } from "./contexto";
import { jaRegistrado, semResposta, useEnvio } from "./envio";
import { AvisoSemResposta, Campo, CampoDeValor, Dialogo, nomeNaTela } from "./pecas";

const TITULO = "Registrar pagamento";

/**
 * One tap on the method, then Confirmar. The value comes filled with the balance of the chosen
 * installment (or the first open one by due date), never of the whole charge, and the box below shows
 * where each part goes before confirming. A card split in installments is ONE payment. The dialog
 * stays until the server answers.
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
  // A cached answer may be older than the last payment: the form starts from a fresh one.
  const [aberto, setAberto] = useState(false);
  // Counts the restarts after "the previous payment was already recorded": the form starts over.
  const [versao, setVersao] = useState(0);
  if (!aberto && q.data && (q.isFetchedAfterMount || !q.isFetching)) setAberto(true);
  if (!aberto || !q.data) {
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
  const aindaAberta = q.data.parcelas.some((p) => p.id === parcelaId && p.saldo > 0);
  return (
    <Formulario
      key={versao}
      lancamento={q.data}
      parcelaId={versao && !aindaAberta ? undefined : parcelaId}
      retomado={versao > 0}
      onJaRegistrado={() => setVersao((v) => v + 1)}
      onFechar={onFechar}
    />
  );
}

const primeiraAberta = (parcelas: Parcela[]) => distribuirPagamento(parcelas, 1)?.partes[0]?.parcela;

function Formulario({
  lancamento,
  parcelaId,
  retomado,
  onJaRegistrado,
  onFechar,
}: {
  lancamento: Lancamento;
  parcelaId?: number;
  retomado: boolean;
  onJaRegistrado: () => void;
  onFechar: () => void;
}) {
  const [atualizando, setAtualizando] = useState(false);
  const { fonte, hoje, confirmar } = useFinanceiro();
  const atualizar = useAtualizarFinanceiro();
  const { enviar, enviando, erro } = useEnvio();
  // While a send has no answer the form keeps what it showed, so the retry is the same payment.
  const [congeladas, setCongeladas] = useState<Parcela[] | null>(null);
  const parcelas = congeladas ?? lancamento.parcelas;
  const [alvoId, setAlvoId] = useState(() => parcelaId ?? primeiraAberta(lancamento.parcelas)?.id);
  const alvo = parcelas.find((p) => p.id === alvoId && p.saldo > 0);
  const outra = alvo ? undefined : primeiraAberta(parcelas);
  const [saldoInicial] = useState(() => alvo?.saldo ?? null);
  const [digitado, setDigitado] = useState<number | null | undefined>(undefined);
  const valor = digitado === undefined ? saldoInicial : digitado;
  const { meio, cru, setMeio } = useMeioDoPagamento();
  const { forma, data } = meio;
  const [observacao, setObservacao] = useState("");

  const d = alvo && valor ? distribuirPagamento(parcelas, valor, alvo.id) : null;
  const falta = d && d.excesso > 0 ? d.cabe : null;
  const futura = !!data && data > hoje;
  const porque = !valor ? "Informe o valor." : !forma ? "Escolha a forma de pagamento." : null;
  const parte = alvo && lancamento.parcelas.find((p) => p.id === alvo.id);
  const ordem = parte ? rotuloDaParcela(parte.tipo, ...ordemNaCobranca(lancamento.parcelas, parte)) : "";

  async function registrar() {
    if (!alvo || !valor || !forma || !d || d.excesso > 0 || futura) return;
    const r = await enviar(`receber:${lancamento.id}`, (chave) =>
      fonte.receber(lancamento.id, {
        chave,
        parcelaId: alvo.id,
        valor,
        ...meioNoEnvio({ ...meio, forma }),
        observacao: observacao.trim() || null,
      })
    );
    if (!r.ok) {
      if (semResposta(r.erro)) setCongeladas(parcelas);
      else if (jaRegistrado(r.erro)) {
        setAtualizando(true);
        await atualizar();
        onJaRegistrado();
      }
      else {
        setCongeladas(null);
        void atualizar();
      }
      return;
    }
    confirmar(`Pagamento de ${dinheiro(valor)} registrado`);
    void atualizar();
    onFechar();
  }

  return (
    <Dialogo
      titulo={TITULO}
      descricao={[nomeNaTela(lancamento.contatoNome, lancamento.phone), ordem, lancamento.descricao].filter(Boolean).join(" · ")}
      onFechar={onFechar}
      travado={!!enviando}
      sujo={!!alvo && (digitado !== undefined || !!cru.forma || !!data || !!observacao)}
      data-financeiro="receber"
      rodape={
        alvo && (
          <>
            {porque && <p className="order-first w-full text-right text-legenda text-ink-3">{porque}</p>}
            <Button
              size="field"
              className="px-5 max-md:h-11"
              carregando={!!enviando || atualizando}
              disabled={!!porque || falta !== null || futura}
              onClick={() => void registrar()}
            >
              Confirmar pagamento
            </Button>
          </>
        )
      }
    >
      {retomado && (
        <p role="alert" className="rounded-lg border border-line bg-bloco px-3 py-2 text-apoio" data-financeiro="ja-registrado">
          O pagamento anterior já tinha sido registrado. Em aberto agora: <strong className="tabular-nums">{dinheiro(lancamento.saldo)}</strong>.
        </p>
      )}
      {!erro && !enviando && (
        <AvisoSemResposta escopo={`receber:${lancamento.id}`} confira="Confira se o pagamento já aparece antes de registrar de novo." />
      )}
      {!alvo ? (
        <div className="flex flex-col items-start gap-3" data-financeiro="ja-paga">
          <p className="text-corpo">
            {outra ? "Esta parcela já foi paga ou saiu da cobrança." : "Esta cobrança não tem mais saldo em aberto."}
          </p>
          {outra && (
            <Button
              variant="outline"
              size="field"
              className="px-4 max-md:h-11"
              onClick={() => {
                setAlvoId(outra.id);
                setDigitado(outra.saldo);
              }}
            >
              Pagar a que vence {diaBR(outra.vencimento)}, {dinheiro(outra.saldo)}
            </Button>
          )}
        </div>
      ) : (
        <>
          <ComoFoiPago meio={meio} aoMudar={setMeio}>
            <Campo rotulo="Valor (R$)" erro={falta !== null ? `O valor passa do que falta: ${dinheiro(falta)}.` : null}>
              <CampoDeValor valor={valor} aoMudar={setDigitado} />
            </Campo>
          </ComoFoiPago>
          <Campo rotulo="Observação (opcional)">
            <Input value={observacao} onChange={(e) => setObservacao(e.target.value)} maxLength={200} />
          </Campo>
          {d && d.excesso === 0 && (
            <div className="rounded-lg border border-line-soft bg-bloco px-3 py-2" data-financeiro="destino">
              <p className="text-rotulo text-ink-3">Para onde vai</p>
              <ul className="mt-1 space-y-0.5 text-apoio">
                {d.partes.map(({ parcela, valor: quanto }) => {
                  const p = parcelas.find((x) => x.id === parcela.id)!;
                  const rotulo = rotuloDaParcela(p.tipo, ...ordemNaCobranca(parcelas, p));
                  const resta = parcela.saldo - quanto;
                  return (
                    <li key={parcela.id}>
                      {rotulo ? `${rotulo}, v` : "V"}ence {diaBR(p.vencimento)}: <strong className="tabular-nums">{dinheiro(quanto)}</strong>
                      {resta > 0 ? `, fica faltando ${dinheiro(resta)}` : ", quitada"}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </>
      )}
      {erro && (
        <p role="alert" className="text-apoio text-danger-ink">
          {erro}
        </p>
      )}
    </Dialogo>
  );
}
