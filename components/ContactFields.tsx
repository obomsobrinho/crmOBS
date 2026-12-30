"use client";

import { useRef, useState } from "react";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createClient } from "@/lib/supabase/client";
import type { Json } from "@/lib/database.types";
import { anunciarContato } from "@/lib/contato-bus";
import {
  customFieldsToList,
  listToCustomFields,
  type CustomField,
} from "@/lib/crm";
import {
  emailValido,
  isoParaTela,
  mascaraData,
  telaParaIso,
} from "@/lib/clientes";
import { cn } from "@/lib/utils";

// "Dados": nome de exibição (display_name, precede o pushName do WhatsApp) e
// campos personalizados (custom_fields jsonb). Escrita direta na dados_cliente
// (grant de coluna). Só quando a linha do contato existe.
//
// Edição NO LUGAR: cada linha é o próprio campo, e grava quando perde o foco.
// O modo anterior era um botão "Editar" que trocava a lista inteira por um
// formulário com Cancelar e Salvar, ou seja, três cliques para corrigir uma
// letra.
//
// Sem moldura (23/12/2026): rótulo cinza de 88px e o valor ao lado. O campo se acende ao
// passar e ao digitar (`.campo-da-ficha`, app/globals.css), e o placeholder convida.
export default function ContactFields({
  phone,
  initialDisplayName,
  initialCustomFields,
  initialEmail = null,
  initialBirthDate = null,
  editable,
}: {
  phone: string;
  initialDisplayName: string | null;
  initialCustomFields: Json | null;
  /** Nascimento e e-mail entraram com a tela de Clientes (30/09/2026, D1 = B).
   *  CPF ficou de fora de propósito (LGPD). */
  initialEmail?: string | null;
  /** AAAA-MM-DD, como o banco guarda. */
  initialBirthDate?: string | null;
  editable: boolean;
}) {
  const supabase = createClient();
  const [name, setName] = useState(initialDisplayName ?? "");
  const [fields, setFields] = useState<CustomField[]>(
    customFieldsToList(initialCustomFields)
  );
  const [email, setEmail] = useState(initialEmail ?? "");
  const [nascimento, setNascimento] = useState(isoParaTela(initialBirthDate));
  const [status, setStatus] = useState<
    "idle" | "salvando" | "salvo" | "erro" | "data" | "email"
  >("idle");

  // O que já está no banco, para não gravar a cada foco perdido sem mudança.
  const gravado = useRef(
    marca(
      initialDisplayName ?? "",
      customFieldsToList(initialCustomFields),
      initialEmail ?? "",
      isoParaTela(initialBirthDate)
    )
  );

  if (!editable) return null;

  const cheios = [name.trim(), nascimento.trim(), email.trim()].filter(Boolean).length;
  const completude = cheios === 3 ? "Completo" : `${cheios} de 3 preenchidos`;

  function setField(i: number, patch: Partial<CustomField>) {
    setFields((f) => f.map((x, idx) => (idx === i ? { ...x, ...patch } : x)));
  }

  async function salvar(nome: string, lista: CustomField[]) {
    const atual = marca(nome, lista, email, nascimento);
    if (atual === gravado.current) return;
    // Valor que não dá para gravar fica NA TELA, com o motivo, e nada vai ao
    // banco: gravar meia data ou um e-mail sem arroba seria dado inventado.
    const birth = telaParaIso(nascimento);
    if (birth === undefined) {
      setStatus("data");
      return;
    }
    if (!emailValido(email)) {
      setStatus("email");
      return;
    }
    setStatus("salvando");
    const { error } = await supabase
      .from("dados_cliente")
      .update({
        display_name: nome.trim() || null,
        custom_fields: listToCustomFields(lista),
        email: email.trim() || null,
        birth_date: birth,
      })
      .eq("telefone", phone);
    if (error) {
      setStatus("erro");
      return;
    }
    gravado.current = atual;
    setStatus("salvo");
    // Cabeçalho, ficha e lista corrigem o próprio nome pelo barramento, sem
    // refazer a página inteira (R-15, lib/contato-bus.ts).
    anunciarContato({ phone, nome: nome.trim() || null });
  }

  function remover(i: number) {
    const lista = fields.filter((_, idx) => idx !== i);
    setFields(lista);
    void salvar(name, lista);
  }

  return (
    <div className={cn("flex flex-col gap-2", BLOCO_DA_FICHA)}>
      <CabecalhoBloco rotulo="Dados">
        {status !== "idle" ? (
          <span
            data-slot="painel-dados-status"
            className={`shrink-0 text-legenda font-normal ${
              status === "salvando" || status === "salvo"
                ? "text-ink-3"
                : "text-danger-ink"
            }`}
          >
            {status === "salvando"
              ? "salvando"
              : status === "salvo"
                ? "salvo"
                : status === "data"
                  ? "data inválida"
                  : status === "email"
                    ? "e-mail inválido"
                    : "não deu para salvar"}
          </span>
        ) : (
          // O CONVITE A COMPLETAR, sem cobrar (desenho de Clientes): só a
          // contagem, em tinta de apoio. Nada de cor de aviso nem faixa.
          <span
            data-slot="painel-completude"
            className="shrink-0 text-legenda font-normal text-ink-3"
          >
            {completude}
          </span>
        )}
      </CabecalhoBloco>

      <div className="flex flex-col">
        {/* ⚠️ O placeholder CONVIDA, e não descreve. Eram "Como você chama este
            contato" e "Não informado": o primeiro é uma explicação longa demais
            para caber num campo de 152px, e o segundo é um laudo, que é
            exatamente o que faz a linha ler como texto e não como campo. */}
        <Linha
          rotulo="Nome"
          valor={name}
          placeholder="Adicionar nome"
          onChange={setName}
          onCommit={() => void salvar(name, fields)}
        />
        <Linha
          rotulo="Nascimento"
          valor={nascimento}
          placeholder="Adicionar data"
          inputMode="numeric"
          onChange={(v) => setNascimento(mascaraData(v))}
          onCommit={() => void salvar(name, fields)}
        />
        <Linha
          rotulo="E-mail"
          valor={email}
          placeholder="Adicionar e-mail"
          inputMode="email"
          onChange={setEmail}
          onCommit={() => void salvar(name, fields)}
        />

        {fields.map((f, i) => (
          <Linha
            key={i}
            rotulo={f.key}
            rotuloEditavel
            onRotulo={(v) => setField(i, { key: v })}
            valor={f.value}
            placeholder="Adicionar"
            onChange={(v) => setField(i, { value: v })}
            onCommit={() => void salvar(name, fields)}
            onRemover={() => remover(i)}
          />
        ))}
      </div>

      <Button
        variant="link-discreto"
        size="link"
        onClick={() => setFields((f) => [...f, { key: "", value: "" }])}
        className="min-h-7 self-start font-semibold hover:text-ink max-md:min-h-11"
      >
        <Plus size={14} />
        Adicionar campo
      </Button>
    </div>
  );
}

/**
 * Every block of the stacked contact card starts the same way: one hairline, 16px above and below.
 * Inside the tabs of Contatos (`group/ficha` with `data-abas`) the panel spaces them instead.
 */
export const BLOCO_DA_FICHA =
  "mx-4 mt-4 border-t border-line-soft pt-4 group-data-[abas]/ficha:mx-0 group-data-[abas]/ficha:mt-0 group-data-[abas]/ficha:border-t-0 group-data-[abas]/ficha:pt-0";

/**
 * Cabeçalho de bloco da ficha: o título e, na ponta direita, uma ação ou um estado.
 * Um lugar só para todos os blocos. Com `frase`, o bloco vazio é uma linha só: título e frase.
 */
export function CabecalhoBloco({ rotulo, frase, children }: { rotulo: string; frase?: string; children?: React.ReactNode }) {
  const titulo = <span className="shrink-0 text-apoio font-bold text-ink group-data-[abas]/ficha:text-cartao">{rotulo}</span>;
  if (frase) {
    return (
      <p className="text-pretty text-apoio">
        <span className="mr-2">{titulo}</span>
        <span className="text-ink-3">{frase}</span>
      </p>
    );
  }
  return (
    <span className="flex items-center justify-between gap-2">
      {titulo}
      {children}
    </span>
  );
}

// Assinatura do que de fato vai para o banco (chave vazia é descartada por
// listToCustomFields, então uma linha em branco recém-criada não conta).
function marca(
  nome: string,
  lista: CustomField[],
  email: string,
  nascimento: string
): string {
  return JSON.stringify([
    nome.trim(),
    listToCustomFields(lista),
    email.trim(),
    nascimento.trim(),
  ]);
}

function Linha({
  rotulo,
  rotuloEditavel,
  onRotulo,
  valor,
  placeholder,
  onChange,
  onCommit,
  onRemover,
  inputMode,
}: {
  inputMode?: "numeric" | "email";
  rotulo: string;
  rotuloEditavel?: boolean;
  onRotulo?: (v: string) => void;
  valor: string;
  placeholder: string;
  onChange: (v: string) => void;
  onCommit: () => void;
  onRemover?: () => void;
}) {
  return (
    <div data-slot="painel-dado" className="campo-da-ficha group">
      {rotuloEditavel ? (
        <Input
          variant="limpo"
          value={rotulo}
          onChange={(e) => onRotulo?.(e.target.value)}
          onBlur={onCommit}
          placeholder="Nome do campo"
          aria-label="Nome do campo"
          className="h-8 w-[88px] shrink-0 text-apoio text-ink-3 max-[1380px]:w-[76px] max-md:h-11 group-data-[abas]/ficha:w-28 group-data-[abas]/ficha:text-ink-2"
        />
      ) : (
        <span className="w-[88px] shrink-0 text-apoio text-ink-3 max-[1380px]:w-[76px] group-data-[abas]/ficha:w-28 group-data-[abas]/ficha:text-ink-2">{rotulo}</span>
      )}
      <Input
        variant="limpo"
        value={valor}
        onChange={(e) => onChange(e.target.value)}
        onBlur={onCommit}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
        placeholder={placeholder}
        inputMode={inputMode}
        aria-label={rotulo || "Valor do campo"}
        className="h-8 min-w-0 flex-1 text-apoio font-semibold text-ink placeholder:font-medium placeholder:text-ink-3 max-md:h-11 group-data-[abas]/ficha:placeholder:text-brand-ink"
      />
      {onRemover && (
        <Button
          variant="danger-ghost"
          size="none"
          onClick={onRemover}
          aria-label="Remover campo"
          className="size-5 justify-center rounded-sm opacity-0 focus-visible:opacity-100 group-hover:opacity-100 max-md:size-11 max-md:opacity-100"
        >
          <X size={13} />
        </Button>
      )}
    </div>
  );
}
