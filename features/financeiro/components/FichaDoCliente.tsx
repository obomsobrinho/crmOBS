"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { MessagesSquare, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { AreaRolavel } from "@/components/ui/dissolver-rolagem";
import { ErroDoBloco } from "@/components/ui/erro-do-bloco";
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { dinheiro, estadoDaParcela, ordemNaCobranca, parcelasNaOrdem, rotuloDaParcela, rotuloDoAtraso } from "@/lib/financeiro";
import { diaBR, diaMes } from "@/lib/fuso";
import { prettyPhone } from "@/lib/format";
import type { Lancamento, Parcela } from "../api/fonte";
import { useAbertoDoContato, useLancamento, useLancamentos, useResumoDoContato } from "../hooks/useFinanceiro";
import { FaixaDeErro, useFinanceiro } from "./contexto";
import Pagamentos from "./FichaPagamentos";
import Servicos, { CartaoDoServico } from "./FichaServicos";
import { nomeNaTela } from "./pecas";
import RegistrarPagamento from "./RegistrarPagamento";

/**
 * The customer sheet (docs/plano-financeiro-tabelas.md, 4 and 8): who, how much is missing, the one
 * thing to do now, then the services and the payments. `cobrancaId` is the charge it was opened from:
 * its service comes open and in view.
 */
export default function FichaDoCliente({ cobrancaId, onFechar }: { cobrancaId: number | null; onFechar: () => void }) {
  const painel = useRef<HTMLDivElement>(null);
  return (
    <Sheet open={cobrancaId !== null} onOpenChange={(v) => !v && onFechar()}>
      <SheetContent
        ref={painel}
        data-financeiro="ficha"
        aria-describedby={undefined}
        // The sheet itself takes the focus: no control lights up on opening, and the sheet draws no ring.
        className="outline-hidden focus-visible:outline-none!"
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          painel.current?.focus();
        }}
      >
        {cobrancaId !== null && <Conteudo key={cobrancaId} id={cobrancaId} />}
      </SheetContent>
    </Sheet>
  );
}

function Fechar() {
  return (
    <SheetClose asChild>
      <Button variant="ghost" size="icon-control" className="shrink-0 max-md:size-11" aria-label="Fechar">
        <X size={18} />
      </Button>
    </SheetClose>
  );
}

function Conteudo({ id }: { id: number }) {
  const { fonte } = useFinanceiro();
  const q = useLancamento(fonte, id);
  if (!q.data) {
    return (
      <div className="p-6">
        <div className="flex items-center justify-between gap-3">
          <SheetTitle>Cobrança</SheetTitle>
          <Fechar />
        </div>
        {q.isError ? (
          <ErroDoBloco frase="Não deu para abrir a cobrança." aoTentar={() => void q.refetch()} tentando={q.isFetching} />
        ) : (
          <p className="mt-3 text-apoio text-ink-3">{q.data === null ? "Cobrança não encontrada." : "Carregando…"}</p>
        )}
      </div>
    );
  }
  return q.data.phone ? <DoCliente phone={q.data.phone} aberta={q.data} /> : <SemContato lancamento={q.data} />;
}

/** A deleted contact has no history to group: only this charge, with nothing left to change. */
function SemContato({ lancamento }: { lancamento: Lancamento }) {
  const [aba, setAba] = useState("servicos");
  const { hoje } = useFinanceiro();
  const atrasadas = lancamento.parcelas.filter((p) => estadoDaParcela(p, hoje) === "atrasada").length;
  return (
    <Ficha atrasadas={atrasadas} nome={nomeNaTela(lancamento.contatoNome, null)} phone={null} numeros={lancamento} aba={aba} setAba={setAba}>
      {aba === "servicos" ? (
        <ul className="flex flex-col">
          {/* A deleted contact's charge: nothing to correct. */}
          <CartaoDoServico lancamento={lancamento} aberto alternar={() => {}} onCorrigir={() => {}} onPagar={() => {}} />
        </ul>
      ) : (
        <Pagamentos de={{ cobrancaId: lancamento.id }} podeAgir={false} />
      )}
    </Ficha>
  );
}

function DoCliente({ phone, aberta }: { phone: string; aberta: Lancamento }) {
  const { fonte, leitura } = useFinanceiro();
  const resumo = useResumoDoContato(fonte, phone);
  const aberto = useAbertoDoContato(fonte, phone);
  const atrasadas = aberto.data?.linhas.reduce((s, l) => s + l.atrasadas, 0) ?? 0;
  const [aba, setAba] = useState("servicos");
  const [pagando, setPagando] = useState<{ cobrancaId: number; parcelaId: number } | null>(null);
  return (
    <Ficha
      nome={nomeNaTela(aberta.contatoNome, phone)}
      phone={phone}
      numeros={resumo.data}
      atrasadas={atrasadas}
      aba={aba}
      setAba={setAba}
      principal={
        !leitura && (
          <ProximoPagamento phone={phone} aberta={aberta.id} emAberto={resumo.data?.saldo ?? 0} onPagar={(cobrancaId, parcelaId) => setPagando({ cobrancaId, parcelaId })} />
        )
      }
    >
      {aba === "servicos" ? (
        <Servicos phone={phone} aberta={aberta.id} onPagar={(cobrancaId, parcelaId) => setPagando({ cobrancaId, parcelaId })} />
      ) : (
        <Pagamentos de={{ phone }} podeAgir={!leitura} />
      )}
      {pagando && <RegistrarPagamento {...pagando} onFechar={() => setPagando(null)} />}
    </Ficha>
  );
}

const porVencimento = (a: { p: Parcela }, b: { p: Parcela }) => a.p.vencimento.localeCompare(b.p.vencimento) || a.p.id - b.p.id;

/**
 * THE one primary button of the sheet: the next installment with a balance of the service the sheet was
 * opened from, else the oldest open one of the contact. Nothing when nothing is open.
 */
function ProximoPagamento({
  phone,
  aberta,
  emAberto,
  onPagar,
}: {
  phone: string;
  aberta: number;
  /** The contact's whole open balance: older services are read until all of it is in hand. */
  emAberto: number;
  onPagar: (cobrancaId: number, parcelaId: number) => void;
}) {
  const { fonte, hoje } = useFinanceiro();
  const q = useLancamentos(fonte, phone);
  // A replaced charge sends to the one that took its place.
  const alvo = q.itens.find((c) => c.id === aberta)?.substituidaPor ?? aberta;
  const abertas = q.itens.flatMap((c) => c.parcelas.filter((p) => p.saldo > 0).map((p) => ({ c, p })));
  const doAlvo = abertas.filter((x) => x.c.id === alvo);
  const carregado = abertas.reduce((s, x) => s + x.p.saldo, 0);
  const falta = !doAlvo.length && carregado < emAberto;
  const { hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage } = q;
  useEffect(() => {
    if (falta && hasNextPage && !isFetchingNextPage && !isFetchNextPageError) void fetchNextPage();
  }, [falta, hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage]);
  const proxima = [...(doAlvo.length ? doAlvo : falta && hasNextPage ? [] : abertas)].sort(porVencimento)[0];
  if (!proxima) return null;
  const { c, p } = proxima;
  const ordem = rotuloDaParcela(p.tipo, ...ordemNaCobranca(parcelasNaOrdem(c.parcelas), p));
  const data = p.vencimento.slice(0, 4) === hoje.slice(0, 4) ? diaMes(p.vencimento) : diaBR(p.vencimento);
  const quando = p.vencimento < hoje ? `venceu ${data}` : p.vencimento === hoje ? "vence hoje" : `vence ${data}`;
  return (
    <div className="flex flex-col gap-1.5" data-financeiro="principal">
      <Button size="field" className="justify-center self-start px-5 max-sm:h-11 max-sm:self-stretch" onClick={() => onPagar(c.id, p.id)}>
        Registrar pagamento
      </Button>
      {/* Only the service name is cut: the installment and the date are always read. */}
      <p className="flex min-w-0 gap-1 text-legenda text-ink-3" title={c.descricao}>
        <span className="truncate">{c.descricao}</span>
        <span className="shrink-0">· {[ordem, quando].filter(Boolean).join(" · ")}</span>
      </p>
    </div>
  );
}

function Ficha({
  nome,
  phone,
  numeros,
  atrasadas,
  aba,
  setAba,
  principal,
  children,
}: {
  nome: string;
  phone: string | null;
  numeros?: { total: number; pago: number; saldo: number; atrasado: number };
  /** Late installments behind `numeros.atrasado`. */
  atrasadas: number;
  aba: string;
  setAba: (v: string) => void;
  principal?: React.ReactNode;
  children: React.ReactNode;
}) {
  const { leitura } = useFinanceiro();
  return (
    <AreaRolavel className="min-h-0 flex-1">
      <div className="flex flex-col gap-6 p-6 max-sm:p-4">
        <header className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <SheetTitle className="line-clamp-2 break-words">{nome}</SheetTitle>
            <SheetDescription className="sr-only">Serviços e pagamentos</SheetDescription>
            {phone && <p className="text-apoio text-ink-3">{prettyPhone(phone)}</p>}
          </div>
          {phone && (
            <Button variant="outline" size="control" className="shrink-0 max-md:h-11 max-sm:min-w-11 max-sm:justify-center" asChild>
              <Link href={`/inbox/${encodeURIComponent(phone)}`} title="Abrir conversa">
                <MessagesSquare size={15} />
                <span className="max-sm:sr-only">Abrir conversa</span>
              </Link>
            </Button>
          )}
          <Fechar />
        </header>

        <div className="flex flex-col gap-4">
          <Saldo numeros={numeros} atrasadas={atrasadas} />
          {principal}
          {leitura && <p className="text-apoio text-ink-2">Conta em modo de leitura: nada muda até regularizar.</p>}
          <FaixaDeErro />
        </div>

        <div className="flex flex-col gap-2">
          <Tabs value={aba} onValueChange={setAba}>
            <TabsList variant="filtro" className="justify-start gap-5 border-b border-line">
              <TabsTrigger variant="filtro" value="servicos">
                Serviços
              </TabsTrigger>
              <TabsTrigger variant="filtro" value="pagamentos">
                Pagamentos
              </TabsTrigger>
            </TabsList>
          </Tabs>
          {children}
        </div>
      </div>
    </AreaRolavel>
  );
}

/** ONE leading number: what is missing. No box, no bar. */
function Saldo({ numeros, atrasadas }: { numeros?: { total: number; pago: number; saldo: number; atrasado: number }; atrasadas: number }) {
  if (!numeros) return <p className="h-[76px] text-apoio text-ink-3" data-financeiro="numeros">Carregando…</p>;
  const { total, pago, saldo, atrasado } = numeros;
  if (saldo === 0) {
    return (
      <div data-financeiro="numeros">
        <p className={total > 0 ? "text-cartao text-ok-ink" : "text-cartao text-ink-2"}>{total > 0 ? "Tudo pago" : "Nada a receber"}</p>
        {total > 0 && <p className="text-numero tabular-nums">{dinheiro(total)}</p>}
      </div>
    );
  }
  return (
    <div data-financeiro="numeros">
      <p className="text-rotulo text-ink-3">Falta</p>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <p className="break-words text-numero tabular-nums">{dinheiro(saldo)}</p>
        {atrasado > 0 && <Badge variant="estado-perigo">{rotuloDoAtraso(atrasado, atrasadas)}</Badge>}
      </div>
      <p className="text-apoio tabular-nums text-ink-3">
        {dinheiro(pago)} pagos de {dinheiro(total)}
      </p>
    </div>
  );
}
