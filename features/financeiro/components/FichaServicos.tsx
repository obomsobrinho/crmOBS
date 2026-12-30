"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ErroDoBloco } from "@/components/ui/erro-do-bloco";
import {
  ROTULO_DO_ESTADO,
  chaveDoServico,
  dinheiro,
  ehCortesia,
  estadoDaParcela,
  exitoAguardado,
  haQuantosDias,
  ordemNaCobranca,
  parcelasNaOrdem,
  rotuloDaParcela,
  rotuloDoExito,
} from "@/lib/financeiro";
import { diaBR, diaMes } from "@/lib/fuso";
import { cn } from "@/lib/utils";
import type { Lancamento } from "../api/fonte";
import { useCongelado, useLancamentos } from "../hooks/useFinanceiro";
import AcoesDaCobranca, { type AcaoDaCobranca } from "./AcoesDaCobranca";
import { useFinanceiro } from "./contexto";
import Agendamentos from "./FichaAgendamentos";
import Historico from "./Historico";
import NovaCobranca from "./NovaCobranca";
import { FimDaLista } from "./pecas";

type Pagar = (cobrancaId: number, parcelaId: number) => void;

/** The payment form, opened under the installment it receives. */
export interface PagamentoNoLugar {
  parcelaId: number;
  formulario: React.ReactNode;
}

/**
 * The services of the contact, one box each. `encerrados` puts the settled, free and canceled ones in a
 * group of their own, closed, after what is still owed (the tabbed contact card).
 */
export default function Servicos({
  phone,
  aberta,
  onPagar,
  pagamento,
  encerrados: agrupa = false,
}: {
  phone: string;
  /** The charge that comes open; null opens the first one. */
  aberta: number | null;
  onPagar: Pagar;
  pagamento?: PagamentoNoLugar | null;
  encerrados?: boolean;
}) {
  const { fonte } = useFinanceiro();
  const q = useLancamentos(fonte, phone);
  // The charge being paid stays, as it was, when a reread drops it: its form is in it.
  const recebendo = (c: Lancamento) => !!pagamento && c.parcelas.some((p) => p.id === pagamento.parcelaId);
  const presa = useCongelado(q.itens.find(recebendo), !!pagamento);
  const itens = pagamento && presa && !q.itens.some((c) => c.id === presa.id) ? [...q.itens, presa] : q.itens;
  const [abertos, setAbertos] = useState<Record<number, boolean>>({});
  const [corrigidas, setCorrigidas] = useState(false);
  const [verEncerrados, setVerEncerrados] = useState(false);
  // Above the list: a reread that hides the replaced row never takes the dialog away.
  const [corrigindo, setCorrigindo] = useState<Lancamento | null>(null);
  const achado = itens.find((c) => c.id === aberta);
  // A replaced charge sends to the one that took its place.
  const alvo = achado?.substituidaPor ?? aberta;
  const achada = alvo === null || itens.some((c) => c.id === alvo);
  const { hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage } = q;
  // An older charge is further down: keep reading pages until its row exists.
  useEffect(() => {
    if (!achada && hasNextPage && !isFetchingNextPage && !isFetchNextPageError) void fetchNextPage();
  }, [achada, hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage]);
  // Once, when the row the sheet was opened from appears, and only when it starts off screen: the
  // balance stays on top otherwise.
  const rolou = useRef(false);
  const trazer = useCallback((el: HTMLLIElement | null) => {
    if (!el || rolou.current) return;
    rolou.current = true;
    if (el.getBoundingClientRect().top > window.innerHeight - 80) el.scrollIntoView({ block: "start" });
  }, []);

  if (q.isError && !itens.length) {
    return <ErroDoBloco frase="Não deu para carregar os serviços." aoTentar={() => void q.refetch()} tentando={q.isFetching} />;
  }
  if (q.isPending) return <p className="text-apoio text-ink-3">Carregando…</p>;
  const substituidas = itens.filter((c) => c.substituidaPor !== null).length;
  const visiveis = itens.filter((c) => corrigidas || c.substituidaPor === null || c.id === presa?.id);
  const vivo = (c: Lancamento) => !agrupa || c.id === presa?.id || c.saldo > 0 || (!c.canceladaEm && exitoAguardado(c) !== null);
  const vivos = visiveis.filter(vivo);
  // What falls due first, first: the late one is on top.
  const vence = (c: Lancamento) => parcelasNaOrdem(c.parcelas).find((p) => p.saldo > 0)?.vencimento ?? "9999";
  if (agrupa) vivos.sort((a, b) => vence(a).localeCompare(vence(b)));
  const fechados = visiveis.filter((c) => !vivo(c));
  const mostraFechados = verEncerrados || fechados.some((c) => c.id === alvo);
  const cartao = (c: Lancamento, primeiro: boolean) => {
    // With the payment open in it, the card stays open.
    const aberto = c.id === presa?.id || (abertos[c.id] ?? (alvo === null ? primeiro : c.id === alvo));
    return (
      <CartaoDoServico
        key={c.id}
        ref={c.id === alvo ? trazer : undefined}
        lancamento={c}
        aberto={aberto}
        alternar={() => setAbertos((a) => ({ ...a, [c.id]: !aberto }))}
        onCorrigir={() => setCorrigindo(c)}
        onPagar={onPagar}
        pagamento={c.id === presa?.id ? pagamento : null}
      />
    );
  };
  return (
    <>
      {vivos.length > 0 ? (
        <ul className="flex flex-col gap-2.5">{vivos.map((c, i) => cartao(c, i === 0))}</ul>
      ) : (
        agrupa && !q.hasNextPage && <p className="text-apoio text-ink-2">Nenhum serviço em aberto.</p>
      )}
      {fechados.length > 0 && (
        <section className="flex flex-col gap-2.5" data-financeiro="encerrados">
          <Button variant="ghost" size="control" className="-ml-2 self-start max-md:h-11" aria-expanded={mostraFechados} onClick={() => setVerEncerrados(!mostraFechados)}>
            <ChevronRight size={15} className={cn("transition-transform", mostraFechados && "rotate-90")} aria-hidden />
            Encerrados ({fechados.length}
            {q.hasNextPage ? "+" : ""})
            <span className="font-normal text-ink-3 max-sm:hidden">quitados, cortesias e cancelados</span>
          </Button>
          {mostraFechados && <ul className="flex flex-col gap-2.5">{fechados.map((c) => cartao(c, false))}</ul>}
        </section>
      )}
      {substituidas > 0 && (!agrupa || mostraFechados) && (
        <Button variant="link-discreto" size="link" className="self-start max-md:h-11" aria-pressed={corrigidas} onClick={() => setCorrigidas(!corrigidas)}>
          {corrigidas ? "Esconder as corrigidas" : `Mostrar corrigidas (${substituidas})`}
        </Button>
      )}
      <FimDaLista q={q} />
      {corrigindo && (
        <NovaCobranca corrigir={corrigindo} onFechar={() => setCorrigindo(null)} onSalvar={(novo) => setAbertos((a) => ({ ...a, [novo]: true }))} />
      )}
    </>
  );
}

/** One service (charge): its name, what is missing and the total; open, the parts and the appointments. */
export function CartaoDoServico({
  lancamento: c,
  aberto,
  alternar,
  onCorrigir,
  onPagar,
  pagamento,
  ref,
}: {
  lancamento: Lancamento;
  aberto: boolean;
  alternar: () => void;
  onCorrigir: () => void;
  onPagar: Pagar;
  pagamento?: PagamentoNoLugar | null;
  ref?: React.Ref<HTMLLIElement>;
}) {
  const { dono, leitura, hoje } = useFinanceiro();
  const [acao, setAcao] = useState<AcaoDaCobranca | null>(null);
  const cortesia = !c.canceladaEm && ehCortesia(c);
  const corrigida = c.substituidaPor !== null;
  const viva = !c.canceladaEm && !c.anonimizadaEm;
  const age = viva && !leitura;
  const exitoTravado = c.parcelas.some((p) => p.tipo === "exito" && !p.canceladaEm && (p.pago > 0 || p.renegociado > 0));
  const resumo = corrigida
    ? "Corrigida"
    : c.canceladaEm
      ? "Cancelada"
      : c.saldo > 0
        ? `Falta ${dinheiro(c.saldo)}`
        : c.pago > 0
          ? "Quitado"
          : cortesia
            ? "Cortesia"
            : (exitoAguardado(c) ?? "Sem saldo");
  const aberta = viva ? parcelasNaOrdem(c.parcelas).find((p) => p.saldo > 0) : undefined;
  const proxima = aberta && proximaDoServico(rotuloDaParcela(aberta.tipo, ...ordemNaCobranca(c.parcelas, aberta)), aberta.vencimento, hoje);
  // Items only when they say something the name and the total do not.
  const detalha = c.itens.length > 1 || c.desconto > 0 || (c.itens.length === 1 && chaveDoServico(c.itens[0].nome) !== chaveDoServico(c.descricao));

  return (
    <li ref={ref} className="rounded-xl border border-line" data-financeiro="cartao" data-aberto={aberto ? "sim" : undefined}>
      <Button variant="linha" size="none" className="flex w-full flex-col items-stretch gap-2.5 rounded-xl px-3.5 py-3 text-left" aria-expanded={aberto} onClick={alternar}>
        <span className="flex w-full items-center gap-2.5">
          <span className="flex min-w-0 flex-1 flex-col items-start">
            <span className={cn("line-clamp-2 w-full whitespace-normal break-words text-cartao", !viva && "text-ink-3")}>{c.descricao}</span>
            {proxima && (
              <span className={cn("text-legenda font-normal tabular-nums", proxima.atrasada ? "text-danger-ink" : "text-ink-3")}>{proxima.texto}</span>
            )}
          </span>
          <span className="flex shrink-0 flex-col items-end tabular-nums">
            <span className={cn("text-apoio font-semibold", c.saldo === 0 && "text-ink-2")}>{resumo}</span>
            {c.total > 0 && (
              <span className="text-legenda font-normal text-ink-3">
                {c.saldo > 0 && "de "}
                {dinheiro(c.total)}
              </span>
            )}
          </span>
          <ChevronRight size={16} className={cn("shrink-0 text-ink-3 transition-transform", aberto && "rotate-90")} aria-hidden />
        </span>
        {c.saldo > 0 && <TracosDasParcelas lancamento={c} />}
      </Button>

      {aberto && (
        <div className="flex flex-col gap-4 px-3.5 pb-3.5 pt-1">
          {(detalha || c.referencia) && (
            <div className="flex flex-col gap-0.5 text-apoio">
              {c.referencia && <p className="text-legenda text-ink-3">Referência: {c.referencia}</p>}
              {detalha && (
                <ul className="flex flex-col gap-0.5" data-financeiro="servicos">
                  {c.itens.map((i, n) => (
                    <li key={n} className="flex items-baseline justify-between gap-3">
                      <span className="min-w-0 break-words">{i.nome}</span>
                      <span className="shrink-0 tabular-nums">{dinheiro(i.valor)}</span>
                    </li>
                  ))}
                </ul>
              )}
              {c.desconto > 0 && (
                <dl className="flex flex-col gap-0.5 border-t border-line-soft pt-1" data-financeiro="conta-do-servico">
                  <Total rotulo="Desconto" valor={`- ${dinheiro(c.desconto)}`} />
                  <Total rotulo="Total" valor={dinheiro(c.total)} />
                </dl>
              )}
              {c.desconto > 0 && c.descontoMotivo && <p className="text-legenda text-ink-3">Motivo do desconto: {c.descontoMotivo}</p>}
            </div>
          )}
          {cortesia && <p className="text-legenda text-ink-2">Cortesia: nada a receber.</p>}
          {corrigida ? (
            <p className="text-legenda text-ink-2">Cobrança corrigida: vale a que entrou no lugar.</p>
          ) : (
            c.canceladaEm && <p className="text-legenda text-ink-2">Cobrança cancelada. Motivo: {c.motivoCancelamento ?? "não informado"}.</p>
          )}
          {c.anonimizadaEm && <p className="text-legenda text-ink-2">O contato foi apagado: esta cobrança não muda mais.</p>}

          {c.exitoPercentual !== null && c.exitoSituacao && (
            <div className="flex flex-col gap-2" data-financeiro="exito-ficha">
              <p className="text-apoio">{rotuloDoExito(c.exitoPercentual, c.exitoSituacao)}</p>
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

          {c.parcelas.length > 0 && <Parcelas lancamento={c} onPagar={age ? onPagar : undefined} pagamento={pagamento} />}
          <Agendamentos lancamento={c} />
          {dono && (
            <div className="flex flex-wrap items-center gap-x-1 gap-y-1">
              {age && <Alterar lancamento={c} onCorrigir={onCorrigir} onAcao={setAcao} />}
              <Historico cobrancaId={c.id} />
            </div>
          )}
        </div>
      )}
      {acao && <AcoesDaCobranca cobrancaId={c.id} acao={acao} onFechar={() => setAcao(null)} />}
    </li>
  );
}

/** "Próxima vence 19/01/2027", or "2 de 4 venceu há 12 dias" when it is late. */
function proximaDoServico(rotulo: string, vencimento: string, hoje: string): { texto: string; atrasada: boolean } {
  if (vencimento < hoje) return { atrasada: true, texto: `${rotulo ? `${rotulo} venceu` : "Venceu"} ${haQuantosDias(vencimento, hoje)}` };
  if (vencimento === hoje) return { atrasada: false, texto: "Próxima vence hoje" };
  return { atrasada: false, texto: `Próxima vence ${vencimento.slice(0, 4) === hoje.slice(0, 4) ? diaMes(vencimento) : diaBR(vencimento)}` };
}

function Total({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-ink-2">{rotulo}</dt>
      <dd className="font-semibold tabular-nums">{valor}</dd>
    </div>
  );
}

/** One mark per live installment: paid, late or still to come. The sentence above it says the same. */
function TracosDasParcelas({ lancamento: c }: { lancamento: Lancamento }) {
  const { hoje } = useFinanceiro();
  const vivas = parcelasNaOrdem(c.parcelas).filter((p) => p.saldo > 0 || p.pago > 0);
  if (vivas.length > 36) return null;
  return (
    <span aria-hidden className="flex gap-[3px]" data-financeiro="tracos">
      {vivas.map((p) => {
        const estado = estadoDaParcela(p, hoje);
        return (
          <span
            key={p.id}
            className={cn("h-2 min-w-0 flex-1 rounded-sm", estado === "paga" ? "bg-ok" : estado === "atrasada" ? "bg-danger" : "a-vencer")}
          />
        );
      })}
    </span>
  );
}

/** More paid installments than this at the start become one line. */
const PAGAS_A_VISTA = 2;

function Parcelas({ lancamento: c, onPagar, pagamento }: { lancamento: Lancamento; onPagar?: Pagar; pagamento?: PagamentoNoLugar | null }) {
  const { hoje } = useFinanceiro();
  const [todas, setTodas] = useState(false);
  const ordenadas = parcelasNaOrdem(c.parcelas);
  const primeiraAberta = ordenadas.findIndex((p) => estadoDaParcela(p, hoje) !== "paga");
  const pagas = primeiraAberta < 0 ? ordenadas.length : primeiraAberta;
  const recolhe = !todas && c.saldo > 0 && pagas > PAGAS_A_VISTA && !ordenadas.slice(0, pagas).some((p) => p.id === pagamento?.parcelaId);
  return (
    <section>
      <h3 className="text-rotulo text-ink-3">Parcelas</h3>
      <ul className="mt-1 flex flex-col divide-y divide-line-soft">
        {recolhe && (
          <li className="flex min-h-11 items-center justify-between gap-3 text-apoio text-ink-3" data-financeiro="pagas">
            <span>
              1 a {pagas} de {ordemNaCobranca(c.parcelas, ordenadas[0])[1]} pagas
            </span>
            <Button variant="ghost" size="chrome" className="max-md:h-11" onClick={() => setTodas(true)}>
              Ver
            </Button>
          </li>
        )}
        {(recolhe ? ordenadas.slice(pagas) : ordenadas).map((p) => {
          const estado = estadoDaParcela(p, hoje);
          const rotulo = rotuloDaParcela(p.tipo, ...ordemNaCobranca(c.parcelas, p)) || "Única";
          const apagada = p.saldo === 0;
          const data = p.vencimento.slice(0, 4) === hoje.slice(0, 4) ? diaMes(p.vencimento) : diaBR(p.vencimento);
          return (
            <li key={p.id} data-financeiro="parcela" data-estado={estado}>
              <div className={cn("flex min-h-11 items-center gap-3 py-1.5 text-apoio", apagada && "text-ink-3")}>
              <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-0.5">
                <span className="w-12 shrink-0">{rotulo}</span>
                <span className="tabular-nums">{data}</span>
                {estado === "atrasada" ? (
                  <Badge variant="estado-perigo">{ROTULO_DO_ESTADO[estado]}</Badge>
                ) : (
                  <span className="text-legenda text-ink-3">{ROTULO_DO_ESTADO[estado]}</span>
                )}
                {p.saldo > 0 && p.saldo < p.valor && <span className="text-legenda tabular-nums text-ink-3">Falta {dinheiro(p.saldo)}</span>}
                {p.desconto > 0 && <span className="text-legenda text-ink-3">Desconto de {dinheiro(p.desconto)}</span>}
              </div>
              <span className={cn("shrink-0 tabular-nums", !apagada && "font-semibold")}>{dinheiro(p.valor)}</span>
              {onPagar && (
                <div className="flex w-[4.5rem] shrink-0 justify-end">
                  {p.saldo > 0 && (
                    <Button variant={estado === "atrasada" ? "brand" : "outline"} size="chrome" className="max-md:h-11" onClick={() => onPagar(c.id, p.id)}>
                      Receber
                    </Button>
                  )}
                </div>
              )}
              </div>
              {pagamento?.parcelaId === p.id && <div className="pb-3">{pagamento.formulario}</div>}
            </li>
          );
        })}
      </ul>
      {/* The installment left the charge: the form itself says why. */}
      {pagamento && !ordenadas.some((p) => p.id === pagamento.parcelaId) && pagamento.formulario}
    </section>
  );
}

/** The changes of a charge (owner): an action that cannot be done is not listed. */
function Alterar({
  lancamento: c,
  onCorrigir,
  onAcao,
}: {
  lancamento: Lancamento;
  onCorrigir: () => void;
  onAcao: (a: AcaoDaCobranca) => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="control" className="-ml-2.5 max-md:h-11">
          Alterar cobrança
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        {c.pago === 0 && <DropdownMenuItem onSelect={onCorrigir}>Corrigir</DropdownMenuItem>}
        {c.saldo > 0 && (
          <>
            <DropdownMenuItem onSelect={() => onAcao({ tipo: "descontar", saldo: c.saldo })}>Dar desconto</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => onAcao({ tipo: "renegociar", aberto: c.saldo })}>Dividir de novo o que falta</DropdownMenuItem>
          </>
        )}
        {c.pago === 0 ? (
          <DropdownMenuItem onSelect={() => onAcao({ tipo: "cancelar" })}>Cancelar cobrança</DropdownMenuItem>
        ) : (
          <p className="px-2 py-1.5 text-legenda text-ink-3">Para cancelar, desfaça os pagamentos antes.</p>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
