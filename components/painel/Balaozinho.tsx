import { cn } from "@/lib/utils";

/** O balão de conversa do painel, a mesma forma na fila, nos desenhos e nas legendas. */
export default function Balaozinho({
  quem,
  pontos = false,
  className,
}: {
  /** `ia`: seguiu sozinha; `time`: alguém entrou; ausente: a cor vem de quem usa. */
  quem?: "ia" | "time";
  /** As reticências de "esperando". */
  pontos?: boolean;
  className?: string;
}) {
  return (
    <svg viewBox="0 0 22 20" aria-hidden data-quem={quem} className={cn(quem && "painel-balaozinho", className)}>
      <path d="M5.5 1.5h11a4 4 0 0 1 4 4v5a4 4 0 0 1-4 4H9.2l-4.4 3.6c-.5.4-1.1.1-1.1-.5v-3.5A4 4 0 0 1 1.5 10.5v-5a4 4 0 0 1 4-4z" />
      {pontos && (
        <g className="fill-warn-surface">
          <circle cx="7" cy="8" r="1.3" />
          <circle cx="11" cy="8" r="1.3" />
          <circle cx="15" cy="8" r="1.3" />
        </g>
      )}
    </svg>
  );
}
