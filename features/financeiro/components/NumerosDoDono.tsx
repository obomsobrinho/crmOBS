"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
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

/**
 * The owner's numbers in ONE card of three parts split by hairlines. The side on screen (A receber or
 * A pagar) is the big figure. On a phone it is one line that opens the rest. The chart and the methods
 * open on demand, inside the same card.
 */
export default function NumerosDoDono({
  periodo: pedidoNaTela,
  lado,
  irPara,
}: {
  periodo: PeriodoDoFinanceiro;
  lado: "receber" | "pagar";
  irPara: (d: DestinoDoNumero) => void;
}) {
  const { fonte, hoje } = useFinanceiro();
  const q = useResumo(fonte, pedidoNaTela, hoje);
  const [aberto, setAberto] = useState(false);
  const [expandido, setExpandido] = useState(false);
  if (q.isError && !q.data) {
    return <ErroDoBloco frase="Não deu para carregar os totais." aoTentar={() => void q.refetch()} tentando={q.isFetching} />;
  }
  const r = q.data;
  if (!r) return <Esqueleto forma="bloco" className="h-[108px] rounded-xl max-md:h-12" />;
  const { pedido, periodo } = r;
  const quando = noPeriodo(periodo, hoje);
  // Late money belongs to the period running today; in another one it would not add up.
  const agora = contem(periodo, hoje);
  const delta = calcularDelta({ atual: r.entrou, anterior: r.entrouAntes, direcao: "maior-melhor", piso: 0, semBase: "" });
  const resumido = lado === "pagar" ? { rotulo: "A pagar", valor: r.contasAPagar, atrasado: r.contasAtrasadas } : { rotulo: "A receber", valor: r.aReceber, atrasado: r.atrasado };

  return (
    <div
      className={cn(cardVariants(), "flex min-w-0 flex-col transition-opacity", q.isPlaceholderData && "opacity-50")}
      aria-busy={q.isPlaceholderData}
      data-financeiro="totais"
    >
      <Button
        variant="nu"
        size="none"
        className="min-h-12 w-full gap-2 whitespace-normal px-3 py-2 text-left md:hidden"
        aria-expanded={expandido}
        data-financeiro="resumo"
        onClick={() => setExpandido(!expandido)}
      >
        <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-1.5 text-apoio">
          <span className="text-ink-2">{resumido.rotulo}</span>
          <span className="text-cartao tabular-nums">{dinheiro(resumido.valor)}</span>
          {agora && resumido.atrasado > 0 && (
            <span className="text-legenda text-ink-3">
              · <span className="tabular-nums text-danger-ink">{dinheiro(resumido.atrasado)}</span> atrasado
            </span>
          )}
        </span>
        <ChevronDown size={16} aria-hidden className={cn("shrink-0 text-ink-3", expandido && "rotate-180")} />
      </Button>
      <div className={cn("grid md:grid-cols-3 md:divide-x md:divide-line-soft max-md:divide-y max-md:divide-line-soft max-md:border-t max-md:border-line-soft", !expandido && "max-md:hidden")}>
        <Parte3 rotulo="A receber">
          <Numero rotulo="A receber" quando={quando} valor={r.aReceber} destaque={lado === "receber"} aoAbrir={() => irPara("a_receber")} />
          <Abaixo>
            {agora && <Parte rotulo="Atrasado" valor={r.atrasado} alerta aoAbrir={() => irPara("atrasadas")} />}
            <Parte rotulo="Já recebido" valor={r.entrou} aoAbrir={() => irPara("recebidos")} />
          </Abaixo>
        </Parte3>
        <Parte3 rotulo="A pagar">
          <Numero rotulo="A pagar" quando={quando} valor={r.contasAPagar} destaque={lado === "pagar"} aoAbrir={() => irPara("a_pagar")} />
          <Abaixo>
            {agora && <Parte rotulo="Atrasado" valor={r.contasAtrasadas} alerta aoAbrir={() => irPara("a_pagar")} />}
            <Parte rotulo="Já pago" valor={r.contasPagas} aoAbrir={() => irPara("pagas")} />
          </Abaixo>
        </Parte3>
        <Parte3 rotulo="Saldo">
          <Numero rotulo="Saldo" quando={quando} valor={r.sobra} />
          <Abaixo className="justify-between">
            <span className="text-legenda text-ink-3">Recebido menos pago</span>
            <Button variant="link-discreto" size="link" className="text-legenda max-md:h-11" aria-expanded={aberto} onClick={() => setAberto(!aberto)}>
              {aberto ? "Fechar gráfico" : "Ver gráfico"}
            </Button>
          </Abaixo>
        </Parte3>
      </div>
      {aberto && (
        <section className={cn("border-t border-line-soft px-[18px] py-3.5 max-md:px-3", !expandido && "max-md:hidden")} aria-label="Movimento">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3">
            <h2 className="text-cartao">Movimento {quando}</h2>
            {/* A period that has not started has nothing to compare; above ten times, the one before is no base. */}
            {periodo.de <= hoje && delta.tipo === "selo" && r.entrou <= r.entrouAntes * 10 && (
              <span data-financeiro="comparacao">
                <Selo delta={delta} solto sufixo={contra(pedido.antes)} />
              </span>
            )}
          </div>
          <div className="flex flex-col">
            <Grafico r={r} pedido={pedido} periodo={periodo} hoje={hoje} />
          </div>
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

function Parte3({ rotulo, children }: { rotulo: string; children: React.ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col gap-1 px-[18px] py-3 max-lg:px-3" aria-label={rotulo}>
      {children}
    </section>
  );
}

function Abaixo({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn("flex flex-wrap items-baseline gap-x-4 gap-y-0.5", className)}>{children}</div>;
}

function Numero({
  rotulo,
  quando,
  valor,
  destaque,
  aoAbrir,
}: {
  rotulo: string;
  quando: string;
  valor: number;
  destaque?: boolean;
  aoAbrir?: () => void;
}) {
  const miolo = (
    <>
      <span className="text-rotulo text-ink-3">
        {rotulo}
        <span className="max-lg:hidden"> {quando}</span>
      </span>
      {/* One height for both sizes, so what is under the figure lines up across the three. */}
      <span className="flex min-h-9 items-center">
        <span className={cn("break-words tabular-nums text-ink", destaque ? "text-numero max-xl:text-pagina" : "text-pagina")}>
          <NumeroAnimado valor={valor} formatar={dinheiro} />
        </span>
      </span>
    </>
  );
  const classe = "min-w-0 flex-col items-start whitespace-normal text-left";
  return aoAbrir ? (
    <Button variant="nu" size="none" className={cn(classe, "-mx-2 -my-1 self-start rounded-md px-2 py-1 hover:bg-[var(--active-bg)]")} data-financeiro="total" onClick={aoAbrir}>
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
    <Button
      variant="nu"
      size="none"
      className="max-w-full flex-wrap items-baseline gap-x-1.5 whitespace-normal rounded-sm text-left text-legenda text-ink-3 hover:text-ink hover:underline max-md:min-h-11 max-md:items-center"
      data-financeiro="parte"
      onClick={aoAbrir}
    >
      {rotulo}
      <span className={cn("font-semibold tabular-nums", alerta && valor > 0 ? "text-danger-ink" : "text-ink-2")}>{dinheiro(valor)}</span>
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
