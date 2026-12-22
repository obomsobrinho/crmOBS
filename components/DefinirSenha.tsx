"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { CampoSenhaComRotulo, MIN_SENHA } from "@/components/CampoSenha";
import TelaDeEntrada, {
  AvisoLinkVencido,
  BotaoDaEntrada,
  CabecalhoDaEntrada,
  ErroDaEntrada,
} from "@/components/TelaDeEntrada";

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
    if (pw.length < MIN_SENHA) {
      setError(`A senha precisa de ao menos ${MIN_SENHA} caracteres.`);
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
      // Só é link vencido se a sessão sumiu. Com sessão, a recusa é da senha (o
      // Supabase recusa, por exemplo, a mesma senha de antes): a tela segue usável.
      const { data } = await supabase.auth.getUser();
      if (!data.user) setReady(false);
      setError(data.user ? "Não foi possível salvar essa senha. Tente outra." : "Não foi possível salvar a senha.");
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

        {/* Cada link do Supabase vale UMA vez: "abra o link de novo" prendia a
            pessoa num link morto. O caminho é pedir outro, o mesmo do login. */}
        {ready === false && <AvisoLinkVencido />}

        <CampoSenhaComRotulo
          id="pw"
          rotulo="Nova senha"
          autoComplete="new-password"
          placeholder={`Ao menos ${MIN_SENHA} caracteres`}
          value={pw}
          onChange={(e) => setPw(e.target.value)}
        />
        <CampoSenhaComRotulo
          id="pw2"
          rotulo="Repita a senha"
          autoComplete="new-password"
          placeholder="Digite de novo"
          value={pw2}
          onChange={(e) => setPw2(e.target.value)}
        />

        {error && <ErroDaEntrada>{error}</ErroDaEntrada>}

        <BotaoDaEntrada
          carregando={loading}
          disabled={ready === false}
          rotulo="Salvar e entrar"
          rotuloCarregando="Salvando…"
        />
      </form>
    </TelaDeEntrada>
  );
}
