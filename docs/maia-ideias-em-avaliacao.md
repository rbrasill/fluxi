# Maia no mapeamento de processos: ideias em avaliação

Lista de trabalho, aberta em 11/12/2026. Reúne o que apareceu na leitura de materiais de referência e ainda **não foi
decidido nem implementado**. Quando o Rafael decidir o que entra, cada item vira decisão em `docs/decisoes.md` e sai daqui.

## Princípio pedido pelo Rafael (vale para tudo abaixo)

A entrevista de processo não pode virar levantamento de tarefa. A Maia não precisa saber como entrar no sistema, qual
tela ou botão, o caminho de um arquivo ou de uma planilha, nem a sequência de cliques dentro de uma etapa: isso é do POP.

- **É do processo:** quem faz cada etapa, o que ela recebe e entrega, como o trabalho passa de mão, onde há decisão,
  aprovação ou espera, e o sistema usado, só pelo nome.
- **Teste:** se o detalhe mudar, o fluxograma muda? Se não muda, é do POP e não vira pergunta.
- **Se a pessoa descer ao detalhe sozinha:** a Maia não corta; deixa terminar a ideia e volta ao nível do processo
  ("entendi como você faz. E depois disso, para quem vai?"). A gravação guarda o detalhe para um POP futuro; ele não
  entra na ficha do processo.
- **Hoje:** as instruções da entrevista de processo não têm esse limite (dizem que "quem executa conta o passo a
  passo"); a de regras tem uma linha parecida. A regra de 10/12 ("volte etapa por etapa perguntando quem faz, em que
  sistema, o que sai dela") precisa ganhar o limite. O supervisor também.

## A. Eu aproveitaria (instrução da Maia, do supervisor ou da análise)

Fonte: "Fundamentos do mapeamento de processos" (SAP Signavio, 2025).

1. **Como a pessoa fica sabendo que é a vez dela.** Além de entradas e saídas, perguntar o aviso entre uma etapa e a
   seguinte (onde aparecem WhatsApp, e-mail, "alguém me chama").
2. **O que anda em paralelo.** Hoje a Maia só pede a ordem; falta perguntar o que acontece ao mesmo tempo. Muda o
   desenho do fluxograma.
3. **Esperas como parte do processo.** A cada passagem de mão, se há espera e por quem; hoje só aparece quando a pessoa
   reclama.
4. **Uma etapa, um responsável.** Na análise: etapa feita por duas pessoas vira duas etapas; trabalho que ninguém faz
   não é etapa.
5. **Onde o processo termina.** Perguntar cedo como a pessoa sabe que o processo acabou (o evento final).
6. **Verbos vagos no nome da etapa.** Na análise: evitar "gerenciar", "fazer", "processar", "administrar".

Fonte: "A comprehensive guide to process mining" (SAP Signavio, 2025). O guia diz que entrevista é enviesada: as
pessoas subestimam quantas vezes a exceção acontece e não contam os atalhos. Os itens abaixo são o que a Maia pode fazer
para diminuir esse viés.

14. **Quantas vezes a exceção acontece.** Quando a pessoa citar uma exceção ou um "às vezes", pedir a frequência
    ("de cada dez, quantos?", "quantas vezes no mês?") e um caso recente. Sem isso, a exceção entra no fluxograma com o
    mesmo peso do caminho normal, ou nem entra.
15. **O jeito oficial e o jeito real.** Perguntar se o que ela contou é como acontece na prática ou como deveria ser, e
    o que se faz quando o caminho oficial trava. O guia cita os atalhos que mais aparecem: pular uma etapa, mudar um dado
    depois da aprovação, alguém fazer o que não é da função dele e registrar depois o que foi feito antes. Hoje a pergunta
    extra "atalhos" cobre só planilha e anotação, e só quando quem convida marca.
16. **Cada um faz de um jeito?** Perguntar se todo mundo da equipe faz igual ou se cada um tem o seu jeito. É onde o
    guia acha a diferença entre quem tem resultado melhor e o conhecimento que se perde quando alguém sai.
17. **Passagem de mão como ponto de falha.** O exemplo do guia (9% das visitas técnicas inúteis, por falha na passagem
    entre duas equipes) reforça o item 1: perguntar o que costuma se perder quando o trabalho muda de mão.

Para não alongar a entrevista: os itens 1 a 3 seriam coisas que o supervisor cobra quando faltam, não perguntas
obrigatórias a cada etapa.

## B. Para o Rafael decidir (mudança de produto ou de escopo)

7. **Valor, desperdício e opcional por etapa** (Signavio, fundamentos): marcar na ficha o tipo de desperdício que a
   pessoa relatou (espera, retrabalho, transporte, burocracia) e o que é opcional. Ajuda o To Be; pede campo novo.
8. **Objetivo de negócio do mapeamento** (Signavio, 5 etapas): registrar no convite por que este processo está sendo
   mapeado agora e que resultado se espera, para a Maia saber o que priorizar na conversa. Hoje existe só a observação
   livre de quem convida.
9. **Indicadores do processo** (Signavio, 5 etapas): perguntar como a pessoa sabe se o processo vai bem (o que ela
   mede ou acompanha: tempo de ciclo, volume, atraso). Hoje a Maia só pega números quando marcados nas perguntas extras.
10. **Variantes do processo** (Signavio, 5 etapas): quando o processo muda conforme o tipo de caso, registrar as
    variantes de forma explícita. Hoje a Maia pergunta "o que muda nos outros tipos", mas a ficha não separa.
11. **Mais de uma voz por processo** (Signavio, 5 etapas e fundamentos): o guia insiste em ouvir quem executa, quem
    é dono e quem recebe o resultado. O INCFlow já permite várias entrevistas por processo; a ideia seria a Maia
    sugerir, no fim, quem mais ouvir (hoje isso só sai como "pendência para outra pessoa").
12. **Ficha de regra mais completa** (Alura, decisão 249): gatilho, exemplo, documento de origem, regras relacionadas,
    desdobramentos (RN1.1) e responsável.
13. **Lembrete de revisão das regras confirmadas** (Zeev, decisão 248).

18. **Quem recebe o resultado** (process mining, visão de fora para dentro): perguntar quem recebe o que o processo
    entrega (cliente, outra área) e do que essa pessoa costuma reclamar. Hoje a Maia não pergunta isso, e a reclamação
    de quem recebe é muitas vezes o melhor sinal de onde o processo falha.
19. **Candidatos a automação** (process mining, "otimizar antes de automatizar"): a análise marcar, entre as etapas,
    as repetitivas e as que mais dão erro, como candidatas a automação depois de o processo ser corrigido. Pede campo
    novo na ficha ou um bloco na análise.
20. **Atalhos nas regras de negócio** (process mining): na entrevista de regras, perguntar o que as pessoas fazem na
    prática para contornar uma regra e quem deixa. É onde aparecem a exceção informal e a alçada que não está escrita.
21. **Maturidade do processo** (process mining, figura das cinco fases: ad hoc, básico, gerenciado, avançado,
    líder): uma nota de maturidade por processo no INCFlow. É produto, não entrevista.

## C. Não aproveitaria

- Workshop com post-its e equipamentos (Signavio, fundamentos): não cabe numa entrevista por voz.
- "Função não é cargo" (Signavio, fundamentos): na entrevista as pessoas dizem cargo ou área, e é isso que gravamos.
- Mineração de processos, monitoramento contínuo e painéis por função (Signavio, 5 etapas): dependem de dados de
  sistemas, outro tipo de produto.
- Mineração de processos a partir de dados de sistema (process mining): o INCFlow não tem acesso aos registros dos
  sistemas dos clientes. Seria um produto à parte.
- Formatos "se... então / senão" e pseudocódigo para escrever regra (Zeev e Alura): a frase simples serve melhor.

## Materiais lidos

- Zeev, "Regras de Negócio: o que são e como aplicar?" (virou a decisão 248).
- Alura, "O que são regras de negócio?" (virou a decisão 249).
- SAP Signavio, "Fundamentos do mapeamento de processos" (2025).
- SAP Signavio, "A comprehensive guide to process mining" (2025).
- SAP Signavio, "Guia de 5 etapas para alcançar a excelência em processos com o SAP Business AI" (2026).
