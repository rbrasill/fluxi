# Controle de acesso por papéis

Decisão 178, de 03/12/2026. Inspirado no modelo do Zenkit (análise de 02/12/2026), adaptado ao INCFlow.

## Resumo

Ninguém vê nada até receber acesso. Uma pessoa, ou um grupo de que ela faz parte, recebe um **papel** numa Organização, numa Área ou num Processo. Administradores veem e gerenciam tudo.

Toda conferência é feita no servidor, antes de qualquer rota de API rodar. A tela só esconde o que a pessoa não pode fazer.

**Enquanto a migração `0039_controle_de_acesso.sql` não for aplicada, o INCFlow funciona como antes** (níveis comum, gestor e administrador).

## Os quatro papéis

| Capacidade | Gestor | Editor | Colaborador | Leitor |
|---|---|---|---|---|
| Ver processos, POPs, fluxogramas e regras | sim | sim | sim | sim |
| Criar e editar POPs, fluxogramas, regras, gravações e arquivos | sim | sim | só o POP atribuído | não |
| Publicar e colocar páginas públicas no ar | sim | sim | só o POP atribuído | não |
| Criar, mover, arquivar e excluir processos e áreas | sim | não | não | não |
| Convidar pessoas para conversas com a Maia | sim | não | não | não |
| Escolher responsáveis pela criação, validação e confirmação | sim | não | não | não |
| Gerenciar acessos | sim | não | não | não |

- O papel é um **pacote de capacidades** (`lib/acesso/papeis.ts`). O servidor confere a capacidade, nunca o nome do papel, e a tela mostra a mesma tabela (Controle de acesso › Papéis).
- "POP atribuído": o POP de que o Colaborador é responsável pela criação (decisão 175), com as gravações dele.
- Arquivar e restaurar um POP entra em "editar". Excluir um POP e mover para outro processo entram em "organizar".
- Só administradores criam e excluem organizações, cadastram pessoas e gerenciam grupos.

## Como o papel de alguém é decidido

1. Administrador: tudo.
2. Vale o **nível mais específico** em que a pessoa tem papel: o processo, depois a área, depois a organização. Sem exceção no processo, ele herda da área; sem papel na área, herda da organização.
3. No mesmo nível, o papel **individual vence o do grupo**. Entre vários grupos, vale o maior.
4. **Acesso restrito** (área ou processo): só vale quem está na lista dele; nada é herdado de cima.

A exceção pode ser para mais ou para menos: Editor na área e Leitor num processo, ou o contrário.

Quem tem acesso só a um processo enxerga a área e a organização dele para chegar lá, mas vê só aquele processo.

## Grupos

- Reúnem pessoas para receber acesso de uma vez. Quem sai do grupo perde o acesso dado por ele.
- O grupo padrão **Todas as pessoas** inclui todo mundo, sem lista: quem é cadastrado já faz parte. Ele não dá acesso a nada até ser incluído numa organização, área ou processo (o papel sugerido é Leitor).
- O papel do grupo é escolhido na hora de incluí-lo em cada lugar.

## O que continua valendo sem papel

- **Pessoa convidada para uma conversa com a Maia:** conversa normalmente, mesmo sem papel no processo. Ela só enxerga a própria conversa.
- **Responsável pela criação, validador e quem confirma as regras:** precisa ter acesso ao processo. A lista de escolha só mostra quem tem, e o servidor recusa os outros.

## Onde se gerencia

- **Controle de acesso** (antiga "Pessoas e acessos", só administradores): abas Pessoas, Grupos, Papéis e Histórico.
  - Pessoas: o nível passa a ser Usuário ou Administrador. Quem ainda não recebeu acesso aparece com a marca "Sem acesso".
  - Histórico: quem deu, mudou ou tirou cada acesso, e quando.
- **Botão "Acessos"** na página da Organização, da Área e do Processo (para quem é Gestor ali): inclui pessoas e grupos com um papel, muda ou tira, liga o acesso restrito e mostra o que vem herdado.
- Quem restringe uma área ou processo sem estar na lista dele entra como Gestor, para não se trancar do lado de fora.

## Como está feito

| Peça | Arquivo |
|---|---|
| Papéis e capacidades (tela e servidor) | `lib/acesso/papeis.ts` |
| Decisão do papel, herança e restrição | `lib/server/acesso.ts` |
| **Regra de cada rota de API**, num lugar só | `lib/server/guarda.ts` |
| Chamada da regra antes de toda rota | `proxy.ts` (`conferirAcesso`) |
| Grupos, acessos, restrição e histórico | `lib/server/gestao-de-acessos.ts` |
| Tabelas | `supabase/migrations/0039_controle_de_acesso.sql` |

- **Negado por padrão:** rota de API sem regra em `guarda.ts` responde 403. Rota nova precisa entrar na tabela. `node scripts/conferir-regras-de-acesso.mjs` confere se toda rota tem regra para cada método.
- Sem acesso, a resposta é 404 (como se não existisse). Com acesso, mas sem a capacidade, é 403 com o motivo.
- O que vem no corpo do pedido (o processo de destino ao mover, a área do processo novo) é conferido na própria rota, com `exigirEm`.
- As listas (organizações, áreas, processos, POPs, fluxogramas, gravações, conversas, busca de referências) devolvem só o que a pessoa vê.
- Uma mudança de acesso vale em até 5 segundos (o servidor guarda os acessos por esse tempo).

## Como ligar

1. Publicar o código. Nada muda ainda.
2. Aplicar a migração `0039_controle_de_acesso.sql` no SQL editor do Supabase. Em até 30 segundos o controle por papéis passa a valer.
3. Na virada:
   - quem era **gestor** vira Gestor de todas as organizações (continua fazendo o que fazia);
   - quem era **comum** deixa de ver áreas e processos até receber acesso. Para ninguém perder a leitura no dia, a migração traz um bloco opcional, comentado, que dá Leitor ao grupo "Todas as pessoas" em todas as organizações.
4. Emergência: a variável `INCFLOW_ACESSOS=desligado` na Vercel volta ao modo antigo sem mexer no banco.

## Limites conhecidos

- **Não foi testado contra o Supabase de verdade.** O porteiro foi testado com o servidor real e um banco de mentira (92 conferências, cada papel tentando o que pode e o que não pode). A primeira conferência com dados reais é depois da migração.
- No editor do fluxograma e na tela da gravação, quem só lê consegue mexer na tela, mas o servidor não salva. Falta o modo só de leitura nessas duas telas.
- No POP, quem só lê vê o conteúdo travado (o mesmo bloqueio do POP arquivado), com a marca "Somente leitura".
- Dentro de um processo que a pessoa vê, aparecem os nomes dos processos ligados a ele (Mapa de conexões) e dos documentos que o citam, mesmo que ela não tenha acesso a eles. O link para eles responde "não encontrado".
- As contagens (áreas de uma organização, processos de uma área) incluem o que a pessoa não vê.
- Em "Áreas", o botão "Nova área" lista todas as organizações que a pessoa vê; o servidor recusa as em que ela não pode criar.
- Com vários clientes (ver `docs/multitenant.md`), o "administrador" de hoje vira administrador do cliente; a regra por rota em `guarda.ts` já é o ponto único para ligar o cliente da sessão.
