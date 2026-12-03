import { Card } from "@/components/ui/card";

// As peças comuns às três abas do Perfil (ajuste do dono, 02/12/2026: todas as abas no
// mesmo padrão de cartões da aba "Plano e pagamento"): o título de seção e o cartão de um
// dado (rótulo em caixa alta, valor e, se houver, a ação embaixo).

export function SecaoTitulo({ titulo }: { titulo: string }) {
  return <h2 className="mb-2 text-cartao">{titulo}</h2>;
}

export function CartaoDeDado({
  rotulo,
  valor,
  children,
  slot,
}: {
  rotulo: string;
  valor?: React.ReactNode;
  children?: React.ReactNode;
  slot?: string;
}) {
  return (
    <Card variant="secao" className="flex flex-col gap-1" data-slot={slot}>
      <p className="text-rotulo uppercase text-ink-2">{rotulo}</p>
      {valor !== undefined && <div className="text-corpo font-semibold">{valor}</div>}
      {children && <div className="mt-1">{children}</div>}
    </Card>
  );
}
