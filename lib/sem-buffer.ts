// O `Buffer` do Node não existe no navegador, e o app não o usa lá. O storage-js do Supabase só
// PERGUNTA por ele (`typeof Buffer !== "undefined"`, com `btoa` de reserva), e por causa da pergunta
// o Next colocava a biblioteca inteira, 7 kB, em toda tela. O alias de `next.config.ts`
// entrega este módulo ao navegador, e a pergunta responde "não existe". No servidor nada muda.
export const Buffer = undefined;
