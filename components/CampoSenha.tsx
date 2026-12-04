"use client";

import { useState, type ComponentProps } from "react";
import { Eye, EyeOff, Lock } from "lucide-react";
import RotuloComIcone from "@/components/RotuloComIcone";
import { Button } from "@/components/ui/button";
import { CampoComAcao } from "@/components/ui/campo-com-acao";

// Campo de senha com o olho que mostra o que foi digitado. Era só do login; a tela
// de definir senha ganhou o mesmo em 04/12/2026 (dono: "não consigo visualizar a
// senha digitada"). Cada campo tem o seu olho.

/** O tamanho mínimo de uma senha nova, em definir senha e em trocar senha. */
export const MIN_SENHA = 8;

type PropsDoCampo = Omit<ComponentProps<typeof CampoComAcao>, "acao" | "type">;

export default function CampoSenha(props: PropsDoCampo) {
  const [ver, setVer] = useState(false);
  return (
    <CampoComAcao
      {...props}
      type={ver ? "text" : "password"}
      // Com o olho ligado o campo vira texto: o teclado do celular não pode
      // capitalizar nem corrigir a senha.
      autoCapitalize="none"
      autoCorrect="off"
      spellCheck={false}
      acao={
        <Button
          type="button"
          variant="ghost"
          size="icon-control"
          onClick={() => setVer((v) => !v)}
          className="text-ink-3 max-md:size-11"
        >
          {ver ? <EyeOff size={16} /> : <Eye size={16} />}
          {/* ⚠️ Texto, e não `aria-label`: `getByLabel("Senha")` dos testes de
              login casa aria-label por pedaço, e "Mostrar senha" viraria um
              segundo alvo. */}
          <span className="sr-only">{ver ? "Ocultar senha" : "Mostrar senha"}</span>
        </Button>
      }
    />
  );
}

/** O campo de senha com o rótulo do login (cadeado à esquerda). `id` liga os dois. */
export function CampoSenhaComRotulo({
  id,
  rotulo,
  ...props
}: PropsDoCampo & { id: string; rotulo: string }) {
  return (
    <div className="space-y-1.5">
      <RotuloComIcone htmlFor={id} icone={Lock}>
        {rotulo}
      </RotuloComIcone>
      <CampoSenha id={id} required {...props} />
    </div>
  );
}
