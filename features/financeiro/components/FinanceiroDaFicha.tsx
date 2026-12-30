"use client";

import { useState } from "react";
import { CircleAlert, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ErroDoBloco } from "@/components/ui/erro-do-bloco";
import { Esqueleto } from "@/components/ui/esqueleto";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { dinheiro, haQuantosDias, nomeDaParcela, ordemNaCobranca } from "@/lib/financeiro";
import { diaBR, diaMes, mesAnoDoDia } from "@/lib/fuso";
import { useCongelado, useParcelasAbertas, useResumoDoContato, type ParcelaDaPessoa } from "../hooks/useFinanceiro";
import { useFinanceiro } from "./contexto";
import Pagamentos from "./FichaPagamentos";
import Servicos from "./FichaServicos";
import NovaCobranca, { type InicioDaCobranca } from "./NovaCobranca";
import { NoLugar } from "./pecas";
import { DiaEmQuadro, NumerosDoContato } from "./PecasDaFicha";
import RegistrarPagamento from "./RegistrarPagamento";

export const PARTES_DO_FINANCEIRO = ["a_receber", "servicos", "pagamentos"] as const;
export type ParteDoFinanceiro = (typeof PARTES_DO_FINANCEIRO)[number];

/** The payment being recorded; without the installment, the first open one of the charge. */
export interface Pagando {
  cobrancaId: number;
  parcelaId?: number;
  /** Tells one opening from the next. */
  vez?: number;
}

/** The new charge being filled; `vez` tells one opening from the next. */
export interface NovaNoLugar {
  inicio: InicioDaCobranca;
  vez: number;
}

const MESES_A_VISTA = 3;
const capitalizar = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/**
 * The "Financeiro" tab of the contact card: the whole customer sheet without a sheet. What to receive by
 * date, the services and the payments; the payment and the new charge open in place.
 */
export default function FinanceiroDaFicha({
  phone,
  nome,
  ver,
  setVer,
  aberta,
  pagando,
  setPagando,
  nova,
  onNova,
  onFecharNova,
  onSujo,
}: {
  phone: string;
  nome: string | null;
  ver: ParteDoFinanceiro;
  setVer: (v: ParteDoFinanceiro) => void;
  /** The charge that comes open in "Por serviço". */
  aberta: number | null;
  pagando: Pagando | null;
  setPagando: (p: Pagando | null) => void;
  nova: NovaNoLugar | null;
  onNova: () => void;
  onFecharNova: () => void;
  onSujo: (sujo: boolean) => void;
}) {
  const { fonte, leitura } = useFinanceiro();
  const numeros = useResumoDoContato(fonte, phone);
  if (nova) {
    return (
      <NoLugar voltar="Voltar ao financeiro" onSujo={onSujo}>
        <div data-slot="ficha-financeiro-aba">
          <NovaCobranca key={nova.vez} inicio={{ contato: { phone, nome }, ...nova.inicio }} onFechar={onFecharNova} />
        </div>
      </NoLugar>
    );
  }
  const formulario = pagando && (
    <NoLugar onSujo={onSujo}>
      <RegistrarPagamento key={`${pagando.cobrancaId}:${pagando.parcelaId}:${pagando.vez}`} cobrancaId={pagando.cobrancaId} parcelaId={pagando.parcelaId} onFechar={() => setPagando(null)} />
    </NoLugar>
  );
  return (
    <div className="flex flex-col gap-5" data-slot="ficha-financeiro-aba">
      {numeros.data ? (
        <NumerosDoContato
          numeros={numeros.data}
          acao={
            !leitura && (
              <Button variant="outline" size="primary" className="max-md:h-11" onClick={onNova}>
                <Plus size={15} />
                Nova cobrança
              </Button>
            )
          }
        />
      ) : numeros.isError ? (
        <ErroDoBloco frase="Não deu para carregar o financeiro." aoTentar={() => void numeros.refetch()} tentando={numeros.isFetching} />
      ) : (
        <Esqueleto forma="bloco" className="h-24" />
      )}
      {leitura && <p className="text-apoio text-ink-2">Conta em modo de leitura: nada muda até regularizar.</p>}
      <Tabs value={ver} onValueChange={(v) => setVer(v as ParteDoFinanceiro)}>
        <TabsList aria-label="Financeiro da pessoa" className="grid grid-cols-3 gap-0.5 rounded-lg bg-[var(--chip-bg)] p-[3px]">
          <TabsTrigger variant="bandeja" value="a_receber">
            A receber
          </TabsTrigger>
          <TabsTrigger variant="bandeja" value="servicos">
            Por serviço
          </TabsTrigger>
          <TabsTrigger variant="bandeja" value="pagamentos">
            Pagamentos
          </TabsTrigger>
        </TabsList>
      </Tabs>
      {ver === "a_receber" ? (
        <AReceberDaPessoa phone={phone} saldo={numeros.data?.saldo ?? (numeros.isError ? null : undefined)} pagando={pagando} setPagando={setPagando} formulario={formulario} />
      ) : ver === "servicos" ? (
        <Servicos
          key={aberta ?? "primeira"}
          phone={phone}
          aberta={aberta}
          encerrados
          onPagar={(cobrancaId, parcelaId) => setPagando({ cobrancaId, parcelaId })}
          pagamento={pagando?.parcelaId ? { cobrancaId: pagando.cobrancaId, parcelaId: pagando.parcelaId, formulario } : null}
        />
      ) : (
        <Pagamentos de={{ phone }} podeAgir={!leitura} />
      )}
    </div>
  );
}

const nomeDa = ({ cobranca, parcela }: ParcelaDaPessoa) => nomeDaParcela(parcela.tipo, ...ordemNaCobranca(cobranca.parcelas, parcela));
const dataDe = (dia: string, hoje: string) => (dia.slice(0, 4) === hoje.slice(0, 4) ? diaMes(dia) : diaBR(dia));

function AReceberDaPessoa({
  phone,
  saldo,
  pagando,
  setPagando,
  formulario,
}: {
  phone: string;
  /** Undefined on the way, null when it could not be read. */
  saldo: number | null | undefined;
  pagando: Pagando | null;
  setPagando: (p: Pagando) => void;
  formulario: React.ReactNode;
}) {
  const { fonte, hoje, leitura } = useFinanceiro();
  const { q, abertas: lidas, completa: leu } = useParcelasAbertas(fonte, phone, saldo);
  const [todos, setTodos] = useState(false);
  // Held from the first complete read with the form open, until it closes.
  const [segura, setSegura] = useState(false);
  if (segura !== (!!pagando && (segura || leu))) setSegura(!segura);
  const abertas = useCongelado(lidas, segura ? 1 : null);
  const completa = leu || segura;
  if (q.isError && !q.itens.length) {
    return <ErroDoBloco frase="Não deu para carregar o que falta receber." aoTentar={() => void q.refetch()} tentando={q.isFetching} />;
  }
  if (!completa) {
    if (q.isFetchNextPageError) {
      return <ErroDoBloco frase="Não deu para carregar o que falta receber." aoTentar={() => void q.fetchNextPage()} tentando={q.isFetchingNextPage} />;
    }
    return <Esqueleto forma="bloco" className="h-40" />;
  }
  if (!abertas.length && !formulario) {
    return <p className="text-apoio text-ink-2">Nada a receber desta pessoa. O que ela já pagou está em Pagamentos.</p>;
  }
  // The row under which the payment form is open.
  const alvo = pagando && abertas.find((x) => (pagando.parcelaId ? x.parcela.id === pagando.parcelaId : x.cobranca.id === pagando.cobrancaId))?.parcela.id;
  const receber = (x: ParcelaDaPessoa) => setPagando({ cobrancaId: x.cobranca.id, parcelaId: x.parcela.id });
  const [antiga, ...outras] = abertas.filter((x) => x.parcela.vencimento < hoje);
  const meses = new Map<string, ParcelaDaPessoa[]>();
  for (const x of abertas) {
    if (x.parcela.vencimento < hoje) continue;
    const mes = x.parcela.vencimento.slice(0, 7);
    meses.set(mes, [...(meses.get(mes) ?? []), x]);
  }
  const alvoNoMes = [...meses.values()].findIndex((xs) => xs.some((x) => x.parcela.id === alvo));
  const visiveis = todos || alvoNoMes >= MESES_A_VISTA ? meses.size : MESES_A_VISTA;
  const linha = (x: ParcelaDaPessoa) => (
    <LinhaAReceber key={x.parcela.id} x={x} onReceber={leitura || alvo === x.parcela.id ? undefined : () => receber(x)}>
      {alvo === x.parcela.id && formulario}
    </LinhaAReceber>
  );
  return (
    <div className="flex flex-col gap-6">
      {/* The installment is not in the list any more: the form itself says why. */}
      {!alvo && formulario}
      {antiga && (
        <section className="flex flex-col gap-3" aria-label="Atrasado" data-financeiro="atrasado">
          <div className="rounded-xl border border-danger-line bg-danger-surface p-4">
            <p className="flex items-center gap-1.5 text-legenda font-semibold tabular-nums text-danger-ink">
              <CircleAlert size={14} aria-hidden />
              Venceu {haQuantosDias(antiga.parcela.vencimento, hoje)}, em {dataDe(antiga.parcela.vencimento, hoje)}
            </p>
            <p className="mt-1.5 text-numero tabular-nums text-danger-ink">{dinheiro(antiga.parcela.saldo)}</p>
            <p className="break-words text-corpo font-semibold">{antiga.cobranca.descricao}</p>
            <p className="text-apoio tabular-nums">
              {nomeDa(antiga)}
              {antiga.parcela.pago > 0 && `, já pagou ${dinheiro(antiga.parcela.pago)} de ${dinheiro(antiga.parcela.pago + antiga.parcela.saldo)}`}
            </p>
            {!leitura && alvo !== antiga.parcela.id && (
              <Button size="field" className="mt-3 h-11 w-full justify-center" onClick={() => receber(antiga)}>
                Receber {dinheiro(antiga.parcela.saldo)}
              </Button>
            )}
          </div>
          {alvo === antiga.parcela.id && formulario}
          {outras.length > 0 && <ul className="flex flex-col divide-y divide-line-soft">{outras.map(linha)}</ul>}
        </section>
      )}
      {[...meses].slice(0, visiveis).map(([mes, linhas]) => (
        <section key={mes} data-financeiro="mes">
          <h3 className="flex items-baseline justify-between gap-3 text-apoio font-semibold text-ink-2">
            {capitalizar(mesAnoDoDia(`${mes}-01`))}
            <span className="tabular-nums">{dinheiro(linhas.reduce((s, x) => s + x.parcela.saldo, 0))}</span>
          </h3>
          <ul className="mt-1 flex flex-col divide-y divide-line-soft">{linhas.map(linha)}</ul>
        </section>
      ))}
      {meses.size > visiveis && (
        <Button variant="outline" size="control" className="self-start max-md:h-11" onClick={() => setTodos(true)}>
          Ver mais {meses.size - visiveis} {meses.size - visiveis === 1 ? "mês" : "meses"}
        </Button>
      )}
    </div>
  );
}

function LinhaAReceber({ x, onReceber, children }: { x: ParcelaDaPessoa; onReceber?: () => void; children?: React.ReactNode }) {
  const { hoje } = useFinanceiro();
  const { parcela: p, cobranca: c } = x;
  const atrasada = p.vencimento < hoje;
  return (
    <li className="py-2.5" data-financeiro="a-receber">
      <div className="flex items-center gap-3">
        <DiaEmQuadro dia={p.vencimento} tom={atrasada ? "perigo" : "neutro"} />
        <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-3">
          <div className="min-w-0 flex-1 basis-28">
            <p className="line-clamp-2 break-words text-corpo font-semibold">{c.descricao}</p>
            <p className="text-legenda tabular-nums text-ink-3">
              {nomeDa(x)}
              {atrasada && <span className="text-danger-ink">, venceu {haQuantosDias(p.vencimento, hoje)}</span>}
              {p.pago > 0 && `, já pagou ${dinheiro(p.pago)} de ${dinheiro(p.pago + p.saldo)}`}
            </p>
          </div>
          <span className="whitespace-nowrap text-corpo font-semibold tabular-nums">{dinheiro(p.saldo)}</span>
        </div>
        {onReceber && (
          <Button variant="outline" size="control" className="max-md:h-11" onClick={onReceber}>
            Receber
          </Button>
        )}
      </div>
      {children && <div className="mt-3">{children}</div>}
    </li>
  );
}
