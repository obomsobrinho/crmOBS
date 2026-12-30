"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { chavesDoFinanceiro } from "@/features/financeiro/api/chaves";
import { prettyPhone } from "@/lib/format";
import { CabecalhoBloco } from "@/components/ContactFields";
import { anunciarContato } from "@/lib/contato-bus";
import { semAFicha } from "./na-url";

/**
 * Phase 3, T3-19 (D27): delete this contact and everything the AI kept of
 * them. Owner only (the button shows only for the owner; the route enforces
 * it). Confirmation is typed: the phone or the name as shown here.
 */
export default function ApagarContato({
  contatoId,
  nome,
  phone,
}: {
  contatoId: number;
  nome: string | null;
  phone: string;
}) {
  const router = useRouter();
  const qc = useQueryClient();
  const [aberto, setAberto] = useState(false);
  const [texto, setTexto] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [apagando, setApagando] = useState(false);
  const telefoneLimpo = phone.replace(/@.*$/, "");

  async function apagar() {
    setApagando(true);
    setErro(null);
    try {
      const res = await fetch(`/api/contacts/${contatoId}/apagar`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmacao: texto }),
      });
      if (!res.ok) {
        const corpo = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(corpo?.error ?? "não foi possível apagar");
      }
      // What the Financeiro has cached of this person is stale now.
      void qc.invalidateQueries({ queryKey: chavesDoFinanceiro.tudo });
      anunciarContato({ phone: null, id: contatoId, apagado: true });
      // Same page, filter and search of the list.
      const busca = semAFicha(window.location.search);
      router.push(busca ? `/contatos?${busca}` : "/contatos");
    } catch (e) {
      setErro(e instanceof Error ? e.message : "não foi possível apagar");
    } finally {
      setApagando(false);
    }
  }

  return (
    <Card className="mt-3 px-[18px] py-4" data-slot="contato-apagar">
      <CabecalhoBloco rotulo="Apagar este contato" />
      <p className="mt-3 text-apoio text-ink-1">
        Apaga as mensagens, o resumo, as pendências e as lembranças da IA deste contato, nesta
        empresa. No Financeiro, o que já foi recebido continua nos totais sem o nome da pessoa, os
        comprovantes são apagados e o que faltava receber é baixado. Não tem volta.
      </p>
      <Button variant="outline" className="mt-3" onClick={() => setAberto(true)}>
        Apagar contato
      </Button>
      <Dialog open={aberto} onOpenChange={(v) => !v && setAberto(false)}>
        <DialogContent tamanho="confirmacao">
          <DialogTitle>Apagar {nome ?? "este contato"}?</DialogTitle>
          <DialogDescription className="mt-2">
            Digite o telefone ou o nome como aparece aqui para confirmar. {prettyPhone(telefoneLimpo)}
          </DialogDescription>
          <Input
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            aria-label="Confirmação para apagar o contato"
            placeholder={prettyPhone(telefoneLimpo)}
          />
          {erro && (
            <p className="text-apoio" role="alert">
              {erro}
            </p>
          )}
          <div className="mt-2 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setAberto(false)}>
              Cancelar
            </Button>
            <Button carregando={apagando} disabled={texto.trim() === ""} onClick={() => void apagar()}>
              Apagar de vez
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
