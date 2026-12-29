"use client";

import { useState } from "react";
import { Amostra, AreaDoGrafico, ItemDaLegenda, TabelaDoGrafico } from "@/components/painel/grafico";
import { NumeroAnimado, Selo } from "@/components/painel/pecas";
import { Button } from "@/components/ui/button";
import { cardVariants } from "@/components/ui/card";
import { ErroDoBloco } from "@/components/ui/erro-do-bloco";
import { Esqueleto } from "@/components/ui/esqueleto";
import { calcularDelta } from "@/lib/delta";
import { ROTULO_DA_FORMA, dinheiro } from "@/lib/financeiro";
import {
  colunasDoGrafico,
  contem,
  contra,
  diaDaSemana,
  noPeriodo,
  porMes,
  type PedidoDoResumo,
  type PeriodoDoFinanceiro,
} from "@/lib/financeiro-periodo";
import { numeroBR, primeiraMaiuscula } from "@/lib/format";
import { diaMes, mesAnoDoDia } from "@/lib/fuso";
import { marcasDoMovimento } from "@/lib/painel";
import { cn } from "@/lib/utils";
import type { Resumo } from "../api/fonte";
import { useResumo } from "../hooks/useFinanceiro";
import { useFinanceiro } from "./contexto";

/** Where each number leads: the list that adds up to it. */
export type DestinoDoNumero = "recebidos" | "atrasadas" | "no_periodo" | "aberto" | "a_pagar" | "pagas";

const CARTAO = cn(cardVariants(), "flex min-w-0 flex-col px-[18px] py-4 max-md:px-3 max-md:py-2.5");

/**
 * The owner's cards, in the language of the Painel: what came in with its chart, what is still to come,
 * and the bills. "Em aberto" and "Atrasado" are of today; the rest is of the period on screen. A phone
 * shows the first number of the two first cards and keeps the rest behind "Ver mais".
 */
export default function NumerosDoDono({
  periodo: pedidoNaTela,
  irPara,
}: {
  periodo: PeriodoDoFinanceiro;
  irPara: (d: DestinoDoNumero) => void;
}) {
  const { fonte, hoje } = useFinanceiro();
  const q = useResumo(fonte, pedidoNaTela, hoje);
  const [mais, setMais] = useState(false);
  if (q.isError && !q.data) {
    return <ErroDoBloco frase="Não deu para carregar os totais." aoTentar={() => void q.refetch()} tentando={q.isFetching} />;
  }
  const r = q.data;
  if (!r) return <Esqueleto forma="bloco" className="h-[292px] rounded-xl max-md:h-24" />;
  const { pedido, periodo } = r;
  const quando = noPeriodo(periodo, hoje);
  const extra = cn(!mais && "max-md:hidden");
  const delta = calcularDelta({ atual: r.entrou, anterior: r.entrouAntes, direcao: "maior-melhor", piso: 0, semBase: "" });

  return (
    <div className={cn("flex flex-col gap-1 transition-opacity", q.isPlaceholderData && "opacity-50")} aria-busy={q.isPlaceholderData} data-financeiro="totais">
      <div className="grid grid-cols-2 gap-3 max-md:gap-2 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <section className={cn(CARTAO, "md:max-xl:col-span-2", mais && "max-md:col-span-2")} aria-label="Entrou">
          <Numero rotulo={<>Entrou<span className={extra}> {quando}</span></>} valor={r.entrou} aoAbrir={() => irPara("recebidos")}>
            {/* A period that has not started has nothing to compare; above ten times, the one before is no base. */}
            {periodo.de <= hoje && delta.tipo === "selo" && r.entrou <= r.entrouAntes * 10 && (
              <span className="max-md:hidden">
                <Selo delta={delta} solto sufixo={contra(pedido.antes)} />
              </span>
            )}
          </Numero>
          <div className={cn("flex min-h-0 flex-1 flex-col", extra)}>
            <Grafico r={r} pedido={pedido} periodo={periodo} hoje={hoje} />
            {r.formas.length > 0 && (
              <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-0.5 border-t border-line-soft pt-2.5 text-legenda text-ink-2" data-financeiro="formas">
                {r.formas.map((f) => (
                  <li key={f.forma}>
                    {ROTULO_DA_FORMA[f.forma]} <b className="font-semibold tabular-nums text-ink">{dinheiro(f.valor)}</b>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        <section className={cn(CARTAO, mais && "max-md:col-span-2")} aria-label="Falta receber">
          <Numero rotulo="Falta receber, no total" valor={r.emAberto} aoAbrir={() => irPara("aberto")} />
          <div aria-hidden className="mt-4 flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-[var(--chip-bg)] max-md:mt-2 max-md:h-1.5">
            {r.atrasado > 0 && <span className="min-w-1.5 bg-danger" style={{ flexGrow: r.atrasado, flexBasis: 0 }} />}
            {r.emAberto > r.atrasado && <span className="painel-dia-ia min-w-1.5" style={{ flexGrow: r.emAberto - r.atrasado, flexBasis: 0 }} />}
          </div>
          <div className="mt-auto flex flex-col pt-3 max-md:pt-1">
            <Linha rotulo="Atrasado" valor={r.atrasado} alerta aoAbrir={() => irPara("atrasadas")} />
            <Linha className={extra} rotulo="Ainda no prazo" valor={r.emAberto - r.atrasado} />
            <Linha className={extra} rotulo="Vence neste período" valor={r.aReceber} aoAbrir={() => irPara("no_periodo")} />
          </div>
        </section>

        <section className={cn(CARTAO, extra, "max-md:col-span-2")} aria-label="Contas">
          <Numero rotulo={`Sobrou ${quando}`} valor={r.sobra} />
          <p className="mt-1 text-legenda text-ink-3">O que entrou menos as contas pagas.</p>
          <div className="mt-auto flex flex-col pt-3">
            <Linha rotulo="Entrou" valor={r.entrou} />
            <Linha rotulo="Contas pagas" valor={r.contasPagas} aoAbrir={() => irPara("pagas")} />
            <Linha rotulo="Contas a pagar" valor={r.contasAPagar} aoAbrir={() => irPara("a_pagar")} />
          </div>
        </section>
      </div>
      <Button variant="link-discreto" size="link" className="self-end py-1.5 md:hidden" aria-expanded={mais} onClick={() => setMais(!mais)}>
        {mais ? "Ver menos" : "Ver gráfico e contas"}
      </Button>
    </div>
  );
}

function Numero({
  rotulo,
  valor,
  aoAbrir,
  children,
}: {
  rotulo: React.ReactNode;
  valor: number;
  aoAbrir?: () => void;
  children?: React.ReactNode;
}) {
  const miolo = (
    <>
      <span className="text-cartao text-ink max-md:text-legenda max-md:text-ink-2">{rotulo}</span>
      <span className="break-words text-numero tabular-nums text-ink max-md:text-cartao">
        <NumeroAnimado valor={valor} formatar={dinheiro} />
      </span>
    </>
  );
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-1" data-financeiro="total">
      {aoAbrir ? (
        <Button variant="nu" size="none" className="min-w-0 flex-col items-start gap-1 whitespace-normal text-left hover:opacity-75" onClick={aoAbrir}>
          {miolo}
        </Button>
      ) : (
        <div className="flex min-w-0 flex-col items-start gap-1">{miolo}</div>
      )}
      {children}
    </div>
  );
}

function Linha({
  rotulo,
  valor,
  alerta,
  aoAbrir,
  className,
}: {
  rotulo: string;
  valor: number;
  alerta?: boolean;
  aoAbrir?: () => void;
  className?: string;
}) {
  const miolo = (
    <>
      <span className="min-w-0 text-apoio text-ink-2 max-md:text-legenda">{rotulo}</span>
      <span className={cn("shrink-0 text-apoio font-semibold tabular-nums max-md:text-legenda", alerta && valor > 0 ? "text-danger-ink" : "text-ink")}>
        {dinheiro(valor)}
      </span>
    </>
  );
  const linha = "flex w-full items-baseline justify-between gap-2 whitespace-normal border-t border-line-soft py-2 text-left max-md:flex-wrap max-md:gap-y-0 max-md:border-0 max-md:py-1";
  return aoAbrir ? (
    <Button variant="nu" size="none" className={cn(linha, "hover:opacity-75", className)} data-financeiro="total" onClick={aoAbrir}>
      {miolo}
    </Button>
  ) : (
    <div className={cn(linha, className)} data-financeiro="total">
      {miolo}
    </div>
  );
}

/** Axis: whole reais, thousands as "2 mil". */
const noEixo = (v: number) =>
  v >= 1_000_000 ? `${numeroBR(v / 1_000_000)} mi` : v >= 1000 ? `${numeroBR(v / 1000)} mil` : numeroBR(v);

/** What came in and what went out, per day (per month in a long period). */
function Grafico({ r, pedido, periodo, hoje }: { r: Resumo; pedido: PedidoDoResumo; periodo: PeriodoDoFinanceiro; hoje: string }) {
  const mensal = porMes(pedido.grafico);
  const dados = colunasDoGrafico(pedido.grafico).map(
    (dia) => r.grafico.find((c) => c.dia === dia) ?? { dia, entrou: 0, saiu: 0 }
  );
  const saiuAlgo = dados.some((c) => c.saiu > 0);
  const maior = Math.max(...dados.map((c) => Math.max(c.entrou, c.saiu)));
  const altura = (centavos: number) => `${(centavos / (Math.max(1, maior) * 1.06)) * 100}%`;
  const quando = (dia: string) => (mensal ? primeiraMaiuscula(mesAnoDoDia(dia)) : `${primeiraMaiuscula(diaDaSemana(dia))}, ${diaMes(dia)}`);
  const naFrente = (dia: string) => (mensal ? dia.slice(0, 7) > hoje.slice(0, 7) : dia > hoje);
  const pulo = Math.ceil(dados.length / (mensal ? 13 : 8));
  const titulo = `Entrou e saiu por ${mensal ? "mês" : "dia"}`;

  return (
    <>
      <ul className="mt-3 flex flex-wrap gap-x-3.5 gap-y-0.5 text-legenda text-ink-2">
        <ItemDaLegenda amostra={<Amostra className="painel-dia-ia" />}>Entrou</ItemDaLegenda>
        {saiuAlgo && <ItemDaLegenda amostra={<Amostra className="painel-risquinho" />}>Contas pagas</ItemDaLegenda>}
      </ul>
      {maior === 0 ? (
        <p className="m-auto py-10 text-center text-apoio text-ink-3">Nada entrou nem saiu {noPeriodo(periodo, hoje)}.</p>
      ) : (
        <>
          <AreaDoGrafico
            key={`${pedido.grafico.de}${pedido.grafico.ate}`}
            className="painel-movimento-colunas"
            data-financeiro="grafico"
            style={{ "--passo": dados.length > 14 ? "12ms" : "30ms", marginLeft: 44, minHeight: 132 } as React.CSSProperties}
            quantos={dados.length}
            rotulo={titulo}
            dica={(i) => {
              const c = dados[i];
              return (
                <>
                  <b className="block">{quando(c.dia)}</b>
                  {naFrente(c.dia) && !c.entrou && !c.saiu ? "ainda não chegou" : `Entrou ${dinheiro(c.entrou)}`}
                  {c.saiu > 0 && <span className="block">Contas pagas {dinheiro(c.saiu)}</span>}
                </>
              );
            }}
          >
            {(foco) => (
              <>
                {marcasDoMovimento(maior / 100).map((v) => (
                  <div key={v} aria-hidden className="painel-movimento-marca" style={{ bottom: altura(v * 100) }}>
                    <span className="absolute -top-2 right-full mr-2 whitespace-nowrap text-legenda text-ink-3">{noEixo(v)}</span>
                  </div>
                ))}
                {dados.map((c, i) => (
                  <div
                    key={c.dia}
                    data-i={i}
                    data-dia-do-grafico={c.dia}
                    data-entrou={c.entrou}
                    data-saiu={c.saiu}
                    data-foco={foco === i ? "sim" : undefined}
                    className="painel-dia"
                    style={{ "--i": i } as React.CSSProperties}
                  >
                    {c.entrou || c.saiu ? (
                      <div data-topo className="flex h-full items-end gap-0.5" style={{ width: saiuAlgo && dados.length > 14 ? "86%" : undefined }}>
                        <span className="painel-dia-ia painel-cresce min-w-0 flex-1 rounded-t-xs" style={{ height: altura(c.entrou) }} />
                        {saiuAlgo && <span className="painel-risquinho painel-cresce min-w-0 flex-1 rounded-t-xs" style={{ height: altura(c.saiu) }} />}
                      </div>
                    ) : (
                      <div data-topo className={naFrente(c.dia) ? "painel-dia-antes" : "painel-dia-zero"} />
                    )}
                  </div>
                ))}
              </>
            )}
          </AreaDoGrafico>
          <div aria-hidden className="mt-1.5 flex text-legenda text-ink-3" style={{ marginLeft: 44 }}>
            {dados.map((c, i) => {
              const marcada = periodo.modo === "dia" ? c.dia === periodo.de : !mensal && c.dia === hoje;
              return (
                <span key={c.dia} className={cn("flex min-w-0 flex-1 justify-center whitespace-nowrap", marcada && "font-bold text-ink")}>
                  {(i % pulo === 0) && (mensal ? diaMes(c.dia).slice(3) + "/" + c.dia.slice(2, 4) : dados.length <= 7 ? `${diaDaSemana(c.dia).slice(0, 3)} ${c.dia.slice(8)}` : diaMes(c.dia))}
                </span>
              );
            })}
          </div>
          <TabelaDoGrafico
            titulo={titulo}
            colunas={[mensal ? "Mês" : "Dia", "Entrou", "Contas pagas"]}
            linhas={dados.filter((c) => contem(pedido.grafico, c.dia) || mensal).map((c) => [quando(c.dia), dinheiro(c.entrou), dinheiro(c.saiu)])}
          />
        </>
      )}
    </>
  );
}
