"use client";

import { useState } from "react";
import FichaContato from "@/components/FichaContato";
import type { FonteMemoria } from "@/features/contatos/api/memoria";
import Memoria from "@/features/contatos/components/Memoria";
import { fonteDaMemoriaFinanceiro, type EmpresaDeExemplo } from "@/features/financeiro/api/memoria";
import { comFalhas } from "@/features/financeiro/api/previa";
import { diaIsoSP } from "@/lib/fuso";
import { ProvedorDeDados } from "@/lib/query/provedor";

/** The states of the timeline preview, from the page's query string. */
export interface OpcoesDaFicha {
  empresa: EmpresaDeExemplo;
  vazio: boolean;
  pior: boolean;
  muitos: boolean;
  leitura: boolean;
  dono: boolean;
  falha?: string;
}

/** What the AI keeps about the example contact; nothing with `?vazio=1`. */
function lembrancas(vazio: boolean): FonteMemoria {
  const em = "2026-12-20T15:00:00Z";
  return {
    resumo: async () => (vazio ? null : { id: 1, texto: "Quer o plano anual e perguntou sobre as formas de pagamento.", ate_mensagem_id: 1, criado_em: em }),
    pendencias: async () => (vazio ? [] : [{ id: 1, quer: "Receber a proposta por escrito", ja_fez: "", falta: "enviar o valor", vale_ate: null }]),
    memorias: async () =>
      vazio ? [] : [{ id: 1, texto: "Prefere ser atendido na sexta à tarde.", categoria: "preferencia", quem_disse: "cliente", dita_em: em, vale_ate: null, criado_em: em }],
  };
}

/** The preview's contact card: the timeline over the memory source, made in the browser. */
export default function FichaDeMemoria({
  agora,
  opcoes,
  ...props
}: React.ComponentProps<typeof FichaContato> & { agora: number; opcoes: OpcoesDaFicha }) {
  const [{ fonte, buscarContatos }] = useState(() => {
    const memoria = fonteDaMemoriaFinanceiro({
      agora,
      telefoneDoContato: props.phone,
      historico: true,
      empresa: opcoes.empresa,
      vazio: opcoes.vazio,
      pior: opcoes.pior,
      muitos: opcoes.muitos,
      dono: opcoes.dono,
    });
    return { fonte: comFalhas(memoria, opcoes.falha), buscarContatos: memoria.contatos };
  });
  const [memoriaDaIa] = useState(() => lembrancas(opcoes.vazio));
  // One data cache for the two blocks of the card, as the session has in the app.
  return (
    <ProvedorDeDados identidade={`design-ficha:${props.phone}`}>
      <FichaContato
        {...props}
        antesDaLinha={<Memoria contatoId={0} clientId="" phone={props.phone} dono={opcoes.dono} fonte={memoriaDaIa} />}
        // No database here: the card with no file received.
        arquivosPreview={props.arquivosPreview ?? []}
        financeiroPreview={{ fonte, buscarContatos, hoje: diaIsoSP(agora), dono: opcoes.dono, leitura: opcoes.leitura }}
      />
    </ProvedorDeDados>
  );
}
