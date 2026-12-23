import CorpoDoPainel from "@/features/painel/components/CorpoDoPainel";
import NavRail from "@/components/NavRail";
import type { JanelaCalculada } from "@/components/painel/PainelOperacaoBloco";
import type { MovimentoJanela, MovimentoKey } from "@/components/painel/PainelMovimento";
import type { MotivosDoPeriodo } from "@/components/painel/PainelMotivos";
import { contagemPorMotivo } from "@/lib/motivos";
import { barras, type DashboardMetrics, type JanelaMsg } from "@/lib/metrics";
import {
  limites,
  ORDEM_PERIODOS,
  PERIODOS,
  type PeriodoKey,
} from "@/lib/periodo";
import {
  frasesDeValor,
  rotuloDoMes,
  type ValorResumo as Resumo,
} from "@/lib/valor";
import { horarioDoGrafico, type BarraHora } from "@/lib/painel";
import { DEFAULT_HOURS } from "@/lib/agent-prompt";

// Preview de design do Painel (dev-only, liberado pelo proxy).
//
// ⚠️ Ele renderiza a tela INTEIRA, na MESMA ordem da tela real, e é onde os e2e
// sem login batem. Preview que mostra meia tela não serve: em 26/08 este arquivo
// mostrava só os quatro cartões, sem a manchete, então revisar o painel por aqui
// era revisar metade dele.
//
// Os estados de borda (fila vazia, conta nova, muita conversa) ficam em
// `/design/painel-estados`.
// "Por que a IA te chamou" (06/10/2026): contagem de MENTIRA por motivo, nos
// quatro períodos, pela mesma `contagemPorMotivo` da página real.
const MOTIVOS_MOCK: Record<"dia" | "semana" | "quinzena" | "mes", MotivosDoPeriodo> = {
  dia: contagemPorMotivo([]),
  semana: contagemPorMotivo([
    { motivo: "preco", n: 5 },
    { motivo: "pessoa", n: 3 },
    { motivo: "falta_info", n: 2 },
    { motivo: "reclamacao", n: 1 },
  ]),
  quinzena: contagemPorMotivo([
    { motivo: "preco", n: 9 },
    { motivo: "pessoa", n: 6 },
    { motivo: "falta_info", n: 4 },
    { motivo: "fechar", n: 2 },
    { motivo: null, n: 3 },
  ]),
  mes: contagemPorMotivo([
    { motivo: "preco", n: 22 },
    { motivo: "pessoa", n: 9 },
    { motivo: "falta_info", n: 6 },
    { motivo: "reclamacao", n: 3 },
    { motivo: null, n: 7 },
  ]),
};

export const dynamic = "force-dynamic";

const AGORA = Date.now();

// Mensagens sintéticas, geradas relativas a "agora" porque as janelas saem de
// agora: com datas fixas o preview ficaria vazio no dia seguinte.
function sintetico(dias: number): JanelaMsg[] {
  const out: JanelaMsg[] = [];
  const passos = dias <= 1 ? 24 : dias;
  const passoMs = dias <= 1 ? 3600_000 : 86_400_000;
  for (let i = 0; i < passos; i++) {
    const quando = AGORA - (passos - 1 - i) * passoMs + 60_000;
    // Um balde SEM movimento, para provar que o gráfico mostra o buraco em vez
    // de encurtar o eixo.
    const vazio = i === Math.floor(passos / 3);
    const ia = vazio ? 0 : 2 + ((i * 5) % 9);
    const time = vazio ? 0 : i % 4 === 0 ? 2 : 0;
    for (let n = 0; n < ia; n++) {
      out.push({
        phone: `55119${(i * 7 + n) % 90}@s.whatsapp.net`,
        user_message: "oi",
        bot_message: "resposta",
        message_type: "text",
        created_at: new Date(quando).toISOString(),
      });
    }
    for (let n = 0; n < time; n++) {
      out.push({
        phone: `55119${(i * 3 + n) % 90}@s.whatsapp.net`,
        user_message: null,
        bot_message: "resposta do time",
        message_type: "manual",
        created_at: new Date(quando).toISOString(),
      });
    }
  }
  return out;
}

const METRICS: Record<PeriodoKey, DashboardMetrics> = {
  dia: {
    conversas: 7,
    semIntervencao: 6,
    leadsQualificados: 2,
    primeiraRespostaMs: 11000,
    amostraMediana: 6,
    preferiuConfirmar: 1,
    respostasIa: 19,
    pessoasNovas: 3,
  },
  semana: {
    conversas: 42,
    semIntervencao: 31,
    leadsQualificados: 9,
    primeiraRespostaMs: 8000,
    amostraMediana: 38,
    preferiuConfirmar: 9,
    respostasIa: 128,
    pessoasNovas: 17,
  },
  quinzena: {
    conversas: 79,
    semIntervencao: 58,
    leadsQualificados: 15,
    primeiraRespostaMs: 9000,
    amostraMediana: 71,
    preferiuConfirmar: 17,
    respostasIa: 241,
    pessoasNovas: 29,
  },
  mes: {
    conversas: 151,
    semIntervencao: 112,
    leadsQualificados: 31,
    primeiraRespostaMs: 9000,
    amostraMediana: 138,
    preferiuConfirmar: 34,
    respostasIa: 486,
    pessoasNovas: 61,
  },
};

// Período anterior. `quinzena` fica NULA de propósito: é o caso que prova que,
// sem base para comparar, os selos somem e viram uma frase.
const ANTERIOR: Record<PeriodoKey, DashboardMetrics | null> = {
  dia: {
    ...METRICS.dia,
    semIntervencao: 4,
    primeiraRespostaMs: 26000,
    preferiuConfirmar: 0,
    pessoasNovas: 2,
  },
  semana: {
    ...METRICS.semana,
    semIntervencao: 26,
    primeiraRespostaMs: 21000,
    preferiuConfirmar: 12,
    pessoasNovas: 12,
  },
  quinzena: null,
  mes: {
    ...METRICS.mes,
    semIntervencao: 94,
    primeiraRespostaMs: 12000,
    preferiuConfirmar: 41,
    pessoasNovas: 55,
  },
};

const JANELAS = Object.fromEntries(
  ORDEM_PERIODOS.map((k) => {
    const p = PERIODOS[k];
    const lim = limites(p, AGORA);
    const j: JanelaCalculada = {
      key: k,
      metrics: METRICS[k],
      anterior: ANTERIOR[k],
      barras: barras(sintetico(p.dias), p.dias, lim.ate),
    };
    return [k, j];
  })
) as Record<PeriodoKey, JanelaCalculada>;

const MOVIMENTO = {
  "14": {
    dias: 14,
    barras: barras(sintetico(14), 14, AGORA),
    conversas: 42,
    conversasAnterior: 36,
  },
  "30": {
    dias: 30,
    barras: barras(sintetico(30), 30, AGORA),
    conversas: 151,
    conversasAnterior: 128,
  },
} satisfies Record<MovimentoKey, MovimentoJanela>;

const PERIODO = rotuloDoMes(2026, 7);

const MES: Resumo = {
  recebidas: 486,
  atendidasForaDoHorario: 213,
  atendidasEmFimDeSemanaOuFeriado: 47,
  conversasSemHumano: 38,
  leadsQualificados: 19,
  pedidosDeAgendamento: 6,
  respostasEmMenosDeUmMinuto: 122,
  primeiraRespostaMs: 42000,
  pico: { diaSemana: 0, hora: 17, mensagens: 31 },
  temHorario: true,
};

const ACUMULADO: Resumo = {
  recebidas: 4312,
  atendidasForaDoHorario: 1876,
  atendidasEmFimDeSemanaOuFeriado: 402,
  conversasSemHumano: 311,
  leadsQualificados: 164,
  pedidosDeAgendamento: 52,
  respostasEmMenosDeUmMinuto: 1094,
  primeiraRespostaMs: 39000,
  pico: { diaSemana: 0, hora: 17, mensagens: 268 },
  temHorario: true,
};

/** Horário comercial do preview, para a metade cinza da coluna. */
const ABERTO = (hora: number) => hora >= 8 && hora <= 18;

/**
 * As 24 colunas do preview.
 *
 * ⚠️ A SOMA DE `fora` TEM QUE SER EXATAMENTE `MES.atendidasForaDoHorario`, que é
 * o número da manchete. Na tela real quem garante isso é `barrasDeHora`, que
 * conta as mesmas linhas que a manchete conta; aqui, sem banco, a distribuição é
 * feita à mão e o RESTO do arredondamento cai na última hora, para o total
 * fechar sempre. O e2e confere essa igualdade lendo os `data-fora`.
 *
 * ⚠️ TODA hora recebe uma parte `fora`, inclusive as do meio do dia, e isso não
 * é enfeite: fora do expediente inclui FIM DE SEMANA. Um sábado às 14h é fora,
 * para quem abre de segunda a sexta. Se o preview deixasse as horas comerciais
 * só com cinza, ele não mostraria a pilha, que é a peça central do gráfico, e a
 * legenda ("incluindo fim de semana e feriado") pareceria não ter sentido.
 */
function horasSintetico(): BarraHora[] {
  // Forma plausível de um dia: pouco de madrugada, pico no fim da tarde.
  const peso = [
    3, 2, 1, 1, 1, 1, 2, 4, 7, 9, 10, 10, 8, 9, 10, 11, 12, 12, 9, 7, 6, 5, 4, 3,
  ];
  const total = MES.atendidasForaDoHorario ?? 0;
  const somaPeso = peso.reduce((a, b) => a + b, 0);
  const somaAberto = peso.reduce((s, p, hora) => (ABERTO(hora) ? s + p : s), 0);

  const colunas: BarraHora[] = peso.map((p, hora) => ({
    hora,
    // O cinza só existe em hora comercial, e não precisa fechar com nada.
    dentro: ABERTO(hora) ? Math.round((p / somaAberto) * 273) : 0,
    fora: Math.floor((p / somaPeso) * total),
  }));

  const falta = total - colunas.reduce((s, c) => s + c.fora, 0);
  colunas[23].fora += falta;
  return colunas;
}

const HORAS = horasSintetico();

export default function DesignPainelPage() {
  return (
    <div className="flex h-dvh flex-col bg-canvas md:flex-row md:gap-3 md:p-3">
      <NavRail clientName="Ótica Vision" activeHref="/painel" role="dono" />
      <CorpoDoPainel
        empresa="Ótica Vision"
        dados={{
          resumo: MES,
          frases: frasesDeValor(MES, PERIODO),
          periodo: PERIODO,
          acumulado: ACUMULADO,
          frasesAcumuladas: frasesDeValor(ACUMULADO, "desde o início"),
          horas: HORAS,
          horario: horarioDoGrafico(DEFAULT_HOURS),
          avisoHorario: true,
          janelas: JANELAS,
          motivos: MOTIVOS_MOCK,
          movimento: MOVIMENTO,
          desdeMs: null,
          esperando: 3,
          esperaMs: 12 * 60 * 1000,
          esperaTexto: "há 12 minutos",
          verbatim: {
            pergunta: "Boa noite! Vocês cobram pela avaliação? E quanto tempo demora?",
            perguntaHora: "21h34",
            latencia: "9 segundos",
            foraDoHorario: true,
            mensagens: [
              "Oi, Marcela! A avaliação com o time é sem custo e leva uns 20 minutos. Tenho horário amanhã às 10h ou às 15h30, qual fica melhor pra você?",
            ],
            nome: "Marcela A.",
            quando: "há 14 minutos",
            href: "/inbox",
          },
        }}
      />
    </div>
  );
}
