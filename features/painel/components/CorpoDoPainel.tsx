import PainelTopo, { PainelFila } from "@/components/painel/PainelTopo";
import PainelOperacaoBloco from "@/components/painel/PainelOperacaoBloco";
import PainelMovimento from "@/components/painel/PainelMovimento";
import PainelUltimaResposta from "@/components/painel/PainelUltimaResposta";
import ValorResumo from "@/components/ValorResumo";
import { AreaRolavel, DISSOLVER_LISTA } from "@/components/ui/dissolver-rolagem";
import type { DadosDoPainel } from "../api/painel";

/**
 * O desenho do painel (23/12/2026), o mesmo na tela real e no `/design/painel`: a
 * saudação com a fila, a manchete, a operação, e o movimento ao lado da última resposta.
 * Os cartões flutuam sobre o fundo da página, sem cartão de página em volta.
 *
 * ⚠️ CADA BLOCO MANDA NO PRÓPRIO PERÍODO; não existe seletor global. E bloco sem dado
 * que o sustente não aparece ("Assuntos em alta", "Objeções"): nem vazio, nem com XX.
 */
export default function CorpoDoPainel({
  empresa,
  dados: d,
}: {
  empresa: string;
  dados: Pick<
    DadosDoPainel,
    | "resumo" | "frases" | "periodo" | "acumulado" | "frasesAcumuladas" | "horas" | "horario" | "avisoHorario"
    | "janelas" | "motivos" | "movimento" | "desdeMs" | "esperando" | "esperaMs" | "esperaTexto"
  > & { verbatim: (NonNullable<DadosDoPainel["verbatim"]> & { latencia?: string }) | null };
}) {
  return (
    <AreaRolavel tamanho={DISSOLVER_LISTA} className="flex min-h-0 flex-1 flex-col max-md:px-3 max-md:pb-6 max-md:pt-4 md:pb-3">
      <div data-slot="painel-grade" className="painel-tela">
        <PainelTopo empresa={empresa}>
          <PainelFila quantas={d.esperando} esperaMs={d.esperaMs} espera={d.esperaTexto} />
        </PainelTopo>
        <ValorResumo
          resumo={d.resumo}
          frases={d.frases}
          periodo={d.periodo}
          acumulado={d.acumulado}
          frasesAcumuladas={d.frasesAcumuladas}
          parte="manchete"
          horas={d.horas}
          horario={d.horario}
          avisoHorario={d.avisoHorario}
        />
        <PainelOperacaoBloco janelas={d.janelas} motivos={d.motivos} />
        <div className="painel-par" data-so={d.verbatim ? "nao" : "sim"}>
          <PainelMovimento janelas={d.movimento} desdeMs={d.desdeMs} />
          {d.verbatim && <PainelUltimaResposta {...d.verbatim} />}
        </div>
      </div>
    </AreaRolavel>
  );
}
