"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Lock } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import CampoSenha from "@/components/CampoSenha";
import TelaDeEntrada, { CabecalhoDaEntrada } from "@/components/TelaDeEntrada";
import { Aviso } from "@/components/ui/aviso";
import { Button } from "@/components/ui/button";

// A tela de criar a senha, aberta pelo link do e-mail (cadastro, convite de equipe
// ou "esqueci minha senha"; a sessão já foi gravada em /auth/confirm). O CRM nunca
// define a senha por ninguém. Desde 04/12/2026 tem o desenho do login e o olho em
// cada campo (dono: "não consigo visualizar a senha digitada").
//
// `preview` (só `/design/definir-senha`): não lê sessão nem salva, para a tela
// poder ser vista sem abrir um link de e-mail de verdade.
export default function DefinirSenha({ preview = false }: { preview?: boolean }) {
  const router = useRouter();
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [ready, setReady] = useState<boolean | null>(preview ? true : null);

  useEffect(() => {
    if (preview) return;
    const supabase = createClient();
    void (async () => {
      const { data } = await supabase.auth.getUser();
      setReady(!!data.user);
    })();
  }, [preview]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (pw.length < 8) {
      setError("A senha precisa de ao menos 8 caracteres.");
      return;
    }
    if (pw !== pw2) {
      setError("As senhas não conferem.");
      return;
    }
    if (preview) return;
    setLoading(true);
    const supabase = createClient();
    const { error } = await supabase.auth.updateUser({ password: pw });
    if (error) {
      setError("Não foi possível definir a senha. Abra o link do convite de novo.");
      setLoading(false);
      return;
    }
    router.replace("/");
    router.refresh();
  }

  return (
    <TelaDeEntrada>
      <form onSubmit={handleSubmit} className="space-y-4">
        <CabecalhoDaEntrada titulo="Crie sua senha">
          É com ela que você entra daqui para frente.
        </CabecalhoDaEntrada>

        {ready === false && (
          <Aviso forma="plana">
            Sua sessão expirou. Abra novamente o link do convite no seu e-mail.
          </Aviso>
        )}

        <div className="space-y-1.5">
          <label htmlFor="pw" className="flex items-center gap-1.5 text-apoio font-medium">
            <Lock size={15} aria-hidden className="text-ink-2" />
            Nova senha
          </label>
          <CampoSenha
            id="pw"
            autoComplete="new-password"
            placeholder="Ao menos 8 caracteres"
            required
            value={pw}
            onChange={(e) => setPw(e.target.value)}
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="pw2" className="flex items-center gap-1.5 text-apoio font-medium">
            <Lock size={15} aria-hidden className="text-ink-2" />
            Repita a senha
          </label>
          <CampoSenha
            id="pw2"
            autoComplete="new-password"
            placeholder="Digite de novo"
            required
            value={pw2}
            onChange={(e) => setPw2(e.target.value)}
          />
        </div>

        {error && <p className="text-apoio text-danger-ink">{error}</p>}

        <Button
          type="submit"
          size="field"
          carregando={loading}
          disabled={ready === false}
          className="w-full justify-center max-md:h-11"
        >
          {loading ? (
            "Salvando…"
          ) : (
            <>
              Salvar e entrar
              <ArrowRight size={16} aria-hidden />
            </>
          )}
        </Button>
      </form>
    </TelaDeEntrada>
  );
}
