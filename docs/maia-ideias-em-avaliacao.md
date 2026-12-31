# Maia: ideias em avaliação

Lista de trabalho, aberta em 11/12/2026 e consolidada no mesmo dia com as observações do Rafael. Reúne o que apareceu na
leitura de cinco materiais e ainda **não foi decidido nem implementado**. Quando um item for decidido, ele vira decisão
em `docs/decisoes.md` e sai daqui.

## O princípio que vale para tudo

A entrevista de processo não pode virar levantamento de tarefa. A Maia não precisa saber como entrar no sistema, qual
tela ou botão, o caminho de um arquivo ou de uma planilha, nem a sequência de cliques dentro de uma etapa. Isso é do POP.

- **É do processo:** quem faz cada etapa, o que ela recebe e entrega, como o trabalho passa de mão, onde há decisão,
  aprovação ou espera, e o sistema usado, só pelo nome.
- **O teste:** se o detalhe mudar, o fluxograma muda? Se não muda, é do POP e não vira pergunta.
- **Quando a pessoa desce ao detalhe sozinha:** a Maia não corta. Deixa terminar a ideia e volta ao nível do processo
  ("entendi como você faz. E depois disso, para quem vai?"). A gravação guarda o detalhe para um POP futuro; ele não
  entra na ficha do processo.
- **Hoje:** as instruções da entrevista de processo não têm esse limite (dizem que "quem executa conta o passo a
  passo"). A regra de 10/12 ("volte etapa por etapa perguntando quem faz, em que sistema, o que sai dela") precisa
  ganhar o limite, e o supervisor também.

Como evitar que a entrevista fique longa: os itens marcados com (S) não viram pergunta obrigatória. O supervisor cobra
quando faltam.

---

## Decisões do Rafael (11/12/2026)

- **Seções 1 e 2 (instruções da Maia, do supervisor e da análise): aprovadas, todas. Implementadas na decisão 250.**
- **Candidatos a automação (3.1): agora. Implementado na decisão 250.**
- **Indicadores do processo (3.3.3): agora**, num bloco próprio no resultado da entrevista. Quando a pessoa não acompanha
  nada, fica registrado "não acompanha", sem virar pendência. **Implementado na decisão 250.**
- **Supervisor silencioso na entrevista de regras: agora. Implementado na decisão 250.** O resultado para validar
  continua sendo só as regras; a Maia pode explorar para entender.
- **Ficha de regra mais completa (3.3.6): fica para um ajuste futuro.** Não é preciso para o teste da entrevista de
  regras. Quando entrar: seis campos opcionais (origem, documento de referência, exemplo, quando se aplica,
  responsável, regras relacionadas), escondidos num "ver detalhes" para que quem valida continue vendo só a regra;
  a análise preenche só o que a pessoa disse e as regras relacionadas ficam com quem revisa. Pede migração no banco.
- **Nota de maturidade (3.2): futura.**
- **Demais ideias de produto (3.3.1, 3.3.2, 3.3.4, 3.3.5, 3.3.7): não agora;** ficam na lista.

## 1. Entrevista de processo: proposta para implementar

Só instrução da Maia, do supervisor ou da análise. Não mexe em banco nem em tela.

| # | O que | Como a Maia faz | Por quê | De onde veio |
|---|---|---|---|---|
| 1.1 | Limite de detalhe | O princípio acima | A conversa fica no nível do fluxograma | Rafael |
| 1.2 | Como a pessoa fica sabendo que é a vez dela (S) | Na passagem de uma etapa para a outra: "como você fica sabendo que chegou para você?" | É onde aparecem os avisos informais (WhatsApp, e-mail, "alguém me chama") e onde mais se perde trabalho | Signavio, fundamentos; process mining (9% das visitas técnicas inúteis por falha na passagem entre duas equipes) |
| 1.3 | O que anda em paralelo (S) | "Isso espera aquilo terminar, ou acontece ao mesmo tempo?" | Muda o desenho do fluxograma | Signavio, fundamentos |
| 1.4 | Esperas (S) | Na passagem de mão: se há espera, de quanto tempo e por quem | Hoje a espera só aparece quando a pessoa reclama | Signavio, fundamentos |
| 1.5 | Onde o processo termina | Cedo na conversa: "como você sabe que o processo acabou?" | Na entrevista de teste de 10/12, o fim só apareceu porque a conferência perguntou | Signavio, fundamentos |
| 1.6 | Frequência da exceção | Quando a pessoa disser "às vezes": "de cada dez, quantos?" e um caso recente | As pessoas subestimam quantas vezes a exceção acontece; sem o número, a exceção entra no fluxograma com o mesmo peso do caminho normal, ou nem entra | Process mining |
| 1.7 | Jeito oficial e jeito real (exceção informal) | "Isso é como acontece na prática ou como deveria ser? E quando o caminho oficial trava, o que vocês fazem?" | É onde aparecem os atalhos: pular etapa, mudar um dado depois da aprovação, alguém fazer o que não é da função, registrar depois o que já foi feito | Process mining |
| 1.8 | Cada um faz de um jeito? (S) | "Todo mundo da equipe faz igual?" | Mostra variação entre pessoas e o conhecimento que se perde quando alguém sai | Process mining |
| 1.9 | Quem recebe o resultado (peso baixo) | Uma pergunta só, perto do fim: quem recebe o que o processo entrega e do que costuma reclamar | Aponta onde o processo falha. **Pedido do Rafael: não pode ter peso no mapeamento.** Não vira etapa nem pendência; a resposta vai para "dificuldades" só se a pessoa contar um problema | Process mining |
| 1.10 | Uma etapa, um responsável | Na análise: etapa feita por duas pessoas vira duas; trabalho que ninguém faz não é etapa | Fluxograma com raias corretas | Signavio, fundamentos |
| 1.11 | Nome da etapa sem verbo vago | Na análise: evitar "gerenciar", "fazer", "processar", "administrar" | Nome que diz o resultado da etapa | Signavio, fundamentos |

## 2. Entrevista de regras de negócio: proposta para implementar

| # | O que | Como a Maia faz | Por quê | De onde veio |
|---|---|---|---|---|
| 2.1 | Exceção informal | Depois de fechar uma regra: "na prática, alguém contorna essa regra? Quem deixa?" | É onde aparecem a exceção que não está escrita e a alçada informal (quem libera sem ter a alçada) | Process mining |

Já implementado para regras, pelas mesmas leituras: separação de funções e gatilhos (decisão 248); regras que mudam com
a situação do caso, dupla negação e desejo de sistema que não é regra (decisão 249).

---

## 3. Para o Rafael decidir: mudanças de produto

Pedem campo novo, tela ou banco.

### 3.1 Candidatos a automação

**Decisão do Rafael (11/12/2026): fazer agora.**

**O que é.** Na análise do fim da entrevista, o Claude marcaria as etapas que valeria automatizar depois. Uma etapa é
candidata quando a conversa mostra que ela é:
- **repetitiva e sem decisão:** copiar dados de um sistema para outro, montar a mesma planilha todo dia, mandar o mesmo
  e-mail, conferir um valor contra uma tabela;
- **feita à mão onde costuma dar erro:** a Sara contou que os atendentes simulam a renegociação na calculadora e no
  Excel porque o Mega não simula, e que alguém precisa conferir tudo depois porque não há trava;
- **uma espera por alguém que só repassa:** o trabalho para porque precisa passar por uma pessoa que só encaminha.

**O que apareceria.** Na ficha do processo, um selo "candidata a automação" na etapa, com o motivo em uma frase e o
trecho da conversa. Não é recomendação de ferramenta, só a indicação de onde olhar.

**O cuidado do guia:** primeiro corrigir o processo, depois automatizar. Automatizar uma etapa que nem deveria existir
só faz o erro andar mais rápido. Por isso o selo seria uma sugestão para o To Be, nunca uma conclusão.

**Hoje.** A análise já guarda as "melhorias" que a pessoa citou e os números dela (retrabalho, espera). O selo
acrescenta a leitura do Claude sobre as etapas, inclusive quando a pessoa não pediu.

### 3.2 Nota de maturidade por processo

**Decisão do Rafael (11/12/2026): fica para uma implementação futura, não para agora.** O desenho abaixo fica
guardado como ponto de partida.

**O que é.** Um nível de 1 a 5 para cada processo, mostrado na página dele e no painel, dizendo quão bem documentado
e controlado ele está. A escala vem do guia de process mining (ad hoc, básico, gerenciado, avançado, líder), adaptada ao
que o INCFlow consegue verificar.

**Pedido do Rafael: critérios e orientações claros.** Proposta: cada nível tem critérios objetivos, a maior parte
calculada pelo próprio INCFlow, e a nota mostra o que falta para subir.

| Nível | Nome | Critérios (todos os do nível e dos anteriores) | Quem verifica |
|---|---|---|---|
| 1 | Ad hoc | Processo cadastrado, sem descrição ou sem fluxograma | INCFlow |
| 2 | Básico | Descrição preenchida; fluxograma As Is publicado; dono do processo definido | INCFlow |
| 3 | Documentado | Responsável em cada etapa do fluxograma; pelo menos um POP publicado; pelo menos uma entrevista concluída com a Maia; pendências abertas da entrevista resolvidas ou encaminhadas | INCFlow |
| 4 | Gerenciado | Regras de negócio confirmadas; ao menos um indicador definido e acompanhado (tempo, volume ou erro); revisão do processo nos últimos 12 meses | INCFlow, com o indicador informado por quem cuida do processo |
| 5 | Otimizado | To Be desenhado e melhorias implantadas; indicador com meta e histórico mostrando o efeito | Quem cuida do processo, com aprovação do gestor |

**Orientações que acompanham a nota:**
- A nota diz o que falta para o próximo nível, em lista, com o link para fazer.
- Os níveis 1 a 3 são calculados sozinhos; 4 e 5 dependem de informação que alguém declara, e o INCFlow mostra quem
  declarou e quando.
- A nota cai quando um critério deixa de valer (por exemplo, a revisão passou de 12 meses).
- A nota não compara pessoas nem áreas. Serve para saber onde investir.

**Pontos em aberto para você decidir:** se o nível 4 exige indicador (hoje o INCFlow não guarda indicadores); se a
revisão é de 12 meses ou outro prazo; se a nota aparece para todos ou só para gestores.

### 3.3 Outras ideias de produto

| # | Ideia | O que pede | De onde veio |
|---|---|---|---|
| 3.3.1 | Valor, desperdício e opcional por etapa: marcar o tipo de desperdício que a pessoa relatou (espera, retrabalho, transporte, burocracia) | Campo na ficha | Signavio, fundamentos |
| 3.3.2 | Objetivo do mapeamento no convite: por que este processo está sendo mapeado agora e que resultado se espera | Campo no convite | Signavio, 5 etapas |
| 3.3.3 | **Decisão do Rafael (11/12/2026): fazer agora.** Indicadores do processo: perguntar como a pessoa sabe se o processo vai bem | Pergunta da Maia e campo para guardar (liga com o nível 4 da maturidade) | Signavio, 5 etapas |
| 3.3.4 | Variantes do processo: quando muda conforme o tipo de caso, registrar cada variante separada | Mudança na ficha | Signavio, 5 etapas |
| 3.3.5 | Quem mais ouvir: a Maia sugerir no fim quem mais entrevistar (quem é dono, quem recebe o resultado) | Bloco no resultado | Signavio, 5 etapas e fundamentos |
| 3.3.6 | Ficha de regra mais completa: gatilho, exemplo, documento de origem, regras relacionadas, desdobramentos (RN1.1), responsável | Campos na regra | Alura |
| 3.3.7 | Lembrete de revisão das regras confirmadas | Aviso periódico | Zeev |

---

## 4. Fora, com o motivo

- Workshop com post-its: não cabe numa entrevista por voz.
- "Função não é cargo": na entrevista as pessoas dizem cargo ou área, e é isso que gravamos.
- Mineração de processos a partir dos registros dos sistemas: o INCFlow não tem acesso a esses dados. Seria outro produto.
- Monitoramento contínuo e painéis por função: dependem de dados de sistema.
- Formatos "se... então / senão" e pseudocódigo para escrever regra: a frase simples serve melhor a quem lê.

## Materiais lidos

- Zeev, "Regras de Negócio: o que são e como aplicar?" (virou a decisão 248).
- Alura, "O que são regras de negócio?" (virou a decisão 249).
- SAP Signavio, "Fundamentos do mapeamento de processos" (2025).
- SAP Signavio, "Guia de 5 etapas para alcançar a excelência em processos com o SAP Business AI" (2026).
- SAP Signavio, "A comprehensive guide to process mining" (2025).
