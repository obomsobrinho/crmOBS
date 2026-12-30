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
  ordemNaCobranca,
  parcelasNaOrdem,
  rotuloDaParcela,
  rotuloDoExito,
} from "@/lib/financeiro";
import { diaBR, diaMes } from "@/lib/fuso";
import { cn } from "@/lib/utils";
import type { Lancamento } from "../api/fonte";
import { useLancamentos } from "../hooks/useFinanceiro";
import AcoesDaCobranca, { type AcaoDaCobranca } from "./AcoesDaCobranca";
import { useFinanceiro } from "./contexto";
import Agendamentos from "./FichaAgendamentos";
import Historico from "./Historico";
import NovaCobranca from "./NovaCobranca";
import { FimDaLista } from "./pecas";

type Pagar = (cobrancaId: number, parcelaId: number) => void;

/** The services of the contact, split by hairlines: never a card inside a card. */
export default function Servicos({ phone, aberta, onPagar }: { phone: string; aberta: number; onPagar: Pagar }) {
  const { fonte } = useFinanceiro();
  const q = useLancamentos(fonte, phone);
  const [abertos, setAbertos] = useState<Record<number, boolean>>({});
  const [corrigidas, setCorrigidas] = useState(false);
  // Above the list: a reread that hides the replaced row never takes the dialog away.
  const [corrigindo, setCorrigindo] = useState<Lancamento | null>(null);
  const achado = q.itens.find((c) => c.id === aberta);
  // A replaced charge sends to the one that took its place.
  const alvo = achado?.substituidaPor ?? aberta;
  const achada = q.itens.some((c) => c.id === alvo);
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

  if (q.isError && !q.itens.length) {
    return <ErroDoBloco frase="Não deu para carregar os serviços." aoTentar={() => void q.refetch()} tentando={q.isFetching} />;
  }
  if (q.isPending) return <p className="text-apoio text-ink-3">Carregando…</p>;
  const substituidas = q.itens.filter((c) => c.substituidaPor !== null).length;
  return (
    <>
      <ul className="flex flex-col divide-y divide-line-soft">
        {q.itens
          .filter((c) => corrigidas || c.substituidaPor === null)
          .map((c) => {
            const aberto = abertos[c.id] ?? c.id === alvo;
            return (
              <CartaoDoServico
                key={c.id}
                ref={c.id === alvo ? trazer : undefined}
                lancamento={c}
                aberto={aberto}
                alternar={() => setAbertos((a) => ({ ...a, [c.id]: !aberto }))}
                onCorrigir={() => setCorrigindo(c)}
                onPagar={onPagar}
              />
            );
          })}
      </ul>
      {substituidas > 0 && (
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
  ref,
}: {
  lancamento: Lancamento;
  aberto: boolean;
  alternar: () => void;
  onCorrigir: () => void;
  onPagar: Pagar;
  ref?: React.Ref<HTMLLIElement>;
}) {
  const { dono, leitura } = useFinanceiro();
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
  // Items only when they say something the name and the total do not.
  const detalha = c.itens.length > 1 || c.desconto > 0 || (c.itens.length === 1 && chaveDoServico(c.itens[0].nome) !== chaveDoServico(c.descricao));

  return (
    <li ref={ref} data-financeiro="cartao" data-aberto={aberto ? "sim" : undefined}>
      <Button variant="linha" size="linha-alta" className="w-full flex-row items-center gap-2 rounded-md px-1 py-2.5" aria-expanded={aberto} onClick={alternar}>
        <ChevronRight size={16} className={cn("shrink-0 text-ink-3 transition-transform", aberto && "rotate-90")} aria-hidden />
        <span className="flex min-w-0 flex-1 flex-col items-start">
          <span className={cn("line-clamp-2 w-full whitespace-normal break-words text-left text-cartao", !viva && "text-ink-3")}>{c.descricao}</span>
          <span className="text-legenda font-normal tabular-nums text-ink-3">{resumo}</span>
        </span>
        <span className="shrink-0 text-apoio font-semibold tabular-nums">{c.total > 0 ? dinheiro(c.total) : ""}</span>
      </Button>

      {aberto && (
        <div className="flex flex-col gap-4 pb-4 pl-7 pt-1">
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

          {c.parcelas.length > 0 && <Parcelas lancamento={c} onPagar={age ? onPagar : undefined} />}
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

function Total({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-ink-2">{rotulo}</dt>
      <dd className="font-semibold tabular-nums">{valor}</dd>
    </div>
  );
}

function Parcelas({ lancamento: c, onPagar }: { lancamento: Lancamento; onPagar?: Pagar }) {
  const { hoje } = useFinanceiro();
  return (
    <section>
      <h3 className="text-rotulo text-ink-3">Parcelas</h3>
      <ul className="mt-1 flex flex-col divide-y divide-line-soft">
        {parcelasNaOrdem(c.parcelas).map((p) => {
          const estado = estadoDaParcela(p, hoje);
          const rotulo = rotuloDaParcela(p.tipo, ...ordemNaCobranca(c.parcelas, p)) || "Única";
          const apagada = p.saldo === 0;
          const data = p.vencimento.slice(0, 4) === hoje.slice(0, 4) ? diaMes(p.vencimento) : diaBR(p.vencimento);
          return (
            <li key={p.id} className={cn("flex min-h-11 items-center gap-3 py-1.5 text-apoio", apagada && "text-ink-3")} data-financeiro="parcela" data-estado={estado}>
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
                    <Button variant="ghost" size="chrome" className="max-md:h-11" onClick={() => onPagar(c.id, p.id)}>
                      Receber
                    </Button>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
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
