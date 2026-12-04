"use client";

import { useState } from "react";
import { CheckCircle2, KeyRound, Lock } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import CampoSenha from "@/components/CampoSenha";
import { CartaoDeDado } from "@/components/perfil/pecas";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { AreaRolavel } from "@/components/ui/dissolver-rolagem";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { useCelular } from "@/lib/useCelular";

// Troca de senha de quem já está logado. Fala com o Supabase Auth direto do
// browser: nenhuma senha passa pelo nosso servidor nem é gravada por nós.
//
// A senha atual é conferida antes (signInWithPassword com o mesmo e-mail) porque
// updateUser NÃO pede a senha antiga: sem essa checagem, quem senta na máquina
// com a sessão aberta troca a senha do dono e toma a conta.
//
// Desenho (04/12/2026, revisão das telas de conta): fechada, é um cartão como os
// outros do Perfil ("Senha", com o botão); aberta, os campos são os do login, com
// o olho em cada um (`CampoSenha`) e o mesmo ícone no rótulo.
const MIN = 8;

export default function ChangePassword({ email }: { email: string }) {
  const [aberto, setAberto] = useState(false);
  const [atual, setAtual] = useState("");
  const [nova, setNova] = useState("");
  const [nova2, setNova2] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const [loading, setLoading] = useState(false);
  const celular = useCelular();

  function limpar() {
    setAtual("");
    setNova("");
    setNova2("");
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setOk(false);

    if (nova.length < MIN) {
      setError(`A nova senha precisa de ao menos ${MIN} caracteres.`);
      return;
    }
    if (nova !== nova2) {
      setError("As senhas não conferem.");
      return;
    }
    if (nova === atual) {
      setError("A nova senha precisa ser diferente da atual.");
      return;
    }

    setLoading(true);
    const supabase = createClient();

    const { error: authErr } = await supabase.auth.signInWithPassword({
      email,
      password: atual,
    });
    if (authErr) {
      setError("A senha atual está incorreta.");
      setLoading(false);
      return;
    }

    const { error: updErr } = await supabase.auth.updateUser({ password: nova });
    if (updErr) {
      setError("Não foi possível trocar a senha. Tente de novo.");
      setLoading(false);
      return;
    }

    limpar();
    setOk(true);
    setAberto(false);
    setLoading(false);
  }

  function fechar() {
    setAberto(false);
    setError(null);
    limpar();
  }

  const formulario = (
    <FormularioSenha
      onSubmit={handleSubmit}
      atual={atual}
      setAtual={setAtual}
      nova={nova}
      setNova={setNova}
      nova2={nova2}
      setNova2={setNova2}
      error={error}
      loading={loading}
      onCancelar={fechar}
      naFolha={celular}
    />
  );

  // CELULAR (plano do mobile, fase 2): o formulário abre numa FOLHA de baixo, e
  // não no lugar do cartão. Três campos de senha no meio de uma página rolável
  // somem atrás do teclado; na folha eles ficam juntos, acima dele.
  if (!aberto || celular) {
    return (
      <>
        {/* A grade do Perfil: o cartão tem a largura dos cartões de cima. */}
        <div className="grid gap-3 md:grid-cols-2">
          <CartaoDeDado
            rotulo="Senha"
            valor={
              <>
                <span aria-hidden>••••••••</span>
                <span className="sr-only">Definida</span>
              </>
            }
            slot="perfil-senha"
          >
            <div className="space-y-2">
              {ok && (
                <p role="status" className="flex items-center gap-1.5 text-apoio text-human-ink">
                  <CheckCircle2 size={15} aria-hidden className="shrink-0" />
                  Senha trocada. Use a nova no próximo login.
                </p>
              )}
              <Button
                variant="outline"
                size="control"
                onClick={() => {
                  setAberto(true);
                  setOk(false);
                }}
              >
                <KeyRound size={15} aria-hidden className="text-brand-ink" />
                Trocar minha senha
              </Button>
            </div>
          </CartaoDeDado>
        </div>
        {celular && (
          <Sheet open={aberto} onOpenChange={(v) => (v ? setAberto(true) : fechar())}>
            <SheetContent lado="baixo" aria-describedby={undefined}>
              <SheetTitle className="sr-only">Trocar minha senha</SheetTitle>
              <AreaRolavel className="p-4">{formulario}</AreaRolavel>
            </SheetContent>
          </Sheet>
        )}
      </>
    );
  }

  return <div className="grid gap-3 md:grid-cols-2">{formulario}</div>;
}

/** Um campo de senha com o rótulo do login (cadeado à esquerda). */
function CampoDaTroca({
  id,
  rotulo,
  valor,
  aoMudar,
  autoComplete,
  placeholder,
}: {
  id: string;
  rotulo: string;
  valor: string;
  aoMudar: (v: string) => void;
  autoComplete: "current-password" | "new-password";
  placeholder: string;
}) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="flex items-center gap-1.5 text-apoio font-medium">
        <Lock size={15} aria-hidden className="text-ink-2" />
        {rotulo}
      </label>
      <CampoSenha
        id={id}
        autoComplete={autoComplete}
        placeholder={placeholder}
        required
        value={valor}
        onChange={(e) => aoMudar(e.target.value)}
      />
    </div>
  );
}

function FormularioSenha({
  onSubmit,
  atual,
  setAtual,
  nova,
  setNova,
  nova2,
  setNova2,
  error,
  loading,
  onCancelar,
  naFolha,
}: {
  onSubmit: (e: React.FormEvent) => void;
  atual: string;
  setAtual: (v: string) => void;
  nova: string;
  setNova: (v: string) => void;
  nova2: string;
  setNova2: (v: string) => void;
  error: string | null;
  loading: boolean;
  onCancelar: () => void;
  /** Dentro da folha do celular: sem moldura própria, a folha já é a moldura. */
  naFolha: boolean;
}) {
  const campos = (
    <form onSubmit={onSubmit} className="space-y-4">
      <div className="flex items-center gap-2">
        <KeyRound size={15} aria-hidden className="text-brand-ink" />
        <h2 className="text-cartao">Trocar minha senha</h2>
      </div>

      <CampoDaTroca
        id="pw-atual"
        rotulo="Senha atual"
        valor={atual}
        aoMudar={setAtual}
        autoComplete="current-password"
        placeholder="A que você usa hoje"
      />
      <CampoDaTroca
        id="pw-nova"
        rotulo="Nova senha"
        valor={nova}
        aoMudar={setNova}
        autoComplete="new-password"
        placeholder={`Ao menos ${MIN} caracteres`}
      />
      <CampoDaTroca
        id="pw-nova2"
        rotulo="Repita a nova senha"
        valor={nova2}
        aoMudar={setNova2}
        autoComplete="new-password"
        placeholder="Digite de novo"
      />

      {error && (
        <p role="alert" className="text-apoio text-danger-ink">
          {error}
        </p>
      )}

      {/* No celular, os dois botões na largura toda, como no login; no
          computador, lado a lado no fim do cartão. */}
      <div className={naFolha ? "flex flex-col gap-2" : "flex items-center gap-2"}>
        <Button
          type="submit"
          size="field"
          carregando={loading}
          className={naFolha ? "w-full justify-center max-md:h-11" : undefined}
        >
          {loading ? "Salvando…" : "Salvar nova senha"}
        </Button>
        <Button
          variant="outline"
          size="field"
          type="button"
          onClick={onCancelar}
          className={naFolha ? "w-full justify-center max-md:h-11" : undefined}
        >
          Cancelar
        </Button>
      </div>
    </form>
  );

  if (naFolha) return campos;
  return <Card variant="secao">{campos}</Card>;
}
