"use client";

import { useState } from "react";
import Link from "next/link";
import { ExternalLink, MessagesSquare, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import dynamic from "next/dynamic";
import { numeroBR, phoneDigits, plural, prettyPhone } from "@/lib/format";
import { diaMesLimpoSP } from "@/lib/fuso";
import type { Member } from "@/lib/team";
import ContactNotes from "./ContactNotes";
import ContactFields, { CabecalhoBloco } from "./ContactFields";
import ContactTags from "./ContactTags";
import ContactArquivos from "./ContactArquivos";
import ContactAgendamentos, { type AgendamentoDoContato } from "./ContactAgendamentos";
import type { PreviaDoBloco } from "@/features/financeiro/components/ContatoFinanceiro";
import type { ArquivoDoContato } from "@/lib/arquivos";
import PrimeiraMensagemDialog from "./PrimeiraMensagemDialog";
import AvatarContato from "./AvatarContato";
import type { Json } from "@/lib/database.types";
import { useNomeDoContato } from "@/lib/use-nome-contato";

// The charges only load when a contact card is open.
// `loading` gives it its own Suspense boundary: without it the lazy chunk suspends the whole card.
const BlocoFinanceiro = dynamic(() => import("@/features/financeiro/components/ContatoFinanceiro"), { loading: () => null });

// A FICHA DO CONTATO: quem é a pessoa e o que se sabe dela.
//
// ⚠️ UM COMPONENTE, DUAS SUPERFÍCIES (tela de Clientes, 30/09/2026, decisão do
// dono de 31/08: edita nos dois lugares). É a coluna da direita da conversa E a
// ficha da tela de Clientes. A diferença entre as duas é a prop `superficie` e
// mais nada, como o `mostrarOpcionais` do agente: Tags, Dados e Notas são os
// MESMOS blocos, então o campo que alguém acrescentar aparece nos dois lugares.
// O que `clientes` acrescenta: o atalho para a conversa (ali a pessoa não está
// nela) e o Entendimento (na conversa ele já é a faixa "O cliente quer").
// Era `ContextPanel`.
//
// Os dois números de contexto são uma linha só ("Cliente desde 20 jul · 68 mensagens"),
// embaixo de quem é a pessoa (23/12/2026). A ordem é cadastro antes de nota: quem abre a
// ficha pergunta "quem é esse?".
//
// A seção "Atendimento" saiu daqui na migração de UI: quem atende agora é um
// chip no cabeçalho da conversa, e ter os dois era a mesma decisão em dois
// lugares.
export default function FichaContato({
  superficie = "conversa",
  name,
  nomeBase = null,
  phone,
  firstMessageAt,
  messageCount,
  members,
  myUserId,
  conversationId,
  clientId,
  editableName,
  customFields,
  email = null,
  birthDate = null,
  entendimento = null,
  diasSemContato = null,
  podeEnviar = true,
  simular = false,
  fotoPath = null,
  contactExists,
  arquivosPreview,
  agendamentosPreview,
  financeiroPreview,
}: {
  /** Só o preview `/design`: as imagens e documentos, que sem banco não existem. */
  arquivosPreview?: ArquivoDoContato[];
  /** Só o preview `/design`: os agendamentos do contato. */
  agendamentosPreview?: AgendamentoDoContato[];
  /** `/design` only: the Financeiro block over memory data. */
  financeiroPreview?: PreviaDoBloco;
  /** Foto de perfil guardada (lib/fotos.ts). */
  fotoPath?: string | null;
  /** Conta bloqueada (modo leitura) não escreve. Só em `clientes`. */
  podeEnviar?: boolean;
  /** Preview `/design/contatos`: o diálogo da primeira mensagem não envia. */
  simular?: boolean;
  /** Onde a ficha está. `clientes` acrescenta o atalho da conversa e o Entendimento. */
  superficie?: "conversa" | "clientes";
  email?: string | null;
  /** AAAA-MM-DD. */
  birthDate?: string | null;
  /** O último resumo da IA (`conversation_qualifications.summary`). Só em `clientes`. */
  entendimento?: string | null;
  /** Contato frio (60+ dias sem mensagem, `lib/clientes.ts`). Só em `clientes`. */
  diasSemContato?: number | null;
  name: string | null;
  /** O nome SEM o apelido, para quando o apelido é apagado (R-15). */
  nomeBase?: string | null;
  phone: string;
  firstMessageAt: string | null;
  messageCount: number;
  /** Só para nomear o autor de cada nota. */
  members: Member[];
  myUserId: string;
  conversationId: number | null;
  /** ⚠️ `clientId` VOLTOU (18/09/2026) porque as tags vieram para cá: criar e
   *  aplicar rótulo é escrita em `tags`/`conversation_tags`, que são por tenant.
   *  Ele tinha saído em 18/09 junto com o Entendimento, quando nada nesta coluna
   *  consultava por tenant. */
  clientId: string;
  editableName: string | null;
  customFields: Json | null;
  contactExists: boolean;
}) {
  const nome = useNomeDoContato(phone, name, nomeBase);
  const displayName = nome || prettyPhone(phone);
  const number = prettyPhone(phone);
  const [primeiraAberta, setPrimeiraAberta] = useState(false);
  // Nenhuma mensagem, em nenhum sentido: o contato cadastrado à mão (fatia B).
  const nuncaEscreveu = messageCount === 0;

  return (
    <div className="flex flex-col pb-4">
      <div className="flex flex-col gap-2.5 px-4 pt-4">
        <div className="flex items-center gap-2.5">
          <AvatarContato size="lg" name={nome} fotoPath={fotoPath} />
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <div
              data-slot="painel-nome"
              className="truncate text-corpo font-bold text-ink"
            >
              {nome || "Contato sem nome"}
            </div>
            {/* Link de verdade: abre a conversa no WhatsApp. */}
            <Tooltip>
              <TooltipTrigger asChild>
                <a
                  data-slot="painel-telefone"
                  href={`https://wa.me/${phoneDigits(phone)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex min-w-0 items-center gap-1.5 text-legenda text-ink-2 underline-offset-[3px] hover:text-ink hover:underline"
                >
                  <span className="truncate">{number}</span>
                  <ExternalLink size={12} className="shrink-0" aria-hidden />
                </a>
              </TooltipTrigger>
              <TooltipContent side="bottom">
                Abrir esta conversa no WhatsApp
              </TooltipContent>
            </Tooltip>
          </div>
        </div>

        <p data-slot="painel-metrica" className="text-legenda text-ink-3" suppressHydrationWarning>
          {firstMessageAt ? `Cliente desde ${diaMesLimpoSP(firstMessageAt)} · ` : ""}
          {numeroBR(messageCount)} {plural(messageCount, "mensagem", "mensagens")}
        </p>

        {/* OS DOIS PESOS DO DESENHO: quem já conversou abre a conversa sem
            fricção; quem nunca escreveu passa pelo aviso de bloqueio. */}
        {superficie === "clientes" && nuncaEscreveu && (
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            {podeEnviar && (
              <Button
                variant="outline"
                size="control"
                data-slot="ficha-primeira-mensagem"
                onClick={() => setPrimeiraAberta(true)}
              >
                <TriangleAlert size={14} className="text-warn-ink" />
                Enviar primeira mensagem
              </Button>
            )}
            <span data-slot="ficha-nunca" className="text-legenda text-ink-3">
              Este número nunca escreveu para você
            </span>
            <PrimeiraMensagemDialog
              aberto={primeiraAberta}
              onFechar={() => setPrimeiraAberta(false)}
              nome={displayName}
              phone={phone}
              simular={simular}
            />
          </div>
        )}

        {superficie === "clientes" && !nuncaEscreveu && conversationId != null && (
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <Button asChild variant="outline" size="control">
              <Link
                data-slot="ficha-abrir-conversa"
                href={`/inbox/${encodeURIComponent(phone)}`}
              >
                <MessagesSquare size={14} />
                Abrir conversa
              </Link>
            </Button>
            {/* O CONTATO FRIO, dito sem alarme: tinta de apoio, nunca âmbar.
                Âmbar é "alguém espera por você", e aqui ninguém espera. */}
            {diasSemContato != null && (
              <span data-slot="ficha-frio" className="text-legenda text-ink-3">
                Última mensagem há {diasSemContato} dias
              </span>
            )}
          </div>
        )}

        <ContactTags
          conversationId={conversationId}
          clientId={clientId}
        />
      </div>

      {/* ⚠️ O "Entendimento" SAIU daqui em 18/09/2026: virou a faixa "O cliente
          quer" no topo da conversa. Ter os dois seria a mesma frase duas vezes na
          mesma tela, e a de cima é a que a pessoa lê primeiro. O componente
          continua existindo, e agora tem um lugar só. */}

      {superficie === "clientes" && conversationId != null && (
        <div data-slot="ficha-entendimento" className="mx-4 mt-[18px] flex flex-col gap-2 border-t border-line-soft pt-4">
          <CabecalhoBloco rotulo="Entendimento" />
          <p
            className={
              entendimento
                ? "text-apoio text-ink-2"
                : "text-apoio text-ink-3"
            }
            style={{ textWrap: "pretty" }}
          >
            {entendimento ?? "A IA ainda não resumiu o que a pessoa quer."}
          </p>
        </div>
      )}

      {!contactExists && (
        /* Este número ainda não tem linha em `dados_cliente` (quem cria é o n8n,
           na primeira mensagem). Sem o aviso, o bloco "Dados" simplesmente não
           aparecia e a pessoa ficava sem saber por quê.
           ⚠️ O desenho põe aqui um botão "Salvar contato". Ele NÃO foi feito:
           não existe caminho no produto que insira em `dados_cliente` pelo
           browser (o grant é de UPDATE em colunas, e todo INSERT passa pelo n8n
           ou pela importação). Desenhar o botão seria prometer uma ação que não
           existe, então o aviso fica só com o texto, e a frase foi reescrita
           para não mandar salvar o que não dá para salvar. */
        <div className="mx-3 mt-3 rounded-lg border border-dashed border-warn-line bg-warn-surface p-3">
          <span
            className="text-apoio text-ink-2"
            style={{ textWrap: "pretty" }}
          >
            Este número ainda não está na sua agenda. Enquanto isso não dá para
            guardar nome nem campos personalizados por aqui.
          </span>
        </div>
      )}

      <ContactFields
        phone={phone}
        initialDisplayName={editableName}
        initialCustomFields={customFields}
        initialEmail={email}
        initialBirthDate={birthDate}
        editable={contactExists}
      />

      {/* Depois dos Dados e antes das Notas (27/10/2026): o papel que a pessoa
          mandou é cadastro, e é o que se procura depois de "quem é". */}
      <ContactArquivos clientId={clientId} phone={phone} preview={arquivosPreview} />

      {/* Horários marcados do contato (28/10/2026): futuros, passados e cancelados. */}
      <ContactAgendamentos clientId={clientId} phone={phone} preview={agendamentosPreview} />

      <BlocoFinanceiro phone={phone} nome={nome || null} preview={financeiroPreview} />

      <ContactNotes
        clientId={clientId}
        foraDaConversa={superficie === "clientes"}
        conversationId={conversationId}
        myUserId={myUserId}
        members={members}
      />
    </div>
  );
}
