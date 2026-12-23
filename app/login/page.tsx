"use client";

import { use, useState } from "react";
import Link from "next/link";
import { Lock, Mail } from "lucide-react";
import { useRouter } from "next/navigation";
import { TRIAL_DAYS } from "@/lib/billing";
import { createClient } from "@/lib/supabase/client";
import CampoSenha from "@/components/CampoSenha";
import TelaDeEntrada, {
  AvisoLinkVencido,
  BotaoDaEntrada,
  CabecalhoDaEntrada,
  ErroDaEntrada,
  RodapeDaEntrada,
} from "@/components/TelaDeEntrada";
import RotuloComIcone from "@/components/RotuloComIcone";
import { fraseDoErroDeEntrada, guardarEmailDaEntrada } from "@/lib/erro-de-entrada";
import { Input } from "@/components/ui/input";

export default function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ erro?: string }>;
}) {
  // `/auth/confirm` e `/auth/concluir` mandam para cá com `?erro=convite` quando o
  // link do e-mail não abriu a sessão. Sem este aviso a pessoa via só um login
  // e não sabia o que fazer (25/09/2026): o caso comum é o link já usado, porque
  // o Supabase aceita cada link uma vez só.
  const linkFalhou = use(searchParams).erro === "convite";
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error) {
      setError(fraseDoErroDeEntrada(error) ?? "E-mail ou senha inválidos.");
      setLoading(false);
      return;
    }
    // O "/" decide o destino (conectar WhatsApp ou inbox).
    router.replace("/");
    router.refresh();
  }

  return (
    <TelaDeEntrada>
      <form onSubmit={handleSubmit} className="space-y-4">
        <CabecalhoDaEntrada titulo="Bem-vindo de volta">
          Entre para ver seus atendimentos.
        </CabecalhoDaEntrada>

        {linkFalhou && <AvisoLinkVencido />}

        <div className="space-y-1.5">
          <RotuloComIcone htmlFor="email" icone={Mail}>
            E-mail
          </RotuloComIcone>
          <Input
            id="email"
            type="email"
            autoComplete="email"
            placeholder="seu@email.com"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>

        <div className="relative space-y-1.5">
          <RotuloComIcone htmlFor="password" icone={Lock}>
            Senha
          </RotuloComIcone>
          <CampoSenha
            id="password"
            autoComplete="current-password"
            placeholder="Digite sua senha"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          {/* Depois do campo no DOM, no mesmo lugar da tela: o Tab vai do e-mail para a senha. */}
          <Link
            href="/recuperar-senha"
            onClick={() => guardarEmailDaEntrada(email)}
            className="toque-44 absolute right-0 top-0 mt-0! text-legenda text-ink-2 transition-colors hover:text-ink"
          >
            Esqueci minha senha
          </Link>
        </div>

        {error && <ErroDaEntrada>{error}</ErroDaEntrada>}

        <BotaoDaEntrada carregando={loading} rotulo="Entrar" rotuloCarregando="Entrando…" />

        <RodapeDaEntrada href="/cadastro">Criar conta grátis por {TRIAL_DAYS} dias</RodapeDaEntrada>
      </form>
    </TelaDeEntrada>
  );
}
