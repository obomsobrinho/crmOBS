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
import { cn } from "@/lib/utils";
import { numeroBR, phoneDigits, plural, prettyPhone } from "@/lib/format";
import { diaMesLimpoSP } from "@/lib/fuso";
import type { Member } from "@/lib/team";
import ContactNotes from "./ContactNotes";
import ContactFields, { BLOCO_DA_FICHA, CabecalhoBloco } from "./ContactFields";
import ContactTags from "./ContactTags";
import ContactArquivos from "./ContactArquivos";
import type { PreviaDoBloco } from "@/features/financeiro/components/AmbienteDaFicha";
import type { ArquivoDoContato } from "@/lib/arquivos";
import PrimeiraMensagemDialog from "./PrimeiraMensagemDialog";
import AvatarContato from "./AvatarContato";
import type { Json } from "@/lib/database.types";
import { useNomeDoContato } from "@/lib/use-nome-contato";

// The open balance and the timeline (appointments and charges) only load when a contact card is open.
// `loading` gives each its own Suspense boundary: without it the lazy chunk suspends the whole card.
const FinanceiroDoContato = dynamic(() => import("@/features/financeiro/components/FinanceiroDoContato"), { loading: () => null });
const LinhaDoTempo = dynamic(() => import("@/features/financeiro/components/LinhaDoTempo"), { loading: () => null });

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
  financeiroPreview,
  antesDaLinha,
}: {
  /** Blocks of the screen that go before the timeline, which is always last. */
  antesDaLinha?: React.ReactNode;
  /** Só o preview `/design`: as imagens e documentos, que sem banco não existem. */
  arquivosPreview?: ArquivoDoContato[];
  /** `/design` only: the Financeiro block and the timeline over memory data. */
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

  // The one action of the card, on the same row as the tags. Who already wrote opens the
  // conversation with no friction; who never did goes through the warning dialog.
  const acao =
    superficie !== "clientes" ? null : nuncaEscreveu ? (
      podeEnviar && (
        <Button
          variant="outline"
          size="control"
          className="max-md:h-11"
          data-slot="ficha-primeira-mensagem"
          onClick={() => setPrimeiraAberta(true)}
        >
          <TriangleAlert size={14} className="text-warn-ink" />
          Enviar primeira mensagem
        </Button>
      )
    ) : (
      conversationId != null && (
        <Button asChild variant="outline" size="control" className="max-md:h-11">
          <Link data-slot="ficha-abrir-conversa" href={`/inbox/${encodeURIComponent(phone)}`}>
            <MessagesSquare size={14} />
            Abrir conversa
          </Link>
        </Button>
      )
    );

  return (
    <div className="flex flex-col pb-4">
      <div className="flex flex-col gap-3 px-4 pt-4">
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-3">
            <AvatarContato size="xl" name={nome} fotoPath={fotoPath} />
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <div
                data-slot="painel-nome"
                title={nome || undefined}
                className="line-clamp-2 break-words text-pagina font-bold text-ink"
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
                    className="flex min-w-0 max-w-full items-center gap-1.5 self-start text-apoio text-ink-2 underline-offset-[3px] hover:text-ink hover:underline"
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

          <div className="flex flex-col text-legenda text-ink-3">
            <p data-slot="painel-metrica" suppressHydrationWarning>
              {firstMessageAt ? `Cliente desde ${diaMesLimpoSP(firstMessageAt)} · ` : ""}
              {numeroBR(messageCount)} {plural(messageCount, "mensagem", "mensagens")}
            </p>
            {superficie === "clientes" && nuncaEscreveu && (
              <span data-slot="ficha-nunca">Este número nunca escreveu para você</span>
            )}
            {/* O CONTATO FRIO, dito sem alarme: tinta de apoio, nunca âmbar.
                Âmbar é "alguém espera por você", e aqui ninguém espera. */}
            {superficie === "clientes" && !nuncaEscreveu && conversationId != null && diasSemContato != null && (
              <span data-slot="ficha-frio">Última mensagem há {diasSemContato} dias</span>
            )}
          </div>
        </div>

        <ContactTags conversationId={conversationId} clientId={clientId} antes={acao || null} />

        {superficie === "clientes" && nuncaEscreveu && (
          <PrimeiraMensagemDialog
            aberto={primeiraAberta}
            onFechar={() => setPrimeiraAberta(false)}
            nome={displayName}
            phone={phone}
            simular={simular}
          />
        )}
      </div>

      {/* ⚠️ O "Entendimento" SAIU daqui em 18/09/2026: virou a faixa "O cliente
          quer" no topo da conversa. Ter os dois seria a mesma frase duas vezes na
          mesma tela, e a de cima é a que a pessoa lê primeiro. O componente
          continua existindo, e agora tem um lugar só. */}

      {superficie === "clientes" && conversationId != null && (
        <div data-slot="ficha-entendimento" className={cn("mx-4 flex flex-col gap-2", BLOCO_DA_FICHA)}>
          <CabecalhoBloco
            rotulo="Entendimento"
            frase={entendimento ? undefined : "A IA ainda não resumiu o que a pessoa quer."}
          />
          {entendimento && <p className="text-pretty break-words text-apoio text-ink-2">{entendimento}</p>}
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
        <div className="mx-4 mt-4 rounded-lg border border-dashed border-warn-line bg-warn-surface p-3">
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

      <FinanceiroDoContato phone={phone} nome={nome || null} preview={financeiroPreview} />

      <ContactNotes
        clientId={clientId}
        foraDaConversa={superficie === "clientes"}
        conversationId={conversationId}
        myUserId={myUserId}
        members={members}
      />

      <ContactArquivos clientId={clientId} phone={phone} preview={arquivosPreview} />

      {antesDaLinha && <div className="px-4">{antesDaLinha}</div>}

      {/* LAST: it grows without end, and what is under it could not be reached. */}
      <LinhaDoTempo phone={phone} nome={nome || null} preview={financeiroPreview} />
    </div>
  );
}
