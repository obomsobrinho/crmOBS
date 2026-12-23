"use client";

import * as React from "react";
import { Stat, StatLegenda, StatRotulo, StatValor } from "@/components/ui/stat";
import { Selo, NumeroAnimado } from "@/components/painel/pecas";
import PainelBaloes from "@/components/painel/PainelBaloes";
import PainelMotivos, { type MotivosDoPeriodo } from "@/components/painel/PainelMotivos";
import SeletorDePeriodo from "@/components/painel/SeletorDePeriodo";
import { pct, plural } from "@/lib/format";
import { calcularDelta, deltaDuracao, type Delta } from "@/lib/delta";
import { formatDuration, type Barra, type DashboardMetrics } from "@/lib/metrics";
import { PERIODOS, PERIODO_PADRAO, type Periodo, type PeriodoKey } from "@/lib/periodo";

// "A operação": como a IA está trabalhando no período escolhido, que é o do bloco inteiro
// (os quatro cartões, os motivos incluídos). As janelas chegam prontas, calculadas de uma
// vez: trocar de aba não vai ao banco.

export interface JanelaCalculada {
  key: PeriodoKey;
  metrics: DashboardMetrics;
  /** Mesmos números do período anterior. `null` = sem base para comparar. */
  anterior: DashboardMetrics | null;
  barras: Barra[];
}

/** O subtítulo diz de quando são os números e contra o que as variações comparam. */
function subtitulo(p: Periodo, temAnterior: boolean): string {
  const quando = p.legenda[0].toUpperCase() + p.legenda.slice(1);
  if (!temAnterior) return `${quando}, ${p.semBase}`;
  return p.key === "dia"
    ? `${quando}, comparadas com o mesmo dia da semana passada`
    : `${quando}, comparados com o período anterior`;
}

/**
 * Um indicador. O período está no subtítulo do bloco, à vista; dentro do cartão ele vai
 * só para o leitor de tela, que lê um cartão de cada vez.
 */
function Indicador({
  titulo,
  periodo,
  valor,
  de,
  delta,
  children,
}: {
  titulo: string;
  periodo: string;
  valor: React.ReactNode;
  /** O denominador ao lado do número. */
  de?: string;
  delta: Delta;
  children: React.ReactNode;
}) {
  return (
    <Stat variant="elevado" className="relative min-w-0 gap-0">
      <StatRotulo asChild className="text-cartao text-ink">
        <h3>{titulo}</h3>
      </StatRotulo>
      <div className="mt-1.5 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
        <StatValor>{valor}</StatValor>
        {de && <span className="text-apoio font-semibold text-ink-2">{de}</span>}
        <Selo delta={delta} solto />
      </div>
      <StatLegenda className="sr-only">{periodo}</StatLegenda>
      {children}
    </Stat>
  );
}

/** Uma linha de "agora contra antes": sólido é agora, risquinho é o outro lado. */
function LinhaDeTempo({ rotulo, ms, maior, antes }: { rotulo: string; ms: number; maior: number; antes?: boolean }) {
  return (
    <>
      <span className="text-ink-3">{rotulo}</span>
      <span
        aria-hidden
        className={`painel-barra-fina painel-enche ${antes ? "painel-risquinho" : ""}`}
        style={{ width: `${(ms / maior) * 100}%` }}
      />
      <span className="min-w-6 text-right font-semibold text-ink">{formatDuration(ms)}</span>
    </>
  );
}

export default function PainelOperacaoBloco({
  janelas,
  motivos,
}: {
  janelas: Record<PeriodoKey, JanelaCalculada>;
  motivos: Record<PeriodoKey, MotivosDoPeriodo>;
}) {
  const [periodo, setPeriodo] = React.useState<PeriodoKey>(PERIODO_PADRAO);
  const p = PERIODOS[periodo];
  const { metrics: m, anterior } = janelas[periodo];

  const agoraMs = m.primeiraRespostaMs;
  const antesMs = anterior?.primeiraRespostaMs ?? null;

  return (
    <section data-slot="painel-operacao" aria-labelledby="painel-operacao-titulo" className="mt-1.5 flex flex-col gap-2.5">
      <div className="flex items-end justify-between gap-4 px-1 max-md:block">
        <div className="min-w-0">
          <h2 id="painel-operacao-titulo" className="text-pagina text-ink">
            A operação
          </h2>
          <p className="text-legenda text-ink-3">{subtitulo(p, anterior !== null)}</p>
        </div>
        <SeletorDePeriodo noFundo valor={periodo} aoMudar={setPeriodo} className="max-md:mt-2 max-md:[&>*]:w-full max-md:[&_button]:flex-1 max-md:[&_button]:justify-center" />
      </div>

      <div className="painel-grade-operacao">
        <Indicador
          titulo="Atendidas sem você"
          periodo={p.legenda}
          valor={<NumeroAnimado valor={m.semIntervencao} />}
          de={m.conversas > 0 ? `de ${m.conversas} ${plural(m.conversas, "conversa", "conversas")}, ${pct(m.semIntervencao, m.conversas)}%` : undefined}
          delta={calcularDelta({
            atual: m.semIntervencao,
            anterior: anterior?.semIntervencao ?? null,
            direcao: "maior-melhor",
            semBase: p.semBase,
          })}
        >
          {m.conversas > 0 ? (
            <PainelBaloes sozinha={m.semIntervencao} total={m.conversas} />
          ) : (
            <p className="m-auto py-6 text-apoio text-ink-3">Ainda sem movimento no período</p>
          )}
        </Indicador>

        <div className="painel-dupla">
          <Indicador
            titulo="Tempo da primeira resposta"
            periodo={p.legenda}
            valor={agoraMs === null ? formatDuration(null) : <NumeroAnimado valor={agoraMs} formatar={formatDuration} />}
            delta={deltaDuracao({ atualMs: agoraMs, anteriorMs: antesMs, semBase: p.semBase })}
          >
            {agoraMs !== null && (
              <>
                <div key={periodo} className="mt-2 grid min-h-10 grid-cols-[auto_1fr_auto] items-center gap-x-2 gap-y-1 text-legenda">
                  <LinhaDeTempo rotulo="Agora" ms={agoraMs} maior={Math.max(1, agoraMs, antesMs ?? 0)} />
                  {antesMs !== null && <LinhaDeTempo rotulo="Antes" ms={antesMs} maior={Math.max(1, agoraMs, antesMs)} antes />}
                </div>
                {/* O tamanho da amostra vai escrito: mediana de 3 atendimentos e mediana de
                    138 não são o mesmo número. */}
                <p data-slot="painel-amostra" className="mt-1.5 text-legenda text-ink-3">
                  {m.amostraMediana === 1
                    ? "1 atendimento medido."
                    : `Metade dos ${m.amostraMediana} atendimentos em até ${formatDuration(agoraMs)}.`}
                </p>
              </>
            )}
          </Indicador>

          <Indicador
            titulo="Preferiu confirmar"
            periodo={p.legenda}
            valor={<NumeroAnimado valor={m.preferiuConfirmar} />}
            de={m.respostasIa > 0 ? `de ${m.respostasIa} ${plural(m.respostasIa, "resposta", "respostas")}` : undefined}
            delta={calcularDelta({
              atual: m.preferiuConfirmar,
              anterior: anterior?.preferiuConfirmar ?? null,
              direcao: "neutra",
              semBase: p.semBase,
            })}
          >
            <div aria-hidden className="mt-2.5 overflow-hidden rounded-full bg-[var(--chip-bg)]">
              <span
                className="painel-barra-fina"
                style={{ width: m.preferiuConfirmar > 0 ? `${Math.max(1.5, (m.preferiuConfirmar / Math.max(1, m.respostasIa)) * 100)}%` : 0 }}
              />
            </div>
            <p className="mt-1.5 text-legenda text-ink-3">
              {m.preferiuConfirmar === 0 ? "Ela não precisou te passar nada no período" : "Passou para você em vez de chutar."}
            </p>
          </Indicador>
        </div>

        <PainelMotivos key={periodo} motivos={motivos[periodo]} legenda={p.legenda} />
      </div>
    </section>
  );
}
