# E-mails do Supabase Auth: os quatro templates

Escrito em 11/09/2026 (C2 do plano da demo), atualizado no mesmo dia com logo e contato. O texto
**não mora no repositório**: mora no painel do Supabase, em Authentication, Emails, Templates.
**Aplicar é do dono**, não existe ferramenta para editar daqui. Este arquivo é a cópia de
referência, para o texto ter diff e revisão como o resto do produto, e para colar de novo se o
painel do Supabase for resetado.

## 04/12/2026: os dois e-mails que todo mundo recebe ganharam a marca

O dono achou o e-mail do cadastro pobre ("fica aquele tem pobre"). **Convite** (que é o do cadastro
E o do convite de equipe) e **Redefinir senha** agora são HTML com a cara do login: faixa no
degradê da marca, selo OBS, nome Atenda, um botão roxo só, link de reserva e rodapé com contato.
Os dois moram em arquivos, prontos para colar inteiros:

| Template no Supabase | Arquivo | Assunto (campo `Subject`) |
|---|---|---|
| **Invite user** | `supabase/templates/convite.html` | `Crie sua senha e comece a usar o Atenda` |
| **Reset password** | `supabase/templates/redefinir-senha.html` | `Redefinir sua senha do Atenda` |

**Onde o dono cola** (nada disso foi mudado daqui): painel do Supabase, projeto do Atenda,
**Authentication**, **Emails**, aba **Templates**. Em cada template: trocar o `Subject` pelo
assunto da tabela, abrir o `Message body` no modo de código (`<>` / Source), apagar tudo e colar o
arquivo inteiro, do `<!DOCTYPE html>` ao `</html>`, e **Save changes**. Para conferir antes, abra
o arquivo no navegador (duplo clique): as variáveis aparecem como `{{ ... }}`, o desenho é o final.
Depois de salvar, um cadastro de teste na conta "testes franck novo" mostra o e-mail de verdade.

O `Sender name` fica como está. Os blocos 1 e 3 abaixo são o texto ANTERIOR, guardado como
histórico; os templates 2 (Confirm signup) e 4 (Change email) não são enviados pelo app e
ficaram com o texto simples.

## Antes de colar

- **Sender name** (Authentication, Emails, SMTP Settings): `Atendimento - OBS` (aplicado pelo
  dono em 11/09/2026).
- **Rodapé padrão**, presente nos quatro templates: logo mais contato de suporte.
  - Logo hospedada em produção: `https://atendimento.obomsobrinho.com.br/marca/obs-mark-light.png`.
  - E-mail de suporte: `obomsobrinho@gmail.com` (provisório, até existir e-mail com domínio
    próprio).
  - Telefone: `(33) 98403-3279`.
- **Até 04/12/2026 nenhum template citava nome de produto** (os dois novos dizem Atenda, decidido em 19/10/2026). O `CLAUDE.md` dizia que o nome ainda não existia, então o
  corpo fala do **atendimento da empresa do tenant**, que é o que a pessoa reconhece.
- **Variáveis** (conferidas na doc de Email Templates do Supabase em 11/09/2026):
  `{{ .ConfirmationURL }}` (o link pronto, já com o `redirectTo` que a rota passou),
  `{{ .SiteURL }}`, `{{ .RedirectTo }}`, `{{ .TokenHash }}`, `{{ .Token }}`, `{{ .Email }}`,
  `{{ .NewEmail }}` e `{{ .Data }}` (o `user_metadata` do usuário; `{{ .Data.company_name }}` é o
  campo que `/api/signup` e `/api/team/invite` gravam ao convidar).
- O link de todos cai em **`/auth/confirm?next=/definir-senha`** (é o `redirectTo` das três
  rotas: cadastro, convite, recuperar senha), que grava a sessão e manda para a tela de senha.
  `{{ .ConfirmationURL }}` já embute isso. Se um dia o link passar a ser montado à mão, a rota
  também aceita `token_hash` + `type`.
- Regras de escrita do projeto valem aqui: **sem travessão**, "você" em minúscula, frases curtas.

## Sequência para copiar e colar

Cada bloco é o `Message body` inteiro do template. Colar o assunto no campo `Subject` do painel e
o bloco HTML no `Message body`, um template de cada vez, na ordem abaixo.

### 1. Invite user (cadastro E convite de equipe)

⚠️ **Um template para dois casos.** Quem criou a própria conta em `/cadastro` e quem foi chamado
por um dono em `/equipe` recebem o MESMO e-mail. "Você foi convidado" está errado para metade das
pessoas; "Bem-vindo" está errado para a outra metade. O texto é neutro de propósito.

**Assunto:** `Defina sua senha para entrar no atendimento de {{ .Data.company_name }}`

```html
<h2>Defina sua senha</h2>
<p>Sua conta no atendimento de <strong>{{ .Data.company_name }}</strong> está pronta. Falta só
escolher uma senha.</p>
<p><a href="{{ .ConfirmationURL }}">Definir minha senha</a></p>
<p>O link vale por 24 horas e funciona uma vez. Se ele expirar, peça um novo em
<a href="{{ .SiteURL }}/recuperar-senha">{{ .SiteURL }}/recuperar-senha</a>.</p>
<p>Se você não esperava este e-mail, pode ignorar: nada acontece sem a senha.</p>
<hr>
<p><img src="https://atendimento.obomsobrinho.com.br/marca/obs-mark-light.png" alt="OBS" width="32" height="32"></p>
<p>Dúvidas? Fale com a gente: <a href="mailto:obomsobrinho@gmail.com">obomsobrinho@gmail.com</a> ou (33) 98403-3279.</p>
```

Se `company_name` vier vazio (conta criada por outro caminho), o Go template aceita condicional:

```html
{{ if .Data.company_name }}Sua conta no atendimento de <strong>{{ .Data.company_name }}</strong>
está pronta.{{ else }}Sua conta está pronta.{{ end }}
```

próximo:

### 2. Confirm signup (confirmação de e-mail)

O app **não usa `signUp`**: o cadastro vai por `inviteUserByEmail`, então este template só dispara
se alguém criar usuário por outro caminho (painel do Supabase, por exemplo). Fica em português
mesmo assim, para não sobrar um e-mail em inglês.

**Assunto:** `Confirme seu e-mail`

```html
<h2>Confirme seu e-mail</h2>
<p>Recebemos um pedido para criar uma conta com o endereço <strong>{{ .Email }}</strong>.</p>
<p><a href="{{ .ConfirmationURL }}">Confirmar e-mail</a></p>
<p>Se você não fez esse pedido, pode ignorar este e-mail.</p>
<hr>
<p><img src="https://atendimento.obomsobrinho.com.br/marca/obs-mark-light.png" alt="OBS" width="32" height="32"></p>
<p>Dúvidas? Fale com a gente: <a href="mailto:obomsobrinho@gmail.com">obomsobrinho@gmail.com</a> ou (33) 98403-3279.</p>
```

próximo:

### 3. Reset password (recuperação de senha)

Disparado por `/recuperar-senha` (`resetPasswordForEmail`, direto do browser). A tela responde
igual para qualquer e-mail, existente ou não, e o e-mail segue a mesma linha: não confirma nem
nega que a conta existe.

**Assunto:** `Redefinir sua senha`

```html
<h2>Redefinir sua senha</h2>
<p>Alguém pediu para redefinir a senha da conta <strong>{{ .Email }}</strong>.</p>
<p><a href="{{ .ConfirmationURL }}">Escolher uma nova senha</a></p>
<p>O link vale por uma hora e funciona uma vez.</p>
<p>Se não foi você, ignore este e-mail: sua senha continua a mesma.</p>
<hr>
<p><img src="https://atendimento.obomsobrinho.com.br/marca/obs-mark-light.png" alt="OBS" width="32" height="32"></p>
<p>Dúvidas? Fale com a gente: <a href="mailto:obomsobrinho@gmail.com">obomsobrinho@gmail.com</a> ou (33) 98403-3279.</p>
```

próximo:

### 4. Change email address (troca de e-mail)

Não existe tela para trocar e-mail no app hoje (`/perfil` troca só a senha). O template fica
pronto para quando existir. Por padrão o Supabase pede confirmação nos **dois** endereços
("Secure email change"), então o texto cita o novo e o antigo.

**Assunto:** `Confirme a troca de e-mail`

```html
<h2>Confirme a troca de e-mail</h2>
<p>Recebemos um pedido para trocar o e-mail de acesso de <strong>{{ .Email }}</strong> para
<strong>{{ .NewEmail }}</strong>.</p>
<p><a href="{{ .ConfirmationURL }}">Confirmar a troca</a></p>
<p>Se não foi você, não clique e troque sua senha em
<a href="{{ .SiteURL }}/perfil">{{ .SiteURL }}/perfil</a>.</p>
<hr>
<p><img src="https://atendimento.obomsobrinho.com.br/marca/obs-mark-light.png" alt="OBS" width="32" height="32"></p>
<p>Dúvidas? Fale com a gente: <a href="mailto:obomsobrinho@gmail.com">obomsobrinho@gmail.com</a> ou (33) 98403-3279.</p>
```

## O que mudou no código

`app/api/team/invite/route.ts` passa `data: { company_name: mine.name }` no `inviteUserByEmail`,
como `/api/signup` já fazia. Sem isso o template 1 chegaria ao convidado de equipe com o nome da
empresa em branco.

## O que NÃO está coberto

- **Reauthentication** e as notificações de segurança (senha alterada, e-mail alterado): o app
  não dispara nenhuma delas hoje. Ficam com o texto padrão até alguém precisar.
- **Prazo dos links**: 24 horas e 1 hora são os padrões do Supabase (Authentication, Emails,
  "OTP expiry"). Se o dono mudar o prazo no painel, mudar o número no texto junto.
- **E-mail de suporte provisório:** `obomsobrinho@gmail.com` é o Gmail pessoal, até existir um
  e-mail com domínio próprio. Quando trocar, atualizar os quatro blocos acima e reaplicar no
  painel.
