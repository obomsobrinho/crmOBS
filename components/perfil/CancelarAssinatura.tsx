"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { FraseValor } from "@/lib/valor";
import type { FonteDaCobranca } from "@/lib/cobranca-fonte";
import { dataLongaSP } from "@/lib/fuso";
import type { AcessoAoCancelar } from "@/lib/billing";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";

// Cancelar, no fim da aba "Plano e pagamento". O diálogo traz o acumulado de valor (o
// antídoto que já existia em /assinatura: números reais, nunca inflados), o motivo
// opcional e o botão principal é MANTER. Cancelar mantém o acesso até o fim do período já
// pago ou do teste em curso (decisões do dono, 02 e 03/12/2026). A data vem do servidor
// (`acessoAoCancelar`, a mesma conta que o cancelamento grava): a tela nunca promete outra.

export default function CancelarAssinatura({
  fonte,
  frasesAcumuladas,
  acesso,
}: {
  fonte: FonteDaCobranca;
  frasesAcumuladas: FraseValor[];
  /** O que o cancelamento gravaria agora; `null` = trava na hora. */
  acesso: AcessoAoCancelar | null;
}) {
  const router = useRouter();
  const [aberto, setAberto] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const frasePeriodo = acesso
    ? `Você continua usando até ${dataLongaSP(acesso.ate)}, ${acesso.motivo === "teste" ? "o fim do teste" : "o fim do período pago"}. Nada é apagado.`
    : "Não há período pago pela frente: ao cancelar, a conta fica em modo leitura na hora. Nada é apagado.";

  async function cancelar() {
    setErro(null);
    setEnviando(true);
    try {
      await fonte.cancelar(motivo.trim());
      setAberto(false);
      // eslint-disable-next-line no-restricted-syntax -- cancelar muda o estado da CONTA (aviso, plano, botões), que a tela inteira lê no servidor: o mesmo caso de login e troca de conta
      router.refresh();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "não foi possível cancelar.");
    }
    setEnviando(false);
  }

  return (
    <Card variant="secao" className="flex flex-wrap items-center justify-between gap-3" data-slot="cancelar-assinatura">
      <div className="min-w-0">
        <p className="text-cartao">Cancelar assinatura</p>
        <p className="text-apoio text-ink-2">{frasePeriodo}</p>
      </div>
      <Button variant="outline" size="field" className="border-danger-line text-danger-ink hover:bg-danger-surface" onClick={() => setAberto(true)}>
        Cancelar assinatura
      </Button>

      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent tamanho="gestao" className="gap-4 p-5">
          <DialogTitle>Cancelar a assinatura?</DialogTitle>
          {frasesAcumuladas.length > 0 && (
            <div className="space-y-2 rounded-lg border border-line bg-bloco p-3">
              <p className="text-rotulo uppercase text-ink-3">O que a IA já fez nesta conta</p>
              <ul className="space-y-1.5">
                {frasesAcumuladas.map((f) => (
                  <li key={f.key} className="flex gap-2 text-apoio">
                    <span className="shrink-0 font-semibold tabular-nums">{f.numero}</span>
                    <span className="text-ink-2">{f.texto}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <DialogDescription>
            A cobrança para. {frasePeriodo}
            {acesso && " Depois a conta fica em modo leitura, com as conversas e configurações guardadas."}
          </DialogDescription>
          <div className="space-y-1.5">
            <label htmlFor="motivo" className="text-apoio font-medium">
              O que motivou? (opcional)
            </label>
            <Textarea
              id="motivo"
              rows={3}
              maxLength={500}
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              placeholder="Ajuda a gente a melhorar."
              className="resize-none"
            />
          </div>
          {erro && <p className="text-apoio text-danger-ink">{erro}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              variant="outline"
              size="field"
              onClick={cancelar}
              carregando={enviando}
              className="border-danger-line text-danger-ink hover:bg-danger-surface"
            >
              {enviando ? "Cancelando…" : acesso ? "Cancelar no fim do período" : "Cancelar agora"}
            </Button>
            <Button size="field" onClick={() => setAberto(false)}>
              Manter a assinatura
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
