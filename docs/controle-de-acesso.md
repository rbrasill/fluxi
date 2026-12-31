# Controle de acesso por papéis

Decisões 178, 179 e 180, de 03/12/2026. Inspirado no modelo do Zenkit (análise de 02/12/2026), adaptado ao INCFlow. O papel Leitor da biblioteca é da decisão 328, de 29/12/2026.

## Resumo

O acesso nasce em cima, como padrão, e desce sozinho; embaixo só se registra a exceção. Uma pessoa, ou um grupo de que ela faz parte, recebe um **papel** numa Organização, numa Área, num Processo ou num POP. Administradores veem e gerenciam tudo.

Toda conferência é feita no servidor, antes de qualquer rota de API rodar. A tela só esconde o que a pessoa não pode fazer.

**Enquanto a migração `0039_controle_de_acesso.sql` não for aplicada, o INCFlow funciona como antes** (níveis comum, gestor e administrador). O acesso próprio do POP depende também da `0040_acesso_no_pop_e_padrao.sql`, e o papel Leitor da biblioteca, da `0050_leitor_da_biblioteca.sql`.

## Os cinco papéis

| Capacidade | Gestor | Editor | Colaborador | Leitor | Leitor da biblioteca |
|---|---|---|---|---|---|
| Consultar o publicado na Biblioteca | sim | sim | sim | sim | sim |
| Ver processos, POPs, fluxogramas e regras no INCFlow | sim | sim | sim | sim | não |
| Validar POPs | sim | sim | sim | não | não |
| Propor e confirmar regras de negócio | sim | sim | sim | não | não |
| Criar POPs e editar os que criou | sim | sim | sim | não | não |
| Editar todos os POPs, o fluxograma, as gravações e os arquivos | sim | sim | só os próprios POPs | só o POP atribuído | só o POP atribuído |
| Publicar e colocar páginas públicas no ar | sim | sim | só os próprios POPs | só o POP atribuído | só o POP atribuído |
| Ver as conversas de outras pessoas com a Maia | sim | sim | não | não | não |
| Criar, mover, arquivar e excluir processos e áreas | sim | não | não | não | não |
| Convidar pessoas para conversas com a Maia | sim | não | não | não | não |
| Escolher responsáveis pela criação, validação e confirmação | sim | não | não | não | não |
| Gerenciar acessos | sim | não | não | não | não |

- O papel é um **pacote de capacidades** (`lib/acesso/papeis.ts`). O servidor confere a capacidade, nunca o nome do papel, e a tela mostra a mesma tabela (Controle de acesso › Papéis). Cada papel faz tudo o que o de baixo faz.
- **Leitor da biblioteca** (decisão 328): só consulta, na Biblioteca, o que está publicado. Não entra no INCFlow: fora da Biblioteca, o servidor trata quem só tem esse papel como quem não tem acesso. Uma tarefa atribuída continua dando o acesso dela.
- **Leitor:** só lê.
- **Colaborador:** colabora sem ser dono do conteúdo. Valida POPs, propõe e confirma regras de negócio, e cria POPs, editando e publicando só os próprios.
- **POP próprio:** o que a pessoa criou (sendo pelo menos Colaborador ali) ou de que é responsável pela criação (decisão 175), com as gravações dele.
- **POP atribuído:** o POP de que a pessoa é responsável pela criação. Vale para qualquer papel, e até para quem não tem papel nenhum (ver "O acesso que nasce da atribuição").
- Escolher o ícone da área ("Personalizar", decisão 330) entra em "organizar".
- Remover um processo ou POP da Biblioteca e pôr de volta (decisão 332) entra em "publicar".
- Arquivar e restaurar um POP entra em "editar". Excluir um POP e mover para outro processo entram em "organizar".
- Só administradores criam e excluem organizações, cadastram pessoas e gerenciam grupos.

## O escolhido vence; sem escolhido, vale o papel

Vale para **validar um POP** e para **confirmar as regras de um processo** (decisão 180):

- Se há alguém escolhido (o validador do POP, quem confirma as regras do processo), só essa pessoa faz. Administradores também confirmam regras.
- Sem ninguém escolhido, faz quem tem a capacidade no papel: Colaborador, Editor ou Gestor dali.
- **Quem escreve o POP não valida o próprio POP**, nem quando é a pessoa escolhida: é a pessoa responsável pela criação; sem responsável, quem criou o POP. Quem só abriu o POP e passou a criação para outra pessoa pode validar (decisão 183).
- Quem valida pelo papel fica registrado como quem validou, com a data, a hora e a versão.
- **Propor regra:** quando há outra pessoa escolhida para confirmar, quem tem a capacidade propõe a regra, e ela entra em "Para revisar" com o nome de quem propôs. Quem confirma escreve a regra já confirmada.
- O aviso do Início ("regras para revisar", "POP para validar") vai só para a pessoa escolhida e para os administradores.

## Como o papel de alguém é decidido

1. Administrador: tudo.
2. Vale o **nível mais específico** em que a pessoa tem papel: o POP, depois o processo, depois a área, depois a organização. Sem exceção embaixo, herda do que está em cima.
3. No mesmo nível, o papel **individual vence o do grupo**. Entre vários grupos, vale o maior.
4. **Acesso restrito** (área, processo ou POP): só vale quem está na lista dele; nada é herdado de cima.
5. **Atribuição** (ver abaixo): soma-se ao que a pessoa já tem.
6. **Leitor da biblioteca** só vale para consultar o publicado. Para ter algo à vista no INCFlow (as listas, as páginas, a regra `navegar`), é preciso um papel que vê: Leitor ou maior, ou uma atribuição.
7. **Papel que o código não conhece** (gravado por uma migração mais nova): fecha o lugar. Ali a pessoa fica sem papel e não herda o de cima, e o servidor registra um aviso.

A exceção pode ser para mais ou para menos: Editor na área e Leitor num processo, ou o contrário. Vale também para o Leitor da biblioteca: dado a uma pessoa ou a um grupo numa área, num processo ou num POP, ele tira dali a visão do INCFlow de quem herdava Leitor ou mais. Dado a um grupo, tira até de quem herdava um papel individual de cima. O publicado continua na Biblioteca.

Quem tem acesso só a um POP ou a um processo enxerga o caminho até lá (a organização, a área e o processo), mas vê só aquilo.

## Acesso padrão

Cada organização, área, processo e POP tem um **Acesso padrão**: o que toda pessoa cadastrada recebe ali. Pode ser Nenhum, Leitor da biblioteca, Leitor ou Editor (nunca gestão). Fica no topo do popup Acessos.

- É o papel do grupo "Todas as pessoas" naquele lugar, mostrado à parte da lista.
- Nos níveis de baixo, o campo mostra o que vem de cima ("Herdado: Leitor") e aceita uma exceção.
- Para tirar o padrão de um lugar específico, use o acesso restrito.
- **O acesso padrão é um piso, nunca rebaixa** (decisão 183): se a área tem padrão Leitor e a pessoa é Gestora da organização, ela continua Gestora na área. O padrão só vale para quem não herda um papel maior de cima. Um papel dado à própria pessoa naquele lugar continua vencendo.
- **Organização nova** nasce com o padrão **Leitor da biblioteca** (decisão 328), depois da migração 0050. Antes dela, nasce sem padrão. A migração 0040 definiu Leitor nas organizações que existiam naquele dia; em 29/12/2026, depois da 0050, as duas passaram a ter o padrão Leitor da biblioteca.
- **Um padrão mais específico vale no lugar do de cima** para quem só tem o padrão: com Leitor na organização e Leitor da biblioteca numa área, aquela área fica só na Biblioteca para essas pessoas.
- **Escolher o acesso padrão abre a toda pessoa cadastrada** o publicado de tudo o que não tem acesso restrito naquele lugar, com a página pública ligada ou não, menos o que foi removido da Biblioteca. Antes de escolher, restrinja o que não é para todos.

## O acesso que nasce da atribuição

Escolher alguém para uma tarefa já dá o acesso necessário, sem precisar liberar antes. O acesso sai junto com a atribuição.

| Atribuição | O que a pessoa passa a poder |
|---|---|
| Responsável pela criação de um POP | Editar e publicar esse POP (Editor nele) |
| Quem valida um POP | Ver esse POP e registrar a validação |
| Quem confirma as regras de um processo | Ver e confirmar as regras de negócio dele |
| Convidada para uma conversa com a Maia | Conversar e ver a própria conversa |

Quem tem um POP atribuído, ou confirma as regras, vê também a **descrição e o fluxograma do processo**, para ter contexto. Não vê os outros POPs, as conversas nem as versões.

No popup Acessos, essas pessoas aparecem em "Por atribuição" e não se mudam ali.

## Dentro do processo

Não há lista de acessos por aba. O que é sensível é uma capacidade do papel:

- **Conversas com a Maia:** só Gestor e Editor abrem a conversa de outra pessoa (transcrição, áudio e resultado). O Editor precisa delas para gerar o fluxograma. Cada pessoa sempre vê a própria.
- **Regras de negócio:** quem tem leitura no processo vê as regras confirmadas e liberadas. Confirma a pessoa escolhida ou, sem ninguém escolhido, quem é Colaborador, Editor ou Gestor (ver "O escolhido vence").
- **Regra em revisão** (decisão 190): só aparece para quem trabalha nela: quem pode confirmar, quem gerencia o processo, os administradores e quem a propôs.
- **Regra com acesso restrito** (decisão 190): cada regra confirmada tem um cadeado. Fechado, só a veem os administradores, quem gerencia o processo, a pessoa escolhida para confirmar e as pessoas e os grupos escolhidos na regra (que também precisam ter acesso ao processo). Para os outros, ela some da lista, do PDF e do áudio. Mexe no cadeado quem gerencia os acessos do processo; o menu "Acesso" restringe ou libera todas de uma vez.
- **POP confidencial:** acesso restrito no próprio POP.

## Grupos

- Reúnem pessoas para receber acesso de uma vez. Quem sai do grupo perde o acesso dado por ele.
- O grupo padrão **Todas as pessoas** inclui todo mundo, sem lista: quem é cadastrado já faz parte. O papel dele em cada lugar é o Acesso padrão dali.
- O papel do grupo é escolhido na hora de incluí-lo em cada lugar.

## Onde se gerencia

- **Controle de acesso** (antiga "Pessoas e acessos", só administradores): abas Pessoas, Documentos, Visão geral, Grupos e Papéis. O Histórico saiu por enquanto (decisão 185).
  - Pessoas: o nível passa a ser Usuário ou Administrador. Quem ainda não recebeu acesso aparece com a marca "Sem acesso". Com um acesso padrão definido em alguma organização, mesmo Leitor da biblioteca, ninguém aparece com a marca.
  - Documentos (decisão 334): busca um POP, processo, área ou organização e mostra quem tem acesso, com o papel que vale e de onde ele vem. Só consulta. Quem tem um papel maior em algo de dentro (Editor de uma área, responsável por um POP) aparece com "Também", e fica no filtro "Com mais acesso".
  - Visão geral (decisão 334): as pessoas nas linhas e as áreas de uma organização nas colunas, com o papel de cada pessoa em cada área. "2 POPs" é quem só tem itens de dentro; "+2" ao lado do papel é quem tem mais em itens da área. O clique na casa mostra o motivo. No celular, uma área por vez. Só consulta, e sem os administradores.
  - **Por que esta pessoa tem acesso:** o botão de escudo em cada pessoa lista tudo o que dá acesso a ela, com a origem (acesso padrão, grupo, papel individual ou atribuição).
- **Botão "Acessos"** na página da Organização, da Área, do Processo e do POP (para quem é Gestor ali): define o acesso padrão, inclui pessoas e grupos com um papel, muda ou tira, liga o acesso restrito e mostra o que vem herdado e o que nasce de atribuição. A escolha é por busca, em duas abas (Pessoas e Grupos), e o link "Ver o que cada papel pode" abre a tabela de papéis ali mesmo.
- Quem restringe uma área ou processo sem estar na lista dele entra como Gestor, para não se trancar do lado de fora.

## Biblioteca

A Biblioteca (`/biblioteca`, decisões 323, 324, 327 e 328) é o lugar de consulta dos processos e POPs publicados. Só entra quem tem login, e cada pessoa vê o que o acesso dela permite.

- **Exigência `consultar`:** ler o documento publicado na Biblioteca.
  - No POP, é ter um papel nele, de qualquer origem (individual, grupo, herdado, acesso padrão ou atribuição), inclusive Leitor da biblioteca.
  - No processo, é ter um papel nele, confirmar as regras dele ou ter um papel em algum POP dele.
  - Administrador consulta tudo. Sem acesso, a resposta é sempre "não encontrado" (404), nunca 403.
- **Só o publicado:** as rotas leem a versão publicada. O rascunho nunca sai por elas.
- **Consultar não é ver no INCFlow** (decisão 328). Toda pessoa com papel consulta o publicado. Ter o recurso à vista no INCFlow pede a capacidade de ver. Quem só tem Leitor da biblioteca recebe lista vazia nas listas do INCFlow e "não encontrado" nas rotas de recurso. A exigência `consultar` só existe nas rotas da Biblioteca, e o teste guardado trava isso.
- **Entrada depois do login** (`/`, decidida no servidor): vai para "Minhas tarefas" quem vê algo no INCFlow, tem um POP para criar ou validar, confirma regras ou tem conversa com a Maia convidada ou em andamento. Os demais entram pela Biblioteca. Se a conferência falha, a entrada segue para "Minhas tarefas".
- **Endereço do INCFlow aberto por quem não tem nada lá:** o servidor leva à Biblioteca antes de mandar a tela (decisão 333), no mesmo POP, processo ou área quando o endereço é de um deles. Quem tem conversa própria com a Maia não arquivada, em qualquer estado, não é desviado. `/api/auth/eu` diz isso no campo `incflow`, e o desvio do navegador, que fica de reserva, pede a resposta de novo antes de tirar a pessoa.
- **"Ir para o INCFlow"**, no menu da conta da Biblioteca, só aparece para quem não seria desviado.
- **Sem nenhum documento para consultar,** quem não entra no INCFlow lê "Você ainda não tem documentos para consultar. Peça acesso a quem administra o INCFlow.". Os demais leem "Nenhum documento publicado.".

| Rota | O que entrega | Regra |
|---|---|---|
| `GET /api/biblioteca` | As organizações que a pessoa vê e, da escolhida (`?org=`), as áreas, os processos e os POPs que ela pode consultar | livre; a rota filtra pelo acesso |
| `GET /api/biblioteca/indice` | Os textos publicados para a busca (decisão 327), da organização escolhida (`?org=`), só dos documentos que estão no catálogo da pessoa | livre; a rota filtra pelo acesso |
| `GET /api/biblioteca/processos/[id]` | O processo publicado ou, se ainda não foi publicado, só o nome, a área e os POPs publicados | processo, `consultar` |
| `GET /api/biblioteca/processos/[id]/svg` | O fluxograma da versão publicada | processo, `consultar` |
| `GET /api/biblioteca/processos/[id]/pdf` | O PDF das etapas da versão publicada | processo, `consultar` |
| `GET /api/biblioteca/pops/[id]` | O POP publicado, com os endereços temporários das imagens | pop, `consultar` |
| `GET /api/biblioteca/pops/[id]/pdf` | O PDF da versão publicada, com os links apontando para a Biblioteca | pop, `consultar` |
| `GET /api/biblioteca/pops/[id]/arquivos/[arquivoId]` | Um arquivo da versão publicada | pop, `consultar` |

- A página do processo lista só os POPs que a pessoa pode consultar.
- Uma referência ou um processo ligado vira link só quando a pessoa pode consultar o destino, mesmo em outra organização. O resto aparece como texto.
- Quem chega ao processo só por um POP dele não recebe os processos anteriores e posteriores.
- Processo não publicado só responde quando há POP publicado que a pessoa consulta. Sem isso, é "não encontrado".
- Processo e POP arquivados não aparecem.
- O servidor guarda por 30 segundos o que é comum a todos (nomes, códigos e resumos das publicações) e filtra pelo acesso de cada pessoa a cada pedido.
- O índice da busca sai do catálogo da pessoa: o que entra no catálogo é o que entra no índice, sem segunda lista de acesso. O texto de cada publicação fica na memória do servidor, é relido quando o documento é publicado de novo e só é entregue a quem tem o documento no catálogo. Do banco, a leitura pede só campos da publicação.
- No navegador, o índice é trocado quando o catálogo muda (publicação nova, documento que sai, acesso perdido). O catálogo é relido ao trocar de página, ao voltar à aba e ao usar a busca, sempre que a cópia tem mais de um minuto.
- O teste guardado é `npm run testar:biblioteca`, com dados fictícios e um banco de mentira. A parte `leitor` percorre a tabela de regras inteira com quem só consulta, com e sem tarefa. A parte `livres` chama de verdade cada rota livre do INCFlow como quem só consulta, como quem também tem uma tarefa e como um Leitor.

## Como está feito

| Peça | Arquivo |
|---|---|
| Papéis e capacidades (tela e servidor) | `lib/acesso/papeis.ts` |
| Tabela de papéis (aba Papéis e popup Acessos) | `components/acesso/TabelaDePapeis.tsx` |
| Seletor de pessoa ou grupo, com busca | `components/SeletorDePessoa.tsx` |
| Decisão do papel, herança e restrição | `lib/server/acesso.ts` |
| **Regra de cada rota de API**, num lugar só (o endereço fixo vence o com parâmetro) | `lib/server/guarda.ts` |
| Chamada da regra antes de toda rota | `proxy.ts` (`conferirAcesso`) |
| Grupos, acessos e restrição | `lib/server/gestao-de-acessos.ts` |
| Quem acessa cada documento e a visão geral de pessoas por áreas, com o papel e a origem (`Acesso.explicar`) | `lib/server/quem-acessa.ts`, `components/acesso/QuemAcessa.tsx` e `components/acesso/VisaoGeral.tsx` |
| Leitura da Biblioteca (catálogo, índice da busca, processo, POP, PDFs e arquivos) | `lib/server/biblioteca.ts`, sobre `lib/server/acervo.ts` e `lib/server/textos-da-busca.ts` |
| Entrada depois do login e desvio para a Biblioteca | `lib/server/entrada.ts`, `app/page.tsx`, `proxy.ts` (`desviarPagina`), `components/DesvioParaABiblioteca.tsx` e `lib/auth/incflow.ts` |
| Tabelas | `supabase/migrations/0039_controle_de_acesso.sql`, `0040_acesso_no_pop_e_padrao.sql` e `0050_leitor_da_biblioteca.sql` |

- **Negado por padrão:** rota de API sem regra em `guarda.ts` responde 403. Rota nova precisa entrar na tabela. `node scripts/conferir-regras-de-acesso.mjs` confere se toda rota tem regra para cada método.
- Sem acesso, a resposta é 404 (como se não existisse). Com acesso, mas sem a capacidade, é 403 com o motivo.
- O que vem no corpo do pedido (o processo de destino ao mover, a área do processo novo) é conferido na própria rota, com `exigirEm`.
- As listas (organizações, áreas, processos, POPs, fluxogramas, gravações, conversas, busca de referências) devolvem só o que a pessoa vê. A página do processo traz só os POPs que ela vê.
- Uma mudança de acesso vale em até 5 segundos (o servidor guarda os acessos por esse tempo).

## Como ligar

1. Publicar o código. Nada muda ainda.
2. Aplicar a migração `0039_controle_de_acesso.sql` no SQL editor do Supabase. Em até 30 segundos o controle por papéis passa a valer.
3. Na virada:
   - quem era **gestor** vira Gestor de todas as organizações (continua fazendo o que fazia);
   - quem era **comum** deixa de ver áreas e processos até receber acesso. Para ninguém perder a leitura no dia, a migração traz um bloco opcional, comentado, que dá Leitor ao grupo "Todas as pessoas" em todas as organizações.
4. Aplicar a migração `0040_acesso_no_pop_e_padrao.sql`: liga o acesso próprio do POP e define o acesso padrão Leitor na organização. Sem ela, o resto da decisão 179 já vale (atribuição, conversas, contexto do processo); só o popup Acessos do POP não aparece.
5. Emergência: a variável `INCFLOW_ACESSOS=desligado` na Vercel volta ao modo antigo sem mexer no banco.
6. Leitor da biblioteca (decisão 328), nesta ordem:
   1. Publicar o código da etapa 3 **em produção**. No acesso, nada muda. A entrada já passa a levar à Biblioteca quem não tem nada no INCFlow.
   2. Dar o papel Leitor a quem precisa continuar vendo o INCFlow sem editar. Só importa se alguma organização tiver o acesso padrão Leitor.
   3. Aplicar a migração `0050_leitor_da_biblioteca.sql` no SQL editor do Supabase.
   4. Restringir o que não é para todos e escolher o acesso padrão de cada organização (Organização › Acessos › Acesso padrão).

   Feito na produção da INC em 29/12/2026.

**A ordem do passo 6 importa.** A versão anterior à etapa 3 não conhece o papel novo. Se ela encontrar um acesso com esse papel gravado, mostra a organização, as áreas e o fluxograma de trabalho a quem só devia consultar, e responde com erro a quem depende desse acesso. Por isso:

- a 0050 só depois de o código da etapa 3 estar em produção;
- enquanto a produção estiver na versão anterior, não dar o papel novo nem criar organização pela prévia, se ela usar o mesmo banco;
- antes de voltar a produção para uma versão anterior à etapa 3, apagar os acessos com o papel novo. O comando está no cabeçalho da migração.

A regra vale para qualquer papel que venha a ser criado: ele só entra no banco com o código que o conhece já em produção. O código de agora fecha o lugar quando encontra um papel que não conhece, em vez de dar erro ou de herdar o que vem de cima.

## Limites conhecidos

- **O teste automático usa um banco de mentira.** O porteiro é testado com o servidor real e um banco de mentira (mais de 150 conferências, cada papel e cada atribuição tentando o que pode e o que não pode). No Supabase de verdade, o que foi conferido é a estrutura das migrações e o uso em produção.
- No editor do fluxograma e na tela da gravação, quem só lê consegue mexer na tela, mas o servidor não salva. Falta o modo só de leitura nessas duas telas.
- No POP, quem só lê vê o conteúdo travado (o mesmo bloqueio do POP arquivado), com a marca "Somente leitura".
- Dentro de um processo em que a pessoa tem leitura, aparecem os nomes dos processos ligados a ele (Mapa de conexões) e dos documentos que o citam, mesmo que ela não tenha acesso a eles. O link para eles responde "não encontrado".
- A contagem de POPs e de arquivos na página do processo pode incluir POPs restritos que a pessoa não vê.
- O áudio que acompanha uma regra de negócio é ouvido por quem vê as regras, mesmo sem poder abrir a conversa. A tela toca a partir do trecho, mas o arquivo entregue é a gravação inteira daquela sessão: quem vê as regras consegue ouvir o resto. Limitar a quem confirma as regras ou vê as conversas é uma decisão em aberto.
- Um papel dado a um **grupo** num nível mais específico continua valendo sobre o papel individual herdado de cima (vale o mais específico). Só o acesso padrão virou piso.
- Um Gestor consegue tirar ou rebaixar o próprio acesso (ou o de outro Gestor) num lugar; só o acesso restrito protege contra se trancar do lado de fora. Um administrador sempre desfaz.
- O servidor não recusa a edição do conteúdo de um POP ou processo arquivado (a tela bloqueia); publicar, anexar e ligar processos já são recusados.
- As contagens (áreas de uma organização, processos de uma área) incluem o que a pessoa não vê.
- Em "Áreas", o botão "Nova área" lista todas as organizações que a pessoa vê; o servidor recusa as em que ela não pode criar.
- Com vários clientes (ver `docs/multitenant.md`), o "administrador" de hoje vira administrador do cliente; a regra por rota em `guarda.ts` já é o ponto único para ligar o cliente da sessão.
- Mudar o nível de uma pessoa (por exemplo, promover a administrador) derruba as sessões dela. Ao abrir uma página do INCFlow com a sessão antiga, ela vai para o login e volta depois para a mesma página.
- Quem não tem nada no INCFlow não alcança "Meu perfil": todo endereço do INCFlow leva à Biblioteca. Quem é convidado para uma conversa com a Maia volta a alcançar. A revisão de texto com IA do perfil segue a mesma regra.
- Ao abrir um endereço do INCFlow sem ter nada lá, a moldura do INCFlow aparece por um instante antes de a Biblioteca abrir.
- Quem ganha ou perde acesso com a aba aberta só vê "Ir para o INCFlow" aparecer ou sumir do menu da conta da Biblioteca depois de recarregar a página.
- Quem tem papel só numa parte (o Editor de uma área, por exemplo) e via o resto pelo acesso padrão Leitor: com o padrão Leitor da biblioteca, passa a ver o resto só na Biblioteca, e deixa de poder citar esses documentos como referência ou ligá-los como processo anterior ou posterior.
- As telas de gestão de acessos mostram em branco o nome de um papel que o código não conhece.
