// As três regras novas do painel redesenhado, num módulo só.
//
// Puro (só importa outros módulos puros), pelo mesmo motivo de lib/valor.ts e
// lib/mensagem.ts: servidor calcula, browser desenha, /design renderiza sem
// banco, e ninguém tem uma segunda opinião sobre o mesmo número.
//
// Os dois LIMIARES da tela moram aqui em cima, nomeados, porque os dois vieram
// de fora do produto (um da ferramenta de desenho, outro de escolha minha) e o
// dono precisa trocar cada um num lugar só.

import { dentroDoHorario, parteLocal } from "@/lib/valor";
import { respostaDaIa, respostaHumana } from "@/lib/mensagem";
import { renderHours, type BusinessHours } from "@/lib/agent-prompt";
import { primeiraMaiuscula } from "@/lib/format";

// ---------------------------------------------------------------------------
// Limiares
// ---------------------------------------------------------------------------

/**
 * A partir de quanto tempo de espera a linha da fila deixa de ser neutra e vira
 * aviso (âmbar).
 *
 * ⚠️ 2 horas veio da ferramenta de DESENHO, não do dono do produto. Está aqui
 * como constante justamente para ser uma edição só quando ele decidir outro
 * número. Nada mais no código pode repetir esse valor.
 */
export const ESPERA_AVISO_MS = 2 * 60 * 60 * 1000;

/**
 * Tamanho mínimo, em caracteres, para uma resposta poder virar o verbatim do
 * painel quando nenhuma conversa atendida só pela IA se qualifica.
 *
 * ⚠️ ESTE NÚMERO NÃO VEIO DO DONO nem do material de desenho: escolhi 120 e o
 * relatório diz isso. O critério foi cortar as frases de fechamento, que é o
 * defeito que motivou a mudança de regra ("Perfeito, até amanhã!" tem 21
 * caracteres e não prova nada), sem exigir tanto texto que uma conta nova fique
 * sem nenhuma resposta para mostrar. Se o dono quiser mais rigor, sobe aqui.
 */
export const VERBATIM_MIN_CHARS = 120;

// ---------------------------------------------------------------------------
// Gráfico de hora da manchete
// ---------------------------------------------------------------------------

export interface BarraHora {
  /** 0 a 23, em America/Sao_Paulo. */
  hora: number;
  /** Respostas da IA com a empresa ABERTA. */
  dentro: number;
  /** Respostas da IA com a empresa FECHADA (inclui fim de semana e feriado). */
  fora: number;
}

export interface HorasInput {
  /** Linhas de chat_messages JÁ recortadas para a janela da manchete. */
  msgs: {
    bot_message: string | null;
    message_type: string | null;
    created_at: string;
  }[];
  /** Horário declarado da empresa. Sem ele não existe dentro nem fora. */
  hours: BusinessHours | null;
}

/**
 * As 24 colunas do gráfico da manchete.
 *
 * ⚠️ ESTA FUNÇÃO CONTA RESPOSTA DA IA, NÃO MENSAGEM RECEBIDA, e a diferença é o
 * ponto inteiro do gráfico. A manchete diz "N mensagens respondidas fora do
 * horário", e esse N é `atendidasForaDoHorario` do lib/valor.ts, que conta
 * exatamente as linhas em que `respostaDaIa` é verdadeiro e `dentroDoHorario` é
 * falso. Contar chegadas daria um conjunto DIFERENTE: uma mensagem que chegou às
 * 23h e o time respondeu no dia seguinte entraria no gráfico e não na manchete,
 * e a soma das partes roxas deixaria de fechar.
 *
 * A soma de `fora` sobre as 24 colunas é, por construção, igual ao número da
 * manchete. Existe teste para essa igualdade, porque o cliente confere no
 * WhatsApp dele e uma divergência ali derruba a credibilidade da tela inteira.
 *
 * ⚠️ Dentro ou fora considera o DIA DA SEMANA, não só a hora: 14h de um domingo
 * é fora, para uma empresa que não abre domingo. Quem decide é `dentroDoHorario`,
 * a mesma função que a manchete usa.
 */
export function barrasDeHora(input: HorasInput): BarraHora[] {
  const colunas: BarraHora[] = Array.from({ length: 24 }, (_, hora) => ({
    hora,
    dentro: 0,
    fora: 0,
  }));
  if (!input.hours) return colunas;

  for (const m of input.msgs) {
    if (!respostaDaIa(m)) continue;
    const p = parteLocal(m.created_at);
    if (!p) continue;
    const c = colunas[p.hora];
    if (dentroDoHorario(p, input.hours)) c.dentro++;
    else c.fora++;
  }
  return colunas;
}

/**
 * As mesmas 24 colunas de `barrasDeHora`, a partir do CUBO que o banco agrega
 * (`painel_series`: respostas da IA por dia da semana e minuto do dia, 0 =
 * domingo) em vez de linhas. Quem decide dentro/fora continua sendo
 * `dentroDoHorario`, e é o MESMO cubo que alimenta a manchete
 * (`resumoDeValorAgregado`), então a soma de `fora` fecha com ela por construção.
 */
export function barrasDeHoraDoCubo(
  cubo: [number, number, number][],
  hours: BusinessHours | null
): BarraHora[] {
  const colunas: BarraHora[] = Array.from({ length: 24 }, (_, hora) => ({
    hora,
    dentro: 0,
    fora: 0,
  }));
  if (!hours) return colunas;
  for (const [diaSemana, minutoDoDia, n] of cubo) {
    const hora = Math.floor(minutoDoDia / 60);
    const p = { ano: 0, mes: 0, dia: 0, hora, minuto: minutoDoDia % 60, diaSemana };
    if (dentroDoHorario(p, hours)) colunas[hora].dentro += n;
    else colunas[hora].fora += n;
  }
  return colunas;
}

/** O que o gráfico de hora escreve sobre o horário da empresa. */
export interface HorarioDoGrafico {
  /** A faixa única dos dias abertos; `null` quando os dias têm horários diferentes ou viram a meia-noite. */
  faixa: { de: number; ate: number; rotulo: string } | null;
  /** Os dias abertos e os fechados, em uma linha. */
  nota: string;
}

/** "08:00" vira "8h"; "08:30" vira "8h30". */
function horaCurta(hhmm: string): string {
  const [h, m] = hhmm.split(":");
  return `${Number(h)}h${m === "00" ? "" : m}`;
}

/**
 * O horário configurado, do jeito que o gráfico de hora o mostra.
 *
 * ⚠️ A faixa só existe quando TODOS os dias abertos têm o mesmo horário: com
 * sábado até o meio-dia, uma faixa "Aberta, 8h às 18h" mentiria no sábado. Nesse
 * caso a nota escreve os horários por dia. E a nota NÃO fala de feriado: a conta
 * de "fora do horário" (`dentroDoHorario`) olha o dia da semana e a hora, e um
 * feriado numa terça conta como aberto.
 */
export function horarioDoGrafico(hours: BusinessHours | null): HorarioDoGrafico | null {
  if (!hours) return null;
  const linhas = renderHours(hours).split("\n").filter(Boolean).map((l) => l.slice(2));
  const abertos = linhas.filter((l) => !l.startsWith("Não atende"));
  if (abertos.length === 0) return null;
  const fechados = linhas.find((l) => l.startsWith("Não atende"))?.replace("Não atende: ", "") ?? "";

  const faixas = new Set(Object.values(hours).filter((d) => d.open).map((d) => `${d.from}-${d.to}`));
  const [de, ate] = [...faixas][0].split("-");
  const unica = faixas.size === 1 && de < ate;

  const dias = abertos.map((l) => l.split(": ")[0].toLowerCase()).join(", ");
  const aberta = unica ? `Aberta${dias.includes(" a ") && !dias.includes(",") ? " de" : ":"} ${dias}.` : `Aberta: ${abertos.join("; ").toLowerCase()}.`;
  const fechada = !fechados
    ? ""
    : fechados === "sábado e domingo"
      ? " Fim de semana conta como fechada."
      : ` ${primeiraMaiuscula(fechados)} ${/ e /.test(fechados) ? "contam" : "conta"} como fechada.`;
  return {
    faixa: unica
      ? { de: Number(de.slice(0, 2)), ate: Number(ate.slice(0, 2)), rotulo: `Aberta, ${horaCurta(de)} às ${horaCurta(ate)}` }
      : null,
    nota: aberta + fechada,
  };
}

/**
 * As linhas de grade do movimento: até três marcas inteiras e redondas dentro do
 * maior dia (10 vira 5 e 10). Resposta não tem metade, então o passo é inteiro.
 */
export function marcasDoMovimento(maior: number): number[] {
  if (maior < 1) return [];
  let potencia = 1;
  let passo = 1;
  while (maior / passo > 3) {
    passo = [1, 2, 5].map((m) => m * potencia).find((p) => maior / p <= 3) ?? passo;
    potencia *= 10;
  }
  return Array.from({ length: Math.floor(maior / passo) }, (_, i) => (i + 1) * passo);
}

/** Acima disto um balão por conversa deixa de ser contável. */
export const MAXIMO_DE_BALOES = 60;
const BALOES_EM_PROPORCAO = 40;

/**
 * Os balões de "Atendidas sem você": um por conversa até `MAXIMO_DE_BALOES`;
 * acima, 40 balões em proporção (e a legenda avisa). Nenhum dos dois lados some
 * no arredondamento: uma conversa com o time sempre deixa um balão branco.
 */
export function baloesDaAutonomia(sozinha: number, total: number): { ia: number; time: number; proporcional: boolean } {
  if (total <= MAXIMO_DE_BALOES) return { ia: sozinha, time: Math.max(0, total - sozinha), proporcional: false };
  let ia = Math.round((sozinha / total) * BALOES_EM_PROPORCAO);
  if (sozinha > 0) ia = Math.max(1, ia);
  if (sozinha < total) ia = Math.min(BALOES_EM_PROPORCAO - 1, ia);
  return { ia, time: BALOES_EM_PROPORCAO - ia, proporcional: true };
}

// ---------------------------------------------------------------------------
// Verbatim: a última coisa que o agente respondeu
// ---------------------------------------------------------------------------

export interface CandidatoVerbatim {
  phone: string;
  nomewpp: string | null;
  /**
   * A pergunta do cliente.
   *
   * ⚠️ Até 30/09/2026 vinha na MESMA linha que a resposta (o n8n gravava
   * `user_message` e `bot_message` juntos). Desde então cada mensagem recebida
   * é uma linha e a resposta é outra, e a pergunta é montada com as mensagens do
   * cliente entre a resposta anterior e esta (`perguntaDe`). As linhas antigas
   * continuam funcionando pelo caminho de antes.
   */
  user_message?: string | null;
  bot_message: string | null;
  message_type: string | null;
  created_at: string;
}

export interface Verbatim {
  /**
   * As mensagens do turno, já separadas.
   *
   * ⚠️ É um ARRAY e não uma string por causa de uma dívida conhecida do n8n: um
   * turno de duas mensagens é gravado numa linha só, unido por `" | "`. Thread,
   * sidebar, card do pipeline e a reconstrução de histórico já desfazem isso; o
   * painel não desfazia, e o resultado media na tela real da Loja Teste foi uma
   * citação com um pipe no meio, que é justamente o oposto de "veja como ela
   * fala de verdade".
   */
  mensagens: string[];
  /** A pergunta que gerou a resposta. `null` quando a linha não tem. */
  pergunta: string | null;
  phone: string;
  nomewpp: string | null;
  created_at: string;
  /** A conversa inteira correu sem ninguém do time responder. */
  sozinha: boolean;
}

/**
 * Desfaz o `"msg1 | msg2"` do armazenamento.
 *
 * Só separa quando o pipe está cercado de espaço, que é o formato exato que o
 * n8n grava: assim uma mensagem que contenha um pipe colado no texto ("A|B")
 * não é partida no meio.
 */
export function separarMensagens(texto: string): string[] {
  return texto
    .split(" | ")
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * Escolhe a resposta que aparece no painel, na íntegra.
 *
 * ⚠️ REGRA OBJETIVA, APLICADA SEMPRE, NUNCA UMA ESCOLHA A DEDO. Um dia isto vai
 * mostrar uma resposta ruim no topo do painel, e isso é o ponto: é o caminho
 * mais curto até o conserto. No dia em que o dono descobrisse que a gente
 * escolhia as boas, a perda de confiança seria permanente.
 *
 * A regra mudou em 29/08/2026. Era "a resposta mais recente da IA", e metade das
 * vezes caía em "Perfeito, até amanhã!", que não prova nada sobre o agente.
 * Agora, em ordem:
 *
 * 1. A mais recente de uma conversa que a IA atendeu SOZINHA (nenhuma resposta
 *    humana naquele telefone dentro do material examinado). É a que melhor
 *    representa o produto funcionando.
 * 2. Se nenhuma se qualifica, a mais recente com pelo menos
 *    `VERBATIM_MIN_CHARS` caracteres.
 * 3. Se nem isso, nada. O bloco some, em vez de mostrar uma despedida.
 *
 * ⚠️ "Sozinha" é medido sobre as linhas RECEBIDAS aqui, que são a janela que o
 * chamador leu. Uma resposta humana anterior a essa janela não é vista. É
 * limitação conhecida e aceitável: o material do painel é o acumulado com teto,
 * então na prática cobre a conta inteira.
 */
export function escolherVerbatim(
  candidatos: CandidatoVerbatim[],
  /**
   * Conversas em que alguém do time respondeu, medidas na conta INTEIRA (o
   * banco sabe, `painel_verbatim`). Sem ele, mede sobre os próprios candidatos.
   */
  comHumanoNaConta?: Set<string>
): Verbatim | null {
  const comHumano = new Set<string>(comHumanoNaConta ?? []);
  if (!comHumanoNaConta) {
    for (const m of candidatos) {
      if (respostaHumana(m)) comHumano.add(m.phone);
    }
  }

  const daIa = candidatos
    .filter((m) => respostaDaIa(m) && !!m.bot_message?.trim())
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));

  const monta = (m: CandidatoVerbatim): Verbatim => ({
    mensagens: separarMensagens(m.bot_message as string),
    pergunta: m.user_message?.trim() || perguntaDe(m, candidatos),
    phone: m.phone,
    nomewpp: m.nomewpp,
    created_at: m.created_at,
    sozinha: !comHumano.has(m.phone),
  });

  const sozinha = daIa.find((m) => !comHumano.has(m.phone));
  if (sozinha) return monta(sozinha);

  const longa = daIa.find(
    (m) => (m.bot_message as string).trim().length >= VERBATIM_MIN_CHARS
  );
  return longa ? monta(longa) : null;
}

/**
 * A pergunta de uma resposta gravada SOZINHA (desde 30/09/2026): as mensagens do
 * cliente da mesma conversa entre a resposta anterior e esta, na ordem.
 */
function perguntaDe(
  resposta: CandidatoVerbatim,
  candidatos: CandidatoVerbatim[]
): string | null {
  const ate = Date.parse(resposta.created_at);
  const daConversa = candidatos
    .filter((m) => m.phone === resposta.phone && Date.parse(m.created_at) <= ate && m !== resposta)
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  const partes: string[] = [];
  for (const m of daConversa) {
    if (m.bot_message?.trim()) break;
    const t = m.user_message?.trim();
    if (t) partes.unshift(t);
  }
  return partes.length ? partes.join("\n") : null;
}
