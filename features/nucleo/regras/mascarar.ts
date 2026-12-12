// Cards and passwords are masked before the model reads (spec 14 P2, F13). CPF is not masked.
const CARTAO = /(?<!\d)\d(?:[ -]?\d){12,18}(?!\d)/g;

function passaNoLuhn(digitos: string): boolean {
  let soma = 0;
  for (let i = 0; i < digitos.length; i++) {
    let d = digitos.charCodeAt(digitos.length - 1 - i) - 48;
    if (i % 2 === 1) d = d * 2 > 9 ? d * 2 - 9 : d * 2;
    soma += d;
  }
  return soma % 10 === 0;
}

// Keyword, an optional "do wifi" complement, an optional connector, then the value. The value is
// masked only when a connector introduced it or it has a digit, so "esqueci a senha, me ajuda" stays.
const SENHA =
  /(?<![\p{L}\p{N}])(senha|password|pin)(?![\p{L}\p{N}])((?:[ \t]+(?:do|da|de|no|na|of)[ \t]+[\p{L}\p{N}-]+)?)([ \t]*(?::|=|-)[ \t]*|[ \t]+(?:é|eh|is)(?![\p{L}\p{N}])[ \t]*|[ \t]+)([^\s,;]+)/giu;

export function mascarar(texto: string): string {
  return texto
    .replace(CARTAO, (achado) => {
      const digitos = achado.replace(/\D/g, "");
      return passaNoLuhn(digitos) ? `**** ${digitos.slice(-4)}` : achado;
    })
    .replace(SENHA, (achado, chave: string, complemento: string, ligacao: string, valor: string) => {
      const comLigacao = ligacao.trim() !== "";
      return comLigacao || /\d/.test(valor) ? `${chave}${complemento}${ligacao}[senha]` : achado;
    });
}
