"use client";

import { useMemo, useState } from "react";
import Agenda from "@/features/agenda/components/Agenda";
import ConfiguracaoDaAgenda from "@/features/agenda/components/ConfiguracaoDaAgenda";
import { fonteDaMemoriaAgenda } from "@/features/agenda/api/fonte";
import { fonteDaMemoriaFinanceiro } from "@/features/financeiro/api/memoria";
import HorarioFinanceiro from "@/features/financeiro/components/HorarioFinanceiro";
import { ProvedorDeDados } from "@/lib/query/provedor";
import { segundaDaSemana } from "@/lib/agenda";
import { diaIsoSP } from "@/lib/fuso";
import { CONFIG, CONTATOS, EMPRESA, EXPEDIENTE, HORARIOS_DE_TESTE, PRECOS, SERVICOS, bloqueios, linhas } from "./dados";

// A tela de verdade (agenda e configurações) com a fonte em MEMÓRIA: as ações
// só mudam esta aba, com a mesma regra de horário livre do produto.
function useFonte(agora: number, vazio: boolean, semHorario: boolean, horario?: string) {
  return useMemo(() => {
    // Só as chaves do próprio objeto (`?horario=toString` não vira uma função).
    const expediente = (horario && Object.hasOwn(HORARIOS_DE_TESTE, horario) && HORARIOS_DE_TESTE[horario]) || EXPEDIENTE;
    const dados = {
      linhas: vazio ? [] : linhas(agora),
      bloqueios: vazio ? [] : bloqueios(agora),
      servicos: SERVICOS,
      precos: PRECOS,
      hours: expediente,
      config: CONFIG,
      contatos: CONTATOS,
      agora,
    };
    return { fonte: fonteDaMemoriaAgenda(dados), dados, hours: semHorario ? null : expediente };
  }, [agora, vazio, semHorario, horario]);
}

export function AgendaDeMemoria(props: {
  agora: number;
  dono: boolean;
  disponivel: boolean;
  semHorario: boolean;
  vazio: boolean;
  /** `obs` ou `curto` (`HORARIOS_DE_TESTE`); sem, o expediente da ótica de mentira. */
  horario?: string;
}) {
  const { fonte, dados, hours } = useFonte(props.agora, props.vazio, props.semHorario, props.horario);
  const semana = segundaDaSemana(diaIsoSP(props.agora));
  const [financeiro] = useState(() =>
    fonteDaMemoriaFinanceiro({
      agora: props.agora,
      dono: props.dono,
      agendamentos: dados.linhas.filter((l) => l.status === "confirmado"),
      // The suggested prices of this preview's services, by name.
      servicos: [
        ["Exame de vista", 25000],
        ["Ajuste de armação", 12000],
      ],
    })
  );
  return (
    <ProvedorDeDados identidade="design-agenda">
    <Agenda
      fonte={fonte}
      agora={props.agora}
      empresa={EMPRESA}
      dono={props.dono}
      disponivel={props.disponivel}
      hours={hours}
      horarioAtendimento={hours}
      config={CONFIG}
      servicos={SERVICOS}
      inicial={{
        semana,
        itens: dados.linhas.filter((l) => l.status === "confirmado"),
        bloqueios: dados.bloqueios,
      }}
      hrefConfig="/design/agenda/configuracoes"
      financeiro={(l) => (
        <HorarioFinanceiro
          horario={l}
          ambiente={{
            fonte: financeiro,
            buscarContatos: financeiro.contatos,
            dono: props.dono,
            leitura: false,
            hoje: diaIsoSP(props.agora),
          }}
        />
      )}
    />
    </ProvedorDeDados>
  );
}

export function ConfiguracaoDeMemoria(props: { agora: number; desligada: boolean; semHorario: boolean; semValores: boolean; semServicos: boolean }) {
  const { fonte, hours } = useFonte(props.agora, false, props.semHorario);
  return (
    <ConfiguracaoDaAgenda
      fonte={fonte}
      configInicial={{ ...CONFIG, ativa: !props.desligada }}
      servicosIniciais={props.semServicos ? [] : SERVICOS}
      hrefServicos="/design/servicos"
      precosIniciais={props.semValores ? null : PRECOS}
      horarioAtendimento={hours}
      hrefHorario="/design/agente"
      hrefAgenda="/design/agenda"
      agora={props.agora}
    />
  );
}
