# Convites para entrevista com a Maia (decisão 53)

A entrevista com a Maia nasce dentro do processo, por convite: um administrador ou gestor escolhe uma pessoa cadastrada, que recebe um e-mail com o botão para abrir a sua entrevista (uma por convite desde a decisão 289; "Convidar outra pessoa" repete as escolhas). Só a pessoa convidada conversa com a Maia naquela entrevista.

O e-mail do convite sai pelo mesmo carteiro do código de login (`docs/login.md`): o próprio servidor confere os dados, monta o e-mail e entrega por SMTP numa caixa do e-mail da empresa (decisão 273).

## Como funciona

| Parte | Faz |
|---|---|
| Servidor (`lib/server/entrevistas.ts`) | cria a entrevista `convidada` para a pessoa, com o tema (o nome do processo) e o contexto (organização, área, descrição do processo e a nota de quem convidou), e pede ao carteiro para entregar o convite; se o carteiro falhar ou não estiver configurado, o convite fica criado "sem e-mail" e dá para reenviar |
| E-mail (`lib/server/emails.ts`) | confere o domínio do e-mail (`@meuinc.com.br`) e o link (só https, só para o host do app ou o de `INC_APP_URL`, só `/app/entrevistas/…`) e monta o e-mail, em HTML e em texto simples, com o texto da finalidade |
| Carteiro (`lib/server/carteiro.ts`) | entrega por SMTP com `SMTP_USUARIO` e `SMTP_SENHA` (a mesma caixa do login) |
| Link | `https://incflow.vercel.app/app/entrevistas/<id>`: a pessoa entra com o código de login e cai direto na entrevista; o endereço do app vem de `INC_APP_URL` ou da origem do pedido |

## Configuração

Sem isso, em produção os convites são criados mas ficam como "Convite sem e-mail": a tela avisa e, depois de configurar, o botão **Reenviar convite** manda o e-mail.

1. **Configurar o carteiro** como em `docs/login.md` (`SMTP_USUARIO` e `SMTP_SENHA` na Vercel). Não há variável própria dos convites.
2. **Testar:** abra um processo, clique em **Convidar para entrevista** e convide você mesmo. O e-mail chega em segundos, com o botão "Abrir a entrevista"; o Início passa a mostrar "A Maia está esperando você…".

O e-mail segue o modelo da INC (`docs/convite-email.html`, para visualizar). Pela regra do link, convites feitos numa prévia da Vercel (outro endereço) ficam "sem e-mail", a não ser que `INC_APP_URL` aponte para o app.

## Finalidade do convite (decisão 89)

A entrevista tem uma finalidade, escolhida no diálogo do convite: **mapeamento de processo** (a de sempre) ou **regras de negócio**. O texto do e-mail muda com ela (`lib/server/emails.ts`, modelo `convite-v2`): no convite de regras, o assunto e o corpo deixam claro que a conversa não é para mapear o passo a passo, e sim para entender e documentar as regras que valem no processo.

Uma pessoa pode ter uma entrevista aberta de cada finalidade no mesmo processo.

## Regras

- Até **3 pessoas por convite**, uma entrevista por pessoa. Quem já tem entrevista aberta (convidada ou em andamento) naquele processo não recebe outra.
- Quem convida: **administrador ou gestor**. Quem liga para a Maia: **só a pessoa convidada** (o servidor confere a pessoa logada antes de abrir a sessão de voz; outra pessoa recebe 403). Administrador não liga no lugar dela.
- Enquanto a pessoa não começa, o convite pode ser **reenviado** ou **cancelado** (gestores e administradores).
- Entrevista que já começou (pausada, concluída ou com erro): só **administradores** excluem, e a exclusão leva tudo (conversa, áudio e resultado). Não dá para excluir com a pessoa na ligação nem com o resultado sendo gerado.
- **Ninguém edita a conversa nem o resultado** (decisão 54): a conversa é gravada só pela pessoa, durante a ligação; o resultado é da Maia. Administradores e gestores só geram de novo um resultado que falhou.
- O convite não tem validade. Lembretes automáticos ficam para depois, se forem necessários.

## Desenvolvimento

Sem `SMTP_USUARIO`/`SMTP_SENHA`, o link do convite sai no log do servidor (`[convite] e-mail: link`) e o convite conta como enviado (os dados são conferidos do mesmo jeito: e-mail de outro domínio fica "sem e-mail"). Em produção isso não acontece: sem carteiro, o convite fica "sem e-mail".
