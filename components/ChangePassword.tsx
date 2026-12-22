"use client";

import { useState } from "react";
import { CheckCircle2, KeyRound } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { CampoSenhaComRotulo, MIN_SENHA } from "@/components/CampoSenha";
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

    if (nova.length < MIN_SENHA) {
      setError(`A nova senha precisa de ao menos ${MIN_SENHA} caracteres.`);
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
  const noLugarDoCartao = aberto && !celular;
  return (
    <>
      {/* A grade do Perfil: o cartão tem a largura dos cartões de cima. */}
      <div className="grid gap-3 md:grid-cols-2">
        {noLugarDoCartao ? (
          formulario
        ) : (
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
        )}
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
  // No celular, os dois botões na largura toda, como no login; no computador,
  // lado a lado no fim do cartão.
  const larguraDoBotao = naFolha ? "w-full justify-center max-md:h-11" : undefined;
  const campos = (
    <form onSubmit={onSubmit} className="space-y-4">
      <div className="flex items-center gap-2">
        <KeyRound size={15} aria-hidden className="text-brand-ink" />
        <h2 className="text-cartao">Trocar minha senha</h2>
      </div>

      <CampoSenhaComRotulo
        id="pw-atual"
        rotulo="Senha atual"
        autoComplete="current-password"
        placeholder="A que você usa hoje"
        value={atual}
        onChange={(e) => setAtual(e.target.value)}
      />
      <CampoSenhaComRotulo
        id="pw-nova"
        rotulo="Nova senha"
        autoComplete="new-password"
        placeholder={`Ao menos ${MIN_SENHA} caracteres`}
        value={nova}
        onChange={(e) => setNova(e.target.value)}
      />
      <CampoSenhaComRotulo
        id="pw-nova2"
        rotulo="Repita a nova senha"
        autoComplete="new-password"
        placeholder="Digite de novo"
        value={nova2}
        onChange={(e) => setNova2(e.target.value)}
      />

      {error && (
        <p role="alert" className="text-apoio text-danger-ink">
          {error}
        </p>
      )}

      <div className={naFolha ? "flex flex-col gap-2" : "flex items-center gap-2"}>
        <Button type="submit" size="field" carregando={loading} className={larguraDoBotao}>
          {loading ? "Salvando…" : "Salvar nova senha"}
        </Button>
        <Button
          variant="outline"
          size="field"
          type="button"
          onClick={onCancelar}
          className={larguraDoBotao}
        >
          Cancelar
        </Button>
      </div>
    </form>
  );

  if (naFolha) return campos;
  return <Card variant="secao">{campos}</Card>;
}
