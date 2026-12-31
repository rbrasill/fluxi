# Fluxi — Fluxograma (draw.io)

- Biblioteca de estilos: [`templates/drawio/biblioteca-estilos.xml`](../templates/drawio/biblioteca-estilos.xml)

## Abordagem

Geração do XML do draw.io direto (não Mermaid), em duas camadas:

1. **IA (Claude Opus 5.6, esforço alto; decisões 255 e 283; a variável `INCFLOW_MODELO_FLUXO` troca o modelo)** devolve apenas a estrutura semântica do fluxo em JSON: raias, nós (tipo + texto + raia), conexões (com rótulo) e anotações. O material de entrada é uma descrição, a transcrição ou o áudio de uma reunião, ou as conversas com a Maia sobre o processo (decisão 63).
2. **Código (`lib/fluxo/gerar-xml.ts`)** converte a estrutura em XML: aplica o estilo exato da biblioteca para cada tipo (`lib/fluxo/estilos.ts`), calcula posições e roteia as setas.

A IA não gera estilos nem coordenadas. As descrições (tooltips) da biblioteca entram no prompt como glossário de quando usar cada elemento (`lib/server/ia.ts`). O layout gerado é um rascunho organizado; o usuário refina no editor embutido.

## Layout automático (raias horizontais)

1. **Laços:** uma busca em profundidade a partir do início separa as setas de volta (ex.: "Não → corrigir e reenviar"). O resto vira um fluxo da esquerda para a direita.
2. **Colunas:** cada nó fica na coluna da **maior** distância desde o início. Assim toda seta de ida aponta para a direita, e uma junção fica depois de todos os caminhos que chegam nela. Nó sem entrada (ex.: link de outro processo) fica logo antes de quem ele alimenta.
3. **Trilhas:** dentro da raia, cada nó ocupa uma trilha (linha). O nó herda a trilha do antecessor na mesma raia; se ela estiver ocupada, desce para a próxima livre. O caminho principal segue reto e os desvios descem. A anotação reserva a célula logo abaixo do nó.
4. **Setas (decisão 258):** cada seta tem a sua saída, o seu caminho e a sua chegada. Duas setas nunca dividem um trecho de linha, e cada ponta de um nó (direita, cima e baixo na saída; esquerda, cima e baixo na chegada) serve a uma seta só. Para cada seta o gerador monta os caminhos possíveis (reto; em L; pelo corredor entre colunas; pelo canal entre trilhas) e fica com o de menor custo: menos dobras, nenhuma caixa no meio, sem encostar e sem cruzar as setas já traçadas. As saídas das decisões escolhem primeiro, depois as setas mais curtas; os retornos (laços), por último, saindo por baixo. Para as setas que chegam no mesmo nó ou saem do mesmo nó, todas as ordens de escolha são testadas e vale a de menor custo total. Só quando um nó tem mais setas do que pontas (um paralelo com cinco saídas, uma junção com quatro chegadas) alguma ponta é dividida: primeiro entre chegadas, que é o que menos atrapalha.
5. **Gateway:** o losango mostra o tipo: simples na condicional de sim ou não; com "X" na escolha entre alternativas (as saídas levam o nome de cada uma); "+" no paralelo; círculo no inclusivo; pentágono no círculo duplo no baseado em evento. Cada saída usa uma ponta: a que segue reto, a direita; a que sobe, a de cima; a que desce, a de baixo. O rótulo fica no primeiro trecho da própria seta: "Sim"/"Não" (Indicador de Caminho da biblioteca) e as caixas de "Evento ocorrido" vão sobre a linha; a condição escrita, ao lado dela. O corredor depois de um nó com saída rotulada alarga para o rótulo caber antes da primeira dobra. O losango com "X" e o do pentágono levam também uma legenda curta, pequena e cinza, num canto livre ("Apenas um caminho é seguido", "Vale o evento que ocorrer primeiro"). **A pergunta** é um texto à parte (a "Condição do gateway" da biblioteca), filho do losango: acompanha quando o losango é arrastado e pode ser movida sozinha. Fica centralizada acima; se uma seta usa a ponta de cima ou algo ocupa o lugar, vai para o canto mais livre (acima ou abaixo, à esquerda ou à direita), conferido contra as setas, as caixas, os rótulos e as outras perguntas. **Toda decisão gerada pela Maia tem pelo menos duas saídas (decisão 259):** a etapa que só vale em parte dos casos ganha uma saída que passa por ela e outra que segue direto; decisão com caminho não explicado não é desenhada. Depois da geração o servidor confere (`lib/fluxo/conferir.ts`) e, se alguma decisão ficou com um caminho só, o editor abre com um aviso que traz a pergunta dela.

**Refazer no padrão INC** (menu Reorganizar do editor): nos fluxogramas gerados pela IA, monta o diagrama de novo a partir da estrutura original guardada (`fluxogramas.schema`). Pede confirmação, porque descarta as mudanças feitas à mão. As opções "Fluxo horizontal/vertical" são os layouts do próprio draw.io e não respeitam as raias.

## Estrutura do diagrama

- **Cabeçalho:** logo do tenant, nome do processo, descrição curta, caixa com o código do processo, botão "Acessar Documentação" (link para o POP) e selo de versão ("Atual").
- **Raias (pools horizontais):** uma por **área** ou papel que executa atividades, sem cabeçalho, de cantos arredondados e com a etiqueta azul da área no canto (como na biblioteca). No desenho gerado pela Maia, nome de pessoa não entra em raia, nó nem rótulo: vale o cargo, o papel ou a área (decisão 259).
- **Tarefas:** retângulo arredondado branco, borda `#A9BCD0`. Pode levar etiqueta de responsável quando executada por outra área dentro da raia.
- **Anotações:** não entram em nenhum fluxograma gerado pela Maia (decisões 253 e 258); no fluxograma importado, caixas de apoio ligadas por linha tracejada (ex.: "Análise — Retorno entre 45 minutos e 3 horas"), alertas (ex.: "Obrigatório anexar tela...") e logos de sistemas utilizados (ex.: CV CRM).
- **Conectores:** ortogonais; sólidos e tracejados.

## Catálogo de elementos (biblioteca)

| Tipo (JSON) | Elemento | Cores (fundo / borda / texto) |
|---|---|---|
| `inicio` | Início ("Início" no círculo; o gatilho escrito embaixo) | verde: `#E7F6EE` / `#1EA65A` / `#178A4A` |
| `inicio_mensagem` | Início por mensagem | verde |
| `inicio_condicional` | Início condicional | verde |
| `inicio_paralelo` | Início paralelo múltiplo (só começa quando todos os eventos aconteceram) | verde |
| `fim` | Fim ("Fim" no círculo de borda grossa; o resultado embaixo) | vermelho: `#FDEDED` / `#E5484D` / `#D3383E` |
| `link_saida` | Link (saída): continua em outro processo | azul: `#E6F6FE` / `#12A3EB` / `#0B86C6` |
| `link_entrada` | Link (entrada): iniciado em outro processo | azul |
| `tarefa` | Caixa de texto (retângulo arredondado) | `#FFFFFF` / `#A9BCD0` / `#52637A` |
| `gateway_exclusivo` | Gateway condicional (losango simples, saídas "Sim"/"Não") ou Gateway exclusivo (com "X", saídas com o nome das alternativas), conforme os rótulos das saídas (decisão 258) | amarelo: `#FFF8E3` / `#F2BE22` |
| `gateway_paralelo` | Gateway paralelo | amarelo |
| `gateway_inclusivo` | Gateway inclusivo | amarelo |
| `gateway_evento` | Gateway baseado em evento | amarelo |
| rótulo `Sim` / `Não` | Caminho "Sim" / Caminho "Não" | verde / vermelho |
| saída do gateway de evento | Evento ocorrido (as três caixas, alternadas) | azul, amarelo e neutro (`#FFFFFF` / `#A9BCD0` / `#7B8CA4`) |
| outra condição na saída | texto preso à seta | `#52637A` |
| `raia` | Swimlane de cantos arredondados + etiqueta da área | borda `#A9BCD0`, etiqueta `#12A3EB` com texto branco |
| `conexao` | Seta principal (1,5; bolinha na saída, ponta cheia na chegada) | `#12A3EB` |
| retorno (laço) | Seta secundária | `#A9BCD0` |
| pergunta do gateway | Condição do gateway: texto à parte, filho do losango (decisão 258) | `#1F1D5C` |
| `nota` | Caixa de texto, ligada por linha tracejada | `#FFFFFF` / `#A9BCD0` / `#52637A` |
| `alerta` | Alerta, com o triângulo de atenção | `#FFF8E3` / `#F2BE22` / `#7A5C00` |

Toda a biblioteca usa a fonte **Poppins** (carregada do Google Fonts pelo draw.io). Elementos da biblioteca que o gerador não usa, mas que ficam à mão no editor: Código do processo, Label de texto e Caixa de diálogo.

## Schema de extração (proposta)

```ts
const FluxoSchema = z.object({
  raias: z.array(z.object({ id: z.string(), area: z.string() })),
  nos: z.array(z.object({
    id: z.string(),
    tipo: z.enum([
      'inicio', 'inicio_mensagem', 'inicio_condicional', 'inicio_paralelo', 'fim',
      'link_entrada', 'link_saida', 'tarefa',
      'gateway_exclusivo', 'gateway_paralelo', 'gateway_inclusivo', 'gateway_evento',
    ]),
    raia: z.string(),
    texto: z.string(),
    responsavel: z.string().optional(),       // etiqueta quando executado por outra área
    procedimento: z.string().optional(),      // liga ao procedimento do POP
  })),
  conexoes: z.array(z.object({
    de: z.string(),
    para: z.string(),
    rotulo: z.string().optional(),            // "Sim", "Não", "Aprovar", "Pendência"...
  })),
  anotacoes: z.array(z.object({
    no: z.string(),
    tipo: z.enum(['nota', 'alerta']),
    titulo: z.string().optional(),
    texto: z.string(),
  })).optional(),
})
```

## Observações de formato

- Arquivo `mxfile` não comprimido, página A3 paisagem (1654×1169).
- Tarefas: `rounded=1`, `arcSize=16`, fonte Calibri 12. Alertas: `fillColor=#ffe6cc`, `strokeColor=#d79b00`. Anotações ligadas às tarefas por conector tracejado rosa `#FF3399`; fluxo principal com conector sólido ortogonal.
- **Imagens embutidas em base64** no XML aumentam muito o arquivo. No Fluxi, preferir referenciar as imagens por URL do storage.
- **Link "Acessar Documentação"** aponta para a documentação do processo: o código do processo é a chave que liga o fluxograma ao POP (e, no futuro, ao Notion).

## Edição e revisão (obrigatório)
A transcrição e a extração da IA podem errar, então **todo fluxograma gerado é um rascunho editável** antes de ser publicado.
- **Editor visual completo:** o draw.io embed (`embed.diagrams.net`) abre o XML gerado com a biblioteca de estilos BPMN carregada. O usuário move, cria e apaga elementos, reconecta setas e troca raias.
- **Ajuste por instrução:** o usuário descreve a mudança em texto ("a aprovação é do Jurídico, não do Financeiro") e a IA altera o **FluxoSchema** (não o XML). O código regera o diagrama, que volta para o editor para revisão.
- **Rastreio da transcrição:** ao selecionar uma tarefa, o painel mostra o trecho da transcrição (e o áudio, via `trechoAudio`) que a originou, para conferir se a IA entendeu certo.
- **Alertas de consistência** antes de publicar: gateway sem saída "Sim"/"Não", tarefa sem conexão, raia vazia, fluxo sem início ou fim.
- **Versões:** cada salvamento gera uma versão (XML + autor + data). Dá para comparar e restaurar. Publicar congela a versão e atualiza o POP e o Notion.
- **Edição manual preservada:** depois de uma edição manual no draw.io, o XML passa a ser a fonte da verdade. Um novo ajuste por instrução avisa que vai regerar o layout, e o usuário escolhe se aplica.
- **Sincronia com o POP:** renomear ou criar tarefas no fluxograma sugere a mesma mudança nos passos do POP, e o contrário também (o usuário confirma).

## Definições

- **Código do processo:** formato `XXXX-XXXX` (ver `docs/modelo-pop.md`).
- **Cores das raias:** fixas por área. Cada área recebe uma cor ao ser cadastrada no tenant, e essa cor se mantém em todos os fluxogramas.
- **Logos de sistemas:** não haverá cadastro de sistemas nem logos de sistemas nos fluxogramas gerados.
- **Fonte da verdade dos estilos:** a biblioteca (`biblioteca-estilos.xml`). Tarefas com borda `#A9BCD0` e conectores `#12A3EB` (decisão 62).
