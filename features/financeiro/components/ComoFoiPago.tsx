"use client";

import { Button } from "@/components/ui/button";
import { CampoData } from "@/components/ui/campo-data";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FORMAS, ROTULO_DA_FORMA, VEZES_MAXIMO, type Forma } from "@/lib/financeiro";
import { useFinanceiro } from "./contexto";
import { Campo } from "./pecas";

export interface MeioDoPagamento {
  forma: Forma | null;
  /** A credit card split in installments: still one payment. */
  vezes: number;
  /** Null = today, said by the server. */
  data: string | null;
}
export const MEIO_VAZIO: MeioDoPagamento = { forma: null, vezes: 1, data: null };

/** What goes to the route. */
export const meioNoEnvio = (m: MeioDoPagamento & { forma: Forma }) => ({
  forma: m.forma,
  ...(m.forma === "cartao_credito" && m.vezes > 1 ? { vezes: m.vezes } : {}),
  ...(m.data ? { pagoEm: m.data } : {}),
});

/** Method, card times and date of one payment: the same fields when paying now and when paying later. */
export default function ComoFoiPago({ meio, aoMudar }: { meio: MeioDoPagamento; aoMudar: (m: MeioDoPagamento) => void }) {
  const { hoje } = useFinanceiro();
  return (
    <>
      <div role="group" aria-label="Como foi pago">
        <p className="mb-1 text-rotulo text-ink-3">Como foi pago</p>
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
          {FORMAS.map((f) => (
            <Button
              key={f}
              variant="alternavel"
              size="field"
              className="justify-center px-2 max-md:h-11"
              aria-pressed={meio.forma === f}
              onClick={() => aoMudar({ ...meio, forma: f })}
            >
              {ROTULO_DA_FORMA[f]}
            </Button>
          ))}
        </div>
      </div>
      {meio.forma === "cartao_credito" && (
        <Campo rotulo="Em quantas vezes">
          <Select value={String(meio.vezes)} onValueChange={(v) => aoMudar({ ...meio, vezes: Number(v) })}>
            <SelectTrigger size="field" className="w-full max-md:h-11" aria-label="Em quantas vezes">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Array.from({ length: VEZES_MAXIMO }, (_, i) => i + 1).map((n) => (
                <SelectItem key={n} value={String(n)}>
                  {n}x
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Campo>
      )}
      <Campo
        rotulo="Data do pagamento"
        erro={meio.data && meio.data > hoje ? "A data do pagamento não pode ser no futuro." : null}
      >
        <CampoData value={meio.data ?? hoje} max={hoje} onValueChange={(v) => aoMudar({ ...meio, data: v === hoje ? null : v })} />
      </Campo>
    </>
  );
}
