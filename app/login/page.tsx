"use client";

import { use, useState } from "react";
import Link from "next/link";
import { ArrowRight, Lock, Mail } from "lucide-react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import CampoSenha from "@/components/CampoSenha";
import TelaDeEntrada, { CabecalhoDaEntrada } from "@/components/TelaDeEntrada";
import { Aviso } from "@/components/ui/aviso";
import { Button } from "@/components/ui/button";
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
      setError("E-mail ou senha inválidos.");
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

        {linkFalhou && (
          <Aviso role="alert" data-slot="aviso-link">
            {/* ⚠️ "o MAIS RECENTE" (29/09/2026, achado do dono): pedir um link
                novo invalida os anteriores, e clicar num e-mail antigo prendia
                a pessoa num ciclo de pedir link e cair aqui de novo. */}
            {/* ⚠️ "Esqueci minha senha" CONFUNDIA quem foi convidado e nunca
                criou senha (achado do dono, 29/09/2026; resolvido em 02/10). O
                caminho é o mesmo (link novo pelo Supabase Auth, cai em
                /definir-senha), mas a tela diz "criar", não "recuperar". */}
            Esse link expirou ou já foi usado.{" "}
            <Link
              href="/recuperar-senha?modo=criar"
              className="font-semibold underline"
            >
              Receber um link novo para criar a senha
            </Link>{" "}
            e abra só o e-mail mais recente: cada link novo cancela os anteriores.
          </Aviso>
        )}

        <div className="space-y-1.5">
          <label htmlFor="email" className="flex items-center gap-1.5 text-apoio font-medium">
            <Mail size={15} aria-hidden className="text-ink-2" />
            E-mail
          </label>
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

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label htmlFor="password" className="flex items-center gap-1.5 text-apoio font-medium">
              <Lock size={15} aria-hidden className="text-ink-2" />
              Senha
            </label>
            <Link
              href="/recuperar-senha"
              className="text-legenda text-ink-2 transition-colors hover:text-ink"
            >
              Esqueci minha senha
            </Link>
          </div>
          <CampoSenha
            id="password"
            autoComplete="current-password"
            placeholder="Digite sua senha"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>

        {error && <p className="text-apoio text-danger-ink">{error}</p>}

        <Button
          type="submit"
          size="field"
          carregando={loading}
          className="w-full justify-center max-md:h-11"
        >
          {loading ? (
            "Entrando…"
          ) : (
            <>
              Entrar
              <ArrowRight size={16} aria-hidden />
            </>
          )}
        </Button>

        <div className="border-t border-line pt-4">
          <Button
            asChild
            variant="outline"
            size="field"
            className="w-full justify-center max-md:h-11"
          >
            <Link href="/cadastro">Criar conta grátis por 7 dias</Link>
          </Button>
        </div>
      </form>
    </TelaDeEntrada>
  );
}
