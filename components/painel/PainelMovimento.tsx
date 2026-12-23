"use client";

import * as React from "react";
import { cardVariants } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Selo, NumeroAnimado } from "@/components/painel/pecas";
import { Amostra, AreaDoGrafico, ItemDaLegenda, TabelaDoGrafico } from "@/components/painel/grafico";
import { calcularDelta } from "@/lib/delta";
import { diaIsoSP, diaMes } from "@/lib/fuso";
import { numeroBR, plural, primeiraMaiuscula } from "@/lib/format";
import { marcasDoMovimento } from "@/lib/painel";
import type { Barra } from "@/lib/metrics";
import { cn } from "@/lib/utils";

// "Movimento": respostas por dia, a IA sólida e o time em risquinho por cima. 14 e 30
// dias, e não os quatro períodos da operação: movimento é tendência, e tendência de 24
// horas não existe.

export interface MovimentoJanela {
  dias: number;
  barras: Barra[];
  /** Conversas distintas no período. */
  conversas: number;
  /** Conversas no período anterior de mesmo tamanho. `null` = sem base. */
  conversasAnterior: number | null;
}

export type MovimentoKey = "14" | "30";
const ORDEM: MovimentoKey[] = ["14", "30"];

const DIA_LONGO = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const DIA_CURTO = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

function diaDaSemana(chave: string): number {
  return new Date(`${chave}T12:00:00Z`).getUTCDay();
}

/** "na quinta", mas "no domingo" e "no sábado". */
function noDia(chave: string): string {
  const d = diaDaSemana(chave);
  return `${d === 0 || d === 6 ? "no" : "na"} ${DIA_LONGO[d]}`;
}

/** De quantos em quantos dias o eixo escreve o rótulo, contando de hoje para trás. */
const PULO = { "14": { largo: 1, estreito: 3 }, "30": { largo: 4, estreito: 7 } };

const total = (b: Barra) => b.ia + b.time;

export default function PainelMovimento({
  janelas,
  desdeMs = null,
}: {
  janelas: Record<MovimentoKey, MovimentoJanela>;
  /**
   * Instante da primeira mensagem da conta. Os dias ANTERIORES a ele não são
   * "zero conversas", são dias que a conta não teve, e o desenho os marca com um
   * trilho em vez de um vale. Um vale ali contaria uma queda que nunca houve.
   */
  desdeMs?: number | null;
}) {
  const [key, setKey] = React.useState<MovimentoKey>("14");
  const j = janelas[key];
  const dados = j.barras;

  const primeiroDia = desdeMs === null ? null : diaIsoSP(new Date(desdeMs));
  const existe = (b: Barra) => primeiroDia === null || b.chave >= primeiroDia;

  const reais = dados.filter(existe);
  const somaIa = reais.reduce((s, b) => s + b.ia, 0);
  const somaTime = reais.reduce((s, b) => s + b.time, 0);
  const pico = reais.reduce<Barra | null>((a, b) => (a === null || total(b) > total(a) ? b : a), null);
  const menor = reais.reduce<Barra | null>((a, b) => (a === null || total(b) < total(a) ? b : a), null);
  const media = reais.length > 0 ? Math.round(((somaIa + somaTime) / reais.length) * 10) / 10 : 0;
  const maior = pico ? total(pico) : 0;

  const teto = Math.max(1, maior) * 1.06;
  const altura = (n: number) => `${(n / teto) * 100}%`;

  const delta = calcularDelta({
    atual: j.conversas,
    anterior: j.conversasAnterior,
    direcao: "maior-melhor",
    semBase: "sem período anterior completo",
  });

  return (
    <section
      data-slot="painel-movimento"
      aria-labelledby="painel-movimento-titulo"
      className={cn(cardVariants(), "flex min-w-0 flex-col px-[18px] py-4")}
    >
      <div className="flex min-h-7 items-center justify-between gap-3">
        <h2 id="painel-movimento-titulo" className="text-cartao text-ink">
          Movimento
        </h2>
        <Tabs value={key} onValueChange={(v) => setKey(v as MovimentoKey)}>
          <TabsList variant="painel" aria-label="Janela do movimento">
            {ORDEM.map((k) => (
              <TabsTrigger key={k} value={k} variant="painel" className="whitespace-nowrap">
                {k} dias
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </div>

      <div className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
        <span data-slot="painel-movimento-numero" className="text-numero text-ink">
          <NumeroAnimado valor={j.conversas} />
        </span>
        <span className="text-apoio font-semibold text-ink-2">
          {plural(j.conversas, "conversa", "conversas")} nos últimos {j.dias} dias
        </span>
        {/* Contra o que compara, numa peça só: porcentagem sem a base é metade da informação. */}
        <Selo delta={delta} solto sufixo={j.conversasAnterior !== null ? `contra ${j.conversasAnterior}` : undefined} />
      </div>

      <div className="mt-3 flex flex-wrap justify-between gap-x-4 gap-y-0.5 text-legenda text-ink-2">
        <p>Respostas por dia</p>
        <ul data-slot="painel-movimento-legenda" className="flex flex-wrap gap-x-3.5 gap-y-0.5">
          <ItemDaLegenda amostra={<Amostra className="painel-dia-ia" />}>{numeroBR(somaIa)} respondidas pela IA</ItemDaLegenda>
          <ItemDaLegenda amostra={<Amostra className="painel-risquinho" />}>{numeroBR(somaTime)} pelo time</ItemDaLegenda>
          <ItemDaLegenda amostra={<span aria-hidden className="painel-movimento-media w-4 shrink-0" />}>
            média de {numeroBR(media)} por dia
          </ItemDaLegenda>
        </ul>
      </div>

      <AreaDoGrafico
        key={key}
        className="painel-movimento-colunas"
        data-slot="painel-movimento-grafico"
        style={{ "--passo": key === "14" ? "30ms" : "16ms" } as React.CSSProperties}
        quantos={dados.length}
        rotulo="Respostas por dia"
        dica={(i) => {
          const b = dados[i];
          return (
            <>
              <b className="block">
                {primeiraMaiuscula(DIA_LONGO[diaDaSemana(b.chave)])}, {diaMes(b.chave)}
              </b>
              {!existe(b) ? "antes desta conta" : total(b) === 0 ? "sem resposta" : `${b.ia} pela IA`}
              {b.time > 0 && <span className="block">{b.time} pelo time</span>}
            </>
          );
        }}
      >
        {(foco) => (
          <>
            {marcasDoMovimento(maior).map((v) => (
              <div key={v} aria-hidden className="painel-movimento-marca" style={{ bottom: altura(v) }}>
                <span className="absolute -top-2 right-full mr-2 text-legenda text-ink-3">{numeroBR(v)}</span>
              </div>
            ))}
            {media > 0 && (
              <div aria-hidden className="painel-movimento-marca painel-movimento-media z-[2]" style={{ bottom: altura(media) }} />
            )}
            {dados.map((b, i) => (
              <div
                key={b.chave}
                data-i={i}
                data-dia={b.chave}
                data-ia={b.ia}
                data-time={b.time}
                data-foco={foco === i ? "sim" : undefined}
                className="painel-dia"
                style={{ "--i": i } as React.CSSProperties}
              >
                {!existe(b) ? (
                  <div data-topo className="painel-dia-antes" />
                ) : total(b) === 0 ? (
                  <div data-topo className="painel-dia-zero" />
                ) : (
                  <>
                    {b.time > 0 && (
                      <div data-topo className="painel-risquinho painel-cresce" style={{ height: `calc(${altura(b.time)} - 2px)` }} />
                    )}
                    {b.ia > 0 && <div data-topo className="painel-dia-ia painel-cresce" style={{ height: altura(b.ia) }} />}
                  </>
                )}
              </div>
            ))}
          </>
        )}
      </AreaDoGrafico>
      <div aria-hidden data-slot="painel-movimento-eixo" className="ml-6 mt-1.5 flex text-legenda text-ink-3">
        {dados.map((b, i) => {
          const deHoje = dados.length - 1 - i;
          const largo = deHoje % PULO[key].largo === 0;
          const estreito = deHoje % PULO[key].estreito === 0;
          const hoje = deHoje === 0;
          return (
            <span
              key={b.chave}
              className={cn("flex min-w-0 flex-1 flex-col items-center whitespace-nowrap", hoje && "font-bold text-ink")}
            >
              {largo && (
                <span className="flex flex-col items-center max-md:hidden">
                  <span>{hoje ? "hoje" : key === "14" ? DIA_CURTO[diaDaSemana(b.chave)] : diaMes(b.chave)}</span>
                  {key === "14" && <span className="font-medium">{b.chave.slice(8)}</span>}
                </span>
              )}
              {estreito && <span className="md:hidden">{hoje ? "hoje" : diaMes(b.chave)}</span>}
            </span>
          );
        })}
      </div>

      <p className="mt-3 border-t border-line-soft pt-2.5 text-legenda text-ink-3">
        {pico && maior > 0 ? `Pico de ${numeroBR(maior)} ${noDia(pico.chave)}, ${diaMes(pico.chave)}.` : "Sem pico no período."}
        {menor && maior > 0 && ` Menor dia ${numeroBR(total(menor))}, ${DIA_LONGO[diaDaSemana(menor.chave)]}.`}
      </p>
      <TabelaDoGrafico
        titulo={`Respostas por dia, últimos ${j.dias} dias`}
        colunas={["Dia", "IA", "Time"]}
        linhas={dados.map((b) => [diaMes(b.chave), existe(b) ? b.ia : "antes desta conta", existe(b) ? b.time : ""])}
      />
    </section>
  );
}
