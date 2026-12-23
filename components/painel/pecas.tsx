"use client";

import { TrendingUp, TrendingDown } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { Delta } from "@/lib/delta";
import { numeroBR } from "@/lib/format";
import { useContagem } from "@/components/painel/useContagem";

// Peças pequenas que os dois blocos com estado do painel (operação e movimento)
// compartilham. Ficam juntas num arquivo só para não virarem três arquivos de
// vinte linhas.

/**
 * Selo de variação, ou a frase de "sem base". Nunca um número inventado.
 *
 * Veio de `DashboardCards.tsx`, que deixou de existir na rodada 3. O TOM sai de
 * `lib/delta.ts`, que sabe a direção certa de cada número: no tempo de resposta
 * menos é melhor, e sem essa regra o selo ficaria verde num atendimento que
 * piorou.
 */
export function Selo({
  delta,
  sufixo,
  contra,
  solto = false,
}: {
  delta: Delta;
  /**
   * Contra o que se compara ("os 7 dias anteriores"): vai para o título e para o leitor de tela, sem mudar a pílula.
   * A central do dono o usa (não há subtítulo que diga a base).
   */
  contra?: string;
  /**
   * A BASE da comparação, DENTRO da pílula. Ex.: "vs. 36".
   *
   * Dentro e não ao lado porque na prancha o selo do movimento é uma peça só
   * ("↗ +17% vs. 36"). Porcentagem sozinha obriga a pessoa a caçar a base no
   * subtítulo, e a base é metade da informação. Some junto com o selo quando
   * não há período anterior, que é o certo: sem base não há o que citar.
   */
  sufixo?: string;
  /** Sem moldura, ao lado do número (o painel, 23/12/2026): verde só na notícia boa, cinza no resto. */
  solto?: boolean;
}) {
  if (delta.tipo === "sem-base") {
    return (
      <span data-variacao="sem-base" className="text-legenda text-ink-3">
        {delta.texto}
      </span>
    );
  }
  const variant = solto
    ? delta.tom === "bom"
      ? "solto-bom"
      : "solto"
    : delta.tom === "bom"
      ? "delta-bom"
      : delta.tom === "ruim"
        ? "delta-ruim"
        : "delta-neutro";
  const Seta = delta.subiu ? TrendingUp : TrendingDown;
  const igual = delta.texto === "igual";
  return (
    <Badge
      variant={variant}
      data-variacao={delta.tom}
      data-sentido={igual ? "igual" : delta.subiu ? "subiu" : "desceu"}
      title={contra ? `Contra ${contra}` : undefined}
    >
      {!igual && <Seta size={12} aria-hidden />}
      {delta.texto}
      {sufixo && <span className="font-medium opacity-80">{sufixo}</span>}
      {contra && <span className="sr-only"> contra {contra}</span>}
    </Badge>
  );
}

/**
 * Um numeral que corre até o valor: 0 na entrada da tela, valor atual na troca
 * de período. `formatar` existe para o tempo de resposta, que conta em
 * milissegundos e sai como "8s".
 */
export function NumeroAnimado({
  valor,
  formatar,
}: {
  valor: number;
  formatar?: (n: number) => string;
}) {
  const n = useContagem(valor);
  return <>{formatar ? formatar(n) : numeroBR(n)}</>;
}
