"use client";

import { CampoData } from "@/components/ui/campo-data";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FORMAS, ROTULO_DA_FORMA, VEZES_MAXIMO, type Forma } from "@/lib/financeiro";
import { cn } from "@/lib/utils";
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

/** "À vista", 2x, 3x...: the same list for the card and for the installments of a charge. */
export function CampoDeVezes({
  rotulo,
  valor,
  aoMudar,
  maximo,
  uma = "À vista",
}: {
  rotulo: string;
  valor: number;
  aoMudar: (n: number) => void;
  maximo: number;
  uma?: string;
}) {
  return (
    <Campo rotulo={rotulo}>
      <Select value={String(valor)} onValueChange={(v) => aoMudar(Number(v))}>
        <SelectTrigger size="field" className="w-full max-md:h-11" aria-label={rotulo}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {Array.from({ length: maximo }, (_, i) => i + 1).map((n) => (
            <SelectItem key={n} value={String(n)}>
              {n === 1 ? uma : `${n}x`}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Campo>
  );
}

/** Value (from outside), date, method and card installments of one payment, now or later: the same fields. */
export default function ComoFoiPago({
  meio,
  aoMudar,
  children,
}: {
  meio: MeioDoPagamento;
  aoMudar: (m: MeioDoPagamento) => void;
  /** The value field, first of the grid. */
  children: React.ReactNode;
}) {
  const { hoje } = useFinanceiro();
  const credito = meio.forma === "cartao_credito";
  return (
    <div className="grid grid-cols-2 items-start gap-3">
      {children}
      <Campo
        rotulo="Data do pagamento"
        erro={meio.data && meio.data > hoje ? "A data do pagamento não pode ser no futuro." : null}
      >
        <CampoData value={meio.data ?? hoje} max={hoje} onValueChange={(v) => aoMudar({ ...meio, data: v === hoje ? null : v })} />
      </Campo>
      <div className={cn(!credito && "col-span-2")}>
        <Campo rotulo="Forma de pagamento">
          <Select value={meio.forma ?? ""} onValueChange={(v) => aoMudar({ ...meio, forma: v as Forma })}>
            <SelectTrigger size="field" className="w-full max-md:h-11" aria-label="Forma de pagamento">
              <SelectValue placeholder="Selecione" />
            </SelectTrigger>
            <SelectContent>
              {FORMAS.map((f) => (
                <SelectItem key={f} value={f}>
                  {ROTULO_DA_FORMA[f]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Campo>
      </div>
      {credito && (
        <CampoDeVezes rotulo="Parcelas no cartão" valor={meio.vezes} aoMudar={(vezes) => aoMudar({ ...meio, vezes })} maximo={VEZES_MAXIMO} />
      )}
      {credito && meio.vezes > 1 && (
        <p className="col-span-2 -mt-1 text-legenda text-ink-3">Entra como um pagamento só, no valor cheio.</p>
      )}
    </div>
  );
}
