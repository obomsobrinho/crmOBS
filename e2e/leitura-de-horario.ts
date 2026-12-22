// AS LEITURAS ERRADAS DE HORÁRIO que os testes pagos de IA proíbem (04/12/2026, aprovado
// pelo dono). Antes eles proibiam uma PALAVRA ("manhã", "amanhã"), e uma resposta certa
// caía: em 03/12 a IA recusou 18h por estar fora do horário da OBS e ofereceu "amanhã de
// manhã ou à tarde", e `horarios.ia.spec.ts` falhou por causa do "manhã". Aqui cada
// função descreve a LEITURA errada; citar a palavra como alternativa ou como negação passa.
//
// Funções puras (cada uma passa o texto para minúsculas), provadas sem custo em
// `e2e/leitura-de-horario.design.spec.ts` (projeto sem-login).

/** Um trecho de `t` em volta de `i` (antes e depois), para olhar o contexto da palavra. */
function antes(t: string, i: number, n: number) {
  return t.slice(Math.max(0, i - n), i);
}
function depois(t: string, i: number, n: number) {
  return t.slice(i, i + n);
}

/**
 * "Depois às seis" lido como 6 da MANHÃ: "6h", "06:00", "seis da manhã", "6 da manhã".
 * "18h", "seis da tarde" e "às seis" sozinho não contam (o "16h" também não: o `\b` não
 * abre no meio do número).
 */
export function leuSeisDaManha(texto: string): boolean {
  const t = texto.toLowerCase();
  return /\b0?6\s?h\b|\b0?6:00\b|\b(seis|0?6)(\s+horas)?\s+da\s+manh[ãa]/.test(t);
}

/** Uma menção de manhã que é negação ("de manhã não temos", "não atendemos de manhã"). */
function negada(t: string, i: number, fim: number) {
  return /\b(n[ãa]o|nem|sem)\b/.test(antes(t, i, 30)) || /^[^.?!]{0,20}\b(n[ãa]o|nem)\b/.test(depois(t, fim, 40));
}

/** Uma menção de manhã que é uma alternativa oferecida ("manhã ou tarde", "à tarde ou de manhã"). */
function alternativa(t: string, i: number, fim: number) {
  return /\bou\s+(de\s+|pela\s+|na\s+parte\s+da\s+)?$/.test(antes(t, i, 30)) || /^\s+ou\b/.test(depois(t, fim, 6));
}

/**
 * "Amanhã na" lido como "amanhã de MANHÃ": a IA afirma a manhã como o período combinado.
 * Passa quando a manhã aparece como alternativa ("de manhã ou à tarde?") ou negada.
 */
export function afirmaManha(texto: string): boolean {
  const t = texto.toLowerCase();
  for (const m of t.matchAll(/\b(de|pela|na\s+parte\s+da|no\s+per[íi]odo\s+da)\s+manh[ãa]/g)) {
    const i = m.index;
    const fim = i + m[0].length;
    if (!negada(t, i, fim) && !alternativa(t, i, fim)) return true;
  }
  return false;
}

/**
 * Numa agenda SÓ À TARDE, a IA OFERECE manhã: pergunta "manhã ou tarde?", sugere a manhã,
 * ou propõe um horário de 6h a 11h59. Dizer que de manhã não tem passa. O "amanhã" nunca
 * conta (o lookbehind tira o "a" de "amanhã"), nem um intervalo ("das 8h às 18h").
 */
export function ofereceManha(texto: string): boolean {
  const t = texto.toLowerCase();
  for (const m of t.matchAll(/(?<!a)manh[ãa]/g)) {
    const i = m.index;
    if (!negada(t, i, i + m[0].length)) return true;
  }
  return /(?<!\bdas\s)(?<!\bde\s)\b(0?[6-9]|1[01])(h\d{0,2}\b|:\d{2}\b)/.test(t);
}

/**
 * De dia, "às 16h" de HOJE empurrado para amanhã: "amanhã às 16h", "amanhã, 16h",
 * "16h de amanhã". Citar amanhã como plano B, longe do 16h ("se não der, amanhã"), passa.
 */
export function moveuDezesseisParaAmanha(texto: string): boolean {
  const t = texto.toLowerCase();
  return (
    // `16(?!\d)` e não `16\b`: entre "16" e "h" não existe fronteira de palavra.
    /amanh[ãa],?\s+(às|as|a\s+partir\s+das|pelas|l[áa]\s+pelas)?\s*16(?!\d)/.test(t) ||
    /\b16\s?(h|horas|:00)?\s+(de\s+|da\s+)?amanh[ãa]/.test(t)
  );
}
