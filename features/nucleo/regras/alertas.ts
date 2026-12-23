// What makes the core call the product owner (spec 15.2). Pure: the counts come from
// `nucleo_medir_alertas`, the once per hour from `nucleo_reivindicar_alerta`.

export type MedidaDosAlertas = {
  esperando: number;
  espera_segundos: number;
  execucoes: number;
  falhas: number;
  envios_sem_resposta: number;
};

export type TipoDeAlerta = "fila" | "falhas" | "envios";
export type AlertaDoNucleo = { tipo: TipoDeAlerta; texto: string };

const ESPERA_MAXIMA_S = 5 * 60;
const PARTE_DE_FALHAS = 0.2;
/** With few messages one failure alone would be 100 percent. */
const MINIMO_DE_FALHAS = 3;
const ENVIOS_SEM_RESPOSTA = 5;

export function alertasDoNucleo(m: MedidaDosAlertas): AlertaDoNucleo[] {
  const saida: AlertaDoNucleo[] = [];
  if (m.esperando > 0 && m.espera_segundos > ESPERA_MAXIMA_S) {
    const quantas = m.esperando === 1 ? "1 mensagem de cliente espera" : `${m.esperando} mensagens de clientes esperam`;
    saida.push({
      tipo: "fila",
      texto: `⚠️ Atendimento atrasado\n\n${quantas} resposta da IA. A mais antiga está parada há ${Math.floor(m.espera_segundos / 60)} minutos.`,
    });
  }
  if (m.falhas >= MINIMO_DE_FALHAS && m.falhas > m.execucoes * PARTE_DE_FALHAS) {
    saida.push({
      tipo: "falhas",
      texto: `⚠️ A IA está falhando\n\n${m.falhas} de ${m.execucoes} respostas falharam nos últimos 15 minutos. Ela tenta de novo sozinha e chama o time da empresa quando não consegue.`,
    });
  }
  if (m.envios_sem_resposta > ENVIOS_SEM_RESPOSTA) {
    saida.push({
      tipo: "envios",
      texto: `⚠️ WhatsApp sem confirmar os envios\n\n${m.envios_sem_resposta} mensagens da IA saíram na última hora sem confirmação de entrega.`,
    });
  }
  return saida;
}
