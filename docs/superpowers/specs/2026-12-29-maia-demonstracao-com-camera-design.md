# Maia: demonstração com a câmera, desenho do protótipo

Data: 29/12/2026. Situação: aprovado pelo Rafael em 29/12/2026. Plano de implementação: `docs/superpowers/plans/2026-12-29-maia-demonstracao-com-camera.md`.

## Para que serve

Quem trabalha num sistema grava a tela e marca "Incluir esta tela no POP". Quem trabalha com as mãos não tem nada equivalente: descreve de memória, e o que é óbvio para a pessoa fica de fora. A ideia é a pessoa mostrar a atividade pela câmera do telefone, a Maia ver e perguntar, e a conversa terminar num **rascunho de POP ilustrado**, que uma pessoa revisa e publica.

Este documento desenha só o **protótipo**. Ele existe para responder a uma pergunta antes de investir na funcionalidade inteira: **ver a atividade faz a Maia entregar um POP melhor do que só ouvir?**

O que sai do protótipo é descartável. Se a resposta for sim, a funcionalidade (convite, revisão, entrada no POP) ganha um desenho próprio.

## Objetivos

- Uma pessoa, com um iPhone ou um Android, conversa com a Maia, liga a câmera traseira e mostra uma atividade.
- A Maia pergunta a partir do que vê e confirma por voz antes de tratar como certo.
- Fotos são tiradas durante a conversa e escolhidas no fim.
- No fim sai um rascunho com os campos do POP (executor, tempo de execução, frequência, objetivo, envolvidos e passos com foto), mais materiais, ferramentas, cuidados e o que ficou por confirmar.
- O Rafael consegue comparar, com números, a mesma atividade com e sem câmera.

## Fora do escopo do protótipo

- Convite, e-mail, conversa ligada a um processo e qualquer mudança nas entrevistas de hoje.
- Criar ou alterar um POP de verdade. O rascunho fica só na tela do teste.
- Gravar vídeo ou áudio.
- Câmera frontal, uso pelo computador, pausar e continuar outro dia.
- Medir, dizer se o trabalho está certo ou avaliar a pessoa.

## O que seria um fracasso

- O rascunho afirmar algo que a Maia só viu e ninguém confirmou.
- Uma foto que a pessoa descartou ser guardada pelo INCFlow.
- A pessoa se arriscar para mostrar alguma coisa.
- Uma entrevista de verdade quebrar por causa do teste.
- Terminar sem saber se a câmera ajudou, por falta de comparação.

## O que já foi decidido

Pelo Rafael, em 29/12/2026:

- O destino é o POP, e não o mapeamento do processo.
- O resultado é um rascunho feito pela IA. Isso muda a regra atual (decisão 31), em que o POP é escrito à mão. Publicar continua sendo sempre de uma pessoa.
- Só telefone, só câmera traseira, sem gravar vídeo.
- As fotos são aprovadas no fim, e não uma a uma durante a demonstração.
- A Maia não promete entender movimentos rápidos: pede para mostrar devagar ou parar no ponto importante.
- Primeiro um protótipo, com uma atividade de obra, em um iPhone e um Android.

## Caminhos considerados

1. **Página de teste separada, dentro do INCFlow (escolhido).** Usa o login, o servidor e a chave que já existem, e não encosta nas entrevistas. Custo: parte do código da ligação fica repetida até o protótipo sair.
2. **Dentro da entrevista atual, atrás de uma chave.** Menos código repetido, mas mexe na ligação que está em produção para testar uma hipótese.
3. **Testar só no aplicativo do ChatGPT.** Não exige código e serve para sentir a conversa com vídeo, mas não tira as fotos, não gera o rascunho e não usa as instruções da Maia. Não responde à pergunta.

A escolha é do Claude, coerente com o que o Rafael aprovou ("um protótipo pequeno, fora do fluxo normal").

## Primeiro, a prova nos dois telefones

Antes de construir as telas, uma página mínima responde, no iPhone e no Android, ao que pode derrubar o desenho:

1. A Maia **vê** a câmera e comenta, no modo de consulta que usamos hoje?
2. O microfone **continua** quando a câmera liga e desliga no meio da conversa?
3. A foto sai **nítida** o bastante para ler o rótulo de um produto?

- **Decidido pelo Rafael em 29/12/2026:** o microfone e a câmera são pedidos juntos, ao tocar em "Ligar", para a permissão não aparecer no meio da demonstração. A câmera fica liberada, mas desligada: só filma quando a pessoa a liga. Era o plano B, e passou a ser o jeito definitivo.
- Se a 2 ainda falhar no iPhone, volta ao Rafael com o que foi visto.
- Se a 1 falhar, o trabalho para e volta ao Rafael com o que foi visto e as opções.
- Se a 3 falhar, tenta-se uma resolução maior antes de voltar ao Rafael.

A página da prova fica em `/app/laboratorio/demonstracao/prova`, só para administradores e sem item no menu. Ela não guarda nada: o resultado é copiado da tela. Depois das três análises (seção no fim deste documento), a prova passou a conferir também:

4. Com a câmera **desligada**, a Maia diz que não vê? A OpenAI avisa que as imagens antigas continuam na conversa.
5. A foto pedida **por voz** sai depois do aviso da Maia? A página anota quando o texto da frase chegou e até onde vai o som, para acertar a espera de 0,6 segundo.
6. Depois de uma **chamada** ou da **tela bloqueada**, a conversa continua? A página anota quando o microfone fica mudo, quando a página some e como ela volta.

A resolução da câmera pode ser trocada na própria prova (1.280, 1.920 ou 3.840 pontos de largura), para a pergunta 3 não depender de outra publicação.

### Resultado no Android (29/12/2026, Chrome 161, cinco ligações curtas)

| Pergunta | Resposta do Rafael | O que o registro mostra |
|---|---|---|
| A Maia vê a câmera? | Sim | Confirmado: descreveu a sala, um grampeador, dois controles, a vista da janela e um ar-condicionado. Vídeo aceito, em H.264 |
| A voz continua depois de ligar e desligar? | Sim | Confirmado ao **ligar**. Ao **desligar**, a faixa do microfone seguiu ativa, mas ninguém falou depois na mesma ligação |
| A foto dá para ler? | Sim | Fotos de 1.080 × 1.920, de 118 a 357 KB |
| Com a câmera desligada, ela diz que não vê? | Sim | Confirmado só numa ligação em que a câmera não tinha sido ligada. Falta o caso que importa: desligar depois de ela já ter visto |
| A foto pedida por voz saiu? | Não | O pedido não aparece na conversa: não foi testado |
| Volta de chamada ou tela bloqueada? | Sim | A página não ficou escondida em nenhum momento: não foi testado |

- O navegador reduz o vídeo conforme a rede: começou em 1.080 × 1.920 e chegou a 360 × 640. A foto não muda com isso, porque é tirada no telefone.
- O vídeo gastou cerca de 12 MB em 42 segundos. No teto de 20 minutos com a câmera ligada, seriam perto de 350 MB de dados do telefone, o que pesa em 4G de obra.
- A Maia não avisou de foto nem pediu consulta. Nenhum evento desconhecido.

O roteiro ficava solto embaixo da ligação e era fácil pular passos. A página passou a mostrar o próximo passo e a marcar sozinha cada um, pelo que aconteceu na ligação; o texto copiado diz o que foi feito e o que não foi.

### Resultado no iPhone (29/12/2026, iPhone, Safari, uma ligação de 2 minutos)

| Pergunta | Resposta marcada | O que o registro mostra |
|---|---|---|
| A Maia vê a câmera? | Sim | Confirmado: descreveu certo sete coisas seguidas, entre elas a marca de um notebook e o texto de um letreiro |
| A voz continua depois de ligar e desligar? | Não | Ao **ligar**, continuou: microfone ativo, volume de 55%, e a conversa seguiu até o fim. A câmera **não foi desligada** nenhuma vez: não foi testado |
| A foto dá para ler? | Sim | Nove fotos de 1.080 × 1.920, de 319 a 528 KB |
| Com a câmera desligada, ela diz que não vê? | Não | Não foi testado, pelo mesmo motivo |
| A foto pedida por voz saiu? | Não | Saiu: quatro fotos vieram da frase da Maia. Quem testava não viu, porque a página não mostra nada junto da câmera quando a foto sai |
| Volta de chamada ou tela bloqueada? | Não | A página não ficou escondida: não foi testado |

O que a prova já ensina para as telas, nos dois aparelhos:

- **A foto precisa dar sinal na hora**, junto da imagem e com som. Sem isso a pessoa pede de novo e aperta várias vezes (ajuste C).
- **Pedir foto não pode virar consulta.** Em dois dos pedidos a Maia disse "só um instante" e abriu uma consulta antes da frase, o que custou cerca de 3 segundos. As instruções precisam dizer que ela mesma registra a imagem, sem consultar nada.
- **Um pedido pode virar duas fotos:** ela repetiu a frase 2 segundos depois. O app deve ignorar uma segunda frase muito próxima da primeira.
- **0,6 segundo é pouco.** O texto da frase chega até 0,3 segundo antes de o som dela acabar, então a foto sai cerca de 0,3 segundo depois de a Maia terminar de falar. Proposta: contar 1 segundo a partir do fim do som.
- **Dados do telefone:** 25 MB em pouco menos de 2 minutos, cerca de 13 MB por minuto (no Android, 17). Em 20 minutos com a câmera ligada, de 260 a 350 MB.

**Falta, nos dois aparelhos:** desligar a câmera e continuar falando, e voltar da tela bloqueada. O Rafael adiou este teste em 29/12/2026: está em `docs/decisoes-pendentes.md`, ponto 27, para fazer antes do piloto. Até lá, as telas contam que o microfone pode parar.

## Quem usa e onde

- Endereço próprio, `/app/laboratorio/demonstracao`, **só para administradores**, sem item no menu.
- A pessoa que executa a atividade não precisa de cadastro: usa o telefone do Rafael, ou um telefone em que ele entrou.
- No computador, a página não liga: mostra "Abra esta página no telefone" e a lista dos testes feitos.
- **A lista é a comparação:** agrupada por atividade, com uma linha por teste e, em colunas, o modo (com ou sem câmera), o aparelho, a situação, o que o app contou e o que o Rafael anotou. O toque na linha abre o rascunho e a conversa.
- Ao começar um teste, dá para escolher uma atividade já usada, para os testes ficarem no mesmo grupo.

## Como é a conversa

Referência visual: `docs/design/demonstracao/telas.png`.

### 1. Antes de ligar

- Campo **"Qual atividade você vai mostrar?"** e a escolha **Com câmera** ou **Sem câmera** (a segunda serve para a comparação).
- O aviso: "A Maia vai ver o que a câmera mostrar. Evite rostos, crachás e documentos. Mostre máquinas paradas. O INCFlow não grava o vídeo: guarda só o texto da conversa e as fotos que você aprovar. A voz e a imagem passam pela OpenAI durante a ligação, e as fotos aprovadas, pela Anthropic."
- A pessoa marca a ciência e toca em "Ligar". Sem a marca, o botão fica apagado. A versão sem câmera fala só da voz e do texto.
- O navegador pede o microfone e a câmera juntos, uma vez só (na conversa sem câmera, só o microfone). A câmera começa desligada e só filma quando a pessoa a liga. Se a câmera for negada, a conversa segue por voz.

### 2. A ligação

- A Maia pergunta o nome de quem vai mostrar, porque quem está no sistema pode ser o Rafael. O nome fica só na conversa e não entra no rascunho.
- **Primeiro conta, depois mostra.** A Maia pede uma visão geral em poucas frases e o que será preciso separar. Só então convida: "agora me mostra?".
- Com a câmera ligada, a imagem ocupa a tela. Embaixo: microfone, câmera, **Foto** (o maior) e Encerrar. No alto, a marca "Câmera ligada", o tempo e quantas fotos já foram tiradas.
- **A última fala da Maia aparece escrita na tela.** Nas entrevistas de hoje o texto fica escondido, mas aqui há barulho e o telefone está longe do ouvido.
- A câmera liga e desliga quantas vezes a pessoa quiser, sem derrubar a conversa.
- **Quem tira a foto:** a pessoa, pelo botão, ou a Maia, que avisa antes: "segura um instante, vou registrar essa imagem". O app reconhece a fala, aceitando variações, como já faz com a conferência das anotações (decisão 244). A tela pisca, o contador sobe e a Maia é avisada de que a foto saiu. Se o app não reconhecer a fala, o botão resolve.
- A foto é um quadro da câmera do próprio telefone, mais nítido que o vídeo que a OpenAI recebe, mas sem a qualidade do aplicativo de fotos do aparelho.
- **Se a ligação cair, ficar em silêncio demais ou chegar ao tempo máximo,** a conversa não se perde: a tela diz o que houve e oferece "Ligar de novo" ou "Escolher as fotos". Ligar de novo segue no mesmo teste, com o texto do que já foi dito e as fotos já tiradas; a Maia não lembra das imagens anteriores e sabe disso. No tempo máximo, só resta escolher as fotos.
- **Silêncio é normal.** Com a câmera ligada, a Maia não preenche o silêncio de quem está trabalhando.

### 3. Escolher as fotos

- Depois de encerrar aparecem as fotos, na ordem, todas marcadas, com o que se dizia naquele momento. A pessoa desmarca as que não quer.
- Texto da tela: "Escolha as fotos do rascunho. As desmarcadas são apagadas."
- Até aqui as fotos estão só no telefone. Só as aprovadas são enviadas e guardadas.
- "Gerar rascunho" segue mesmo sem nenhuma foto.

### 4. O rascunho

- Título "Rascunho", com executor, tempo, frequência, objetivo, envolvidos, materiais, ferramentas, passos com foto, cuidados e **"Para confirmar"**.
- Executor, tempo ou frequência que ninguém disse aparecem em "Para confirmar", porque o POP não publica sem eles.
- Cada passo ensina, em vez de descrever a demonstração: "Espalhe a argamassa com o lado dentado da desempenadeira", e não "o profissional demonstra a aplicação".
- Cada item traz a marca **"Surgiu da imagem"** quando só apareceu porque a Maia viu.
- Se a geração falhar, aparece "Tentar de novo", sem repetir a conversa.
- A conversa em texto fica no fim da página.

## O que a Maia faz diferente

As instruções são próprias, curtas, e mantêm a voz, o nome e o jeito de falar de hoje. O que muda:

- O assunto é **como fazer** uma atividade, e não o processo. O limite de detalhe das entrevistas de processo não vale aqui.
- **Pergunta o que o POP exige:** o cargo de quem executa, quanto tempo a atividade leva e com que frequência acontece. Pergunta também para que serve e quem mais participa.
- Ela procura: o que separar antes, a ordem dos passos, como saber que cada passo ficou bom, o que costuma dar errado, os cuidados e quando parar.
- **Ver não é saber.** O que ela identifica pela imagem vira pergunta: "isso é uma desempenadeira dentada?". Medida, marca e texto pequeno ela pede para a pessoa ler em voz alta.
- Pede uma coisa por vez: aproximar, virar, parar, mostrar o resultado.
- **Segurança:** nunca pede para operar uma máquina com o telefone na mão, tirar um equipamento de proteção ou refazer algo perigoso. Se perceber risco, pede para parar de filmar.
- Se aparecer um rosto ou um documento, pede para desviar a câmera. Não descreve nem identifica pessoas.
- Se a imagem estiver escura, tremida ou longe, diz isso em vez de adivinhar.
- **Diz que a conversa fica guardada em texto,** e não que está sendo gravada, como nas entrevistas.
- **Não consulta nada fora da conversa.** Se o modelo pedir uma consulta, o app responde na hora que não há, para ela não ficar calada.

**Na conversa sem câmera, as instruções são as mesmas,** sem a parte da imagem. Se fossem outras, a comparação mediria as instruções, e não a câmera.

Não entram no protótipo o supervisor silencioso, a conferência das anotações, a pesquisa na hora, o ritmo e as perguntas extras.

## Como o rascunho é feito

O servidor manda ao Claude (o mesmo modelo da análise das entrevistas) a atividade, a conversa com o tempo de cada fala e as fotos aprovadas, cada uma com o momento e quem a tirou. O Claude devolve:

| Campo | Conteúdo |
|---|---|
| Executor | o cargo, sem o nome da pessoa |
| Tempo de execução | dias, horas e minutos, como a pessoa estimou |
| Frequência | "a cada tanto", "tantas vezes por" ou sob demanda, como no POP |
| Objetivo | uma ou duas frases |
| Envolvidos | área e cargo de quem mais participa |
| Materiais e ferramentas | listas, só com o que foi dito ou confirmado |
| Passos | texto que ensina e foto (se houver) |
| Cuidados | o que a pessoa alertou |
| Para confirmar | o que só apareceu na imagem, ou ficou em dúvida, escrito como pergunta |

**De onde veio cada item** (materiais, ferramentas, passos e cuidados): **dito**, quando a pessoa contou por conta própria, ou **surgiu da imagem**, quando a Maia viu, perguntou e a pessoa confirmou ou completou. Exemplo: a Maia vê a ferramenta e pergunta se é uma desempenadeira dentada; a pessoa responde "é, de 8 milímetros". O tamanho surgiu da imagem, porque sem ela não teria aparecido.

Regras: o que só foi visto, sem confirmação, nunca vira item e vai para "Para confirmar"; nada é inventado para completar; nomes de pessoas não entram; cada foto aparece em um passo, no máximo; foto que não serve a nenhum passo aparece no fim, em "Fotos sem passo". A conversa sem câmera passa pela mesma análise, sem fotos, para a comparação ser justa.

Os passos usam o mesmo formato dos passos do POP de hoje (texto e imagem), para o rascunho poder virar um POP numa etapa futura. Materiais e ferramentas não têm campo próprio no POP; onde ficariam é assunto dessa etapa.

### Os campos do POP, e quem preenche

| Campo | Para publicar | De onde vem |
|---|---|---|
| Identificação (ex.: `COME-001`) | obrigatório | uma pessoa, no POP. A Maia não inventa |
| Executor | obrigatório | a conversa |
| Tempo de execução | obrigatório | a conversa |
| Frequência | obrigatório | a conversa |
| Objetivo, envolvidos, passos | opcional | a conversa |
| Área, código, versão, datas | automático | o INCFlow |

## Restrições técnicas

- **Voz e vídeo:** `gpt-live-1.2`, com a mesma técnica da ligação de hoje, mas com abertura de sessão própria no servidor: a atual exige uma entrevista no banco. O vídeo é negociado ao abrir a ligação, sem pedir a câmera, e depois a câmera entra e sai sem ligar de novo. A OpenAI pede H.264 ([guia](https://developers.openai.com/api/docs/guides/voice-webrtc.md?api=live)). Na conversa sem câmera, o vídeo nem é negociado.
- **Os quadros não chegam ao nosso lado:** no modo de consulta que usamos, a OpenAI não envia as imagens ao app. Por isso a foto é tirada no telefone.
- **A Maia precisa ser avisada** de que a câmera ligou, desligou ou tirou uma foto (`session.thinking.append`), senão pode falar de uma imagem antiga como se fosse a atual.
- **Silêncio:** as entrevistas pausam após 2 minutos sem fala. Aqui são 5 minutos com a câmera ligada e 2 com ela desligada, com um aviso na tela antes. Teto de 20 minutos por teste, somando as religadas.
- **Tela do telefone:** o app pede para a tela não apagar. Se a pessoa trocar de aplicativo ou bloquear o telefone, a câmera e a voz podem parar. Ao voltar, o app diz o que aconteceu e oferece ligar de novo.
- **Se a página fechar antes da escolha,** as fotos se perdem. O texto e as contagens não: o teste existe no servidor desde o "Ligar" e é salvo a cada 15 segundos, como nas entrevistas. Um teste que parou no meio aparece na lista como "Sem rascunho", para as quedas não sumirem da conta.
- **Sem banco e sem migração:** cada teste é uma pasta no armazenamento que já usamos (`tenants/<cliente>/laboratorio/demonstracao/<teste>/`), com um arquivo de dados e as fotos aprovadas. O administrador pode excluir um teste, com confirmação. O servidor confere que a pasta ficou vazia antes de dizer que excluiu, porque hoje uma falha ao apagar passa em silêncio.
- **Fotos:** JPEG, até 1.920 pixels no lado maior, no máximo 30 por teste. A chamada ao Claude de hoje só aceita texto; ela passa a aceitar também imagens, sem mudar nada no que as entrevistas enviam.
- **Acesso:** toda rota nova é só de administrador, na regra do servidor e na própria rota.
- **Entrevistas de hoje:** o motor da ligação atual não muda. O protótipo tem o seu.

## Privacidade

- O vídeo ao vivo vai para a OpenAI enquanto a câmera está ligada. Ela informa que não treina com dados da API e que pode reter dados por até 30 dias para monitorar abuso ([dados](https://developers.openai.com/api/docs/guides/your-data)). A página não diz nada específico sobre quadros de vídeo.
- As fotos aprovadas vão para o Claude, da Anthropic, para o rascunho, e ficam no nosso armazenamento.
- A pessoa que aparece no teste é avisada antes, e o teste pode ser excluído a qualquer momento.
- Antes de a funcionalidade ir para outras pessoas, vale o jurídico confirmar o uso de imagem no trabalho. Para o piloto, com alguém avisado e que concordou, a recomendação é filmar só mãos e objetos.

## O piloto

**Atividade sugerida:** assentamento de porcelanato. Tem ferramenta própria, passos claros, um critério de qualidade que se vê e pouco risco. O Rafael pode trocar.

**Três conversas, com a mesma atividade:**

1. Sem câmera.
2. Com câmera, no iPhone.
3. Com câmera, no Android.

O ideal é cada uma com uma pessoa diferente que faça o mesmo trabalho. Se for a mesma, a conversa sem câmera vem primeiro, e o resultado precisa ser lido com esse desconto: na segunda vez a pessoa já explica melhor.

**O app conta sozinho:** aparelho, duração, tempo de câmera ligada, fotos tiradas (por quem) e aprovadas, quedas e religadas, passos com foto, itens que surgiram da imagem, tempo entre uma foto e a fala seguinte da Maia, e o custo da voz e da análise.

**O Rafael anota, na página de cada teste,** com ajuda de quem conhece a atividade:

- se a pessoa já tinha feito outro teste da mesma atividade;
- quantos dos itens que surgiram da imagem estão certos e são importantes;
- quantas coisas a Maia identificou errado na conversa, e quantas chegaram ao rascunho;
- quantos passos estão certos, errados e faltando;
- quantas fotos ajudam a entender o passo;
- quantas vezes ela disse que ia registrar e a foto não saiu;
- se o rascunho é melhor, igual ou pior que o da conversa sem câmera;
- um campo livre para o que se percebe usando: demora, som, bateria, dados e se foi natural.

**Seguir para a funcionalidade se,** nas duas conversas com câmera:

- pelo menos 3 itens certos e importantes surgiram da imagem;
- nenhum erro de identificação chegou ao rascunho;
- pelo menos metade dos passos tem uma foto que ajuda;
- as duas chegaram ao rascunho, mesmo que tenham religado;
- quem conhece a atividade considera o rascunho melhor que o da conversa sem câmera.

São números propostos pelo Claude, para o Rafael ajustar. Três conversas mostram se a ideia tem futuro, não provam que funciona sempre.

## Custo

US$ 0,07 por minuto com a câmera ligada e US$ 0,05 sem ela ([preços](https://developers.openai.com/api/docs/pricing)). No teto de 20 minutos com a câmera ligada o tempo todo, US$ 1,40 por conversa, mais a análise com as fotos, que o protótipo vai medir. O custo fica registrado no próprio teste e não entra nos Custos da Maia.

## O que ainda não se sabe

O protótipo existe para responder:

- as três perguntas da prova nos dois telefones, antes de tudo;
- quanto tempo a Maia leva para comentar o que viu, e se ela entende a atividade;
- se ela separa bem a imagem de agora das anteriores;
- como fica o som com barulho de obra e o telefone longe do rosto;
- quanto gasta de bateria e de dados em 4G.

## Fica a cargo de quem implementa

- Como dividir o código, os textos menores e os estados de erro, seguindo o padrão das telas da Maia.
- O formato do arquivo de dados de cada teste.
- As palavras exatas das instruções da Maia, desde que cumpram as regras acima.

## Depois do protótipo

Se seguir, a funcionalidade precisa de desenho próprio para: a opção no convite e o aviso no e-mail; o acesso de quem não tem e-mail; pausar e continuar com as fotos na memória; a revisão do rascunho e a entrada no POP; prazo de guarda das fotos; e a orientação jurídica sobre imagem.

### De onde vem o POP (aprovado pelo Rafael em 29/12/2026)

A pergunta dele: criar o POP antes e escolhê-lo no convite, ou o POP nascer sozinho depois da conversa? Ficou **criar antes e escolher no convite**, com um "Novo POP" dentro do próprio convite para quem ainda não criou.

- O POP já nasce no processo certo, com quem cuida dele, os acessos e a identificação.
- A Maia começa sabendo o nome da atividade, o processo e o que já está escrito, e pergunta só o que falta.
- Uma conversa que não deu certo não deixa um POP solto ou repetido.
- É a mesma regra da gravação de tela, que sempre pertence a um POP (decisão 31).

No fim, o resultado fica como **proposta** no POP. Uma pessoa revisa e aceita, e nada que já estava escrito é trocado sem ela ver. Publicar continua manual. O convite de demonstração só aparece para quem pode editar aquele POP.

O protótipo não depende disso: continua com o nome da atividade digitado e não mexe em nenhum POP.

## Depois das três análises (29/12/2026)

A pedido do Rafael, três agentes leram este desenho e o plano antes das telas: um para a lógica de uso, um para a lógica de produto e um para as situações de uso. Nenhum achado impede a prova nos dois telefones. **Os oito ajustes abaixo foram aprovados pelo Rafael em 29/12/2026** e valem sobre o texto das seções anteriores onde houver diferença. As decisões do piloto continuam em aberto.

### O que as três apontaram em comum

- **Quem trabalha com as mãos não olha para a tela.** Quase todo aviso importante (silêncio, queda, foto que não saiu, fim do tempo) é só escrito.
- **As fotos vivem só na memória da página.** Se o navegador recarrega ou o telefone bloqueia no meio do envio, elas se perdem e o teste fica sem saída.
- **Encerrar não tem volta** e fica ao lado do botão Foto. Um toque errado perde uma das conversas do piloto.
- **O silêncio e o teto cortam quem segue o que a Maia pede:** quem vai buscar o material com a câmera desligada cai em 2 minutos, e aos 20 minutos a conversa corta sem aviso, talvez sem cargo, tempo e frequência.
- **O piloto mostra se a câmera funciona, mas não prova que ela ajudou.** "Surgiu da imagem" mede de onde veio a pergunta, não o que a câmera acrescentou.

### Ajustes aprovados para o protótipo

| # | Ajuste | De onde veio |
|---|---|---|
| A | **Fim da ligação com volta.** Depois de "Encerrar", a tela oferece "Voltar à conversa" e o próximo passo. Sem câmera, o rascunho não é gerado sozinho. "Encerrar" fica longe de "Foto". Dita a despedida e passados 3 segundos de silêncio, o app encerra. Antes de se despedir, a Maia confirma se a atividade toda terminou. | uso 1 e 5, situações 16 |
| B | **Silêncio e tempo.** 5 minutos de silêncio nos dois momentos do teste com câmera. O aviso de silêncio é falado ("Você ainda está aí?"). A Maia é avisada aos 15 e aos 19 minutos, e a tela mostra quanto falta. Botão "Pausar", que fecha a ligação sem gastar o teto. | uso 3 e 4, situações 8 e 9 |
| C | **Câmera e foto.** A ligação com a câmera desligada tem um botão grande "Ligar câmera". Permissão negada tem mensagem com o caminho para liberar. A Maia é avisada também quando a foto **não** sai, e um som toca quando sai. A pessoa pode pedir a foto por voz. A pergunta e o registro ficam em falas separadas. | uso 6 e 7, situações 14, 15 e 21 |
| D | **Nada se perde.** As fotos ficam guardadas no próprio navegador até a escolha e são apagadas ao gerar o rascunho ou excluir o teste. O rascunho só é gerado com a conversa inteira salva. Se faltarem fotos, dá para gerar com as que chegaram. A lista ganha a situação "Gerando". | uso 2 e 12, situações 4 e 7 |
| E | **Instruções da Maia.** O que é perigoso se conta, não se mostra (corte, altura, máquina ligada). Ela pergunta se alguém segura o telefone, diz o que vê e o que fica guardado e pergunta se está tudo bem, diz que não está avaliando, repete medidas e quantidades, pergunta "como vocês chamam isso?" antes de sugerir um nome e usa a palavra da pessoa. Cargo na abertura; tempo, a que quantidade ele se refere, e frequência antes de pedir para mostrar. Falas neutras nos dois modos ("obrigada por me explicar"). | uso 4, 8 e 10; produto 8; situações 1, 2, 10, 12, 13, 24 a 27 |
| F | **Perceber que a Maia não ouve.** Microfone mudo, sinal fraco, tela que pode apagar e navegador de dentro de outro aplicativo, cada um com mensagem e saída. Fala da Maia em letra maior. | situações 3, 6, 17, 19 e 20 |
| G | **Rascunho no formato do POP.** Etapas com passos, e não uma lista única. Cada cuidado aponta o passo a que pertence. Número ou marca lidos só na foto vão para "Para confirmar". Na escolha das fotos, tocar amplia, com o lembrete de rosto, crachá e documento. | produto 6 e 7, situações 11 e 23 |
| H | **Comparação honesta.** Leitura do rascunho sem as fotos e sem as marcas de origem. Os momentos em que a câmera ligou e desligou ficam guardados. Anotações aceitam campo vazio e ganham "minutos para deixar pronto para publicar". No computador, os dois rascunhos da mesma atividade lado a lado. | produto 1, 2, 3 e 5; uso 11 |

### Decisões do Rafael antes do piloto

1. **Qual atividade?** Porcelanato inteiro, um trecho dele, ou outra que tenha um jeito próprio da empresa e precise de um POP de verdade. Sugestão dos agentes: a terceira, porque o porcelanato é muito documentado e a Maia pode acertar sem ver.
2. **Quantas conversas?** Três, como está, ou quatro com duas pessoas em ordem invertida (uma faz sem câmera e depois com; a outra, o contrário). Sugestão: quatro.
3. **Como medir?** Hoje, "pelo menos 3 itens surgiram da imagem". Proposta: quem conhece a atividade escreve antes uma lista de 10 a 15 pontos que um bom POP precisa ter, e os dois rascunhos são conferidos contra ela. Quem escreve a lista e julga?
4. **Três saídas em vez de uma:** seguir, ajustar e repetir uma vez, ou parar. E se só as fotos ajudarem, sem o texto melhorar: câmera ao vivo mesmo assim, ou o mais simples, voz com fotos anexadas?
5. **Quem segura o telefone no piloto?** Sugestão: uma segunda pessoa, sempre, para as conversas com câmera serem feitas do mesmo jeito.
6. **Quem lê o aviso e quem escolhe as fotos?** Hoje quem marca a ciência é quem está com o telefone, que pode não ser quem aparece.

As decisões que só valem para a funcionalidade final (quem convida, quem não tem e-mail da empresa, validação antes de publicar, onde ficam materiais e cuidados, fotos em página pública, preço da câmera) estão em `docs/decisoes-pendentes.md`.

### Cuidados para o dia do piloto

Lugar na sombra, sem circulação e longe de máquina ligada, com o sinal testado antes. Peças já cortadas e uma peça em cada fase. Telefones com mais de 70% de bateria, já logados, abertos no Safari ou no Chrome, com chamadas bloqueadas, economia de energia desligada, sem fone e com o volume no máximo. Ninguém tira o equipamento de proteção para falar com a Maia. O encarregado comenta depois, não durante. Parar na hora se alguém se arriscar para mostrar algo ou pedir para não ser filmado.

## Depois das telas (29/12/2026)

As telas do protótipo ficaram prontas, e três agentes as conferiram a pedido do Rafael: um leu a lógica de uso, um revisou o código e as rotas, e um usou o protótipo num navegador com câmera de mentira para tentar quebrá-lo. O que acharam foi corrigido numa passada, com teste antes. O resumo, o que foi verificado e o que não foi estão na decisão 335, em `docs/decisoes.md`. As escolhas feitas no caminho estão em `docs/decisoes-pendentes.md`, parte 2.

O que mudou em relação ao texto acima:

- "Encerrar" deixou de existir como botão. Há "Pausar", e a conversa termina pela despedida da Maia, pelo tempo ou quando a pessoa gera o rascunho.
- Depois de uma pausa, o destaque é "Voltar à conversa", e gerar o rascunho pede confirmação enquanto houver tempo.
- A confirmação da foto pedida pela Maia e o aviso do último minuto são falados por ela, e não mais só anotados em silêncio.
- A conversa que a rede não levou fica guardada no telefone, e a ligação não abre se o teste mudou em outro lugar.

O próximo passo é do Rafael: as decisões do piloto, o ponto 27 e o primeiro teste de verdade num telefone.
