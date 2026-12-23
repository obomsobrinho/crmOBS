"use client";

import type { CSSProperties } from "react";
import { Amostra, AreaDoGrafico, ItemDaLegenda, TabelaDoGrafico } from "@/components/painel/grafico";
import type { BarraHora, HorarioDoGrafico } from "@/lib/painel";

// Em que horas a IA respondeu, dentro da manchete.
//
// ⚠️ A REGRA MAIS IMPORTANTE DESTE ARQUIVO: a soma das colunas SÓLIDAS é exatamente o
// número da manchete. Quem garante isso é `barrasDeHora` em lib/painel.ts, que conta as
// MESMAS linhas que `atendidasForaDoHorario` conta (resposta da IA, classificada por
// `dentroDoHorario`). Este componente só desenha; se ele começasse a filtrar qualquer
// coisa, a igualdade quebraria e o cliente descobriria conferindo no WhatsApp dele.
//
// ⚠️ Dentro ou fora considera o DIA DA SEMANA, não só a hora: 14h de domingo é FORA, para
// quem não abre domingo. Por isso a nota embaixo diz quais dias contam como fechada.

/** Horas que ganham rótulo no eixo. O resto seria ilegível em 24 colunas. */
const EIXO = [0, 4, 8, 12, 18, 23];
/** A coluna mais alta para antes do topo, para não encostar no rótulo da faixa. */
const ALTURA = 82;

export default function PainelHoras({
  colunas,
  horario,
  escopo,
}: {
  colunas: BarraHora[];
  /** O horário da empresa como o gráfico o escreve. */
  horario: HorarioDoGrafico | null;
  /** De quando são as respostas, ex.: "Em julho de 2026, 486 mensagens recebidas". */
  escopo: string;
}) {
  const maior = Math.max(1, ...colunas.map((c) => c.dentro + c.fora));
  const altura = (n: number) => `${(n / maior) * ALTURA}%`;

  return (
    <div data-slot="painel-horas" className="flex min-w-0 flex-col">
      <div className="flex items-start justify-between gap-4 max-md:flex-col max-md:gap-2">
        <div>
          {/* "a IA respondeu", e não "as mensagens chegaram" (dono, 02/10/2026): o título
              diz o que a coluna mede, e é isso que faz a soma fechar com a manchete. */}
          <h3 className="text-cartao">Em que horas a IA respondeu</h3>
          <p className="painel-manchete-apoio text-legenda" data-slot="stat-legenda">
            {escopo}
          </p>
        </div>
        <ul className="flex flex-wrap gap-x-3.5 gap-y-0.5 text-legenda">
          <ItemDaLegenda amostra={<Amostra className="painel-hora-fora" />}>Empresa fechada</ItemDaLegenda>
          <ItemDaLegenda amostra={<Amostra className="painel-hora-dentro border-b" />}>Empresa aberta</ItemDaLegenda>
        </ul>
      </div>

      <AreaDoGrafico
        className="painel-horas"
        quantos={colunas.length}
        rotulo="Respostas da IA por hora do dia"
        dica={(i) => (
          <>
            <b className="block">{colunas[i].hora}h</b>
            {colunas[i].fora + colunas[i].dentro === 0
              ? "sem resposta"
              : `${colunas[i].fora} com a empresa fechada`}
            {colunas[i].dentro > 0 && <span className="block">{colunas[i].dentro} com a empresa aberta</span>}
          </>
        )}
      >
        {(foco) => (
          <>
            {horario?.faixa && (
              <div
                className="painel-horas-aberta text-legenda font-semibold"
                style={{ gridColumn: `${horario.faixa.de + 1} / ${horario.faixa.ate + 2}` }}
              >
                {horario.faixa.rotulo}
              </div>
            )}
            {colunas.map((c, i) => (
              <div
                key={c.hora}
                data-i={i}
                data-hora={c.hora}
                data-fora={c.fora}
                data-dentro={c.dentro}
                data-foco={foco === i ? "sim" : undefined}
                className="painel-hora"
                style={{ gridColumn: c.hora + 1, "--i": i } as CSSProperties}
              >
                {c.dentro > 0 && (
                  <div data-topo className="painel-hora-dentro painel-cresce" style={{ height: altura(c.dentro) }} />
                )}
                {c.fora > 0 && (
                  <div data-topo className="painel-hora-fora painel-cresce" style={{ height: altura(c.fora) }} />
                )}
              </div>
            ))}
          </>
        )}
      </AreaDoGrafico>
      <div aria-hidden className="painel-horas-eixo painel-manchete-apoio text-legenda">
        {colunas.map((c) => (
          <span key={c.hora} className="whitespace-nowrap text-center">
            {EIXO.includes(c.hora) ? `${c.hora}h` : ""}
          </span>
        ))}
      </div>
      {horario && <p className="painel-manchete-apoio mt-1.5 text-legenda">{horario.nota}</p>}
      <TabelaDoGrafico
        titulo="Respostas da IA por hora do dia"
        colunas={["Hora", "Empresa fechada", "Empresa aberta"]}
        linhas={colunas.map((c) => [`${c.hora}h`, c.fora, c.dentro])}
      />
    </div>
  );
}
