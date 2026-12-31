# Biblioteca de processos e POPs: desenho

Data: 28/12/2026. Situação: aprovado pelo Rafael em 28/12/2026. As quatro etapas implementadas (decisões 324, 325, 327, 328, 329 e 330).

## Para que serve

Hoje quem só precisa consultar um processo ou um POP entra no mesmo ambiente de quem edita, ou recebe um link público solto. O Rafael quer um lugar próprio de consulta: a pessoa entra, acha o documento pelo que precisa fazer e lê a versão publicada.

A biblioteca é para quem executa o trabalho no dia a dia. O INCFlow continua sendo o lugar de quem mapeia, escreve e publica.

O desenho das telas foi validado num protótipo de navegação (decisão 323). Os arquivos dele estão em `docs/design/biblioteca/` e são a referência visual deste documento: `python3 docs/design/biblioteca/montar.py` gera o HTML para abrir no navegador.

## Objetivos

- Consulta só com login, numa área própria, com o desenho aprovado.
- Mostrar só a versão publicada de cada processo e de cada POP.
- Cada pessoa vê o que o acesso dela permite, com as regras que já valem no INCFlow.
- Consulta ampla sem trabalho para o administrador: o acesso padrão passa a ser de leitor da biblioteca, que não entra no INCFlow.
- Achar o documento por nome, código, identificação, área ou pelo texto de dentro.

## Fora do escopo

- Entrada pelo domínio do e-mail da empresa, sem cadastro feito pelo administrador. Fica como melhoria futura, em "Em aberto" de `docs/decisoes.md`.
- Mudar o que Leitor, Colaborador, Editor e Gestor fazem dentro do INCFlow.
- Links públicos. Continuam como hoje até a decisão registrada em "Em aberto" de `docs/decisoes.md`.
- Cobrança e contagem de usuários.
- Campo de responsável pelo processo.
- Comentários, validação, histórico de revisões, "Referenciado em" e o mapa visual de conexões dentro da biblioteca.
- Edição de qualquer coisa pela biblioteca.

## O que seria um fracasso

- Aparecer na biblioteca qualquer texto de rascunho: descrição, etapa, passo, fluxograma ou arquivo que ainda não foi publicado.
- A pessoa achar, pela busca ou por um endereço, um documento que o acesso dela não permite ver.
- Quem só tem o papel de leitor da biblioteca conseguir ler, por qualquer rota do INCFlow, um rascunho, uma regra de negócio, uma conversa ou um fluxograma de trabalho.
- Um documento ser publicado sozinho por causa da biblioteca. Publicar continua sendo sempre de uma pessoa.

## Restrições

- Toda conferência de acesso é feita no servidor. Rota nova de API precisa de regra em `lib/server/guarda.ts`, e `node scripts/conferir-regras-de-acesso.mjs` precisa passar.
- Quem não tem o documento à vista recebe a mesma resposta de "não existe" (404), como no resto do INCFlow.
- O Rafael aplica as migrações. O código precisa funcionar antes e depois de cada uma.
- Textos da interface em português, seguindo as diretrizes de UX do projeto: sem explicar o óbvio, mesmos termos do INCFlow ("Quem executa", "Onde acontece", "Identificação").
- Nada de nome de pessoa nos exemplos e nos testes. Testes com dados fictícios.

## Caminhos considerados

1. **Espaço próprio, como no protótipo (escolhido pelo Rafael).** Endereço próprio, topo próprio, login. O INCFlow ganha um item "Biblioteca" no menu.
2. **Dentro do INCFlow, como item do menu lateral.** Menos trabalho, mas o desenho aprovado perde largura para o menu e quem só consulta continua dentro do ambiente de edição.
3. **Espaço próprio, e quem só consulta deixa de entrar no INCFlow.** É o mais coerente com cobrar por usuário, mas muda o controle de acesso.

O Rafael escolheu o caminho 1 e, na mesma conversa, decidiu que o perfil padrão é o de leitor da biblioteca. O resultado é o caminho 3, entregue em etapas: primeiro a biblioteca, sem mexer nas permissões, depois o papel novo.

## O que o Rafael decidiu

- Caminho 1.
- **Perfil padrão:** leitor da biblioteca. Se o administrador achar necessário que a pessoa veja o INCFlow, ele habilita, e ela vê o INCFlow normalmente.
- **Entrada pelo domínio do e-mail:** boa ideia, mas não entra agora. Fica registrada como melhoria futura.
- **Duas organizações:** quem vê uma só entra direto nela. Quem vê mais de uma escolhe no topo.
- **POP de processo não publicado:** o POP fica disponível. A página do processo existe e informa que o processo não está publicado.
- **Ícone da área:** a pessoa escolhe, e o campo novo entra por migração.
- **Acesso só com login**, e a publicação nunca é automática.
- O desenho das telas, como está no protótipo.

## Desenho

### Endereços

| Tela | Endereço |
|---|---|
| Início | `/biblioteca` |
| Área | `/biblioteca/area/[id]` |
| Processo | `/biblioteca/processo/[id]` |
| POP | `/biblioteca/pop/[id]` |
| Busca | `/biblioteca/busca?q=&tipo=&area=` |

O `[id]` é o mesmo identificador que o INCFlow já usa em `/app/processos/[id]` e `/app/pops/[id]`. Assim as regras de acesso por rota funcionam como nas rotas que já existem, e o endereço não muda se o código do documento mudar.

Uma etapa do processo ou do POP tem endereço próprio, com âncora (`#etapa-3`), para a busca e o índice "Nesta página" levarem direto a ela.

Tudo em `/biblioteca` pede login pelo mesmo caminho do resto do site: sem sessão, a pessoa vai para o login e volta para o endereço que pediu.

### Quem vê o quê

- **Processo publicado:** aparece para quem pode consultar o processo ou um POP dele, se o processo tem versão publicada, não está arquivado e não foi removido da Biblioteca (decisão 332).
- **Quem não tem papel no processo, só num POP dele:** vê a descrição, as etapas e o fluxograma publicados, para ter contexto, e só os POPs que pode ver. Não vê os processos anteriores e posteriores. É a regra que a decisão 179 já aplica no INCFlow.
- **POP publicado:** aparece para quem pode consultar o POP, se ele está publicado e nem ele nem o processo estão arquivados ou foram removidos da Biblioteca.
- **Área:** aparece quando tem pelo menos um processo ou POP que a pessoa vê na biblioteca.
- **Organização:** aparece quando tem pelo menos uma área assim.
- Área, processo e POP de acesso restrito seguem a regra de hoje: só quem está na lista.
- A chave que põe a página pública no ar não muda nada aqui. Publicado aparece na biblioteca, com a página pública ligada ou desligada, até alguém removê-lo pela chave "Biblioteca" da página do documento (decisão 332).

O conteúdo vem sempre da cópia guardada na publicação (`processos.publicacao`, `processos.publicacao_svg`, `pops.publicacao`): descrição, etapas, fluxograma, objetivo, passos, imagens e arquivos. Só os nomes que a cópia não guarda vêm do cadastro atual, como as páginas públicas já fazem: organização, área, o processo ainda não publicado e os documentos citados numa referência.

### Papel novo: Leitor da biblioteca

Hoje o menor papel é o Leitor, que entra no INCFlow e vê rascunhos, regras de negócio e fluxogramas. O papel novo fica abaixo dele.

| | Leitor da biblioteca | Leitor | Colaborador, Editor e Gestor |
|---|---|---|---|
| Consultar o publicado na Biblioteca | sim | sim | sim |
| Ver processos, POPs, fluxogramas e regras no INCFlow | não | sim | sim |
| O resto | não | não | como hoje |

- **Capacidade nova:** "Consultar o publicado na Biblioteca". Todos os papéis têm. As rotas da biblioteca conferem essa capacidade, e não a de ver o INCFlow.
- **Acesso padrão:** as opções passam a ser Nenhum, Leitor da biblioteca, Leitor e Editor. Organização nova nasce com Leitor da biblioteca.
- **Como o administrador habilita alguém a ver o INCFlow:** dá o papel Leitor, ou um maior, à pessoa ou a um grupo, no popup Acessos da organização, da área, do processo ou do POP. É o que ele já faz hoje para dar qualquer papel.
- **Tarefas:** quem é responsável por criar um POP, valida um POP ou confirma regras continua recebendo o acesso daquela tarefa (decisão 179) e entra no INCFlow para fazê-la, vendo só o que a tarefa dá.
- **Telas do Controle de acesso:** a tabela de papéis ganha a coluna e a linha novas, e "Por que esta pessoa tem acesso" mostra o papel novo.

**No servidor, o papel novo só vale para consultar.** Para todo o resto do INCFlow, quem só tem Leitor da biblioteca é tratado como quem não tem acesso: não tem o recurso "à vista", não passa nas regras "navegar" e não aparece nada para ele nas listas (organizações, áreas, processos, POPs, fluxogramas, gravações, conversas, busca de referências). Hoje a regra "navegar" deixa passar quem tem qualquer papel no recurso, e a página do processo entrega a descrição e o fluxograma de trabalho a essa pessoa. Sem esse cuidado, o papel novo abriria os rascunhos.

**Migração `0050_leitor_da_biblioteca.sql`, aplicada pelo Rafael:**

- A tabela de acessos passa a aceitar o papel novo.
- O acesso padrão das organizações que hoje é Leitor vira Leitor da biblioteca.
- Um papel Leitor dado à mão, a uma pessoa ou a um grupo, fica como está.
- **Efeito no dia:** quem só tinha o acesso padrão deixa de ver o INCFlow e passa a ver só a biblioteca. Quem é Colaborador, Editor, Gestor ou administrador não muda. Antes de aplicar, o Rafael dá Leitor a quem precisa continuar vendo o INCFlow sem editar.
- **Antes da migração:** nada muda. O padrão continua Leitor, que também consulta a biblioteca.
- **Como ficou na implementação (decisões 328 e 329):** a migração só pode ser aplicada com o código da etapa 3 já em produção, porque a versão anterior não conhece o papel novo (o passo a passo está em `docs/controle-de-acesso.md`, "Como ligar"). A troca do acesso padrão só acontece na primeira vez que a migração roda: rodar de novo não desfaz o Leitor escolhido depois. O papel novo pode ser dado também a uma pessoa ou a um grupo, em qualquer lugar. Um papel que o código não conhece fecha o lugar, em vez de dar erro.

### Topo

Logo do INCFlow, "Biblioteca" e a busca. A busca some no início e na página de busca, que têm o campo grande.

O protótipo não tinha login. A versão real acrescenta, à direita:

- **Organização:** um seletor, só para quem vê mais de uma. A escolha fica guardada no navegador e vale para o início, as áreas e a busca. Abrir um documento de outra organização troca a seleção para a dele.
- **Conta:** o nome da pessoa, com "Sair". Para quem tem algo no INCFlow, também "Ir para o INCFlow" (a regra está em "Entrada", abaixo).

### Início

Como no protótipo: a pergunta "O que você precisa fazer?" com a busca, os blocos Processos e POPs, as áreas e os publicados recentemente.

- **Exemplos de busca:** até quatro nomes de processos publicados da organização. Com menos de dois, a linha não aparece.
- **Áreas:** ícone, nome e os nomes dos processos. Com mais de quatro, mostra quatro e "e mais N".
- **Publicados recentemente:** os cinco documentos de publicação mais recente que a pessoa vê.
- **Sem nada publicado:** no lugar das áreas e dos recentes, "Nenhum documento publicado.".

### Área

Nome, descrição (quando há) e a lista de processos, com a quantidade de POPs publicados de cada um. O processo não publicado que tem POP publicado entra na lista, com "Processo não publicado" no lugar da descrição.

### Processo

Segue o protótipo, que segue o PDF das etapas:

- **Topo:** caminho (organização e área), "PROCESSO", nome, descrição inteira e os dados com ícone: área, código, versão, data de publicação, etapas e atividades, quantidade de POPs. Cada dado só aparece quando existe. "Baixar em PDF" aparece quando o processo tem etapas.
- **Corpo:** etapas abertas com as atividades e a marca de fim, fluxograma com ampliar, POPs do processo e processos anteriores e posteriores.
- **Nesta página:** índice ao lado, que vira uma barra que abre no celular.

Regras:

- **Anteriores e posteriores:** vêm das conexões guardadas na publicação. Só entram os que a pessoa vê na biblioteca. Sem nenhum dos dois lados, a seção não aparece.
- **Referências no texto:** viram link para a página da biblioteca quando o destino é visível ali para a pessoa. Senão, ficam como texto, sem marca de indisponível.
- **Para quem pode editar:** "Abrir no INCFlow", que leva à página do processo no INCFlow.

**Processo não publicado com POP publicado.** A página mostra o caminho, "PROCESSO", o nome, a área e o aviso "Este processo ainda não foi publicado. Os POPs abaixo já estão disponíveis.", seguido da lista de POPs. Não mostra descrição, etapas, fluxograma nem conexões. Um processo sem versão publicada e sem POP publicado não tem página.

### POP

Como no protótipo:

- **Topo:** caminho (organização, área e processo), "POP · Procedimento Operacional Padrão", nome, objetivo e os dados com ícone: área, processo, identificação, versão, quem executa, tempo de execução, frequência, data de publicação. "Áreas e cargos envolvidos" só aparece quando há outra área ou outro cargo além de quem executa. "Baixar em PDF".
- **Corpo:** etapas com os passos numerados do começo ao fim, ligados por uma linha, com o texto antes da imagem. No fim, os outros POPs do processo.
- **Nesta página:** as etapas do POP.

O protótipo mostrava um espaço reservado no lugar das imagens. Na versão real:

- **Imagens dos passos:** as da versão publicada. Um clique amplia, com o visualizador que a página pública já usa.
- **Arquivos anexos:** a página pública de hoje mostra os arquivos da versão publicada, e a biblioteca não pode perder isso. Entram depois dos passos, numa seção "Arquivos", com "Abrir" no visualizador que já existe. Sem arquivos, a seção não aparece.
- **Para quem pode editar:** "Abrir no INCFlow".

### Busca

Como no protótipo: campo, filtros de tipo e de área, quantidade de resultados, e cada resultado com o trecho encontrado em destaque e a etapa em que está.

- **O que é buscado:** nome, código, identificação, área, o nome do processo do POP, descrição e objetivo, e os nomes, os textos e "quem executa" das etapas, das atividades e dos passos. Vale o que está em `docs/design/biblioteca/_busca.js`.
- **Tolerância:** sem acento, começo de palavra, mesma raiz ("cadastrar" encontra "cadastro") e um erro de digitação em palavras de cinco letras ou mais. As regras estão no mesmo arquivo.
- **Sugestões:** até seis enquanto a pessoa digita, com teclado (setas, Enter, Esc) e a tecla "/" para ir à busca.
- **Onde roda:** no navegador. O servidor entrega um índice só com o que a pessoa vê na organização escolhida, e digitar não gera pedidos. O índice é pedido quando a pessoa usa a busca pela primeira vez e fica guardado enquanto a aba está aberta.
- **Limite conhecido:** serve bem ao volume de hoje (8 processos e 32 POPs publicados). Se o índice passar de uns 2 MB, a busca pelo texto de dentro precisa ir para o servidor. Isso fica para quando acontecer.
- **Como ficou na implementação (decisão 327):** quatro pontos saíram diferentes do protótipo, de propósito. As palavras fixas do rótulo ("Etapa 1", "Objetivo") não são buscadas, só o nome da etapa ou da atividade. O resultado abre na etapa que casa com mais palavras da busca, e não na primeira que casa. Número só casa por igual ou por começo. As palavras vazias ("para", "de") não contam no texto de dentro. O índice não fica guardado a aba inteira: ele é trocado quando o catálogo mostra uma publicação nova, e usar a busca relê o catálogo com mais de um minuto.

### Entrada depois do login e ligação com o INCFlow

- **Menu do INCFlow:** ganha o item "Biblioteca", que abre `/biblioteca`.
- **Entrada:** hoje todo mundo cai em "Minhas tarefas". Passa a cair na biblioteca quem não tem nada no INCFlow: não é administrador, não tem nenhuma capacidade além de consultar a biblioteca e está com "Minhas tarefas" vazia. Os demais continuam em "Minhas tarefas". Um endereço da biblioteca pedido antes do login continua valendo.
- **Endereço do INCFlow aberto por quem não tem nada lá:** a pessoa é levada para a biblioteca. Os dados já estão protegidos no servidor; isto só evita uma tela vazia.
- **"Ir para o INCFlow" no menu da conta:** aparece para quem não se encaixa na regra acima.
- **Como ficou na implementação (decisões 328 e 329):** são duas regras, e não uma. Entra por "Minhas tarefas" quem vê algo no INCFlow, tem um POP para criar ou validar, confirma regras ou tem conversa com a Maia convidada ou em andamento. Quem só tem conversa terminada entra pela biblioteca, mas não é desviado do INCFlow e vê "Ir para o INCFlow", porque ainda abre a própria conversa. O desvio leva ao mesmo POP, processo ou área na biblioteca quando o endereço é de um deles. Na biblioteca sem nenhum documento, quem não entra no INCFlow lê que ainda não tem documentos para consultar e que deve pedir acesso a quem administra.

### Ícone da área

- **Campo novo:** `areas.icone`, no mesmo formato do ícone do processo. Migração `0051_icone_da_area.sql`, aplicada pelo Rafael.
- **Onde se escolhe:** na página da área no INCFlow, no menu de ações, "Personalizar" (nome escolhido pelo Rafael na aprovação do plano; aqui era "Escolher ícone"), para quem pode organizar a área. Reaproveita o seletor de ícone do processo, sem a escolha de cor.
- **Onde aparece:** nos cartões de área da biblioteca, na cor da marca. No INCFlow, no cartão da área, no lugar do ícone fixo.
- **Sem ícone ou sem a migração:** o ícone padrão de área.

### Estados

- **Carregando:** nunca mostrar "nenhum documento" enquanto os dados chegam.
- **Não encontrado ou sem acesso:** "Documento não encontrado", "Ele pode ter saído do ar ou você não tem acesso." e "Ir para o início". A mesma tela para os dois casos.
- **Falha ao carregar:** "Não foi possível carregar agora. Tente de novo em instantes."
- **Busca sem resultado** e **filtro sem resultado:** como no protótipo.

### Rotas de dados

Todas em `/api/biblioteca`, só de leitura:

| Rota | Entrega | Regra |
|---|---|---|
| `GET /api/biblioteca` | As organizações que a pessoa vê e, da escolhida, áreas, processos e POPs para o início, as listas e as sugestões por nome | livre; a rota filtra pelo acesso |
| `GET /api/biblioteca/indice` | Os textos para a busca, da organização escolhida | livre; a rota filtra pelo acesso |
| `GET /api/biblioteca/processos/[id]` | O processo publicado, ou o aviso de não publicado com os POPs | consultar o processo ou um POP dele; a rota entrega só o que a pessoa vê |
| `GET /api/biblioteca/processos/[id]/svg` | O fluxograma da versão publicada | a mesma do processo |
| `GET /api/biblioteca/processos/[id]/pdf` | O PDF das etapas da versão publicada | a mesma do processo |
| `GET /api/biblioteca/pops/[id]` | O POP publicado, com os endereços das imagens | pop, consultar |
| `GET /api/biblioteca/pops/[id]/pdf` | O PDF da versão publicada | pop, consultar |
| `GET /api/biblioteca/pops/[id]/arquivos/[arquivoId]` | Abre um arquivo da versão publicada | pop, consultar |

- A montagem do processo e do POP reaproveita o que já monta as páginas públicas e as versões publicadas (`lib/server/publicacao.ts`), trocando o link público pelo id e os links das referências pelos da biblioteca.
- Os PDFs reaproveitam os geradores e a memória de PDFs que já existem. No PDF do POP baixado pela biblioteca, os links (fluxograma, arquivos e referências) apontam para a biblioteca, e não para as páginas públicas, que podem estar desligadas. Quem abrir o link passa pelo login.
- Na primeira etapa, antes de o papel novo existir, "consultar" é o mesmo que ter o documento à vista no INCFlow. A capacidade já nasce com nome próprio, para a terceira etapa só acrescentar o papel.
- O servidor pode guardar por pouco tempo o que lê das publicações, por organização, e filtrar pelo acesso a cada pedido. Uma publicação nova precisa aparecer em até um minuto.

### Código reaproveitado

- **Etapas do processo:** `components/publico/EtapasPublicas.tsx` já tem o desenho do PDF.
- **Texto com referências:** `RicoPublico`. As referências são resolvidas no servidor já para a biblioteca: destino visível com o link da biblioteca, o resto como texto.
- **Imagens e arquivos:** `VisualizadorImagens` e `VisualizadorDeArquivo`.
- **Ícone:** `SeletorDeIcone` e `lib/icones`.
- **Desenho novo:** o topo, o início, as listas, o cabeçalho do processo e do POP, os passos do POP e a busca vêm de `docs/design/biblioteca/estilo.css`.

## Entrega em etapas

Cada etapa vai para a prévia, o Rafael confere e promove.

1. **Leitura:** o espaço da biblioteca com o topo, o seletor de organização, início, área, processo (publicado e não publicado), POP, imagens, arquivos e PDFs, o item "Biblioteca" no menu do INCFlow e "Abrir no INCFlow". Como o início depende da busca, a página de busca já entra aqui, procurando por nome, código, identificação e área, com os filtros e a tolerância a acento e erro de digitação.
2. **Busca completa:** o índice com o texto de dentro, o trecho em destaque, as sugestões enquanto a pessoa digita e o resultado aberto no ponto encontrado.
3. **Leitor da biblioteca e entrada:** o papel novo, o acesso padrão, as telas do Controle de acesso, a migração 0050, a entrada depois do login e o desvio de quem não tem nada no INCFlow.
4. **Ícone da área:** a migração 0051 e o seletor na página da área.

## Como conferir

- Checagem de tipos, `next build` e `node scripts/conferir-regras-de-acesso.mjs`.
- **Acesso, no servidor, com dados fictícios e um banco de mentira:** um roteiro guardado no repositório (`npm run testar:biblioteca`, como o do importador). Pessoa sem o documento à vista recebe 404 em cada rota; quem só tem um POP do processo vê o que a regra acima permite e nada mais; área, processo e POP restritos não aparecem no início, nas listas, no índice da busca nem por endereço; administrador vê tudo.
- **Só o publicado:** com o rascunho diferente da versão publicada, a biblioteca mostra a publicada em todas as rotas, inclusive no índice e nos PDFs; processo não publicado não entrega descrição, etapas nem fluxograma.
- **Telas, a 1280 e 390 px, rodadas à mão como nas outras entregas:** as mesmas conferências do protótipo (título, foco, links, rolagem lateral, índice, busca, filtros, fluxograma ampliado, linha dos passos), mais o seletor de organização, o processo não publicado, as imagens ampliadas, os arquivos e os estados de carregando, vazio e erro.
- **Leitor da biblioteca, no mesmo roteiro de acesso:** com só esse papel, a pessoa consulta a biblioteca, e toda rota de dados do INCFlow que não é da biblioteca responde como para quem não tem acesso ou devolve lista vazia. A conferência percorre a tabela de regras inteira, para nenhuma rota ficar de fora. Com uma tarefa atribuída, a pessoa vê só o que a tarefa dá.
- **Entrada:** quem não tem nada no INCFlow cai na biblioteca; quem tem tarefa, vê ou edita cai em "Minhas tarefas".

## Fica para quem implementa

- A organização dos arquivos de tela e de estilo. O estilo da biblioteca fica separado do `app/globals.css` e não pode mudar nada do INCFlow.
- O visualizador do fluxograma ampliado: reaproveitar um que já exista com zoom e arrastar, ou trazer o do protótipo (`_visor.js`).
- Como guardar no navegador a organização escolhida e o índice da busca.
- O tempo de guarda no servidor, respeitado o limite de um minuto.
- A pessoa que não tem "ver" no processo mas vê um POP dele: a página do processo mostra o que a decisão 179 já deixa essa pessoa ver, sempre da versão publicada.

## Decisões minhas, para o Rafael rever

- O endereço usa o identificador do INCFlow, e não o código do documento.
- Publicado aparece na biblioteca mesmo com a página pública desligada.
- O topo ganha o seletor de organização e o menu da conta, que o protótipo não tinha.
- A seção "Arquivos" no POP, que o protótipo não mostrava.
- A busca vale para a organização escolhida, e não para todas de uma vez.
- Os exemplos de busca do início são nomes de processos publicados.
- O ícone escolhido para a área também aparece no INCFlow.
- Habilitar alguém a ver o INCFlow é dar o papel Leitor, e não uma chave por pessoa. Assim vale por organização, área, processo ou POP, serve para grupos e usa a tela que já existe.
- O nome do papel: "Leitor da biblioteca".
- Na migração, só o acesso padrão muda. O Leitor dado à mão continua vendo o INCFlow.
- A regra de quem cai na biblioteca ao entrar, e o desvio de quem abre o INCFlow sem ter nada lá.
- A entrega em quatro etapas, com a busca por nome já na primeira e o papel novo antes do ícone da área.
- Os links do PDF do POP baixado pela biblioteca apontam para a biblioteca.
- O teste de acesso fica guardado no repositório; os de tela continuam rodados à mão.

## Depois desta entrega

Registrados em `docs/decisoes.md`, em "Em aberto" ou na decisão 323: os links públicos, a entrada pelo domínio do e-mail da empresa, o responsável pelo processo e o modelo de cobrança.
