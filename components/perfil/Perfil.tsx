"use client";

import Link from "next/link";
import { parseAsStringLiteral, useQueryState } from "nuqs";
import { Building2, CreditCard, User } from "lucide-react";
import { planFor } from "@/lib/billing";
import { fonteDaCobranca, type FonteDaCobranca } from "@/lib/cobranca-fonte";
import { dataLongaSP } from "@/lib/fuso";
import { plural } from "@/lib/format";
import AvatarMembro from "@/components/AvatarMembro";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { AreaRolavel } from "@/components/ui/dissolver-rolagem";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import ChangePassword from "@/components/ChangePassword";
import LogoutButton from "@/components/LogoutButton";
import ThemeToggle from "@/components/ThemeToggle";
import AbaPlano from "./AbaPlano";
import type { DadosDoPerfil } from "./tipos";

// O Perfil (design aprovado em 02/12/2026): cabeçalho de identidade e três abas, Você,
// Empresa e Plano e pagamento (só o dono; no celular, "Plano"). A aba vive na URL
// (`?aba=`), para o link do modal de cobrança e do site (`/assinatura` redireciona para
// `?aba=plano`) abrirem direto nela.

const ABAS = ["voce", "empresa", "plano"] as const;

const NAO_INFORMADO = "Não informado";

function Linha({ rotulo, valor, acao }: { rotulo: string; valor: string; acao?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-3 first:border-t-0">
      <span className="text-apoio text-ink-2">{rotulo}</span>
      <span className="flex items-center gap-3 text-apoio font-medium">
        {valor}
        {acao}
      </span>
    </div>
  );
}

export default function Perfil({
  dados,
  fonte = fonteDaCobranca,
}: {
  dados: DadosDoPerfil;
  /** A real fala com `/api/billing/*`; as prévias de `/design` passam uma fictícia. */
  fonte?: FonteDaCobranca;
}) {
  const dono = dados.pessoa.papel === "dono";
  const [aba, setAba] = useQueryState("aba", parseAsStringLiteral(ABAS).withDefault("voce"));
  // Atendente que chega com `?aba=plano` cai em Você: a aba nem existe para ele.
  const atual = !dono && aba === "plano" ? "voce" : aba;
  const plano = planFor(dados.conta.plano);

  return (
    <Card asChild variant="pagina" className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <section aria-label="Perfil" data-slot="perfil">
        <Tabs value={atual} onValueChange={(v) => setAba(v as (typeof ABAS)[number])} className="flex min-h-0 flex-1 flex-col">
          <div className="border-b border-line px-6 pt-6 max-md:px-4 max-md:pt-4">
            <div className="flex flex-wrap items-center gap-4">
              <AvatarMembro email={dados.pessoa.email} size="xl" />
              <div className="min-w-0 flex-1">
                <h1 className="truncate text-pagina">{dados.pessoa.nome}</h1>
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <Badge variant="sugestao">{dono ? "Dono da conta" : "Atendente"}</Badge>
                  <span className="text-apoio text-ink-2">{dados.pessoa.email}</span>
                </div>
              </div>
              <div className="text-right max-md:hidden">
                <p className="text-rotulo uppercase text-ink-2">Empresa</p>
                <p className="text-apoio font-semibold">{dados.empresa.nome}</p>
              </div>
            </div>
            <TabsList aria-label="Seções do perfil" className="mt-4">
              <TabsTrigger value="voce" data-slot="perfil-aba-voce">
                <span className="flex items-center gap-1.5 text-apoio">
                  <User size={15} />
                  Você
                </span>
              </TabsTrigger>
              <TabsTrigger value="empresa" data-slot="perfil-aba-empresa">
                <span className="flex items-center gap-1.5 text-apoio">
                  <Building2 size={15} />
                  Empresa
                </span>
              </TabsTrigger>
              {dono && (
                <TabsTrigger value="plano" data-slot="perfil-aba-plano">
                  <span className="flex items-center gap-1.5 text-apoio">
                    <CreditCard size={15} />
                    <span className="max-md:hidden">Plano e pagamento</span>
                    <span className="md:hidden">Plano</span>
                  </span>
                </TabsTrigger>
              )}
            </TabsList>
          </div>

          <AreaRolavel className="min-h-0 flex-1">
            <div className="px-6 py-5 max-md:px-4">
              <TabsContent value="voce" className="max-w-xl space-y-5">
                <Card variant="secao" className="p-0">
                  <Linha rotulo="Nome" valor={dados.pessoa.nome} />
                  <Linha rotulo="E-mail de acesso" valor={dados.pessoa.email || NAO_INFORMADO} />
                  <Linha rotulo="Aparência" valor="" acao={<ThemeToggle />} />
                  <Linha rotulo="Sessão" valor="" acao={<LogoutButton />} />
                </Card>
                <ChangePassword email={dados.pessoa.email} />
              </TabsContent>

              <TabsContent value="empresa" className="max-w-xl space-y-5">
                <Card variant="secao" className="p-0">
                  <Linha rotulo="Nome da empresa" valor={dados.empresa.nome} />
                  <Linha
                    rotulo="WhatsApp do atendimento"
                    valor={dados.empresa.temWhatsapp ? "Configurado" : "Ainda não configurado"}
                  />
                  <Linha rotulo="Para onde vão os avisos" valor={dados.empresa.avisos ?? "Não definido"} />
                  <Linha
                    rotulo="Equipe"
                    valor={`${dados.empresa.membros} ${plural(dados.empresa.membros, "pessoa", "pessoas")} com acesso`}
                    acao={
                      <Button asChild variant="link" size="link">
                        <Link href="/equipe">Ver equipe</Link>
                      </Button>
                    }
                  />
                  <Linha
                    rotulo="Plano"
                    valor={
                      plano
                        ? dono || !dados.empresa.donoEmail
                          ? `Plano ${plano.name}`
                          : `Plano ${plano.name}, cuidado por ${dados.empresa.donoEmail}`
                        : "Nenhum plano escolhido"
                    }
                    acao={
                      dono ? (
                        <Button variant="link" size="link" onClick={() => setAba("plano")}>
                          Ver plano
                        </Button>
                      ) : null
                    }
                  />
                  <Linha rotulo="Conta criada em" valor={dados.empresa.criadaEm ? dataLongaSP(dados.empresa.criadaEm) : NAO_INFORMADO} />
                </Card>
              </TabsContent>

              {dono && (
                <TabsContent value="plano">
                  <AbaPlano dados={dados} fonte={fonte} />
                </TabsContent>
              )}
            </div>
          </AreaRolavel>
        </Tabs>
      </section>
    </Card>
  );
}
