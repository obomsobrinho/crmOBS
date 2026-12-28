"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { MessagesSquare, Paperclip } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { AreaRolavel } from "@/components/ui/dissolver-rolagem";
import { ErroDoBloco } from "@/components/ui/erro-do-bloco";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import {
  COMPROVANTE_MAX_BYTES,
  EXTENSAO_DO_COMPROVANTE,
  ROTULO_DA_ACAO,
  ROTULO_DA_FORMA,
  ROTULO_DO_ESTADO,
  dinheiro,
  estadoDaParcela,
  rotuloDoExito,
} from "@/lib/financeiro";
import { diaBR, diaMesHoraSP } from "@/lib/fuso";
import { ErroDaApi } from "@/lib/query/erro";
import type { CobrancaCompleta, Pagamento } from "../api/fonte";
import { useAtualizarFinanceiro, useCobranca, useHistoria } from "../hooks/useFinanceiro";
import { FaixaDeErro, useFinanceiro } from "./contexto";
import AcoesDaCobranca, { type AcaoDaCobranca } from "./AcoesDaCobranca";
import Receber from "./Receber";
import { nomeNaTela, ordemNaCobranca, rotuloDaParcela, useChave } from "./pecas";

const TOM = { paga: "estado-bom", atrasada: "estado-perigo", a_vencer: "estado-neutro", cancelada: "estado-neutro", renegociada: "estado-neutro" } as const;

/** The charge sheet: balance on top, installments, payments, history (owner) and the actions by role. */
export default function FichaDaCobranca({ id, onFechar }: { id: number | null; onFechar: () => void }) {
  return (
    <Sheet open={id !== null} onOpenChange={(v) => !v && onFechar()}>
      <SheetContent data-financeiro="ficha" aria-describedby={undefined}>
        {id !== null && <Conteudo key={id} id={id} onFechar={onFechar} />}
      </SheetContent>
    </Sheet>
  );
}

function Conteudo({ id, onFechar }: { id: number; onFechar: () => void }) {
  const { fonte } = useFinanceiro();
  const q = useCobranca(fonte, id);
  if (!q.data) {
    return (
      <div className="p-6">
        <SheetTitle>Cobrança</SheetTitle>
        {q.isError ? (
          <ErroDoBloco frase="Não deu para abrir a cobrança." aoTentar={() => void q.refetch()} tentando={q.isFetching} />
        ) : (
          <p className="mt-3 text-apoio text-ink-3">{q.data === null ? "Cobrança não encontrada." : "Carregando…"}</p>
        )}
      </div>
    );
  }
  return <Ficha dados={q.data} onFechar={onFechar} />;
}

function Ficha({ dados, onFechar }: { dados: CobrancaCompleta; onFechar: () => void }) {
  const { dono, leitura, hoje } = useFinanceiro();
  const [acao, setAcao] = useState<AcaoDaCobranca | null>(null);
  const [recebendo, setRecebendo] = useState<{ parcelaId?: number } | null>(null);
  const { cobranca: c, parcelas, pagamentos } = dados;
  const aberto = parcelas.reduce((s, p) => s + p.saldo, 0);
  const atrasado = parcelas.filter((p) => p.saldo > 0 && p.vencimento < hoje).reduce((s, p) => s + p.saldo, 0);
  const viva = !c.canceladaEm && !c.anonimizadaEm;
  const age = viva && !leitura;
  const pago = pagamentos.some((p) => !p.estornadoEm);
  const exitoTravado = parcelas.some((p) => p.tipo === "exito" && !p.canceladaEm && (p.pago > 0 || p.renegociado > 0));
  const primeiraDoRecebimento = new Set<number>();
  const vistos = new Set<string>();
  for (const p of pagamentos) {
    if (!vistos.has(p.recebimentoId)) primeiraDoRecebimento.add(p.id);
    vistos.add(p.recebimentoId);
  }

  return (
    <>
      <AreaRolavel className="min-h-0 flex-1">
        <div className="flex flex-col gap-5 px-5 pb-6 pt-5">
          <div>
            <SheetTitle className="break-words">{c.descricao}</SheetTitle>
            <SheetDescription asChild>
              <p className="mt-0.5 text-apoio text-ink-2">
                {nomeNaTela(c.contatoNome, c.phone)}
                {c.referencia ? `, ${c.referencia}` : ""}
              </p>
            </SheetDescription>
            {c.phone && (
              <Button variant="link" size="link" className="mt-1" asChild>
                <Link href={`/inbox/${encodeURIComponent(c.phone)}`}>
                  <MessagesSquare size={14} />
                  Abrir conversa
                </Link>
              </Button>
            )}
          </div>

          <div className="rounded-xl border border-line bg-bloco px-4 py-3" data-financeiro="saldo">
            <p className="text-rotulo text-ink-3">Falta receber</p>
            <p className="text-numero tabular-nums">{dinheiro(aberto)}</p>
            {atrasado > 0 && <p className="text-apoio text-danger-ink">Atrasado: {dinheiro(atrasado)}</p>}
          </div>

          {c.canceladaEm && <p className="text-apoio text-ink-2">Cobrança cancelada. Motivo: {c.motivoCancelamento ?? "não informado"}.</p>}
          {c.anonimizadaEm && <p className="text-apoio text-ink-2">O contato foi apagado: esta cobrança não muda mais.</p>}
          {leitura && <p className="text-apoio text-ink-2">Conta em modo de leitura: nada muda até regularizar.</p>}
          <FaixaDeErro />

          {c.exitoPercentual !== null && c.exitoSituacao && (
            <div className="flex flex-col gap-2" data-financeiro="exito-ficha">
              <p className="text-corpo">{rotuloDoExito(c.exitoPercentual, c.exitoSituacao)}</p>
              {age && !exitoTravado && (
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" size="control" className="max-md:h-11" onClick={() => setAcao({ tipo: "exito", percentual: c.exitoPercentual! })}>
                    Definir êxito
                  </Button>
                  {c.exitoSituacao !== "sem_exito" && (
                    <Button variant="ghost" size="control" className="max-md:h-11" onClick={() => setAcao({ tipo: "sem_exito" })}>
                      Encerrar sem êxito
                    </Button>
                  )}
                </div>
              )}
            </div>
          )}

          {c.mensalValor !== null && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-corpo">
                Mensalidade de {dinheiro(c.mensalValor)}
                {c.mensalAte ? `, encerrada em ${diaBR(c.mensalAte)}` : c.mensalSemFim ? ", sem data para acabar" : ""}
              </p>
              {age && dono && !c.mensalAte && (
                <Button variant="outline" size="control" className="max-md:h-11" onClick={() => setAcao({ tipo: "encerrar" })}>
                  Encerrar mensalidade
                </Button>
              )}
            </div>
          )}

          {parcelas.length > 0 && (
            <section>
              <h3 className="mb-2 text-cartao">Parcelas</h3>
              <ul className="flex flex-col divide-y divide-line-soft rounded-lg border border-line-soft">
                {parcelas.map((p) => {
                  const estado = estadoDaParcela(p, hoje);
                  const [i, n] = ordemNaCobranca(parcelas, p);
                  return (
                    <li key={p.id} className="px-3 py-2" data-financeiro="parcela" data-estado={estado}>
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="min-w-0 text-apoio">
                          {p.tipo === "parcela" ? "Parcela " : ""}
                          {p.canceladaEm ? rotuloDaParcela(p, i || 1, n || 1) : rotuloDaParcela(p, i, n)}
                          <span className="text-ink-3">, vence {diaBR(p.vencimento)}</span>
                        </span>
                        <span className="shrink-0 text-apoio font-semibold tabular-nums">{dinheiro(p.valor)}</span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-2">
                        <Badge variant={TOM[estado]}>{ROTULO_DO_ESTADO[estado]}</Badge>
                        {p.saldo > 0 && p.saldo < p.valor && <span className="text-legenda tabular-nums text-ink-2">Falta {dinheiro(p.saldo)}</span>}
                        {p.desconto > 0 && <span className="text-legenda text-ink-3">Desconto de {dinheiro(p.desconto)}</span>}
                        {age && p.saldo > 0 && (
                          <span className="ml-auto flex gap-1">
                            {dono && (
                              <Button variant="ghost" size="chrome" className="max-md:h-11" onClick={() => setAcao({ tipo: "descontar", parcelaId: p.id, saldo: p.saldo })}>
                                Desconto
                              </Button>
                            )}
                            <Button variant="outline" size="chrome" className="max-md:h-11" onClick={() => setRecebendo({ parcelaId: p.id })}>
                              Receber
                            </Button>
                          </span>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          {pagamentos.length > 0 && (
            <section>
              <h3 className="mb-2 text-cartao">Pagamentos</h3>
              <ul className="flex flex-col divide-y divide-line-soft rounded-lg border border-line-soft">
                {pagamentos.map((p) => (
                  <LinhaDoPagamento
                    key={p.id}
                    p={p}
                    podeAgir={age}
                    onDesfazer={
                      age && dono && !p.estornadoEm && primeiraDoRecebimento.has(p.id)
                        ? () =>
                            setAcao({
                              tipo: "estornar",
                              recebimentoId: p.recebimentoId,
                              valor: pagamentos.filter((x) => x.recebimentoId === p.recebimentoId).reduce((s, x) => s + x.valor, 0),
                            })
                        : undefined
                    }
                  />
                ))}
              </ul>
            </section>
          )}

          {dono && <Historia id={c.id} />}

          {age && dono && (
            <div className="flex flex-wrap gap-2 border-t border-line pt-4" data-financeiro="acoes-do-dono">
              {aberto > 0 && !c.mensalSemFim && (
                <Button variant="outline" size="control" className="max-md:h-11" onClick={() => setAcao({ tipo: "renegociar", aberto })}>
                  Renegociar
                </Button>
              )}
              {!pago ? (
                <Button variant="danger-ghost" size="control" className="max-md:h-11" onClick={() => setAcao({ tipo: "cancelar" })}>
                  Cancelar cobrança
                </Button>
              ) : (
                <p className="text-legenda text-ink-3">Para cancelar a cobrança, desfaça os pagamentos antes.</p>
              )}
            </div>
          )}
        </div>
      </AreaRolavel>
      <div className="flex gap-2 border-t border-line px-5 py-3">
        <Button variant="outline" size="field" className="px-4 max-md:h-11" onClick={onFechar}>
          Fechar
        </Button>
        {age && aberto > 0 && (
          <Button size="field" className="flex-1 justify-center max-md:h-11" onClick={() => setRecebendo({})}>
            Receber
          </Button>
        )}
      </div>
      {acao && <AcoesDaCobranca cobrancaId={c.id} acao={acao} onFechar={() => setAcao(null)} />}
      {recebendo && <Receber cobrancaId={c.id} parcelaId={recebendo.parcelaId} onFechar={() => setRecebendo(null)} />}
    </>
  );
}

function LinhaDoPagamento({ p, podeAgir, onDesfazer }: { p: Pagamento; podeAgir: boolean; onDesfazer?: () => void }) {
  const { fonte, avisar, limpar } = useFinanceiro();
  const atualizar = useAtualizarFinanceiro();
  const chave = useChave();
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
      await fonte.anexarComprovante(p.id, f, p.temComprovante ? crypto.randomUUID() : chave);
      await atualizar();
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
      const url = await fonte.abrirComprovante(p.id);
      if (aba) aba.location.href = url;
    } catch (e) {
      aba?.close();
      avisar(e);
    }
  }

  return (
    <li className="px-3 py-2" data-financeiro="pagamento" data-desfeito={p.estornadoEm ? "sim" : undefined}>
      <div className="flex items-baseline justify-between gap-2">
        <span className={p.estornadoEm ? "text-apoio text-ink-3 line-through" : "text-apoio"}>
          {ROTULO_DA_FORMA[p.forma]}, {diaBR(p.pagoEm)}
        </span>
        <span className={p.estornadoEm ? "text-apoio tabular-nums text-ink-3 line-through" : "text-apoio font-semibold tabular-nums"}>
          {dinheiro(p.valor)}
        </span>
      </div>
      {p.observacao && <p className="text-legenda text-ink-3">{p.observacao}</p>}
      {p.estornadoEm && <p className="text-legenda text-ink-3">Desfeito. Motivo: {p.motivoEstorno}</p>}
      <div className="mt-1 flex flex-wrap items-center gap-2">
        {p.temComprovante && (
          <Button variant="link" size="link" className="max-md:h-11" onClick={() => void abrir()}>
            <Paperclip size={13} />
            Abrir comprovante
          </Button>
        )}
        {podeAgir && !p.estornadoEm && (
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
            <Button variant="link" size="link" className="max-md:h-11" carregando={enviando} onClick={() => arquivo.current?.click()}>
              {p.temComprovante ? "Trocar arquivo" : "Anexar comprovante"}
            </Button>
          </>
        )}
        {onDesfazer && (
          <Button variant="link-discreto" size="link" className="ml-auto max-md:h-11" onClick={onDesfazer}>
            Desfazer pagamento
          </Button>
        )}
      </div>
    </li>
  );
}

function Historia({ id }: { id: number }) {
  const { fonte } = useFinanceiro();
  const q = useHistoria(fonte, id, true);
  if (!q.itens.length) return null;
  return (
    <section data-financeiro="historia">
      <h3 className="mb-2 text-cartao">Histórico</h3>
      <ul className="space-y-1 text-legenda text-ink-2">
        {q.itens.map((e) => (
          <li key={e.id}>
            {diaMesHoraSP(e.criadoEm)}, {ROTULO_DA_ACAO[e.acao] ?? e.acao}
            {e.porNome ? `, por ${e.porNome}` : ""}
          </li>
        ))}
      </ul>
      {q.hasNextPage && (
        <Button variant="link" size="link" className="mt-1" carregando={q.isFetchingNextPage} onClick={() => void q.fetchNextPage()}>
          Ver mais
        </Button>
      )}
    </section>
  );
}

