// O storage-js do Supabase traz junto o cliente do catálogo Iceberg (`storage.analytics`, buckets de
// análise), que o app não usa, e ele ia em toda tela. O alias de `next.config.ts` entrega esta classe
// ao navegador; quem um dia chamar `storage.analytics` de uma tela recebe a frase, e não um defeito mudo.
export class IcebergRestCatalog {
  constructor() {
    throw new Error("storage.analytics está fora do pacote do navegador: ver lib/sem-iceberg.ts.");
  }
}
