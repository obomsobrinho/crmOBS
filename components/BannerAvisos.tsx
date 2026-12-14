import { BellOff } from "lucide-react";
import { Aviso } from "@/components/ui/aviso";
import { AVISOS_NAO_CHEGAM } from "@/features/nucleo/regras/textos";

// FAIXA DOS AVISOS QUE NÃO CHEGAM (R1, O6, caso C16).
//
// O número de avisos recusou um aviso (ou o WhatsApp disse que ele não existe)
// e, desde então, a empresa não recebe pedido de ajuda, lead de campanha nem
// lembrete da agenda. A marca é `clients.avisos_falhando_desde`, gravada pelas
// funções `nucleo_*` e lida no mesmo select da sessão (sem viagem a mais); ela
// some quando o próximo aviso é aceito. Quem vê é a empresa inteira: o número
// de avisos é da conta, não de quem cadastrou.
export default function BannerAvisos() {
  return (
    <Aviso tom="warn" forma="faixa" data-slot="avisos-banner" role="status">
      <BellOff size={16} className="shrink-0 text-warn-ink" aria-hidden />
      <p className="min-w-0 flex-1 text-apoio text-warn-ink">{AVISOS_NAO_CHEGAM}</p>
    </Aviso>
  );
}
