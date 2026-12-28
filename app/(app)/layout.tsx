import { redirect } from "next/navigation";
import NavRail from "@/components/NavRail";
import AvisoMontagem from "@/components/AvisoMontagem";
import BillingBanner, { FaixaDeAvisoDaConta } from "@/components/BillingBanner";
import WhatsAppBanner from "@/components/WhatsAppBanner";
import BannerLimiteIa from "@/components/BannerLimiteIa";
import BannerAvisos from "@/components/BannerAvisos";
import { Suspense } from "react";
import { ehAdminPeloAmbiente } from "@/lib/admin-acesso";
import { barrarContaDesativada, getMyClient } from "@/lib/auth";
import { estadoDoConsumoDoTenant } from "@/lib/consumo-ia";
import { agoraMs } from "@/lib/periodo";
import { ProvedorDeDados } from "@/lib/query/provedor";
import { ProvedorDeSessao } from "@/lib/sessao";
import AvisoGlobal from "@/components/AvisoGlobal";
import PonteDoRealtime from "@/lib/realtime/PonteDoRealtime";
import NovidadesModal from "@/components/NovidadesModal";
import ModalNaConversa from "@/components/ModalNaConversa";
import { avisoDoVencimento, planFor } from "@/lib/billing";
import { proximoVencimentoDoTenant } from "@/lib/vencimento-servidor";
import { notaAtual, novidadeParaMostrar } from "@/lib/novidades";
import { diaIsoSP, inicioDoDiaSP } from "@/lib/fuso";

export const dynamic = "force-dynamic";

// A faixa do teto de IA lê o mês no servidor (service_role, lib/consumo-ia.ts)
// e só aparece com a IA parada (`estadoDoConsumo`, lib/custo-ia.ts).
async function FaixaLimiteIa({ clientId }: { clientId: string }) {
  const estado = await estadoDoConsumoDoTenant(clientId, agoraMs());
  return estado === "parado" ? <BannerLimiteIa /> : null;
}

// A fatura que vence em até 3 dias (04/12/2026): o vencimento sai do NOSSO histórico
// (`billing_events`, lib/vencimento-servidor.ts), nunca do Asaas, e em Suspense para não
// segurar a navegação. Só o dono vê: é ele quem paga, e o link leva à aba dele.
async function FaixaDoVencimento({ clientId }: { clientId: string }) {
  const proximo = await proximoVencimentoDoTenant(clientId);
  const texto = avisoDoVencimento({
    kind: "ativo",
    proximoVencimento: proximo?.dia ?? null,
    hoje: diaIsoSP(agoraMs()),
    forma: proximo?.forma ?? null,
  });
  return texto ? <FaixaDeAvisoDaConta texto={texto} /> : null;
}

// Shell autenticado: nav rail + área de conteúdo. Compartilhado por
// Conversas (/inbox), Agente (/agente) e Perfil (/perfil).
//
// Conta bloqueada NÃO é expulsa daqui: ela continua vendo o `/inbox` com as
// mensagens chegando (como um WhatsApp Web aberto), só não trabalha. Quem fecha
// as páginas pagas é `requireActiveTenant()` dentro de cada uma delas (um layout
// de Server Component não conhece a rota atual). O envio (`POST /api/send`) e o
// cérebro (`processTurn`) checam por conta própria, porque o n8n chama um deles
// sem passar por layout nenhum.
export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const client = await getMyClient();
  if (!client) redirect("/login");
  // Conta DESATIVADA pelo dono do produto: a tela clara, nunca um erro. Cada
  // página paga confere de novo (`requireActiveTenant`) e cada rota também
  // (`sessaoDaRota`): o layout roda em paralelo com a página.
  barrarContaDesativada(client);
  // ⚠️ O DONO ENTRA MESMO SEM WHATSAPP CONECTADO (30/09/2026, achado do dono no
  // celular). Esta guarda mandava o dono sem instância para `/montagem`, de quando
  // conectar era o PRIMEIRO passo. Desde que virou o último (24/09), o "Terminar
  // depois" do assistente leva ao `/inbox`, este layout devolvia ao assistente, e
  // a pessoa ficava presa num laço sem saída. O dono entra; quem lembra de
  // terminar é a linha `AvisoMontagem` no topo. Atendente sem instância segue
  // indo para `/connect` (ele não tem o assistente).
  if (!client.evolution_instance && client.role !== "dono") {
    redirect("/connect");
  }

  // A sessão lida acima chega às telas sem nova ida ao banco (D8), e o cliente de
  // dados nasce por identidade: trocou a conta, o cache é outro (2.4). Os dois
  // envolvem a casca inteira, menu incluído (ele pré-carrega na intenção).
  const sessao = {
    clientId: client.id,
    userId: client.userId,
    nome: client.name,
    papel: client.role,
    access: client.access,
    contaDesativada: client.contaDesativada,
    temWhatsapp: !!client.evolution_instance,
    avisos: client.avisos,
    agendaAtiva: client.agendaAtiva,
  };

  return (
    <ProvedorDeSessao sessao={sessao}>
    <ProvedorDeDados identidade={`${client.userId}:${client.id}`}>
    {/* `h-dvh` e não `h-screen`: no celular a barra do navegador entra e sai, e
        `100vh` conta com ela escondida, cortando o rodapé. Abaixo de `md` a casca
        vira coluna sem respiro (o conteúdo encosta nas bordas) e o `NavRail` põe a
        barra de abas embaixo (plano do mobile, fase 0). */}
    <div className="flex h-dvh flex-col bg-canvas md:flex-row md:gap-3 md:p-3">
      <NavRail
        clientName={client.name}
        clientId={client.id}
        role={client.role ?? undefined}
        // Só mostra o item "Clientes" (a central do dono do produto). Decidido
        // aqui, no servidor; a trava de verdade é a página e as rotas.
        ehAdmin={ehAdminPeloAmbiente(client.userId)}
        numeroAvisos={client.avisos}
        // No mesmo select da sessão (`getMyClient`), sem viagem a mais.
        agendaAtiva={client.agendaAtiva}
        // Conta bloqueada: cadeado nas telas travadas (`TELAS_TRAVADAS_NO_BLOQUEIO`).
        travadas={client.access.blocked}
      />
      <div className="flex min-h-0 min-w-0 flex-1 flex-col md:gap-3">
        {/* Estado da conta: bloqueio (leitura só) ou aviso (trial acabando,
            pagamento em carência). Vem antes do trilho porque é mais urgente. */}
        <BillingBanner access={client.access} isOwner={client.role === "dono"} />
        {client.access.kind === "ativo" && client.role === "dono" && (
          <Suspense fallback={null}>
            <FaixaDoVencimento clientId={client.id} />
          </Suspense>
        )}
        {/* Estado do WhatsApp: some quando a instância está `open`. A checagem
            é no BROWSER, com intervalo, e nunca aqui: este layout roda em toda
            navegação, e uma chamada à Evolution por página faria a tela inteira
            esperar por API de terceiro (achado A1, latência de troca de
            conversa). */}
        {/* Conta que NUNCA conectou não leva a faixa vermelha de "caiu": o
            WhatsApp não caiu, ele ainda não existe, e quem diz isso é a linha
            da montagem logo abaixo (um sinal por fato). */}
        {client.evolution_instance && <WhatsAppBanner clientId={client.id} />}
        {/* Número de avisos que não recebe (R1, O6): um aviso desistiu e nada
            chegou ao time desde então. Vem do mesmo select da sessão e some
            quando o próximo aviso é aceito. */}
        {client.avisosFalhandoDesde && <BannerAvisos />}
        {/* Teto de IA do mês (P1 item 6): a empresa parada no limite vê a
            faixa em toda página. Em Suspense para nunca segurar a navegação:
            são duas leituras pela chave primária, no servidor. */}
        <Suspense fallback={null}>
          <FaixaLimiteIa clientId={client.id} />
        </Suspense>
        {/* Porta de volta para a montagem: uma linha, em toda página, até o
            agente ir ao ar. NÃO conta passos, porque o único contador da conta
            mora dentro do assistente.
            Só para o DONO: atendente não configura agente, e oferecer a ele um
            caminho que responde com redirecionamento seria promessa falsa. */}
        {!client.access.blocked &&
          !client.montagem.completo &&
          client.role === "dono" && <AvisoMontagem />}
        <div className="flex min-h-0 flex-1 flex-col">{children}</div>
      </div>
      {/* Novidades: decidido AQUI, no servidor, pela regra pura; o diálogo só
          mostra e grava o "já vi". Conta criada depois da nota não vê. */}
      <NovidadesModal nota={novidadeDoUsuario(client.criadaEm, client.novidadesVista)} dono={client.role === "dono"} />
      <AvisoGlobal />
      {/* Conta bloqueada em Conversas: o modal de cobrança que fecha (as telas travadas
          têm o seu em `/regularizar`, que não fecha). */}
      {client.access.blocked && (
        <ModalNaConversa
          access={client.access}
          papel={client.role}
          plano={planFor(client.billingPlan)?.key ?? null}
        />
      )}
      {/* Os eventos do canal do tenant entram no cache aqui, uma vez por aba, em qualquer
          tela (docs/plano-dados-e-estado.md, 2.7): nunca numa tela, que perderia os
          eventos de quando a pessoa está em outra. */}
      <PonteDoRealtime />
    </div>
    </ProvedorDeDados>
    </ProvedorDeSessao>
  );
}

function novidadeDoUsuario(criadaEm: string, vista: unknown) {
  const nota = notaAtual();
  if (!nota) return null;
  return novidadeParaMostrar({
    nota,
    empresaCriadaEm: criadaEm,
    vista,
    inicioDoDia: inicioDoDiaSP(nota.id),
    agora: agoraMs(),
  });
}
