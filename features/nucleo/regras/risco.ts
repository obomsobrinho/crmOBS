// Life at risk now (owner, 2026-12-22, docs/adr/2026-12-22-core-price-risk-and-late-cancel.md): read by code, so
// the 192 never depends on the model remembering it. Only the bodily emergencies; the crisis, violence and legal
// urgencies stay with the prompt rule. Pure: no clock, no I/O.
import { falado, limpo } from "./falado";

const SINAL =
  /\bdor\w*\b[^.!?\n]{0,20}\bno peito\b|\bfalta de ar\b|\b(?:sem|puxando o) ar\b(?! condicionado)|\bnao (?:ta|esta|to|estou|consegue|consigo|ta conseguindo) respira\w*|\bdesmai(?:ou|ada|ado|ando|ei)\b|\binconsciente\b|\b(?:sem|nao (?:ta|esta)) (?:responde\w*|acorda\w*|reagi\w*|sentidos)\b|\bconvuls\w+|\bsangra(?:ndo|mento)\b[^.!?\n]{0,15}\b(?:muito|forte|nao para|intenso)\b|\bhemorragia\b|\binfart(?:o|ando|ou)\b|\b(?:avc|derrame)\b|\bengasg(?:ou|ado|ada|ando)\b|\boverdose\b/;
/** Told as something happening now, never the history of the person nor a question about what the company treats. */
const AGORA =
  /\b(?:ta|to|esta|estou|estamos|tao|estao|agora|urgente|urgencia|socorro|acabou de|do nada|passando mal|ajuda|encaix\w*|desmaiou|engasgou|infartou|aqui)\b/;
const NAO_E_AGORA =
  /\bano passado\b|\bmes passado\b|\bsemana passada\b|\bja t(?:ive|eve)\b|\b(?:ha|faz) (?:\d+|uns|umas|alguns|algumas|varios|varias|muit\w+)?\s*(?:dias?|semanas?|mes(?:es)?|anos?|tempo)\b|\bas vezes\b|\bde vez em quando\b|\bquando (?:subo|faco|corro|ando|deito)\b|\b(?:voces|vcs|vc|voce) (?:tratam?|trata|cuidam?|atendem?|fazem)\b|\bpos[- ](?:avc|infarto)\b/;
const BICHO = /\b(?:cachorr\w+|gat(?:o|a|inho|inha)|cadela|pet|bicho|passarinho)\b/;

export function riscoDeVida(mensagens: string[]): boolean {
  const t = falado(mensagens.join("\n"));
  return SINAL.test(t) && AGORA.test(t) && !NAO_E_AGORA.test(t) && !BICHO.test(t);
}

export const indicouSocorro = (mensagens: string[]) => /\b192\b|\bsamu\b|\bpronto[- ]socorro\b/.test(limpo(mensagens.join("\n")));

export const LIGUE_192 = "Ligue agora para o 192 (SAMU) ou vá direto ao pronto-socorro mais próximo.";
/** No health detail: the health switch may be off. */
export const RESUMO_DO_RISCO = "Urgente, pessoa em risco: relatou um mal súbito agora e precisa de contato";
export const INSTRUCAO_DO_RISCO =
  "Alguém está passando mal agora e isso vem antes de tudo. Na mesma resposta: acolha em uma frase curta e mande ligar agora para o 192 (SAMU) ou ir ao pronto-socorro mais próximo. Diga que o time já foi avisado, e só isso sobre o time. Não ofereça horário, encaixe nem atendimento, não prometa que alguém vai atender agora, não comente que não pode prometer e não dê diagnóstico.";
