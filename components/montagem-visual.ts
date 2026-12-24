import { Bell, Bot, FileText, MessagesSquare, QrCode, type LucideIcon } from "lucide-react";
import type { PassoMontagem } from "@/lib/onboarding";

/**
 * O ícone de cada passo da montagem. A abertura e o título de cada passo leem DAQUI, para
 * o passo ter a mesma cara no mapa e na própria tela.
 *
 * Uma moldura só para os cinco (23/12/2026): a lilás com tinta roxa das seções do Agente.
 * A cor por passo saiu, porque cor na tela é de estado e da IA.
 */
export const ICONE_DO_PASSO: Record<PassoMontagem, LucideIcon> = {
  quem: Bot,
  sabe: FileText,
  testar: MessagesSquare,
  conectar: QrCode,
  avisos: Bell,
};
