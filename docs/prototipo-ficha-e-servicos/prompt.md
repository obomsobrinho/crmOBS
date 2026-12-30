Quero um PROTÓTIPO VISUAL em HTML, só isso. Não mexa no código do sistema, no banco, em testes nem em git.

O produto é o Atenda, um CRM de WhatsApp para pequenas empresas de vários ramos (clínica, advocacia, ótica, loja). Uma IA atende os clientes e o time acompanha. Quem usa passa o dia nele e abre a ficha do contato para responder rápido: quem é, o que quer, quanto deve e o que fazer agora.

## Onde está tudo

Pasta base: `C:\Users\franck\Desktop\Desk\projetos\crm\.claude\worktrees\financeiro`

Veja todos os prints antes de desenhar, em `docs\prototipo-ficha-e-servicos\prints`:

- `01` contatos com a ficha ao lado; `02` ficha inteira
- `03` e `05` o financeiro que abre ao clicar numa cobrança; `04` a aba Pagamentos dele; `14` registrar pagamento; `06` nova cobrança
- `07` serviços; `08` editar serviço
- `09` financeiro no escuro; `10` e `11` ficha e financeiro no celular
- `12` painel: é a referência de identidade, a tela que mais tem a cara do produto
- `13` tela Financeiro, para o desenho conversar com ela

Marca e tokens: `docs\design-system\` (comece por `marca.md` e `fundamentos-cor.md`) e `app\globals.css`. Use as cores, fontes e raios de lá, sem inventar paleta.

Se a prévia estiver no ar, dá para clicar em `http://localhost:3057/design/contatos?sel=1` e `/design/servicos`. Se não estiver, os prints bastam.

## O que eu não gostei

- **Ficha do contato:** achei pobre, tudo com o mesmo peso e pouca cor. Os prints 01 e 02 já são uma segunda tentativa (faixa lilás no topo, número grande no financeiro, ícones), e eu reprovei também. Não faça uma versão polida dela: repense a estrutura.
- **Financeiro que abre ao clicar:** está ruim. É o ponto mais importante deste pedido.
- **Serviços:** simples demais. Quero entender o que é cada serviço, com descrição e detalhes, e não só o preço logo de cara.

Problemas que já dá para ver nos prints do financeiro, como ponto de partida e não como lista fechada:

- serviços cancelados aparecem no topo, antes do que está em aberto;
- a parcela atrasada, que é o que importa, fica no meio de uma lista longa de linhas iguais;
- parcelas, agendamentos e ações têm o mesmo peso, e "Receber" e "Tirar" parecem texto comum;
- o painel cobre a ficha e repete nome, telefone e saldo que a pessoa acabou de ver, então ela perde o contexto.

## O que entregar

Use a skill `impeccable` (ou outra de design que você julgar melhor) e faça **duas direções realmente diferentes** entre si, na estrutura e não só na cor, para eu escolher. Cada direção mostra as três telas:

1. **Contatos com a ficha aberta.** Pode redesenhar a lista também. Ela continua sendo tabela com páginas numeradas, sem rolagem infinita.
2. **O detalhe do financeiro.** Você decide como ele abre: dentro da ficha, painel lateral, tela própria ou outra forma. Precisa ser clicável a partir da ficha, com o voltar funcionando.
3. **Serviços**, com a lista e o detalhe ou a edição de um serviço.

Formato: um arquivo HTML por direção, com CSS e JS dentro, que abra com dois cliques. Salve em `docs\prototipo-ficha-e-servicos\direcao-a.html` e `direcao-b.html`. Precisa ter tema claro e escuro, funcionar em 1440 px e em 390 px, e responder ao clique no que for navegação: abrir contato, abrir financeiro, trocar aba, abrir serviço.

## Conteúdo que precisa existir

Use dados de exemplo parecidos com os dos prints. Pode reorganizar, juntar, esconder atrás de um clique e mudar a ordem, mas nada pode sumir.

- **Ficha:** nome, telefone com link do WhatsApp, foto ou iniciais, cliente desde, número de mensagens, etiquetas, abrir conversa, o que a IA entendeu, dados editáveis (nome, nascimento, e-mail e campos livres), financeiro em aberto, notas, arquivos, memória da IA (resumo, pendência, lembranças) e linha do tempo com agendamentos e cobranças (num horário que já passou dá para marcar Atendido ou Faltou). Criar cobrança nova também sai da ficha. A linha do tempo cresce sem fim, então fica por último.
- **Financeiro da pessoa:** quanto falta, quanto está atrasado, quanto já pagou do total, registrar pagamento, cada serviço cobrado com parcelas (paga, atrasada, a vencer) e agendamentos ligados a ele, receber uma parcela, incluir ou tirar agendamento, alterar cobrança, histórico e a lista de pagamentos feitos, com anexar comprovante e desfazer pagamento. Quitados, cortesias e cancelados existem, mas não disputam atenção com o que está em aberto.
- **Serviços:** nome, descrição, valor (pode não ter), se está na agenda, duração, criar, editar, remover e buscar. Você pode sugerir outros detalhes úteis, desde que marque na tela como "sugestão", porque ainda não existem no sistema.

Desenhe também os estados difíceis: contato sem nome e sem dados, pessoa que nunca teve cobrança, pessoa com tudo pago, serviço sem descrição, nome muito comprido e muitas cobranças em aberto. Podem ficar num seletor de cenário no canto do protótipo.

Nos prints, o financeiro mostra o nome de outra pessoa (Marina no lugar de Franck). É só defeito do dado de exemplo: no protótipo, use a mesma pessoa.

## Limites de gosto e de marca

- Cor tem significado: roxo é marca e IA, verde é certo ou pago, âmbar é alguém esperando, vermelho é atraso ou erro. Não use verde, âmbar ou vermelho como enfeite.
- Quero mais cor e mais hierarquia, mas não quero roxo dominando a tela, excesso de cor, visual cru nem cara de template de IA.
- Fontes Manrope no texto e Space Grotesk nos títulos e números. Texto nunca menor que 12 px.
- Um só botão principal por bloco. Contraste legível nos dois temas e alvo de toque de 44 px no celular.
- Textos em português do Brasil, simples. Não use travessão. Rótulos fixos não podem supor clínica nem paciente.

## Como trabalhar

Antes de me mostrar, abra os arquivos no navegador, tire prints em 1440 e 390 px, nos dois temas, critique o próprio trabalho e corrija. Só me chame quando estiver pronto.

No final, responda curto: o link dos dois arquivos, a ideia de cada direção em duas frases, qual você recomenda e por quê, e o que marcou como sugestão. Depois pare e espere eu escolher. Não implemente nada no sistema.
