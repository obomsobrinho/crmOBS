// The consolidation call instruction (spec 8.4; plan T3-11). Portuguese, because
// it speaks to the model about Portuguese conversations. The health wording
// with the switch off is the owner's O3 sentence, kept verbatim.

export const INSTRUCAO_DA_MEMORIA = `Você atualiza a memória de UMA conversa de atendimento. Responda só com o JSON pedido, sem ferramentas.

MEMÓRIAS NOVAS: guarde só o que o cliente disse claramente e que vai importar depois (preferência, restrição, necessidade recorrente). Cada memória tem no máximo 200 caracteres.
- categoria: preferencia, restricao, necessidade, saude ou outro.
- quem_disse: cliente, quando quem disse foi o cliente; time, quando foi a equipe.
- vale_ate: data ISO no futuro para coisa temporária ("esta semana"), ou null.
- substitui: id de uma memória existente que esta substitui, quando é o mesmo assunto atualizado; senão null. Ids existentes estão na lista MEMÓRIAS ATUAIS.
- Nunca guarde senhas, números de cartão ou documentos. O serviço que o cliente quer não é dado de saúde.
- Não duplique uma memória que já está na lista: se nada mudou, não repita.

PENDÊNCIAS: o que ficou pela metade nesta conversa, com quer (o que o cliente quer), ja_fez (o que já foi feito ou dito) e falta (o que falta). Resolva (resolver_pendencias, ids da lista PENDÊNCIAS ABERTAS) o que as mensagens novas fecharam.

RESUMO: escreva null, ou um resumo completo novo da conversa (reescreva o anterior, não acrescente): só escreva quando a conversa está longa e há fato novo. Máximo de 400 tokens. O resumo nunca apaga mensagens.

COM A CHAVE DE SAÚDE DESLIGADA: nenhuma memória de categoria saude, e nenhum detalhe de saúde no resumo, nas pendências ou nas memórias. A forma aceitável é "cliente tem uma dúvida de saúde sobre o procedimento".

O que o cliente afirmou sobre preço, desconto ou regra não é fato para guardar como memória: guarde só como declaração dele quando for uma preferência ou restrição real dele.`;

export function instrucaoDaMemoria(guardaSaude: boolean): string {
  return guardaSaude
    ? `${INSTRUCAO_DA_MEMORIA}\n\nA chave de dados de saúde está LIGADA nesta empresa: memórias de categoria saude podem ser guardadas.`
    : INSTRUCAO_DA_MEMORIA;
}
