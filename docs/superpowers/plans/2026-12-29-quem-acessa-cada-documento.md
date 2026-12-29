# Quem acessa cada documento: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** O administrador confere, em Controle de acesso, quem tem acesso a um POP, processo, área ou organização e por quê (aba "Documentos") e, depois, como os acessos de uma organização estão distribuídos (aba "Visão geral").

**Architecture:** A explicação de cada acesso passa a sair da mesma classe que decide o acesso (`Acesso`, em `lib/server/acesso.ts`), para as telas nunca dizerem algo diferente do que o servidor aplica. Uma leitura em lote monta o acesso de todas as pessoas com poucas idas ao banco. Um módulo novo (`lib/server/quem-acessa.ts`) usa as duas coisas e alimenta as duas abas, que são só de consulta.

**Tech Stack:** Next.js 16, TypeScript, React 19, Supabase (PostgREST), Node 22 para os testes, Playwright para as telas.

**Spec:** a conversa com o Rafael de 29/12/2026, resumida em "Decisões", e as propostas em imagem A e C. Regras de acesso: `docs/controle-de-acesso.md` (decisões 178 a 185 e 328).

## Decisões

Do Rafael, em 29/12/2026:

1. **As duas telas são só de consulta.** Nenhuma muda acesso.
2. **A aba "Documentos" vem primeiro, a "Visão geral" depois.** Cada uma é uma entrega que pode ir para produção sozinha.
3. As propostas em imagem valem como desenho: ordem das abas (Pessoas, Documentos, Visão geral, Grupos, Papéis), a lista com papel e motivo, e a tabela de pessoas por áreas.

Minhas, para o Rafael rever:

1. **Administradores** aparecem na aba Documentos, com "Acessa tudo". Na Visão geral não aparecem, e uma nota diz isso.
2. **Arquivados não entram** na busca nem nas contagens.
3. **Quem só alcança uma parte** (um POP dentro do processo, um processo dentro da área) aparece no fim da lista, com a marca "Só parte" e a contagem. Quem confirma as regras de um processo, sem papel nele, entra aqui.
4. **Convite para conversa com a Maia não conta** como acesso ao documento: a pessoa só vê a própria conversa.
5. **Empate entre papel dado e atribuição** (Editor pelo grupo e também responsável pelo POP): a tela mostra o papel dado, que é o que fica quando a tarefa acaba.
6. **Filtro "Editam":** quem pode editar aquele documento. "Só leem": Colaborador e Leitor. "Só Biblioteca": Leitor da biblioteca.
7. **Na Visão geral, a casa mostra o papel da pessoa na área.** Exceções dentro da área (um POP com papel diferente) aparecem só no detalhe, ao clicar.
8. **Fora desta entrega:** a mesma lista dentro do popup "Acessos" de cada documento, exportar para Excel e guardar na URL o documento consultado.

## Global Constraints

- **Só administradores.** As quatro rotas novas têm regra `'admin'` e chamam `exigirAdmin()`. Total de rotas com regra: 121 depois da entrega 1, 123 depois da 2.
- **Só leitura.** Nenhuma rota nova grava. Nenhuma migração.
- **Uma fonte de verdade:** para toda pessoa e todo recurso, `explicar(tipo, id)?.papel ?? null` é igual a `papel(tipo, id)`. `papel()`, `pode()` e `visivel()` não mudam de comportamento.
- Toda consulta leva `.eq('tenant_id', TENANT_PADRAO)`.
- Textos em português, sem travessão, sem explicação que a tela já dá. Testes só com dados fictícios, sem nomes de pessoas reais.
- Reaproveitar as classes que existem (`cartao`, `segmented`, `avatar`, `campo-busca`, `pops-linhas`). CSS novo só para o chip do papel, a linha da lista e a tabela.
- Telas conferidas a 1280 e a 390 px, sem rolagem lateral da página.

## Review Focus

1. **Acesso restrito:** área, processo ou POP restrito corta a herança. A explicação não pode apontar um papel de cima que o restrito bloqueia. Tarefa 1.
2. **Acesso padrão como piso (decisão 183):** padrão mais específico não rebaixa quem herda um papel maior. A origem mostrada tem de ser a do papel que venceu. Tarefa 1.
3. **Papel que o código não conhece:** fecha o lugar. A pessoa aparece sem acesso, e a tela não quebra. Tarefa 1.
4. **Pessoa em vários grupos com papéis diferentes no mesmo lugar:** vale o maior, e a tela cita só os grupos que dão esse papel. Tarefa 1.
5. **Volume:** com 300 pessoas e 5.000 documentos, a resposta sai em poucas idas ao banco (paginadas de mil em mil) e sem uma consulta por pessoa. Tarefas 1 e 5.

## Arquivos

| Arquivo | Responsabilidade |
|---|---|
| `lib/server/acesso.ts` (modificar) | `explicar`, os grupos de cada concessão e a leitura em lote |
| `lib/server/quem-acessa.ts` (criar) | A lista de documentos, quem acessa um recurso, a visão geral e o detalhe da casa |
| `app/api/acessos/documentos/route.ts`, `app/api/acessos/quem/route.ts` (criar) | Rotas da aba Documentos |
| `app/api/acessos/visao/route.ts`, `app/api/acessos/visao/casa/route.ts` (criar) | Rotas da Visão geral |
| `lib/server/guarda.ts`, `lib/acessos.ts` (modificar) | Regras das rotas; tipos e chamadas do navegador |
| `components/acesso/ChipDoPapel.tsx`, `QuemAcessa.tsx`, `VisaoGeral.tsx` (criar) | O chip do papel e as duas abas |
| `app/app/pessoas/page.tsx`, `app/globals.css` (modificar) | As abas novas e o CSS |
| `scripts/biblioteca/acesso.mjs` (modificar), `scripts/biblioteca/quem-acessa.mjs` (criar) | Os testes |

---

## Entrega 1: aba "Documentos"

### Task 1: A explicação sai de quem decide

**Files:** Modify `lib/server/acesso.ts`. Test: `scripts/biblioteca/acesso.mjs`.

**Interfaces (Produces):**

```ts
export type Explicacao = {
  papel: Papel | null; // nulo: só confirma as regras do processo
  origem: 'admin' | 'individual' | 'grupo' | 'padrao' | 'atribuicao';
  /** O lugar em que o papel foi dado; nulo para administrador. */
  onde: { tipo: TipoDeRecurso; id: string } | null;
  /** Os grupos que dão o papel que venceu (origem 'grupo'). */
  grupos: string[];
  /** Origem 'atribuicao'. */
  motivo?: 'responsavel' | 'criador' | 'validador' | 'confirmador';
};
class Acesso { explicar(tipo: TipoDeRecurso, id: string | null | undefined): Explicacao | null }
/** O acesso de cada pessoa da lista, com uma leitura só da estrutura e das concessões. */
export async function acessosDeTodos(pessoas: Pessoa[]): Promise<Map<string, Acesso>>
```

- A entrada de `Concessoes` ganha `grupos?: [string, Papel][]` (os grupos da pessoa com papel ali, fora o padrão), preenchida em `receber`.
- `concessoesDe` e `acessosDeTodos` montam as concessões com a mesma função pura, extraída de `concessoesDe`: `montarConcessoes(individuais, dosGrupos, doPadrao: Set<string>): Concessoes`.
- `acessosDeTodos` lê `acessos`, `grupo_pessoas` e `grupos` inteiros, em páginas de mil, e não guarda nada em memória entre pedidos.

- [ ] **Step 1: Testes que falham**, em `acesso.mjs`, com a estrutura fictícia que o arquivo já tem:
  - individual na organização: `{ papel: 'leitor', origem: 'individual', onde: organização, grupos: [] }` para o POP de baixo;
  - grupo na área e individual no processo: vale o do processo, com `onde` no processo;
  - dois grupos no mesmo lugar, Leitor e Editor: `papel: 'editor'`, `grupos` só com o segundo;
  - padrão Leitor na organização e Gestor individual na organização, padrão Leitor da biblioteca na área: `papel: 'gestor'`, `origem: 'individual'`, `onde` na organização (o piso da decisão 183);
  - processo restrito: `explicar` do POP dele é nulo para quem só tem papel na área; área restrita, idem;
  - responsável pelo POP sem outro papel: `{ papel: 'editor', origem: 'atribuicao', motivo: 'responsavel', onde: o POP }`; validador: `'leitor'`, `'validador'`; quem criou e é Colaborador: `'editor'`, `'criador'`;
  - Editor pelo grupo e também responsável: `origem: 'grupo'` (empate fica com o papel dado);
  - confirmador das regras sem papel: `explicar('processo')` devolve `{ papel: null, origem: 'atribuicao', motivo: 'confirmador' }`, e `explicar('pop')` dele é nulo;
  - papel desconhecido individual: nulo, sem herdar; administrador: `{ papel: 'gestor', origem: 'admin', onde: null }`;
  - **a regra geral:** 2.000 situações sorteadas com semente fixa (estrutura com restritos, concessões individuais, de grupo e padrão em qualquer nível, atribuições): para todo recurso, `explicar(t, id)?.papel ?? null === papel(t, id)`. A conferência conta quantas tiveram papel, para não passar vazia;
  - `acessosDeTodos`, com banco de mentira: para três pessoas, o mesmo `papel` e a mesma `explicar` de `acessoDe` em todos os recursos; lê cada tabela uma vez; 2.500 linhas em `acessos` vêm em três páginas.
- [ ] **Step 2: Rodar e ver falhar:** `npm run -s testar:biblioteca -- acesso`. Esperado: falha em `explicar is not a function`.
- [ ] **Step 3: Implementar.** `explicar` usa `subir` (que já diz o nível e se é individual) e acha o id do lugar subindo pela estrutura. `papel()` não é reescrita.
- [ ] **Step 4: Rodar tudo:** `npm run -s testar:biblioteca`, `npm run -s lint`. Esperado: tudo certo, com as conferências novas somadas às 587.
- [ ] **Step 5: Commit.**

### Task 2: Quem acessa um recurso, no servidor

**Files:** Create `lib/server/quem-acessa.ts`, `app/api/acessos/documentos/route.ts`, `app/api/acessos/quem/route.ts`, `scripts/biblioteca/quem-acessa.mjs`. Modify `lib/server/guarda.ts`, `lib/acessos.ts`.

**Interfaces:**
- Consumes: `acessosDeTodos`, `Acesso.explicar`, `Acesso.papel`, `Acesso.confirma` (Tarefa 1).
- Produces:

```ts
export type DocumentoParaBusca = { tipo: TipoDeRecurso; id: string; nome: string; caminho: string; codigo: string | null; identificacao: string | null };
export async function documentos(): Promise<DocumentoParaBusca[]>

export type LinhaDeQuemAcessa = {
  id: string; nome: string; email: string;
  papel: Papel | null;
  alcance: 'admin' | 'total' | 'parte';
  edita: boolean;
  /** "Grupo Compras", "Papel individual", "Acesso padrão", "Responsável pela criação", "Acessa tudo". */
  detalhe: string;
  /** "na área Compras", "neste POP"; vazio para administrador. */
  onde: string;
};
export async function quemAcessa(tipo: TipoDeRecurso, id: string): Promise<{ recurso: { tipo: TipoDeRecurso; id: string; nome: string; caminho: string; restrito: boolean }; pessoas: LinhaDeQuemAcessa[] }>
```

- Rotas: `GET /api/acessos/documentos` e `GET /api/acessos/quem?recurso=pop&id=<uuid>`, as duas `'admin'`. Recurso ou id inválido: 400. Recurso que não existe ou está arquivado: 404, com a mesma frase de `doRecurso` ("POP não encontrado").
- Textos de `detalhe`: "Acessa tudo"; "Papel individual"; "Grupo X" ou "Grupos X e Y"; "Acesso padrão"; "Responsável pela criação"; "Criou o POP"; "Valida o POP"; "Confirma as regras". Para `alcance: 'parte'`: "2 POPs", "1 processo" ou "1 processo e 2 POPs", com `onde` "daqui".
- Textos de `onde`: "nesta organização", "nesta área", "neste processo", "neste POP" quando o papel foi dado no próprio recurso; senão "na organização X", "na área X", "no processo X".
- Ordem: administradores, depois do maior papel para o menor, depois "Só parte"; dentro de cada grupo, por nome.
- Contagem de "parte": processos de dentro em que a pessoa tem papel ou confirma as regras, mais os POPs com papel cujo processo não entrou na conta.

- [ ] **Step 1: Teste que falha**, em `quem-acessa.mjs`, com banco de mentira (organização, duas áreas, uma restrita, processos e POPs, um arquivado; seis pessoas; dois grupos e o padrão):
  - `documentos()`: traz os quatro tipos com o caminho ("Empresa › Compras › Processo"), sem o arquivado e sem o POP de processo arquivado; toda consulta filtra o cliente;
  - `quemAcessa('pop')`: uma linha por pessoa com acesso, cada uma com papel, detalhe e onde certos, na ordem certa; quem não tem acesso não aparece; o grupo vem aberto em pessoas;
  - POP em processo restrito: só quem está na lista dele e quem tem atribuição;
  - `quemAcessa('processo')`: quem só tem um POP dele aparece com `alcance: 'parte'` e "1 POP"; o confirmador, com "Confirma as regras"; a convidada para conversa com a Maia não aparece;
  - `quemAcessa('area')` e `('organizacao')`: as contagens de parte sem contar duas vezes;
  - cada linha bate com `acessoDe` da mesma pessoa: mesmo `papel`, e `edita` igual a `pode(tipo, id, 'editar')`;
  - as rotas: 400 para recurso inválido e id que não é uuid, 404 para o que não existe, e a regra `'admin'` nas duas (`regraDe`);
  - nenhuma escrita no banco de mentira.
- [ ] **Step 2: Rodar e ver falhar:** `npm run -s testar:biblioteca -- quem-acessa`.
- [ ] **Step 3: Implementar.** Tipos e chamadas no navegador em `lib/acessos.ts`: `listarDocumentos()` e `quemAcessa(recurso, id)`.
- [ ] **Step 4: Rodar tudo**, mais `node scripts/conferir-regras-de-acesso.mjs`. Esperado: 121 rotas com regra.
- [ ] **Step 5: Commit.**

### Task 3: A aba "Documentos"

**Files:** Create `components/acesso/ChipDoPapel.tsx`, `components/acesso/QuemAcessa.tsx`. Modify `app/app/pessoas/page.tsx`, `app/globals.css`.

**Interfaces:**
- `ChipDoPapel({ papel }: { papel: Papel | 'admin' | 'parte' })`: Administrador, Gestor, Editor, Colaborador, Leitor, Biblioteca, Só parte. Do mais forte ao mais leve: fundo escuro, índigo cheio, índigo claro, borda índigo, cinza, borda cinza. O nome vai sempre escrito: a cor não é a única pista.
- `QuemAcessa()`: a aba inteira. Busca com sugestões, cabeçalho do documento, filtros e lista.

Comportamento:
- **Busca:** campo com o texto "Buscar POP, processo, área ou organização". Acha por nome, código e identificação, sem depender de acento. Mostra até 8 sugestões, com o caminho e o tipo. Setas percorrem, Enter escolhe, Esc fecha, como no `SeletorDePessoa`. O "x" limpa.
- **Antes de escolher:** só o campo. Sem resultado: "Nenhum documento com “x”.".
- **Depois de escolher:** nome, tipo e caminho; filtros "Todas", "Editam", "Só leem", "Só Biblioteca" e, se houver, "Só parte", cada um com a contagem; a lista com avatar, nome, e-mail, chip e motivo em duas linhas.
- **Ninguém no filtro:** "Ninguém neste filtro.". Erro ao carregar: a mensagem do servidor, com `role="alert"`.
- **Abas:** Pessoas, Documentos, Visão geral (só na entrega 2), Grupos, Papéis. No celular a fileira rola para o lado, sem cortar os nomes.
- **Celular:** o chip vai para a direita do nome e o motivo para a linha de baixo.

- [ ] **Step 1: Roteiro de tela que falha** (1280 e 390 px, com as rotas respondidas por dados fictícios):
  - a aba existe, na ordem certa, e abre;
  - a busca acha por nome sem acento, por código e por identificação; o teclado escolhe; Esc fecha; o "x" limpa;
  - a lista mostra as linhas e os textos exatos do servidor; cada chip tem o nome e a classe do papel;
  - cada filtro mostra a contagem certa e só as linhas dele; "Só parte" só aparece quando há;
  - os estados: sem resultado, ninguém no filtro, erro do servidor;
  - nenhuma chamada de escrita sai da tela;
  - a aba Pessoas, a de Grupos e a de Papéis continuam como antes;
  - sem rolagem lateral e sem erro de script.
- [ ] **Step 2: Ver falhar, implementar, ver passar e olhar as capturas** ao lado da proposta A.
- [ ] **Step 3: Commit.**

### Task 4: Conferência e envio da entrega 1

- [ ] `npm run -s testar:biblioteca`, `npm run -s lint`, regras (121) e `next build`.
- [ ] **Dados reais, só leitura,** com um roteiro temporário fora do repositório, sem mostrar nomes:
  - para toda pessoa e todo recurso, `explicar(...)?.papel ?? null === papel(...)`;
  - para todo POP, processo, área e organização, as pessoas de `quemAcessa` são as mesmas que `acessoDe`, pessoa por pessoa, diz que têm papel;
  - o tempo de `quemAcessa` no maior recurso.
- [ ] Um agente revisor lê a entrega; corrigir o que for importante, cada correção com teste que falhou antes.
- [ ] Decisão 334 em `docs/decisoes.md`, `docs/controle-de-acesso.md` ("Onde se gerencia" e a tabela "Como está feito") e a descrição do PR. Commit e envio.

---

## Entrega 2: aba "Visão geral"

### Task 5: A visão geral, no servidor

**Files:** Modify `lib/server/quem-acessa.ts`, `lib/server/guarda.ts`, `lib/acessos.ts`, `scripts/biblioteca/quem-acessa.mjs`. Create `app/api/acessos/visao/route.ts`, `app/api/acessos/visao/casa/route.ts`.

**Interfaces (Produces):**

```ts
type Ref = { id: string; nome: string };
export type Casa = { papel: Papel } | { parte: { processos: number; pops: number } };
export async function visaoGeral(org?: string | null): Promise<{
  organizacoes: Ref[];
  organizacao: Ref | null; // a pedida ou, sem pedido válido, a primeira por nome
  areas: Ref[];            // por nome
  /** Todas as pessoas que não são administradoras, por nome; sem acesso em uma área, a área não vem em `casas`. */
  pessoas: { id: string; nome: string; email: string; casas: Record<string, Casa> }[];
  administradores: number;
}>
export async function detalheDaCasa(pessoaId: string, areaId: string): Promise<{
  pessoa: Ref; area: Ref;
  /** O papel na área e de onde vem; nulo quando a pessoa só tem itens de dentro. */
  naArea: { papel: Papel; detalhe: string; onde: string } | null;
  /** Processos e POPs da área em que a pessoa tem um acesso próprio dali (dado no item ou por atribuição). */
  itens: { tipo: 'processo' | 'pop'; id: string; nome: string; papel: Papel | null; detalhe: string }[];
}>
```

- Rotas: `GET /api/acessos/visao?org=<uuid>` e `GET /api/acessos/visao/casa?pessoa=<uuid>&area=<uuid>`, as duas `'admin'`.
- A casa segue a mesma conta de "parte" da Tarefa 2. Os textos de `detalhe` e `onde` são os mesmos.

- [ ] **Step 1: Testes que falham**, no mesmo banco de mentira da Tarefa 2:
  - cada casa bate com `quemAcessa('area', id)` da mesma área: mesmo papel ou mesma contagem de parte;
  - pessoa sem nada vem com `casas` vazio; administrador não vem, e `administradores` conta;
  - organização pedida que não existe: a primeira por nome; sem organizações: tudo vazio;
  - área restrita: quem só herda da organização fica sem casa nela;
  - `detalheDaCasa`: o papel na área com a origem; os itens com exceção e com atribuição; pessoa ou área que não existe: 404;
  - a visão inteira lê cada tabela uma vez, sem uma consulta por pessoa;
  - as regras das duas rotas e nenhuma escrita.
- [ ] **Step 2: Ver falhar, implementar, rodar tudo** (regras: 123) **e commit.**

### Task 6: A aba "Visão geral"

**Files:** Create `components/acesso/VisaoGeral.tsx`. Modify `app/app/pessoas/page.tsx`, `app/globals.css`.

Comportamento:
- **No computador:** tabela com as pessoas nas linhas e as áreas nas colunas. A casa mostra o chip do papel, ou "2 POPs", "1 processo", ou um ponto discreto quando não há acesso. Escolha da organização em cima, só com mais de uma. Campo "Buscar pessoa" filtra as linhas.
- **Clique numa casa com acesso:** abre um painel ao lado dela com "Fulano em Compras", o papel e o motivo, e a lista dos itens. Esc e clique fora fecham. A casa é um botão, com nome para leitor de tela ("Fulano em Compras: Editor").
- **Com muitas áreas:** a tabela rola para o lado dentro do cartão, com a coluna das pessoas presa. A página não rola.
- **No celular:** escolhe a organização e a área, e vê a lista de pessoas com acesso ali, com o mesmo chip. O toque abre o mesmo detalhe, embaixo da linha.
- **Rodapé:** "2 POPs: só esses itens da área", o ponto como "Sem acesso" e "Administradores acessam tudo e não aparecem aqui.".

- [ ] **Step 1: Roteiro de tela que falha** (1280 e 390 px): as casas certas para cada pessoa; a troca de organização; a busca de pessoa; o detalhe abre com os textos do servidor, fecha com Esc e com clique fora, e funciona pelo teclado; 14 áreas rolam dentro do cartão com a coluna presa; no celular, a lista por área; erro do servidor avisa; nenhuma escrita; sem rolagem lateral da página e sem erro de script.
- [ ] **Step 2: Ver falhar, implementar, ver passar e olhar as capturas** ao lado da proposta C.
- [ ] **Step 3: Commit.**

### Task 7: Conferência final e documentação

- [ ] `npm run -s testar:biblioteca`, `npm run -s lint`, regras (123) e `next build`; o roteiro de telas da entrega 1 de novo.
- [ ] **Dados reais, só leitura:** cada casa da visão geral bate com `quemAcessa` da área; o tempo da visão da organização maior.
- [ ] Um agente revisor lê a entrega 2; corrigir o que for importante.
- [ ] Completar a decisão 334 em `docs/decisoes.md`, `docs/controle-de-acesso.md` e o PR. Commit e envio.
