import { enviarTexto } from "@/lib/evolution";
import {
  ESPERA_ENTRE_TENTATIVAS_MS,
  enviarComTentativas,
  type ResultadoDoEnvio,
} from "@/lib/aviso-tentativas";

// O ÚNICO jeito de um aviso ao time sair no turno (pedido de ajuda, lead da campanha, agenda):
// o texto vai pela Evolution com até 3 tentativas (`lib/aviso-tentativas.ts`). Os envios de
// campanha e o aviso de uso de IA NÃO passam por aqui. `espera` existe para a conferência das
// falhas rodar sem esperar de verdade.
export const espera = { ms: ESPERA_ENTRE_TENTATIVAS_MS as readonly number[] };

export function enviarAvisoAoTime(
  instancia: string,
  destino: string,
  texto: string
): Promise<ResultadoDoEnvio & { tentativas: number }> {
  return enviarComTentativas(() => enviarTexto(instancia, destino, texto), { esperaMs: espera.ms });
}
