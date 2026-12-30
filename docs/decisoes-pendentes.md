# Decisões pendentes

Pontos que dependem do Rafael, reunidos em 29/12/2026 a pedido dele: a Biblioteca, os ajustes de acesso, as abas novas do Controle de acesso e, do ponto 19 em diante, a Maia com a câmera. As escolhas do protótipo da câmera estão na parte 2. Nada aqui impede o uso do que está no ar.

- A parte 1 são perguntas sem resposta. Até a resposta, vale o que está em "Hoje".
- A parte 2 são escolhas que já estão funcionando e que o Rafael ainda não reviu. Se estiverem boas, basta confirmar.
- As sugestões são minhas (Claude), não decisões.

Quando um ponto for decidido, ele vira uma decisão em `docs/decisoes.md` e sai daqui. Acabamentos técnicos e conferências que faltam continuam em "Em aberto", no fim daquele arquivo.

## Parte 1: para decidir

### Controle de acesso: Documentos e Visão geral (decisão 334)

**1. Avisar quando o Editor da área não entra num processo restrito dela?**
- Hoje: na Visão geral a pessoa aparece como "Editor", e o detalhe não cita o processo restrito.
- Opções: deixar assim, ou o detalhe ganhar uma linha como "Cotação: sem acesso (restrito)".
- Sugestão: avisar. Sem isso, a tela dá a entender que a pessoa acessa a área inteira.

**2. Marcar a casa "1 processo" quando a pessoa tem um papel maior num POP desse processo?**
- Hoje: a casa diz só "1 processo"; o detalhe mostra os dois papéis.
- Opções: deixar assim, ou pôr uma marca na casa, como o "+2" que já existe ao lado do papel.
- Sugestão: deixar assim. O clique já mostra, e a casa fica mais simples.

### Pessoas que só têm a Biblioteca (decisões 328, 329 e 333)

**3. Essas pessoas devem conseguir abrir "Meu perfil"?**
- Hoje: não conseguem. Todo endereço do INCFlow leva à Biblioteca, e o perfil é um deles.
- Opções: deixar assim, ou liberar o perfil e pôr o caminho no menu da conta da Biblioteca.
- Sugestão: liberar.

**4. Criar a marca "Só a Biblioteca" na lista de pessoas?**
- Hoje: com um acesso padrão definido em alguma organização, a marca "Sem acesso" some para todo mundo, mesmo quando o padrão é Leitor da biblioteca.
- Opções: deixar assim, ou mostrar "Só a Biblioteca" em quem não entra no INCFlow.
- Sugestão: criar. Ajuda a ver quem ainda não recebeu acesso ao INCFlow.

**5. Trocar o texto da Biblioteca vazia?**
- Hoje: quem usa o INCFlow lê "Nenhum documento publicado.". Desde a chave "Remover da Biblioteca", pode haver documento publicado que está fora dela, e a frase fica errada.
- Opções: deixar assim, ou trocar por "Nenhum documento na Biblioteca.".
- Sugestão: trocar.

### Migrações (decisões 328 e 329)

**6. Impedir que a prévia da Vercel grave um papel que a produção ainda não conhece?**
- Hoje: não há trava. A ordem certa é promover o código antes de usar o papel novo.
- Opções: deixar assim, ou o código recusar o papel novo quando roda na prévia.
- Sugestão: deixar assim. Com a trava, a prévia se comportaria diferente da produção para sempre, e a migração 0050 já foi aplicada.

**7. Mudar o aviso "Falta aplicar a migração 0050."?**
- Hoje: o aviso não diz a quem pedir, e um Gestor pode não saber.
- Opções: deixar assim, ou trocar por um texto que mande falar com quem administra o INCFlow.
- Sugestão: deixar assim. Com a migração aplicada, ninguém vê o aviso; vale lembrar disso no próximo papel novo.

### Busca da Biblioteca (decisão 327)

**8. A busca deve achar o documento quando a pessoa digita o código junto com outra palavra?**
- Hoje: "pop comp-001" não acha o próprio documento, e acha quem o cita no texto. Só o código, sozinho, acha.
- Opções: deixar assim, ou aceitar código com outras palavras, o que traz mais resultados sem relação por causa dos códigos aleatórios.
- Sugestão: aceitar só para a identificação (COMP-001), e não para os códigos aleatórios.

**9. Abrir o texto recolhido quando o que foi buscado está no fim dele?**
- Hoje: o documento abre no topo, com o trecho escondido atrás de "Ler tudo".
- Opções: deixar assim, ou abrir já com o texto inteiro e no ponto encontrado.
- Sugestão: abrir no ponto encontrado.

**10. Pôr um limite de tempo na espera da busca?**
- Hoje: se o pedido travar no meio, a tela fica em "Buscando…" enquanto durar.
- Opções: deixar assim, ou desistir depois de alguns segundos e avisar.
- Sugestão: pôr o limite.

**11. Numerar as etapas do POP pela publicação, mesmo quando uma delas fica escondida?**
- Hoje: se todas as telas de uma etapa perderam o arquivo, a página esconde a etapa e renumera, e o link da busca cai uma etapa adiante. Em produção isso não acontece, pelo modo como os arquivos são entregues.
- Opções: deixar assim, ou numerar sempre pela publicação.
- Sugestão: numerar pela publicação, sem pressa.

**12. Buscar só com palavras de ligação ("de para") deve trazer resultado?**
- Hoje: não acha nada pelo texto de dentro.
- Sugestão: deixar assim.

**13. Mostrar "Quem executa" no resultado da busca quando a página não repete essa informação?**
- Hoje: o resultado diz "Quem executa" também na atividade que tem o mesmo executor da etapa, e a página do processo não repete.
- Sugestão: deixar assim. A informação está certa, só aparece em mais lugares.

### Acesso, de antes da Biblioteca

**14. Quem pode ouvir o áudio das regras de negócio?** (decisões 183 e 184)
- Hoje: quem vê as regras recebe a gravação inteira da sessão.
- Opções: deixar assim, ou só quem confirma as regras ou vê as conversas.
- Sugestão: restringir. A gravação pode ter mais do que as regras.

**15. Voltar com o Histórico de mudanças de acesso?** (decisão 185)
- Hoje: a tela está fora, à espera de os acessos serem testados e validados.
- O que falta decidir: se os acessos já podem ser considerados validados.

### Decisões maiores, ligadas à cobrança

**16. As páginas públicas continuam abrindo sem login?** (decisão 323)
- Hoje: a página pública nasce fora do ar e só abre quando alguém liga. Em 28/12/2026 abriam sem login 1 processo e 13 POPs.
- Por que importa: a cobrança pensada é por usuário, e pelo link qualquer pessoa consulta sem ser usuária. Muitos acessos também podem pesar na aplicação.
- Opções: pedir login em todas, desligar de vez, ou manter só em casos pontuais, com limite de acessos.
- Sugestão: medir antes quanto essas páginas são acessadas, o que hoje não é medido.

**17. Entrada pelo e-mail da empresa: fazer, e quando?** (28/12/2026)
- Hoje: só entra quem um administrador cadastrou, uma pessoa por vez.
- A ideia, de que o Rafael gostou: quem tem e-mail do domínio da empresa entra e ganha o cadastro sozinho, com o acesso padrão. A parte de que ela dependia, o Leitor da biblioteca não entrar no INCFlow, já está pronta.
- O que falta decidir: como fica a cobrança, porque o número de cadastrados cresce sem o administrador.

**18. O Leitor da biblioteca conta como usuário na cobrança?** (decisão 323 e `docs/precificacao.md`)
- Hoje: nada definido. O sistema já separa quem só consulta de quem usa o INCFlow, o que permite preços diferentes.
- Sugestão: decidir este ponto antes do 16 e do 17, porque os dois dependem dele.

O texto completo do 16, do 17 e do estudo de cobrança está em "Em aberto", em `docs/decisoes.md`.

### Maia com a câmera, para a funcionalidade final

Levantadas em 29/12/2026 pela análise de produto do protótipo. Nenhuma trava o protótipo nem o piloto. As decisões do piloto estão no desenho: `docs/superpowers/specs/2026-12-29-maia-demonstracao-com-camera-design.md`, "Depois das três análises".

**19. Quem pode convidar para uma demonstração?**
- Hoje: só o Gestor e o administrador convidam para conversas. O Editor e o responsável pelo POP editam, mas não convidam.
- O desenho diz "quem pode editar aquele POP", o que mudaria essa regra e abriria gasto com a Maia.
- Sugestão: só Gestor, até a cobrança estar definida.

**20. Como participa quem não tem e-mail da empresa?**
- Hoje: o convite exige pessoa cadastrada. Quem trabalha com as mãos muitas vezes não tem e-mail da empresa.
- Opções: quem cuida do POP abre a demonstração no próprio telefone, ao lado de quem executa; um acesso temporário; ou não participa.
- Sugestão: a primeira, para começar. Ela muda a regra de que conversa sem convite é só do administrador (decisão 74).

**21. Um POP vindo de demonstração precisa de outra pessoa antes de publicar?**
- Hoje: a validação vem depois da publicação e é opcional (decisões 177, 180 e 183).
- Por que importa: o texto é da Maia, e um passo manual errado pode ter risco físico.
- Opções: sempre; só na primeira publicação; ou como hoje.
- Sugestão: pelo menos na primeira publicação. Quem demonstrou é candidato natural a confirmar.

**22. Dá para publicar com perguntas em "Para confirmar"?**
- Sugestão: não para o que envolve segurança; com aviso para o resto.

**23. Onde ficam materiais, ferramentas e cuidados no POP?**
- Hoje: o POP não tem lugar para eles (`docs/modelo-pop.md` cita riscos só como futuro).
- Opções: dentro das etapas e dos passos (uma primeira etapa "Separar materiais e ferramentas", e o cuidado no texto do passo), ou campos novos no POP, no PDF, na página pública e na Biblioteca.
- Sugestão: dentro das etapas primeiro; campos novos se o piloto mostrar que fazem falta.

**24. A gravação de tela também passa a gerar rascunho?**
- Hoje: a gravação de tela não gera POP, o texto é escrito à mão (decisões 31 e 33). Com a câmera, quem trabalha com as mãos ganharia um rascunho pronto e quem trabalha no sistema não.
- Sugestão: sim, depois de a câmera dar certo.

**25. Fotos de pessoas trabalhando em página pública.**
- Uma foto aceita num POP publicado pode abrir sem login (ponto 16). O aviso do protótipo fala em guardar a foto, não em publicar.
- Sugestão: na funcionalidade final, o aviso precisa falar de publicação.

**26. Preço da conversa com câmera.**
- O estudo usa 1 crédito por minuto de voz, a US$ 0,062. Com a câmera ligada o tempo todo são cerca de US$ 0,082, fora a leitura das fotos.
- Sugestão: medir no piloto e dar à câmera medida e preço próprios.

**27. Teste que falta da câmera, nos dois telefones** (adiado pelo Rafael em 29/12/2026)
- Já confirmado no iPhone e no Android: a Maia vê a câmera, a foto é legível e o microfone continua quando a câmera **liga**.
- Falta ver: a conversa continua quando a câmera **desliga**? A Maia diz que não vê? A conversa volta depois da tela bloqueada? O iPhone pede a permissão de novo ao ligar a câmera?
- Como fazer: 1 minuto em cada aparelho, em `/app/laboratorio/demonstracao/prova`, seguindo os passos da tela, e colar o resultado copiado.
- Enquanto não for feito: o protótipo é construído contando que o microfone pode parar. A tela avisa e oferece "Ligar de novo", sem perder a conversa nem as fotos.
- Prazo: antes do piloto.

**28. O volume no Android, nas entrevistas de hoje** (30/12/2026)
- Na demonstração, as teclas de volume do Android mexiam no volume de chamada e o som da Maia saía no de mídia. O ajuste foi abrir o som só depois do microfone (decisão 335).
- As entrevistas abrem o som do mesmo jeito e devem ter o mesmo comportamento. Não foram alteradas.
- Sugestão: se o seu teste confirmar que o ajuste resolve na demonstração, aplicar o mesmo nas entrevistas. É uma mudança de poucas linhas em `lib/entrevista/motor.ts`.

Dois pontos da mesma análise que mudam regras de hoje e precisam entrar no desenho final: quem edita o POP precisa conseguir ler a conversa daquela demonstração (hoje só Gestor e Editor abrem conversas de outras pessoas), e o limite de uma conversa aberta por pessoa em cada processo passaria a ser por POP.

## Parte 2: já funciona assim, para rever

### Protótipo da demonstração com a câmera (decisão 335)

Antes do piloto, faltam as seis decisões do desenho ("Decisões do Rafael antes do piloto": atividade, número de conversas, como medir, as três saídas, quem segura o telefone e quem lê o aviso) e o ponto 27.

Escolhas minhas no protótipo:
- A câmera fica liberada e desligada até a pessoa tocar em "Ligar câmera". O pedido foi pedir o acesso no início, não começar filmando.
- O teste nasce na lista (atividade e modo), e o aviso com "Ligar" fica na página do teste.
- "Pausar" fica no alto, longe de "Foto". Não existe "Encerrar": quem termina é a despedida da Maia, o tempo ou a pessoa ao gerar o rascunho.
- Depois de pausa, queda ou silêncio, o destaque é "Voltar à conversa". O passo seguinte só fica em destaque depois da despedida, do fim do tempo ou de uma geração que falhou.
- Gerar o rascunho com tempo sobrando pede confirmação, menos depois da despedida.
- Resposta de até quatro palavras depois da despedida ("obrigado, tchau") não segura a ligação. Quem diz "espera, tem mais" em três palavras também é cortado, e pode voltar à conversa.
- No computador não dá para gerar o rascunho se as fotos estão no telefone. No telefone que não tem as fotos, "Gerar rascunho sem fotos" existe, com confirmação.
- Uma conversa conta como "em andamento" por um minuto depois do último salvamento. Quem recarrega a página no meio da ligação, sem rede, espera até um minuto para ligar de novo.
- A leitura sem fotos e sem marcas esconde também o que o app contou, as anotações e a conversa. Quem abriu o teste pela lista ainda sabe qual abriu: para ler sem saber, é preciso receber o endereço com `?limpo=1` de outra pessoa.
- A lista não tem busca nem paginação.
- Nas instruções, a Maia se despede sempre com "obrigada pela conversa", que é a frase que o app reconhece.

Ficou sem fazer, por ser pequeno:
- Atividades digitadas de jeitos diferentes ("Assentar piso" e "Assentamento de piso") viram grupos diferentes na lista.
- As fotos de um teste excluído em outro aparelho continuam no telefone até alguém abrir o teste nele.
- Se a troca da câmera falhar no meio da ligação, a tela pode mostrar a câmera ligada sem a Maia estar vendo.
- A tela pode apagar enquanto as fotos sobem.
- A tela a 200% de zoom não foi conferida.

### Aba Documentos (decisão 334)
- Administradores aparecem na lista, com "Acessa tudo".
- Documento arquivado não entra. POP sem processo entra, sem caminho.
- O convite para uma conversa com a Maia não conta como acesso ao documento.
- Quem tem um papel dado e também uma tarefa que dá o mesmo (Editor pelo grupo e responsável pelo POP) aparece com o papel dado, que é o que fica quando a tarefa acaba.
- "Só leem" reúne Colaborador e Leitor; "Só Biblioteca" é o Leitor da biblioteca.
- Quem só tem algo de dentro aparece com o papel ("Editor em 1 POP"). Na imagem aprovada era "1 POP".
- "Também: Editor em 1 área" e o filtro "Com mais acesso", que a imagem aprovada não tinha.
- A busca mostra até 8 sugestões e avisa "Mais N. Continue digitando.".
- Ficaram de fora: a mesma lista dentro do botão "Acessos" de cada documento, exportar para Excel e guardar no endereço o documento consultado.

### Aba Visão geral (decisão 334)
- Administradores não aparecem, e o rodapé diz isso.
- A casa mostra o papel na área; o que é diferente dentro dela aparece no detalhe.
- O "+2" ao lado do papel, para quem tem mais em itens da área, que a imagem aprovada não tinha.
- No celular não há "Buscar pessoa", como na imagem aprovada.
- Nomes longos de área quebram em duas linhas, para seis áreas caberem sem rolar.
- Nas duas abas, voltar a elas pede os dados de novo.

### Leitor da biblioteca e entrada (decisão 328)

As nove decisões do plano da etapa 3:
1. A migração só converteu o padrão que já era Leitor; nas demais organizações, o padrão é escolhido à mão.
2. O papel pode ser dado a uma pessoa ou a um grupo, em qualquer lugar, e não só como acesso padrão.
3. Antes da migração, escolher o papel mostrava o aviso de que faltava aplicar a 0050, e a organização nova nascia sem padrão. Já não se aplica.
4. Organização nova nasce com Leitor da biblioteca como acesso padrão.
5. O que conta como "ter algo no INCFlow": na entrada, uma conversa com a Maia convidada ou em andamento; para não ser desviado e ver "Ir para o INCFlow", qualquer conversa própria não arquivada.
6. A entrada decide no servidor. O desvio, que no plano era feito pelo navegador, passou para o servidor na decisão 333, a pedido do Rafael.
7. "Ir para o INCFlow" some para quem não tem nada no INCFlow.
8. O relatório em Excel escolhe os POPs por quem os vê no INCFlow.
9. A linha "Ver processos, POPs, fluxogramas e regras", na tabela de papéis, ganhou "no INCFlow".

Tomadas durante a execução e a revisão:
- A migração só converte na primeira vez que roda.
- O desvio leva ao mesmo POP, processo ou área na Biblioteca, e não sempre ao início.
- O desvio pelo navegador, que ficou como reserva, troca a página inteira e confere de novo antes de tirar a pessoa.
- Um papel que o código não conhece fecha o lugar.
- A revisão de texto com IA do perfil vale só para quem alcança o perfil.
- Quem não entra no INCFlow lê outro texto quando a Biblioteca está sem documentos: "Você ainda não tem documentos para consultar. Peça acesso a quem administra o INCFlow."

### Leitura da Biblioteca (decisão 324)
- O código mostrado é o atual do cadastro; a busca também acha pelo código guardado na publicação, que é o de um PDF antigo.
- Referências e processos anteriores e posteriores podem ser de outra organização que a pessoa vê, e o link funciona.
- Quem chega a um processo só por um POP dele não vê os processos anteriores e posteriores.
- O nome do arquivo do PDF é o que o servidor manda.
