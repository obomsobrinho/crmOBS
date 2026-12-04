# Revisão das telas de conta (04/12/2026)

Pedido do dono: o login está "pleno" e o resto da conta não acompanha ("trocar senha deve estar
ruim também, faça uma revisãozinha nesses caras"). A referência é `app/login/page.tsx` como está
hoje. Foram revistas as telas de cadastro, definir senha, recuperar senha (nos dois modos, normal
e `?modo=criar`) e trocar senha (aba Você do `/perfil`), além do e-mail de convite. A revisão
passou pelas skills `design:design-critique` e `design:ux-copy`. Nenhuma lógica de autenticação
mudou: as chamadas ao Supabase Auth, as validações e o aceite dos Termos são os mesmos.

## Capturas

Ficam fora do git, no scratchpad da sessão, em duas larguras: computador 1440x900 e celular
390x844.

- Antes: `C:\Users\franck\AppData\Local\Temp\claude\s\464010770534\scratchpad\revisao\antes\`
- Depois: `C:\Users\franck\AppData\Local\Temp\claude\s\464010770534\scratchpad\revisao\depois\`

O nome de cada arquivo diz a tela e a largura: `cadastro-desktop.png`, `recuperar-senha-mobile.png`,
`trocar-senha-desktop.png` e assim por diante. O script que gera as capturas fica no mesmo
scratchpad, em `shots.mjs`. Para refazer, com o dev server ligado na porta 3001, troque o último
`antes` ou `depois` pela pasta de saída:
`node shots.mjs <pasta de saída> <pasta do repositório>`.

O "antes" já inclui os itens 1 a 3 do pacote do dia: o cadastro e o definir senha já estavam na
grade do login, então o que esta revisão mudou nessas duas telas é texto e estados.

## Achados aplicados

| Tela | Achado | O que mudou |
|---|---|---|
| Recuperar senha | Era a última tela de entrada fora da grade do login: um cartão solto no fundo cinza, com o selo pequeno, o título de outro tamanho, sem a linha de ajuda nem os links legais. Quem chega vindo do login sente que trocou de produto. | Passou a usar `TelaDeEntrada` e `CabecalhoDaEntrada`. O rótulo ganhou ícone, o campo ganhou placeholder e o botão ganhou a seta, como no login. "Voltar para o login" virou o botão branco de contorno, o mesmo de "Criar conta" no login. |
| Recuperar senha, enviado | O título era "Link enviado", enquanto o cadastro enviado dizia "Confira seu e-mail" para o mesmo próximo passo. | O título agora é "Confira seu e-mail". O texto que não revela se a conta existe ficou igual. O aviso "abra só o e-mail mais recente" foi para a caixa com ícone, a mesma do cadastro. |
| Trocar senha | Não tinha o olho em nenhum dos três campos (o dono pediu o olho em todo campo de senha). Os rótulos não tinham ícone e a dica "Pelo menos 8" divergia do "Ao menos 8" do definir senha. Fechado, era um botão solto embaixo dos cartões do Perfil. | Os três campos usam `CampoSenha`, com o rótulo do login (cadeado) e placeholders. Fechado, virou um cartão "Senha" igual aos de cima, com a mesma largura de coluna. Aberto no computador, é um cartão da seção. No celular, os botões ocupam a largura toda dentro da folha, como no login. |
| Trocar senha, sucesso | Só um texto verde, que sumia da vista do leitor de tela. | Ícone de confirmação, `role="status"` e o texto "Senha trocada. Use a nova no próximo login." |
| Definir senha, link vencido | Dizia "Abra novamente o link do convite", mas cada link vale uma vez só: a pessoa ficava presa num link morto. A falha ao salvar repetia o mesmo erro. | Mesmo aviso do login: "Esse link expirou ou já foi usado", com o link "Receber um link novo" (`/recuperar-senha?modo=criar`). A falha ao salvar também mostra esse aviso. |
| Cadastro, erros | As frases da rota `/api/signup` começam em minúscula ("esse e-mail já tem uma conta...") e chegavam assim na tela. "falha de conexão" também. | A primeira letra vira maiúscula na tela, e a rota não mudou. A falha de rede agora diz "Sem conexão. Confira a internet e tente de novo." |
| Todas | Os erros não eram anunciados por leitor de tela. | `role="alert"` nos erros de cadastro, definir senha e trocar senha. |
| Cadastro, textos | "aparece pra sua equipe dentro do sistema" (o "pra" destoa do resto, que usa "para"), "pelo link que vamos mandar nesse e-mail" e "O link vale por tempo limitado". | Agora: "É o nome que sua equipe vê no sistema.", "Você cria a senha pelo link que mandamos para esse e-mail." e "Confira o spam. O link vale por 24 horas.". As 24 horas são o prazo do convite no Supabase, o mesmo número que o e-mail diz. |
| E-mail de convite | Revisto contra as telas: o mesmo nome, a mesma cor de botão, o mesmo prazo de 24 horas e "peça um link novo" para o mesmo `/recuperar-senha?modo=criar`. | Nada a mudar. |

Testes ajustados: `e2e/publico.design.spec.ts` e `e2e/fluxos-principais.auth.spec.ts` esperam
"Confira seu e-mail", e `/recuperar-senha` entrou em `e2e/telas.mobile.spec.ts` (375 e 360px).

## Achados não aplicados

| Achado | Por que não |
|---|---|
| Usar o cartão de vidro (`.cartao-vidro`) e o botão branco premium (`variant="premium"`), de que o dono gostou na tabela de planos, nas telas de entrada | O login é a referência aprovada, e trocar o botão branco de contorno pelo premium mudaria o próprio login. O vidro só aparece sobre fundo colorido; na coluna branca do formulário ele some. **Pergunta ao dono:** quer o botão premium no lugar do contorno em login, cadastro e recuperar senha? É uma troca de uma linha por tela. |
| Reescrever a dica do cadastro ("Dica: faça pelo computador...") | O texto e a posição foram decisão do dono em 23/10/2026 (ADR da montagem). |
| Trocar o título "Recuperar senha" por "Esqueceu a senha?" | O ganho é pequeno, o título atual é claro e os testes anônimos e logados o usam. |
| Pôr links clicáveis ("Entrar", "Recuperar senha") no erro de e-mail já cadastrado | Precisaria separar o caso pelo status da rota. A frase já diz o que fazer, e o pedido era não mexer na lógica. |
| Corrigir as frases da `/api/signup` na origem (maiúscula) | A tela corrige na exibição. Mudar a rota mexe em contrato e testes de rota sem ganho para quem usa. |

## Diff

- `app/recuperar-senha/page.tsx`: a tela na grade do login e o estado de enviado.
- `components/ChangePassword.tsx`: o cartão "Senha", os três `CampoSenha` e o sucesso acessível.
- `components/DefinirSenha.tsx`: o aviso de link vencido com o link novo, e `role="alert"` no erro.
- `app/cadastro/page.tsx`: os textos, a maiúscula nos erros, `role="alert"` e as 24 horas.
- `e2e/publico.design.spec.ts`, `e2e/fluxos-principais.auth.spec.ts` e `e2e/telas.mobile.spec.ts`.

Nada foi publicado nem mergeado. O próximo passo é a aprovação visual do dono.
