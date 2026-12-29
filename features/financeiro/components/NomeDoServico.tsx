"use client";

import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { AreaRolavel } from "@/components/ui/dissolver-rolagem";
import { Input } from "@/components/ui/input";
import { NOME_DO_ITEM_MAXIMO, chaveDoServico, dinheiro } from "@/lib/financeiro";
import { useDebounce } from "@/lib/use-debounce";
import { cn } from "@/lib/utils";
import { useBuscaDeServicos } from "../hooks/useFinanceiro";
import { useFinanceiro } from "./contexto";
import { Campo } from "./pecas";

/**
 * Type any name, or pick one of the saved and agenda services (server search, 10 at most). A combobox:
 * arrows walk the list, Enter picks, Esc closes only the list.
 */
export default function NomeDoServico({
  rotulo,
  nome,
  onNome,
  onEscolher,
  className,
}: {
  rotulo: string;
  nome: string;
  onNome: (nome: string) => void;
  onEscolher: (s: { nome: string; preco: number | null }) => void;
  className?: string;
}) {
  const { fonte } = useFinanceiro();
  const [aberto, setAberto] = useState(false);
  const [ativo, setAtivo] = useState(-1);
  const id = useId();
  const busca = useDebounce(nome.trim(), 250);
  const q = useBuscaDeServicos(fonte, busca, aberto);
  // The answer may still be of the previous letters: only what matches now is shown.
  const digitado = chaveDoServico(nome);
  const sugestoes = (q.data ?? []).filter((s) => s.nome !== nome && chaveDoServico(s.nome).includes(digitado));
  const lista = aberto && sugestoes.length > 0;
  const escolhido = lista && ativo < sugestoes.length ? ativo : -1;

  const abrir = () => {
    setAberto(true);
    setAtivo(-1);
  };
  const escolher = (s: { nome: string; preco: number | null }) => {
    onEscolher(s);
    setAberto(false);
  };

  return (
    <div
      className={cn("relative min-w-0 flex-1 basis-40", className)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setAberto(false);
      }}
    >
      <Campo rotulo={rotulo}>
        <Input
          role="combobox"
          aria-expanded={lista}
          aria-controls={id}
          aria-autocomplete="list"
          aria-activedescendant={escolhido >= 0 ? `${id}-${escolhido}` : undefined}
          value={nome}
          // Opened by a click or by typing, never by the dialog's own focus.
          onClick={abrir}
          onChange={(e) => {
            onNome(e.target.value);
            abrir();
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              if (!lista) return abrir();
              const passo = e.key === "ArrowDown" ? 1 : -1;
              setAtivo(escolhido < 0 && passo < 0 ? sugestoes.length - 1 : (escolhido + passo + sugestoes.length) % sugestoes.length);
            } else if (e.key === "Enter" && escolhido >= 0) {
              e.preventDefault();
              escolher(sugestoes[escolhido]);
            } else if (e.key === "Escape" && lista) {
              setAberto(false);
            }
          }}
          maxLength={NOME_DO_ITEM_MAXIMO}
          autoComplete="off"
          placeholder="Digite ou escolha"
        />
      </Campo>
      {lista && (
        // Over what comes below: a list that pushed the screen would move the button being clicked.
        <div
          className="absolute inset-x-0 top-full z-20 min-w-[min(18rem,calc(100vw-3rem))] mt-1 overflow-hidden rounded-lg border border-line bg-raised shadow-[var(--panel-shadow)]"
          data-financeiro="sugestoes"
        >
          <AreaRolavel className="max-h-56">
            <ul id={id} role="listbox" aria-label="Sugestões">
              {sugestoes.map((s, i) => (
                <li key={s.nome} role="presentation">
                  <Button
                    id={`${id}-${i}`}
                    role="option"
                    aria-selected={i === escolhido}
                    tabIndex={-1}
                    variant="linha"
                    size="linha"
                    className="min-h-11 w-full aria-selected:bg-[var(--active-bg)]"
                    ref={(el) => {
                      if (el && i === escolhido) el.scrollIntoView({ block: "nearest" });
                    }}
                    // Keeps the focus in the field, so the list does not close before the click.
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => escolher(s)}
                  >
                    <span className="min-w-0 flex-1 truncate">{s.nome}</span>
                    {s.preco !== null && <span className="shrink-0 text-legenda tabular-nums text-ink-3">{dinheiro(s.preco)}</span>}
                  </Button>
                </li>
              ))}
            </ul>
          </AreaRolavel>
        </div>
      )}
    </div>
  );
}
