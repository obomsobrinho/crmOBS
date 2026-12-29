"use client";

import { useState } from "react";
import { Amostra, AreaDoGrafico, ItemDaLegenda, TabelaDoGrafico } from "@/components/painel/grafico";
import { NumeroAnimado, Selo } from "@/components/painel/pecas";
import { Button } from "@/components/ui/button";
import { cardVariants } from "@/components/ui/card";
import { ErroDoBloco } from "@/components/ui/erro-do-bloco";
import { Esqueleto } from "@/components/ui/esqueleto";
import { calcularDelta } from "@/lib/delta";
import { dinheiro, rotuloDaForma } from "@/lib/financeiro";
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
export type DestinoDoNumero = "a_receber" | "atrasadas" | "recebidos" | "a_pagar" | "pagas";

const CARTAO = cn(cardVariants(), "flex min-w-0 flex-col gap-1 px-[18px] py-3.5 max-lg:px-3 max-md:py-2.5");

/**
 * The owner's numbers in one short row: what is to receive, what is to pay, and the balance. The two first
 * have the same shape: the period on screen, then what is late and what is already done. The chart and
 * the methods open on demand.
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
  const [aberto, setAberto] = useState(false);
  if (q.isError && !q.data) {
    return <ErroDoBloco frase="Não deu para carregar os totais." aoTentar={() => void q.refetch()} tentando={q.isFetching} />;
  }
  const r = q.data;
  if (!r) return <Esqueleto forma="bloco" className="h-[104px] rounded-xl max-md:h-24" />;
  const { pedido, periodo } = r;
  const quando = noPeriodo(periodo, hoje);
  // Late money belongs to the period running today; in another one it would not add up.
  const agora = contem(periodo, hoje);
  const delta = calcularDelta({ atual: r.entrou, anterior: r.entrouAntes, direcao: "maior-melhor", piso: 0, semBase: "" });

  return (
    <div className={cn("flex flex-col gap-3 transition-opacity max-md:gap-1", q.isPlaceholderData && "opacity-50")} aria-busy={q.isPlaceholderData} data-financeiro="totais">
      <div className="grid grid-cols-2 gap-3 max-md:gap-2 md:grid-cols-3">
        <section className={CARTAO} aria-label="A receber">
          <Numero rotulo="A receber" quando={quando} valor={r.aReceber} aoAbrir={() => irPara("a_receber")} />
          <div className="flex flex-wrap gap-x-4 gap-y-0.5">
            {agora && <Parte rotulo="Atrasado" valor={r.atrasado} alerta aoAbrir={() => irPara("atrasadas")} />}
            <Parte rotulo="Já recebido" valor={r.entrou} aoAbrir={() => irPara("recebidos")} />
          </div>
        </section>
        <section className={CARTAO} aria-label="A pagar">
          <Numero rotulo="A pagar" quando={quando} valor={r.contasAPagar} aoAbrir={() => irPara("a_pagar")} />
          <div className="flex flex-wrap gap-x-4 gap-y-0.5">
            {agora && <Parte rotulo="Atrasado" valor={r.contasAtrasadas} alerta aoAbrir={() => irPara("a_pagar")} />}
            <Parte rotulo="Já pago" valor={r.contasPagas} aoAbrir={() => irPara("pagas")} />
          </div>
        </section>
        <section className={cn(CARTAO, "max-md:col-span-2", !aberto && "max-md:hidden")} aria-label="Saldo">
          <Numero rotulo="Saldo" quando={quando} valor={r.sobra} />
          <div className="flex flex-wrap items-baseline justify-between gap-x-4">
            <span className="text-legenda text-ink-3">Recebido menos pago</span>
            <Button variant="link-discreto" size="link" className="max-md:hidden" aria-expanded={aberto} onClick={() => setAberto(!aberto)}>
              {aberto ? "Fechar gráfico" : "Ver gráfico"}
            </Button>
          </div>
        </section>
      </div>
      <Button variant="link-discreto" size="link" className="self-end py-1.5 md:hidden" aria-expanded={aberto} onClick={() => setAberto(!aberto)}>
        {aberto ? "Fechar saldo e gráfico" : "Ver saldo e gráfico"}
      </Button>
      {aberto && (
        <section className={CARTAO} aria-label="Movimento">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3">
            <h2 className="text-cartao">Movimento {quando}</h2>
            {/* A period that has not started has nothing to compare; above ten times, the one before is no base. */}
            {periodo.de <= hoje && delta.tipo === "selo" && r.entrou <= r.entrouAntes * 10 && (
              <span data-financeiro="comparacao">
                <Selo delta={delta} solto sufixo={contra(pedido.antes)} />
              </span>
            )}
          </div>
          <Grafico r={r} pedido={pedido} periodo={periodo} hoje={hoje} />
          {r.formas.length > 0 && (
            <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-0.5 border-t border-line-soft pt-2.5 text-legenda text-ink-2" data-financeiro="formas">
              {r.formas.map((f) => (
                <li key={`${f.forma}:${f.formaId ?? ""}`}>
                  {rotuloDaForma(f.forma, null, f.formaNome)} <b className="font-semibold tabular-nums text-ink">{dinheiro(f.valor)}</b>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}

function Numero({ rotulo, quando, valor, aoAbrir }: { rotulo: string; quando: string; valor: number; aoAbrir?: () => void }) {
  const miolo = (
    <>
      <span className="text-apoio text-ink-2 max-md:text-legenda">
        <b className="font-semibold text-ink">{rotulo}</b>
        <span className="max-md:hidden"> {quando}</span>
      </span>
      <span className="break-words text-numero tabular-nums text-ink max-xl:text-cartao">
        <NumeroAnimado valor={valor} formatar={dinheiro} />
      </span>
    </>
  );
  const classe = "min-w-0 flex-col items-start gap-0.5 whitespace-normal text-left";
  return aoAbrir ? (
    <Button variant="nu" size="none" className={cn(classe, "self-start hover:opacity-75")} data-financeiro="total" onClick={aoAbrir}>
      {miolo}
    </Button>
  ) : (
    <div className={cn("flex", classe)} data-financeiro="total">
      {miolo}
    </div>
  );
}

function Parte({ rotulo, valor, alerta, aoAbrir }: { rotulo: string; valor: number; alerta?: boolean; aoAbrir: () => void }) {
  return (
    <Button variant="nu" size="none" className="max-w-full flex-wrap justify-start items-baseline gap-x-1.5 whitespace-normal text-left text-legenda text-ink-2 hover:opacity-75 max-md:py-0.5" data-financeiro="parte" onClick={aoAbrir}>
      {rotulo}
      <span className={cn("font-semibold tabular-nums", alerta && valor > 0 ? "text-danger-ink" : "text-ink")}>{dinheiro(valor)}</span>
    </Button>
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
  const titulo = `Recebido e pago por ${mensal ? "mês" : "dia"}`;

  return (
    <>
      <ul className="mt-3 flex flex-wrap gap-x-3.5 gap-y-0.5 text-legenda text-ink-2">
        <ItemDaLegenda amostra={<Amostra className="painel-dia-ia" />}>Recebido</ItemDaLegenda>
        {saiuAlgo && <ItemDaLegenda amostra={<Amostra className="painel-risquinho" />}>Pago</ItemDaLegenda>}
      </ul>
      {maior === 0 ? (
        <p className="m-auto py-10 text-center text-apoio text-ink-3">Nenhum movimento {noPeriodo(periodo, hoje)}.</p>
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
                  {naFrente(c.dia) && !c.entrou && !c.saiu ? "ainda não chegou" : `Recebido ${dinheiro(c.entrou)}`}
                  {c.saiu > 0 && <span className="block">Pago {dinheiro(c.saiu)}</span>}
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
            colunas={[mensal ? "Mês" : "Dia", "Recebido", "Pago"]}
            linhas={dados.filter((c) => contem(pedido.grafico, c.dia) || mensal).map((c) => [quando(c.dia), dinheiro(c.entrou), dinheiro(c.saiu)])}
          />
        </>
      )}
    </>
  );
}
