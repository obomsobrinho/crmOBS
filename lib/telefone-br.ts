// CELULAR BRASILEIRO DIGITADO (regra pura, sem I/O; usada pelo browser e pela rota).
//
// Nasceu em 07/12/2026: o destino dos avisos de uma empresa foi salvo com o
// nono dígito (13 dígitos) numa conta de WhatsApp registrada sem ele (12), e a
// Evolution recusou todo aviso com `exists: false`. Duas linhas de defesa: o
// campo só aceita um celular completo e com DDD que existe (aqui), e a rota
// pergunta à Evolution qual JID existe de verdade antes de gravar
// (`variantesDoCelular`, `lib/aviso-destino.ts`).

/** DDDs em uso no Brasil (Anatel). Qualquer outro é erro de digitação. */
const DDDS_VALIDOS = new Set([
  11, 12, 13, 14, 15, 16, 17, 18, 19, 21, 22, 24, 27, 28, 31, 32, 33, 34, 35, 37, 38,
  41, 42, 43, 44, 45, 46, 47, 48, 49, 51, 53, 54, 55, 61, 62, 63, 64, 65, 66, 67, 68, 69,
  71, 73, 74, 75, 77, 79, 81, 82, 83, 84, 85, 86, 87, 88, 89, 91, 92, 93, 94, 95, 96, 97, 98, 99,
]);

export function dddValido(ddd: string): boolean {
  return /^\d{2}$/.test(ddd) && DDDS_VALIDOS.has(Number(ddd));
}

export type CelularBR = { ok: true; digitos: string } | { ok: false; motivo: string };

/**
 * Confere um celular digitado (com ou sem máscara, com ou sem o 55) e devolve
 * os dígitos com o DDI: `55` + DDD + 9 + 8 dígitos. Texto vazio não é erro de
 * campo (`motivo` vazio): quem chama decide se o vazio basta para travar.
 */
export function celularBR(texto: string): CelularBR {
  let d = texto.replace(/\D/g, "");
  if (d.length > 11 && d.startsWith("55")) d = d.slice(2);
  if (!d) return { ok: false, motivo: "" };
  if (d.length < 10) {
    return { ok: false, motivo: "Número incompleto. Digite o DDD e o número, como (11) 91234-5678." };
  }
  if (d.length > 11) {
    return { ok: false, motivo: "Número com dígitos demais. Digite só o DDD e o número." };
  }
  if (!dddValido(d.slice(0, 2))) {
    return { ok: false, motivo: "Esse DDD não existe." };
  }
  if (d.length === 10) {
    return { ok: false, motivo: "Número incompleto. Celular tem 9 dígitos depois do DDD, como (11) 91234-5678." };
  }
  if (d[2] !== "9") {
    return { ok: false, motivo: "Celular começa com 9 depois do DDD." };
  }
  return { ok: true, digitos: `55${d}` };
}

/**
 * Grafias com que o mesmo celular pode estar registrado no WhatsApp, na ordem
 * em que vale perguntar: como foi digitado (com o 9) e sem o 9. Contas antigas
 * ficaram registradas sem ele. Aceita só `55` + DDD + 9 + 8 dígitos.
 */
export function variantesDoCelular(digitos: string): string[] {
  if (!/^55\d{2}9\d{8}$/.test(digitos)) return [digitos];
  return [digitos, digitos.slice(0, 4) + digitos.slice(5)];
}
