import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

/**
 * O rótulo de campo do login: o ícone à esquerda do texto, ligado ao campo por
 * `htmlFor`. Usado nas telas de entrada e na troca de senha do Perfil (04/12/2026;
 * antes eram oito cópias à mão).
 */
export default function RotuloComIcone({
  htmlFor,
  icone: Icone,
  children,
}: {
  htmlFor: string;
  icone: LucideIcon;
  children: ReactNode;
}) {
  return (
    <label htmlFor={htmlFor} className="flex items-center gap-1.5 text-apoio font-medium">
      <Icone size={15} aria-hidden className="text-ink-2" />
      {children}
    </label>
  );
}
