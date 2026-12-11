# draw.io — modo embed (referência para o Fluxi)

Fonte: documentação oficial (drawio.com/doc/faq/embed-mode e /configure-diagram-editor), consultada em 2026-09-29.

## Como o editor é carregado
iframe apontando para `https://embed.diagrams.net/` (o único domínio que aceita embed) com:

| Parâmetro | Uso no Fluxi |
|---|---|
| `embed=1` | obrigatório |
| `proto=json` | mensagens em JSON via `postMessage` |
| `configure=1` | o editor espera nossa configuração (biblioteca, cores) antes de iniciar |
| `libraries=1` | mostra o painel de formas (com a Biblioteca de Processos) |
| `noExitBtn=1` | sem botão "Sair": a tela do Fluxi controla a navegação |
| `spin=1` | spinner enquanto carrega |
| `lang=pt-br` | interface em português |
| `ui=fusion` | a interface Fusion do draw.io (decisão 221); sem ele, o modo embed abre na clássica |

## Sequência de mensagens
```
editor → {event:'configure'}
host   → {action:'configure', config:{...}}        (biblioteca, cores, estilos padrão)
editor → {event:'init'}
host   → {action:'load', xml, autosave:1, title, exportProtocol:true}
editor → {event:'load', modelBounds, checksum}
editor → {event:'autosave', xml}                    (a cada alteração)
editor → {event:'save', xml}                        (botão Salvar)
host   → {action:'export', format:'xmlsvg'|'png'}   (para POP e Notion)
editor → {event:'export', data:'data:...', xml}
```

## Configuração enviada (`configure`)
- **`libraries`**: a biblioteca `templates/drawio/biblioteca-estilos.xml` (formato `<mxlibrary>`), convertida para o formato `{title, entries:[{id, title, libs:[{title, data:[{xml,w,h}]}]}]}`. Carregada como "Biblioteca de Processos", aberta por padrão (`defaultLibraries`).
- **`defaultEdgeStyle`**: a seta principal da biblioteca (ortogonal, 1,5, `#12A3EB`, bolinha na saída e ponta cheia na chegada, Poppins).
- **`defaultVertexStyle`**: borda `#A9BCD0` de 1,5, texto `#52637A` e fonte Poppins, como a caixa de texto.
- **`customFonts`**: Poppins na lista de fontes do editor.
- **`customPresetColors`**: as cores da biblioteca (verde, vermelho, azul, amarelo, os cinza-azulados e o azul-escuro dos títulos).
- **`compressXml: false`**: o XML fica legível no banco, para indexar os nós (`fluxograma_nos`) e comparar revisões.
- **`css`**: ajustes visuais para combinar com o tema do Fluxi.

Sem a biblioteca do INCFlow (decisão 223, escolha de cada fluxograma), a configuração enviada é só `compressXml: false` e `defaultLibraries: 'general;bpmn'`: o painel mostra as formas do draw.io, sem estilos, cores nem fonte do INCFlow.

## Ações úteis
| Ação | Uso no Fluxi |
|---|---|
| `load` | abrir o XML da versão |
| `merge` | aplicar um ajuste da IA sem recarregar o editor (inserir/alterar elementos) |
| `export` `xmlsvg` | SVG com o diagrama embutido: imagem para o POP/Notion que continua editável |
| `export` `png` (`scale`, `border`) | imagem para o PDF do POP |
| `layout` (`horizontalFlow`…) | botão "Reorganizar layout" |
| `viewbox` / `fit` | "Ir para o 1º" alerta: centraliza o elemento problemático |
| `status`, `spinner`, `dialog` | mensagens do Fluxi dentro do editor ("Salvo", "Aplicando ajuste…") |
| `textContent` | texto do diagrama (busca e conferência com o POP) |

## Diff sync (para depois)
Com `diffSync:true` no `load`, o `autosave` passa a mandar só um **patch** (`u` atualizar, `i` inserir, `r` remover) e um **checksum**. Serve para edição simultânea por várias pessoas e para gravar menos dados. Em caso de checksum diferente, `resetDiff` ou `merge` ressincronizam. No MVP usamos o XML completo; diff sync entra com a colaboração em tempo real.

## Limitações e cuidados
- O editor roda no domínio da jgraph: o XML trafega pelo navegador do usuário, mas **não é salvo** por eles. Clientes que exigirem isolamento total → self-host (`jgraph/docker-drawio`), mesma API.
- `load` também aceita Mermaid e CSV, mas o Fluxi gera XML direto (decisão 8).
- O editor só funciona no navegador: no Next.js fica num componente `"use client"` com import dinâmico.
- Validar a origem (`event.origin === 'https://embed.diagrams.net'`) em toda mensagem recebida.
