"use client";

import dynamic from "next/dynamic";
import { notFound, useSearchParams } from "next/navigation";
import { Esqueleto } from "@/components/ui/esqueleto";
import { ErroDoBloco } from "@/components/ui/erro-do-bloco";
import { cleanName, nomeDoContato } from "@/lib/inbox";
import { diasSemContato } from "@/lib/clientes";
import { agoraMs } from "@/lib/periodo";
import { useSessao } from "@/lib/sessao";
import { fichaDoNavegador } from "../api/navegador";
import { useFichaDoContato } from "../hooks/useContatos";
import ApagarContato from "./ApagarContato";
import { semAFicha } from "./na-url";

const Carregando = () => (
  <div data-slot="ficha-carregando" className="flex flex-col gap-3 p-5">
    <Esqueleto forma="bloco" className="h-16" />
    <Esqueleto forma="linha" />
    <Esqueleto forma="linha" />
    <Esqueleto forma="bloco" className="h-40" />
  </div>
);

// The card brings the whole Financeiro of the person: a chunk of its own, with the same skeleton.
const FichaEmAbas = dynamic(() => import("./FichaEmAbas"), { loading: Carregando });

/**
 * The contact card of Contatos, read in the browser through the cache (RLS), with the skeleton while it
 * arrives. A contact that does not exist, or is not of this company, gives the "not found" page.
 */
export default function FichaDaRota({ id }: { id: number }) {
  const s = useSessao();
  // The way back keeps the page, the filter and the search of the list.
  const busca = semAFicha(useSearchParams().toString());
  const q = useFichaDoContato(id, fichaDoNavegador);
  if (q.data === null) notFound();
  if (q.isError) {
    return <ErroDoBloco frase="Não deu para abrir este contato." aoTentar={() => void q.refetch()} tentando={q.isFetching} />;
  }
  if (!q.data) return <Carregando />;
  const { contato, conversa, resumo, membros, entendimento } = q.data;
  const nome = nomeDoContato(contato);
  const dono = s.papel === "dono";
  return (
    <FichaEmAbas
      key={contato.id}
      contatoId={contato.id}
      clientId={s.clientId}
      phone={contato.telefone}
      name={nome}
      nomeBase={cleanName(contato.nomewpp)}
      fotoPath={contato.foto_path ?? null}
      firstMessageAt={resumo.primeira}
      messageCount={resumo.total}
      members={membros}
      myUserId={s.userId}
      conversationId={conversa?.id ?? null}
      entendimento={entendimento}
      diasSemContato={diasSemContato(conversa?.last_message_at ?? null, agoraMs())}
      editableName={contato.display_name ?? null}
      customFields={contato.custom_fields ?? null}
      email={contato.email ?? null}
      birthDate={contato.birth_date ?? null}
      dono={dono}
      podeEnviar={!s.access.blocked}
      fechar={busca ? `/contatos?${busca}` : "/contatos"}
      apagar={dono && <ApagarContato contatoId={contato.id} nome={nome} phone={contato.telefone} />}
    />
  );
}
