"use client";

import Link from "next/link";
import { parseAsStringLiteral, useQueryState } from "nuqs";
import { Building2, CreditCard, User } from "lucide-react";
import { planFor } from "@/lib/billing";
import type { EstadoDaIa } from "@/lib/custo-ia";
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
import LinksLegais from "@/features/legal/components/LinksLegais";
import AbaPlano from "./AbaPlano";
import Saude from "./Saude";
import { CartaoDeDado, SecaoTitulo } from "./pecas";
import type { DadosDoPerfil } from "./tipos";

// O Perfil (design aprovado em 02/12/2026): cabeçalho de identidade e três abas, Você,
// Empresa e Plano e pagamento (só o dono; no celular, "Plano"). A aba vive na URL
// (`?aba=`), para o link do modal de cobrança e do site (`/assinatura` redireciona para
// `?aba=plano`) abrirem direto nela.

const ABAS = ["voce", "empresa", "plano"] as const;

const NAO_INFORMADO = "Não informado";

/**
 * O atendimento automático da empresa (dono, 03/12/2026), na aba Empresa, junto do WhatsApp
 * e dos avisos: é da empresa, igual para todo mundo. A conta em modo leitura vem antes
 * (`access.blocked`: o `processTurn` não responde), depois `estadoDaIa` (lib/custo-ia.ts).
 * Vocabulário do switch: "Agente ativo" / "Desativado", nunca "pausado".
 */
function EstadoDoAtendimento({ ia, bloqueada }: { ia: EstadoDaIa | null; bloqueada: boolean }) {
  const [tom, texto]: [React.ComponentProps<typeof Badge>["variant"], string] = bloqueada
    ? ["estado-perigo", "Parado: conta em modo leitura"]
    : ia === "ativa"
      ? ["estado-bom", "Agente ativo"]
      : ia === "aviso"
        ? ["estado-aviso", "Agente ativo, perto do limite do mês"]
        : ia === "parada"
          ? ["estado-perigo", "Parado no limite de IA do mês"]
          : ia === "desligada"
            ? ["estado-neutro", "Desativado"]
            : ["estado-neutro", "Não conseguimos ler agora"];
  return <Badge variant={tom}>{texto}</Badge>;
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
              <TabsContent value="voce" className="space-y-6">
                <section>
                  <SecaoTitulo titulo="Seus dados" />
                  <div className="grid gap-3 md:grid-cols-2">
                    <CartaoDeDado rotulo="Nome" valor={dados.pessoa.nome} />
                    <CartaoDeDado rotulo="E-mail de acesso" valor={dados.pessoa.email || NAO_INFORMADO} />
                    <CartaoDeDado
                      rotulo="Cadastro em"
                      slot="perfil-cadastro"
                      valor={dados.pessoa.cadastradaEm ? dataLongaSP(dados.pessoa.cadastradaEm) : NAO_INFORMADO}
                    />
                    {dados.pessoa.whatsappDosAvisos && (
                      <CartaoDeDado rotulo="WhatsApp dos avisos" slot="perfil-whatsapp-avisos" valor={dados.pessoa.whatsappDosAvisos}>
                        <p className="text-apoio text-ink-2">Recebe os pedidos de ajuda da IA.</p>
                      </CartaoDeDado>
                    )}
                  </div>
                </section>
                <section>
                  <SecaoTitulo titulo="Preferências" />
                  <div className="grid gap-3 md:grid-cols-2">
                    <CartaoDeDado rotulo="Aparência" slot="perfil-aparencia">
                      <div className="-mx-3 -my-2">
                        <ThemeToggle linha />
                      </div>
                    </CartaoDeDado>
                    <CartaoDeDado rotulo="Sessão" valor="Conectado neste aparelho">
                      <LogoutButton />
                    </CartaoDeDado>
                  </div>
                </section>
                <section>
                  <SecaoTitulo titulo="Segurança" />
                  <ChangePassword email={dados.pessoa.email} />
                </section>
              </TabsContent>

              <TabsContent value="empresa" className="space-y-6">
                <section>
                  <SecaoTitulo titulo="Empresa" />
                  <div className="grid gap-3 md:grid-cols-2">
                    <CartaoDeDado rotulo="Nome da empresa" valor={dados.empresa.nome} />
                    <CartaoDeDado
                      rotulo="Conta criada em"
                      valor={dados.empresa.criadaEm ? dataLongaSP(dados.empresa.criadaEm) : NAO_INFORMADO}
                    />
                  </div>
                </section>
                <section>
                  <SecaoTitulo titulo="Atendimento" />
                  <div className="grid gap-3 md:grid-cols-2">
                    <CartaoDeDado
                      rotulo="WhatsApp do atendimento"
                      valor={
                        <Badge variant={dados.empresa.temWhatsapp ? "estado-bom" : "estado-neutro"}>
                          {dados.empresa.temWhatsapp ? "Configurado" : "Ainda não configurado"}
                        </Badge>
                      }
                    />
                    <CartaoDeDado rotulo="Para onde vão os avisos" valor={dados.empresa.avisos ?? "Não definido"} />
                    <CartaoDeDado
                      rotulo="Atendimento automático"
                      slot="perfil-estado-ia"
                      valor={<EstadoDoAtendimento ia={dados.empresa.ia} bloqueada={dados.conta.access.blocked} />}
                    >
                      {dono && (
                        <Button asChild variant="link" size="link">
                          <Link href="/agente">Abrir o agente</Link>
                        </Button>
                      )}
                    </CartaoDeDado>
                    {dono && (
                      <CartaoDeDado
                        rotulo="Dados de saúde na memória"
                        slot="perfil-saude"
                        valor={<Saude empresaId={dados.empresa.id} inicial={dados.empresa.guardaSaude} />}
                      />
                    )}
                  </div>
                </section>
                <section>
                  <SecaoTitulo titulo="Equipe e plano" />
                  <div className="grid gap-3 md:grid-cols-2">
                    <CartaoDeDado
                      rotulo="Equipe"
                      valor={`${dados.empresa.membros} ${plural(dados.empresa.membros, "pessoa", "pessoas")} com acesso`}
                    >
                      <Button asChild variant="link" size="link">
                        <Link href="/equipe">Ver equipe</Link>
                      </Button>
                    </CartaoDeDado>
                    <CartaoDeDado rotulo="Plano" valor={plano ? `Plano ${plano.name}` : "Nenhum plano escolhido"}>
                      {dono ? (
                        <Button variant="link" size="link" onClick={() => setAba("plano")}>
                          Ver plano e pagamento
                        </Button>
                      ) : dados.empresa.donoEmail ? (
                        <p className="text-apoio text-ink-2">Cuidado por {dados.empresa.donoEmail}</p>
                      ) : null}
                    </CartaoDeDado>
                  </div>
                </section>
              </TabsContent>

              {dono && (
                <TabsContent value="plano">
                  <AbaPlano dados={dados} fonte={fonte} />
                </TabsContent>
              )}

              {/* Termos e Privacidade para quem já entrou, em toda aba e para todo papel
                  (auditoria LGPD de 04/12/2026, item 1): o mesmo rodapé do login. */}
              <LinksLegais novaAba className="mt-8" />
            </div>
          </AreaRolavel>
        </Tabs>
      </section>
    </Card>
  );
}
