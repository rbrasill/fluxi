# Biblioteca, etapa 1 (Leitura): plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Colocar no ar a Biblioteca em `/biblioteca`: início, área, processo, POP e busca por nome, só com login e só com a versão publicada.

**Architecture:** As regras ficam em módulos puros (`lib/biblioteca/`), testados por um roteiro guardado no repositório. O servidor (`lib/server/biblioteca.ts`) lê as cópias publicadas do banco e chama esses módulos; as rotas `/api/biblioteca/*` entram na tabela de regras do porteiro com a exigência nova `consultar`. As telas são componentes de cliente em `app/biblioteca/`, com o estilo do protótipo num arquivo próprio.

**Tech Stack:** Next.js 16 (App Router), TypeScript, Supabase (PostgREST), Node 22 para o roteiro de teste, Playwright para as conferências de tela.

**Spec:** `docs/superpowers/specs/2026-12-28-biblioteca-design.md`. Referência visual: `docs/design/biblioteca/` (`python3 docs/design/biblioteca/montar.py` gera o HTML).

Este plano cobre só a etapa 1 do desenho. As etapas 2 (busca completa), 3 (Leitor da biblioteca e entrada) e 4 (ícone da área) ganham cada uma o seu plano.

## Global Constraints

- Nenhuma rota da biblioteca lê campo de trabalho: descrição, etapas, fluxograma, objetivo, passos, imagens e arquivos vêm de `processos.publicacao`, `processos.publicacao_svg` e `pops.publicacao`. Do cadastro atual só vêm os nomes de organização, área e do processo ainda não publicado.
- Quem não pode consultar o documento recebe 404, com a mesma mensagem de "não encontrado".
- Rota nova de API precisa de regra em `lib/server/guarda.ts`, numa linha só. `node scripts/conferir-regras-de-acesso.mjs` precisa terminar com "tudo certo".
- Toda consulta ao banco por id leva `.eq('tenant_id', TENANT_PADRAO)`.
- Sem migração nesta etapa.
- O estilo da biblioteca fica em `app/biblioteca/biblioteca.css`, com todo seletor debaixo de `.bib` (ou `:root:has(.bib)`). Nada em `app/globals.css` muda.
- Textos da interface em português, com os termos do INCFlow ("Quem executa", "Onde acontece", "Identificação"). Sem travessão em texto de tela ou de documentação.
- Nenhum nome de pessoa em exemplo ou teste. Testes só com dados fictícios.
- Nada é publicado pela biblioteca. Ela só lê.
- Commits pequenos, um por tarefa, com a atribuição pedida pela sessão.

## Review Focus

1. **POP publicado de processo não publicado** (21 de 32 hoje): o POP abre, e a página do processo mostra só o nome, a área, o aviso e os POPs. Teste na tarefa 2 e conferência de tela na tarefa 8.
2. **Rascunho diferente do publicado** (nome ou descrição mudados depois de publicar): a biblioteca mostra o publicado. Teste na tarefa 2.
3. **Publicação antiga, sem `versao`, `etapas` ou `conexoes`:** a página abre sem esses dados e sem erro. Teste na tarefa 3.
4. **Referência no texto a um documento que a pessoa não vê ou que não está publicado:** vira texto, sem link e sem o nome atual do destino. Teste na tarefa 3.
5. **Link de imagem vencido com a página aberta há mais de duas horas:** a página pede o POP de novo, uma vez, e a imagem volta. Conferência de tela na tarefa 9.

## Como conferir

- **Roteiro guardado:** `npm run testar:biblioteca`. Termina com `tudo certo: N conferências` ou sai com código 1.
- **Telas:** fora do repositório, como nas outras entregas. `npx next dev -p 3007` e um roteiro do Playwright que responde às rotas `/api/auth/eu` e `/api/biblioteca*` com dados fictícios (os de `docs/design/biblioteca/exemplo/dados.json`, convertidos para os tipos da tarefa 2). Larguras 1280 e 390. Toda tela confere: título no `h1`, `document.documentElement.scrollWidth <= innerWidth`, nenhum erro de script.
- **Com dados reais, só leitura:** antes de entregar, abrir as telas no servidor local ligado ao banco e comparar com as páginas públicas de hoje. As capturas ficam fora do repositório.

---

### Task 1: Exigência `consultar` no controle de acesso e o roteiro de teste

**Files:**
- Modify: `lib/server/acesso.ts` (tipo `Exigencia`, classe `Acesso`, tabela `NEGADO`)
- Create: `scripts/testar-biblioteca.mjs`
- Modify: `package.json` (script `testar:biblioteca`)

**Interfaces:**
- Produces: `Exigencia` passa a incluir `'consultar'`. `Acesso.consulta(tipo: 'processo' | 'pop', id: string | null | undefined): boolean`. `acesso.exigir(recurso, id, 'consultar')` lança `ErroApi` 404 quando `consulta` é falso.
- Produces, no roteiro: `confere(nome: string, ok: boolean, detalhe?: unknown)` e o final `tudo certo: N conferências`.

- [ ] **Step 1: Criar o roteiro com o carregador e o teste que falha**

`package.json`:
```json
"testar:biblioteca": "node --conditions=react-server --experimental-transform-types --disable-warning=ExperimentalWarning --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/testar-biblioteca.mjs"
```

O roteiro registra um `resolve` (com `register('data:text/javascript,…')`, como `scripts/testar-importador.mjs`) que: troca `@/x` pela raiz do repositório; para caminho sem extensão tenta `.ts`, `.tsx` e `/index.ts`; troca `next/server` e `next/headers` por `next/server.js` e `next/headers.js`. Depois:

```js
const O1 = '10000000-0000-4000-8000-000000000001', A1 = '20000000-0000-4000-8000-000000000001', A2 = '20000000-0000-4000-8000-000000000002';
const P1 = '30000000-0000-4000-8000-000000000001', P2 = '30000000-0000-4000-8000-000000000002', P3 = '30000000-0000-4000-8000-000000000003';
const Q1 = '40000000-0000-4000-8000-000000000001', Q2 = '40000000-0000-4000-8000-000000000002', Q3 = '40000000-0000-4000-8000-000000000003';
const EU = '50000000-0000-4000-8000-000000000001';
// O1 > A1 > P1 (Q1), P2 restrito (Q2); O1 > A2 restrita > P3 (Q3)
const estrutura = () => ({
  areas: new Map([[A1, { organizacao_id: O1, restrito: false }], [A2, { organizacao_id: O1, restrito: true }]]),
  processos: new Map([[P1, { area_id: A1, restrito: false, confirmador: null }], [P2, { area_id: A1, restrito: true, confirmador: null }], [P3, { area_id: A2, restrito: false, confirmador: null }]]),
  pops: new Map([[Q1, { processo_id: P1, restrito: false, responsavel: null, validador: null, criador: null }], [Q2, { processo_id: P2, restrito: false, responsavel: EU, validador: null, criador: null }], [Q3, { processo_id: P3, restrito: false, responsavel: null, validador: null, criador: null }]]),
  areasDaOrganizacao: new Map([[O1, [A1, A2]]]), processosDaArea: new Map([[A1, [P1, P2]], [A2, [P3]]]), popsDoProcesso: new Map([[P1, [Q1]], [P2, [Q2]], [P3, [Q3]]]), popComoNivel: true,
});
const { Acesso } = await import('../lib/server/acesso.ts');
const pessoa = { id: EU, nome: 'Pessoa de teste', email: 'teste@exemplo.com', nivel: 'comum' };
const leitor = new Acesso(pessoa, true, estrutura(), new Map([[`organizacao:${O1}`, { individual: null, grupo: null, padrao: 'leitor' }]]));
confere('padrão na organização: consulta o processo e o POP', leitor.consulta('processo', P1) && leitor.consulta('pop', Q1));
confere('processo restrito: não consulta o processo por papel, mas consulta pelo POP atribuído', leitor.papel('processo', P2) === null && leitor.consulta('processo', P2) && leitor.consulta('pop', Q2));
confere('área restrita: não consulta nada dela', !leitor.consulta('processo', P3) && !leitor.consulta('pop', Q3));
const semNada = new Acesso(pessoa, true, estrutura(), new Map());
confere('sem papel: só o POP atribuído e o processo dele', semNada.consulta('pop', Q2) && semNada.consulta('processo', P2) && !semNada.consulta('pop', Q1) && !semNada.consulta('processo', P1));
const recusa = async (a, r, id) => a.exigir(r, id, 'consultar').then(() => 0, (e) => e.status);
confere('exigir: 404 para quem não consulta, passa para quem consulta', await recusa(semNada, 'pop', Q1) === 404 && await recusa(semNada, 'processo', P1) === 404 && await recusa(leitor, 'pop', Q1) === 0 && await recusa(semNada, 'processo', P2) === 0);
confere('administrador consulta tudo', new Acesso({ ...pessoa, nivel: 'admin' }, true, null, null).consulta('pop', Q3));
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npm run testar:biblioteca`
Expected: erro `leitor.consulta is not a function`.

- [ ] **Step 3: Implementar em `lib/server/acesso.ts`**

- `Exigencia` ganha `'consultar'`; `NEGADO.consultar = 'Você não tem acesso.'`.
- `consulta(tipo, id)`: administrador ou controle desligado, verdadeiro; `'pop'`: a pessoa tem papel no POP (`papel('pop', id)` não nulo); `'processo'`: `visivel('processo', id)`.
- Em `exigir`: no modo antigo (`!this.ativo`), `'consultar'` passa como `'navegar'`. No modo de papéis, depois de achar o alvo e de `atualizarSeFaltar`, `'consultar'` responde por `consulta` e lança o mesmo "não encontrado" quando falso. Só aceita alvo `processo` ou `pop`; outro tipo, "não encontrado".

- [ ] **Step 4: Rodar e ver passar**

Run: `npm run testar:biblioteca && npm run lint`
Expected: `tudo certo: 6 conferências` e nenhum erro de tipo.

- [ ] **Step 5: Commit**

```bash
git add lib/server/acesso.ts scripts/testar-biblioteca.mjs package.json
git commit -m "Biblioteca: exigência de consulta no controle de acesso e roteiro de teste"
```

### Task 2: Catálogo e a rota `GET /api/biblioteca`

**Files:**
- Create: `lib/biblioteca/tipos.ts`, `lib/biblioteca/catalogo.ts`, `lib/server/biblioteca.ts`, `app/api/biblioteca/route.ts`
- Modify: `lib/server/guarda.ts`, `scripts/testar-biblioteca.mjs`

**Interfaces:**
- Consumes: `Acesso.consulta` (tarefa 1); `responder` (`lib/server/http.ts`); `meuAcesso` (`lib/server/sessao.ts`); `supabase`, `TENANT_PADRAO`; `textoPuro` (`lib/pop/texto-rico.ts`).
- Produces, em `lib/biblioteca/tipos.ts`:

```ts
export type Ref = { id: string; nome: string };
export type AreaDaBiblioteca = { id: string; nome: string; descricao: string };
export type ProcessoNoCatalogo = { id: string; codigo: string; nome: string; area_id: string; publicado: boolean; resumo: string; versao: string | null; publicado_em: string | null; pops: number };
export type PopNoCatalogo = { id: string; codigo: string; identificacao: string; nome: string; processo_id: string; area_id: string; resumo: string; versao: string; publicado_em: string };
export type Catalogo = { organizacoes: Ref[]; organizacao: Ref | null; areas: AreaDaBiblioteca[]; processos: ProcessoNoCatalogo[]; pops: PopNoCatalogo[] };
export type ItemDoCatalogo = ({ tipo: 'processo' } & ProcessoNoCatalogo) | ({ tipo: 'pop' } & PopNoCatalogo);
```

- Produces, em `lib/biblioteca/catalogo.ts`:

```ts
export type Consulta = (tipo: 'processo' | 'pop', id: string) => boolean;
export type LinhasDoCatalogo = {
  organizacoes: Ref[];
  areas: { id: string; nome: string; descricao: string; organizacao_id: string }[];
  processos: { id: string; codigo: string; nome: string; area_id: string; arquivado_em: string | null; publicacao: { nome: string; descricao: string; versao?: string; publicado_em: string } | null }[];
  pops: { id: string; codigo: string; processo_id: string; status: string; arquivado_em: string | null; versao: string; publicacao: { nome: string; identificacao: string; publicado_em: string; objetivo: string } | null }[];
};
export const resumir: (texto: string, max?: number) => string; // texto puro, até 240 caracteres, com "…" quando corta
export function montarCatalogo(l: LinhasDoCatalogo, consulta: Consulta, pedido?: { org?: string | null; area?: string | null }): Catalogo;
export function recentes(c: Catalogo, n?: number): ItemDoCatalogo[]; // publicação mais recente primeiro; padrão 5
export function exemplosDeBusca(c: Catalogo): string[]; // até 4 nomes de processos publicados, os mais recentes; [] com menos de 2
export function processosDaArea(c: Catalogo, areaId: string, max?: number): { nomes: string[]; mais: number }; // padrão 4
```

- Produces, em `lib/server/biblioteca.ts`: `catalogo(acesso: Acesso, pedido: { org?: string | null; area?: string | null }): Promise<Catalogo>` e `linhasDoCatalogo(): Promise<LinhasDoCatalogo>` (guardadas na memória do servidor por 30 segundos).

- [ ] **Step 1: Escrever os testes que falham**

O roteiro monta `linhas` (um `LinhasDoCatalogo` fictício, com ids novos no mesmo formato dos da tarefa 1) e as constantes usadas abaixo:

- `O1` "Empresa Exemplo":
  - `A1` "Compras": `P1`, código `PR-AAA-BBB-222`, nome no cadastro "RASCUNHO compra", publicado como "Compra de materiais" com a descrição "Atende os pedidos de material."; `Q1`, código `PO-EEE-FFF-444`, publicado como "Abrir pedido de compra no sistema", identificação `COMP-001`; `Q_RASCUNHO`, do `P1`, com `status: 'rascunho'`; `P_ARQUIVADO`, arquivado, com `Q_ARQUIVADO` publicado.
  - `A2` "Almoxarifado": `P2` "Recebimento", sem publicação; `Q2`, publicado como "Conferir entrega do fornecedor", identificação `ALMX-001`.
  - `A_VAZIA` "Jurídico", sem processos.
- `O2` "Outra Empresa": `A_DA_O2` "Vendas", com um processo publicado.
- `P_FORA`: um id que não está em `linhas`.
- `cComSeis`: o catálogo de uma variação de `linhas` com seis processos publicados em `A1`.

```js
const c = montarCatalogo(linhas, () => true, {});
confere('organização: a primeira em ordem alfabética quando nada é pedido', c.organizacao.nome === 'Empresa Exemplo' && c.organizacoes.length === 2);
confere('nome e resumo vêm da publicação, não do cadastro', c.processos.find((p) => p.id === P1).nome === 'Compra de materiais' && !JSON.stringify(c).includes('RASCUNHO'));
confere('processo sem publicação entra pelo POP publicado, como não publicado e sem resumo', (() => { const p = c.processos.find((x) => x.id === P2); return p && !p.publicado && p.resumo === '' && p.nome === 'Recebimento' && p.pops === 1; })());
confere('arquivado e rascunho ficam de fora', !c.processos.some((p) => p.id === P_ARQUIVADO) && !c.pops.some((o) => o.id === Q_ARQUIVADO || o.id === Q_RASCUNHO));
confere('área sem documento não aparece', !c.areas.some((a) => a.id === A_VAZIA));
const soPop = montarCatalogo(linhas, (t, id) => t === 'pop' ? id === Q2 : id === P2, {});
confere('quem só consulta um POP vê só ele, o processo e a área dele', soPop.pops.length === 1 && soPop.processos.length === 1 && soPop.areas.length === 1);
confere('sem nada para consultar: catálogo vazio', (() => { const v = montarCatalogo(linhas, () => false, {}); return v.organizacao === null && !v.organizacoes.length && !v.areas.length; })());
confere('pedido por organização e por área', montarCatalogo(linhas, () => true, { org: O2 }).organizacao.id === O2 && montarCatalogo(linhas, () => true, { area: A_DA_O2 }).organizacao.id === O2 && montarCatalogo(linhas, () => true, { org: 'nao-existe' }).organizacao.id === O1);
confere('recentes e exemplos', recentes(c).length <= 5 && recentes(c)[0].publicado_em >= recentes(c)[1].publicado_em && exemplosDeBusca(c).every((n) => c.processos.some((p) => p.publicado && p.nome === n)));
confere('processos da área, com o resto contado', (() => { const r = processosDaArea(cComSeis, A1); return r.nomes.length === 4 && r.mais === 2; })());
confere('resumir corta em 240 com reticências', resumir('a'.repeat(300)).length === 241 && resumir('curto') === 'curto');
```

- [ ] **Step 2: Rodar e ver falhar** (`npm run testar:biblioteca`; esperado: módulo `lib/biblioteca/catalogo.ts` não encontrado)

- [ ] **Step 3: Implementar `lib/biblioteca/tipos.ts` e `lib/biblioteca/catalogo.ts`**

Regras de `montarCatalogo`:
- POP entra quando `status === 'publicado'`, tem `publicacao`, não está arquivado, o processo existe e não está arquivado, e `consulta('pop', id)`.
- Processo entra quando não está arquivado e: tem `publicacao` e `consulta('processo', id)`, ou tem pelo menos um POP que entrou. `publicado` só é verdadeiro no primeiro caso; no segundo, o nome é o do cadastro e o resumo é vazio.
- Área entra quando tem processo que entrou; organização, quando tem área que entrou.
- A organização escolhida é a da área pedida, senão a pedida, senão a primeira por nome; sempre entre as que entraram.
- `areas`, `processos` e `pops` trazem só os da organização escolhida, em ordem de nome (`localeCompare` com `'pt-BR'`).

- [ ] **Step 4: Implementar o servidor e a rota**

`linhasDoCatalogo()` faz quatro consultas, todas com `tenant_id`, sem trazer o conteúdo inteiro da publicação:
- `organizacoes`: `id, nome`
- `areas`: `id, nome, descricao, organizacao_id`
- `processos`: `id, codigo, nome, area_id, arquivado_em, pub_nome:publicacao->>nome, pub_descricao:publicacao->>descricao, pub_versao:publicacao->>versao, pub_em:publicacao->>publicado_em`
- `pops`: `id, codigo, processo_id, status, arquivado_em, versao, pub_nome:publicacao->>nome, pub_identificacao:publicacao->>identificacao, pub_em:publicacao->>publicado_em, pub_objetivo:publicacao->conteudo->>objetivo`

Cada linha vira o formato de `LinhasDoCatalogo`: `publicacao` é montada com os campos `pub_*` e fica nula quando `pub_em` é nulo. A descrição e o objetivo passam por `textoPuro` antes de `resumir`.

`catalogo(acesso, pedido)` chama `montarCatalogo(await linhasDoCatalogo(), (t, id) => acesso.consulta(t, id), pedido)`.

Rota: `export const GET = (req: Request) => responder(async () => catalogo(await meuAcesso(), { org, area }))`, com `org` e `area` lidos da query. Regra em `guarda.ts`: `'biblioteca': { GET: 'livre' },`.

- [ ] **Step 5: Rodar tudo**

Run: `npm run testar:biblioteca && npm run lint && node scripts/conferir-regras-de-acesso.mjs`
Expected: todas as conferências certas, sem erro de tipo, "tudo certo: 109 rotas com regra".

- [ ] **Step 6: Commit** (`Biblioteca: catálogo do que cada pessoa pode consultar`)

### Task 3: Processo no servidor

**Files:**
- Create: `lib/biblioteca/documentos.ts`, `app/api/biblioteca/processos/[id]/route.ts`, `app/api/biblioteca/processos/[id]/svg/route.ts`, `app/api/biblioteca/processos/[id]/pdf/route.ts`
- Modify: `lib/biblioteca/tipos.ts`, `lib/server/biblioteca.ts`, `lib/server/guarda.ts`, `next.config.ts`, `scripts/testar-biblioteca.mjs`

**Interfaces:**
- Consumes: `Catalogo` e `catalogo` (tarefa 2); `ReferenciaResolvida`, `rotuloDoc`, `chaveRef` (`lib/referencias.ts`); `referencias.resolverDosTextos` (`lib/server/referencias.ts`); `ConexoesPublicadas` (`lib/server/conexoes.ts`); `PublicacaoProcesso` (`lib/server/publicacao.ts`); `gerarPdfDoProcesso`, `nomeDoPdf` (`lib/processo/pdf.ts`); `chaveDoPdf`, `pdfGuardado` (`lib/server/pdf-guardado.ts`); `baixar` (`lib/server/arquivo.ts`); `exigirEm` (`lib/server/sessao.ts`).
- Produces, em `lib/biblioteca/tipos.ts`:

```ts
export type Vizinho = Ref & { area: string };
export type ProcessoDaBiblioteca = {
  id: string; nome: string; codigo: string; publicado: boolean; organizacao: Ref; area: Ref;
  descricao: string; versao: string | null; publicado_em: string | null;
  etapas: EtapaPublica[]; tem_fluxograma: boolean; pops: PopNoCatalogo[];
  anteriores: Vizinho[]; posteriores: Vizinho[];
  referencias: Record<string, ReferenciaPublica>; pode_editar: boolean;
};
```

- Produces, em `lib/biblioteca/documentos.ts`:

```ts
export const enderecoNaBiblioteca: (tipo: 'processo' | 'pop', id: string) => string; // `/biblioteca/processo/<id>` ou `/biblioteca/pop/<id>`
export function referenciasDaBiblioteca(resolvidas: Record<string, ReferenciaResolvida>, c: Catalogo): Record<string, ReferenciaResolvida>;
export function vizinhosVisiveis(conexoes: ConexoesPublicadas | undefined, c: Catalogo): { anteriores: Vizinho[]; posteriores: Vizinho[] };
export function contagemDeEtapas(etapas: EtapaPublica[]): string; // "10, com 28 atividades", "1, com 1 atividade", "3" sem atividades, "" sem etapas
```

- Produces, em `lib/server/biblioteca.ts`: `processo(acesso: Acesso, id: string): Promise<ProcessoDaBiblioteca>`, `svgDoProcesso(id: string): Promise<string>`, `pdfDoProcesso(id: string): Promise<{ arquivo: Uint8Array | Buffer; nomeArquivo: string }>`.

- [ ] **Step 1: Escrever os testes que falham**

```js
const ref = (tipo, id, nome) => ({ tipo, id, nome, identificacao: null, codigo: 'X', rotulo: nome, situacao: 'ok', publico: true, url_app: '/app/x', url_publica: '/p/x' });
const e = (n) => ({ nome: 'Etapa', equipe: '', texto: '', subetapas: Array.from({ length: n }, () => ({ nome: 'Atividade', equipe: '', texto: '' })) });
const refs = referenciasDaBiblioteca({ [`pop:${Q1}`]: ref('pop', Q1, 'NOME ATUAL EM RASCUNHO'), [`processo:${P_FORA}`]: ref('processo', P_FORA, 'Processo que a pessoa não vê') }, c);
confere('referência a documento visível: link da biblioteca e nome publicado', refs[`pop:${Q1}`].url_publica === `/biblioteca/pop/${Q1}` && refs[`pop:${Q1}`].situacao === 'ok' && !refs[`pop:${Q1}`].rotulo.includes('RASCUNHO'));
confere('referência a documento fora do catálogo: some, sem vazar o nome', !(`processo:${P_FORA}` in refs) && !JSON.stringify(refs).includes('não vê'));
confere('referência a processo não publicado: some', !(`processo:${P2}` in referenciasDaBiblioteca({ [`processo:${P2}`]: ref('processo', P2, 'Recebimento') }, c)));
const v = vizinhosVisiveis({ anteriores: [{ id: P_FORA, nome: 'x', area: null, organizacao: null }], posteriores: [{ id: P1, nome: 'nome antigo', area: null, organizacao: null }] }, c);
confere('vizinhos: só os publicados que a pessoa consulta, com o nome publicado e a área', v.anteriores.length === 0 && v.posteriores[0].nome === 'Compra de materiais' && v.posteriores[0].area === 'Compras');
confere('publicação antiga, sem conexões', (() => { const x = vizinhosVisiveis(undefined, c); return !x.anteriores.length && !x.posteriores.length; })());
confere('contagem de etapas', contagemDeEtapas([e(2), e(0)]) === '2, com 2 atividades' && contagemDeEtapas([e(1)]) === '1, com 1 atividade' && contagemDeEtapas([e(0)]) === '1' && contagemDeEtapas([]) === '');
```

- [ ] **Step 2: Rodar e ver falhar**

- [ ] **Step 3: Implementar `lib/biblioteca/documentos.ts`**

`referenciasDaBiblioteca` mantém só as referências cujo destino está no catálogo como publicado (processo com `publicado` verdadeiro, ou POP). Para essas: `situacao: 'ok'`, `publico: true`, `url_publica: enderecoNaBiblioteca(tipo, id)`, `nome`, `identificacao` e `codigo` do catálogo, `rotulo: rotuloDoc(...)`. As outras saem do registro, e o texto mostra o rótulo que já estava salvo nele.

- [ ] **Step 4: Implementar o servidor**

`processo(acesso, id)`:
- Lê `processos` por `id` e `tenant_id`: `id, nome, codigo, arquivado_em, publicacao, area:areas(id, nome, organizacao:organizacoes(id, nome))`.
- 404 (`ErroApi(404, 'Processo não encontrado')`) quando não existe, está arquivado, `!acesso.consulta('processo', id)`, ou não está no catálogo da pessoa (sem publicação e sem POP publicado que ela consulte).
- `c = await catalogo(acesso, { area: <id da área> })`; `pops` são os do catálogo com `processo_id === id`.
- Sem `publicacao`: `publicado: false`, `descricao: ''`, `etapas: []`, `tem_fluxograma: false`, vizinhos vazios, `referencias: {}`, `versao` e `publicado_em` nulos, nome do cadastro.
- Com `publicacao`: nome, código, descrição, etapas, versão e data da publicação; `tem_fluxograma: !!pub.fluxograma`; `referencias: referenciasDaBiblioteca(await resolverDosTextos([pub.descricao]), c)` sem `url_app`; vizinhos só para quem tem papel no processo (`acesso.papel('processo', id)` não nulo), senão vazios.
- `pode_editar: acesso.pode('processo', id, 'editar')`.

`svgDoProcesso(id)`: `publicacao_svg` do processo não arquivado; 404 sem ele. `pdfDoProcesso(id)`: `pdfGuardado(chaveDoPdf('biblioteca-processo', id, pub.versao_hash, pub.nome, onde), …)` com `gerarPdfDoProcesso({ nome: pub.nome, descricao: pub.descricao ?? '', etapas: pub.etapas ?? [], onde })` e `nomeDoPdf(pub.nome)`; 404 sem publicação.

Rotas (todas chamam `await exigirEm('processo', id, 'consultar')` antes, porque o porteiro não roda em todos os modos):
- `GET /processos/[id]`: `responder(() => processo(await meuAcesso(), id))`.
- `GET /processos/[id]/svg`: os mesmos cabeçalhos de `app/api/processos/[id]/versoes/[versao]/svg/route.ts` (`content-type`, `content-security-policy`, `x-content-type-options`, `cache-control: private, max-age=300`).
- `GET /processos/[id]/pdf`: `baixar('pdf', () => pdfDoProcesso(id))`.

`guarda.ts`, uma linha cada: `'biblioteca/processos/[id]'`, `'biblioteca/processos/[id]/svg'` e `'biblioteca/processos/[id]/pdf'`, todas `{ GET: ['processo', 'consultar'] }`.

`next.config.ts`: acrescentar `'/api/biblioteca/processos/[id]/pdf'` à lista de rotas do PDF do processo em `outputFileTracingIncludes`.

- [ ] **Step 5: Rodar tudo** (`npm run testar:biblioteca && npm run lint && node scripts/conferir-regras-de-acesso.mjs`; esperado: 112 rotas com regra)

- [ ] **Step 6: Conferir com dados reais, só leitura**

Com `npx next dev -p 3007`: abrir `/api/biblioteca`, depois `/api/biblioteca/processos/<id de um processo publicado>`, o `/svg` e o `/pdf` dele, e o de um processo não publicado que tem POP publicado.
Expected: o publicado traz a descrição e as etapas da publicação; o não publicado traz `publicado: false`, sem descrição, com os POPs; o SVG e o PDF abrem; um id inexistente responde 404.

- [ ] **Step 7: Commit** (`Biblioteca: processo publicado, fluxograma e PDF pelas rotas da biblioteca`)

### Task 4: POP no servidor

**Files:**
- Create: `app/api/biblioteca/pops/[id]/route.ts`, `app/api/biblioteca/pops/[id]/pdf/route.ts`, `app/api/biblioteca/pops/[id]/arquivos/[arquivoId]/route.ts`
- Modify: `lib/server/publicacao.ts`, `lib/biblioteca/tipos.ts`, `lib/biblioteca/documentos.ts`, `lib/server/biblioteca.ts`, `lib/server/guarda.ts`, `next.config.ts`, `scripts/testar-biblioteca.mjs`

**Interfaces:**
- Consumes: tarefas 2 e 3; `telas.assinar` (`lib/server/telas.ts`); `anexos.paraLeitura`, `anexos.abrir` (`lib/server/anexos.ts`); `pops.gerarDocumento`, `pops.arquivosDoDocumento` (`lib/server/pops.ts`); `referencias.textosDoPop`.
- Produces, em `lib/server/publicacao.ts`: `popPublicadoPorId(id: string)`, com o mesmo retorno de `versaoPublicada(link)` (`{ id, publicacao, processo, fluxo }`), a mesma conferência menos `link_publico_ativo`, filtrando por `id` e `tenant_id`. O `select` passa a trazer também `area:areas(id, nome, organizacao:organizacoes(id, nome))`. As duas usam o mesmo corpo.
- Produces, em `lib/biblioteca/tipos.ts`:

```ts
export type PopDaBiblioteca = {
  id: string; nome: string; codigo: string; identificacao: string; versao: string; publicado_em: string;
  organizacao: Ref; area: Ref; processo: Ref & { publicado: boolean };
  conteudo: ConteudoPop; imagens: Record<string, string>; arquivos: ArquivoPublico[];
  outros: PopNoCatalogo[]; referencias: Record<string, ReferenciaPublica>; pode_editar: boolean;
};
```

- Produces, em `lib/biblioteca/documentos.ts`: `outrosEnvolvidos(envolvidos: { area: string; cargo: string }[], area: string, executor: string): string` e `linksDoPdfDoPop(origem: string, popId: string, processo: { id: string; tem_fluxograma: boolean } | null, arquivos: ArquivoDoDocumento[]): { linkFluxograma: string | null; arquivos: ArquivoDoDocumento[] }`.
- Produces, em `lib/server/biblioteca.ts`: `pop(acesso, id): Promise<PopDaBiblioteca>`, `pdfDoPop(acesso, id, origem): Promise<{ arquivo; nomeArquivo }>`, `abrirArquivo(id, arquivoId): Promise<Abertura>`.

- [ ] **Step 1: Escrever os testes que falham**

```js
confere('envolvidos: só o que não repete a área e quem executa', outrosEnvolvidos([{ area: 'Compras', cargo: 'Comprador' }, { area: 'Financeiro', cargo: 'Analista financeiro' }], 'compras', 'COMPRADOR') === 'Financeiro: Analista financeiro' && outrosEnvolvidos([{ area: 'Compras', cargo: 'Comprador' }], 'Compras', 'Comprador') === '');
const l = linksDoPdfDoPop('https://x.test', Q1, { id: P1, tem_fluxograma: true }, [{ id: 'a1', nome: 'n', descricao: '', link: null }]);
confere('PDF do POP: fluxograma e arquivos apontam para a biblioteca', l.linkFluxograma === `https://x.test/biblioteca/processo/${P1}#fluxograma` && l.arquivos[0].link === `https://x.test/biblioteca/pop/${Q1}?arquivo=a1`);
confere('PDF do POP: sem fluxograma publicado, sem link', linksDoPdfDoPop('https://x.test', Q1, null, []).linkFluxograma === null);
```

- [ ] **Step 2: Rodar e ver falhar**

- [ ] **Step 3: Implementar as funções puras e `popPublicadoPorId`**

`outrosEnvolvidos` compara sem acento e sem diferença de maiúsculas; junta os que sobram como `Área: Cargo`, separados por `; `.

- [ ] **Step 4: Implementar o servidor e as rotas**

`pop(acesso, id)`: `popPublicadoPorId`; 404 quando `!acesso.consulta('pop', id)`. Imagens com `telas.assinar` dos `imagem_caminho` da publicação; `arquivos` com `anexos.paraLeitura(id, publicacao.arquivos)`; `outros` são os POPs do mesmo processo no catálogo, menos este; `referencias` com `referenciasDaBiblioteca` sobre `textosDoPop(publicacao.conteudo)`; `processo.publicado` vem do catálogo; `pode_editar: acesso.pode('pop', id, 'editar')`.

`pdfDoPop(acesso, id, origem)`: como `documentoPublico` (`lib/server/publicacao.ts`), trocando os links: `contexto` com `linksDoPdfDoPop(...)` e `referenciasResolvidas` com `referenciasDaBiblioteca(...)`. Chave da memória: `chaveDoPdf('biblioteca-pop', id, origem, publicacao, contexto, refs)`.

`abrirArquivo(id, arquivoId)`: só arquivo que está em `publicacao.arquivos`; senão `ErroApi(404, 'Arquivo não encontrado.')`. Depois `anexos.abrir(id, arquivoId)`.

Rotas, todas com `await exigirEm('pop', id, 'consultar')` antes: `GET /pops/[id]`, `GET /pops/[id]/pdf` (`baixar('pdf', …)` com `new URL(req.url).origin`), `GET /pops/[id]/arquivos/[arquivoId]`. Regras em `guarda.ts`: as três com `{ GET: ['pop', 'consultar'] }`. `next.config.ts`: `'/api/biblioteca/pops/[id]/pdf'` na lista de rotas do PDF do POP.

- [ ] **Step 5: Rodar tudo** (esperado: 115 rotas com regra)

- [ ] **Step 6: Conferir com dados reais, só leitura**

Abrir `/api/biblioteca/pops/<id de um POP publicado>` e o `/pdf` dele, de preferência um POP com a página pública desligada.
Expected: o conteúdo é o da publicação; as imagens abrem; no PDF, "Abrir diagrama" e os arquivos levam a `/biblioteca/...`.

- [ ] **Step 7: Commit** (`Biblioteca: POP publicado, PDF e arquivos pelas rotas da biblioteca`)

### Task 5: Busca por nome

**Files:**
- Create: `lib/biblioteca/busca.ts`
- Modify: `scripts/testar-biblioteca.mjs`

**Interfaces:**
- Consumes: `Catalogo`, `ItemDoCatalogo` (tarefa 2).
- Produces:

```ts
export const norm: (s: string) => string; // minúsculas, sem acento
export function casa(termo: string, palavra: string): number; // 1, 0.9, 0.7, 0.6 ou 0
export function buscarNoCatalogo(c: Catalogo, q: string, filtros?: { tipo?: 'processo' | 'pop' | ''; area?: string }): ItemDoCatalogo[];
```

- [ ] **Step 1: Escrever os testes que falham**

```js
confere('casa: igual, começo, mesma raiz, um erro, nada', casa('folha', 'folha') === 1 && casa('fol', 'folha') === 0.9 && casa('cadastrar', 'cadastro') === 0.7 && casa('renegociasao', 'renegociacao') === 0.6 && casa('abc', 'xyz') === 0);
const nomes = (q, f) => buscarNoCatalogo(c, q, f).map((x) => x.nome);
confere('sem acento e com erro de digitação', nomes('recebimento')[0] === 'Recebimento' && nomes('compra de materiais')[0] === 'Compra de materiais' && nomes('conpra materiais')[0] === 'Compra de materiais');
confere('por código e por identificação, com ou sem traço', nomes('COMP-001')[0] === 'Abrir pedido de compra no sistema' && nomes('comp001')[0] === 'Abrir pedido de compra no sistema' && nomes('PR-AAA-BBB-222')[0] === 'Compra de materiais');
confere('por área e pelo nome do processo do POP', nomes('almoxarifado').includes('Recebimento') && nomes('compra').includes('Abrir pedido de compra no sistema'));
confere('todos os termos precisam casar', nomes('compra xyzxyz').length === 0);
confere('processo antes de POP no empate, depois o nome', nomes('compra')[0] === 'Compra de materiais');
confere('sem termo: tudo, em ordem de nome, e os filtros valem', nomes('').length === c.processos.length + c.pops.length && nomes('', { tipo: 'pop' }).length === c.pops.length && nomes('', { area: A1 }).every((n) => !n.startsWith('Receb')));
confere('texto sem letra nem número: nada encontrado, sem erro', nomes('(+*').length === 0);
```

- [ ] **Step 2: Rodar e ver falhar**

- [ ] **Step 3: Implementar `lib/biblioteca/busca.ts`**

É o `buscar` de `docs/design/biblioteca/_busca.js` sem a parte do texto de dentro: as mesmas `norm`, `pal`, palavras vazias, `umErro`, `casa`, `melhor` e `termos`; o código casado (três ou mais caracteres contidos em código mais identificação, sem pontuação) vale 60; por termo, o maior entre nome × 10, nome do processo do POP × 5 e área × 4. Ordena pela nota, depois processo antes de POP, depois o nome. Com `q` vazio ou só de espaços, devolve tudo em ordem de nome; com `q` sem nenhuma letra ou número, devolve vazio. Os filtros valem nos dois casos.

- [ ] **Step 4: Rodar e ver passar**

- [ ] **Step 5: Commit** (`Biblioteca: busca por nome, código, identificação e área`)

### Task 6: A casca da biblioteca

**Files:**
- Create: `app/biblioteca/layout.tsx`, `app/biblioteca/biblioteca.css`, `public/biblioteca/topo.jpg` (cópia de `templates/processo/imagens/topo.jpg`), `lib/biblioteca/cliente.ts`, `lib/auth/vigiar-sessao.ts`, `components/biblioteca/Contexto.tsx`, `components/biblioteca/Topo.tsx`, `components/biblioteca/CampoDeBusca.tsx`, `components/biblioteca/Estados.tsx`, `components/biblioteca/ListaDeDocumentos.tsx`
- Modify: `components/ContaMenu.tsx` (passa a importar a vigia da sessão do arquivo novo)

**Interfaces:**
- Consumes: tipos das tarefas 2 a 4; `useEu` (`lib/auth/eu.ts`); `ErroCliente` (`lib/fluxogramas`); `Icone`.
- Produces, em `lib/biblioteca/cliente.ts`: `obterCatalogo(p?: { org?: string | null; area?: string | null }): Promise<Catalogo>`, `obterProcesso(id): Promise<ProcessoDaBiblioteca>`, `obterPop(id): Promise<PopDaBiblioteca>`, `abrirArquivoDoPop(popId, arquivoId): Promise<Abertura>`, `urlDoSvg(id): string`, `urlDoPdf(tipo: 'processo' | 'pop', id): string`.
- Produces, em `components/biblioteca/Contexto.tsx`: `ProvedorDaBiblioteca({ children })` e `useBiblioteca(): { catalogo: Catalogo | null; estado: 'carregando' | 'pronto' | 'erro'; escolherOrganizacao(id: string): void; garantirOrganizacao(id: string): void; recarregar(): void }`. A organização escolhida fica em `localStorage['biblioteca.org']`. `garantirOrganizacao` troca a seleção quando o documento aberto é de outra.
- Produces: `Topo()`, `CampoDeBusca({ id, grande?, valorInicial?, aoMudar? })`, `ListaDeDocumentos({ itens, mostrarTipo?, descricao?, direita? }: { itens: ItemDoCatalogo[]; mostrarTipo?: boolean; descricao?: (i: ItemDoCatalogo) => string; direita?: (i: ItemDoCatalogo) => string })`, e em `Estados.tsx`: `Carregando()`, `NaoEncontrado()`, `Falha({ aoTentar })`.
- Produces: `vigiarSessao()` em `lib/auth/vigiar-sessao.ts`, a função que hoje é privada em `ContaMenu.tsx`, sem mudar o comportamento.

- [ ] **Step 1: Portar o estilo**

`app/biblioteca/biblioteca.css` é `docs/design/biblioteca/estilo.css` com: todo seletor debaixo de `.bib`; as regras de `html` e `body` em `.bib` e `:root:has(.bib)`; sem `@font-face` (a fonte é `var(--font-body)`); `--onda: url(/biblioteca/topo.jpg)`; sem as regras das etapas do processo (`.ets`, `.num`, `.blocos`, `.bl`, `.fio`, `.galho`, `.seta`, `.fim`), que vêm de `EtapasPublicas`; sem o `dialog` do visor e sem o rodapé do protótipo. Acrescentar os estilos do seletor de organização e do menu da conta no topo, com os mesmos tamanhos de campo e de botão.

- [ ] **Step 2: Montar a casca**

`layout.tsx` importa o CSS e rende `<div className="bib">`, com o link "Pular para o conteúdo", `ProvedorDaBiblioteca`, `Topo` e `<main id="conteudo">`.

`Topo`: o logo (`/logo-incflow-escuro.png`) e "Biblioteca", com link para `/biblioteca`; o campo de busca, escondido em `/biblioteca` e em `/biblioteca/busca`, que no Enter vai para `/biblioteca/busca?q=`; o seletor "Organização" só com mais de uma no catálogo; o menu da conta com o nome da pessoa, "Ir para o INCFlow" (`/app/tarefas`) e "Sair" (o mesmo `POST /api/auth/sair` do `ContaMenu`). Chama `vigiarSessao()`.

Textos de `Estados.tsx`: "Carregando…"; "Documento não encontrado", "Ele pode ter saído do ar ou você não tem acesso." e o link "Ir para o início"; "Não foi possível carregar agora. Tente de novo em instantes." com o botão "Tentar de novo".

`ListaDeDocumentos` segue a função `item` de `docs/design/biblioteca/paginas.js`: ícone do tipo, etiqueta "Processo" ou "POP" (só com `mostrarTipo`), nome, segunda linha e o texto da direita. O link de cada item é `enderecoNaBiblioteca`.

- [ ] **Step 3: Conferir a tela**

Com uma página provisória em `app/biblioteca/page.tsx` que só mostra `Carregando` ou o nome da organização:
- a 1280 e 390: o topo não sobrepõe o logo e o campo; sem rolagem lateral;
- com duas organizações na resposta simulada, o seletor aparece, trocar grava `biblioteca.org` e pede `/api/biblioteca?org=<id>`; com uma, não aparece;
- resposta 500 simulada mostra a mensagem de falha, e "Tentar de novo" pede de novo;
- resposta 401 simulada leva a `/login?next=/biblioteca`;
- abrir `/app/tarefas` em seguida, na mesma aba: o menu lateral e as cores do INCFlow estão iguais a antes (o CSS da biblioteca não vazou).

- [ ] **Step 4: Rodar `npm run lint` e `npx next build`** (esperado: sem erro)

- [ ] **Step 5: Commit** (`Biblioteca: casca, topo, organização e estados`)

### Task 7: Início e área

**Files:**
- Modify: `app/biblioteca/page.tsx`
- Create: `app/biblioteca/area/[id]/page.tsx`

**Interfaces:**
- Consumes: `useBiblioteca`, `ListaDeDocumentos`, `CampoDeBusca`, estados (tarefa 6); `recentes`, `exemplosDeBusca`, `processosDaArea` (tarefa 2); `dataBr` (`lib/publico.ts`).

- [ ] **Step 1: Implementar o início**

Segue `inicio()` do protótipo: a faixa com o nome da organização, o `h1` "O que você precisa fazer?", o campo grande com o botão "Buscar" e os exemplos (`exemplosDeBusca`; sem a linha quando vazio); os blocos "Processos" ("Mostram como um trabalho acontece, do começo ao fim.") e "POPs" ("Ensinam a fazer uma atividade, passo a passo."), que levam a `/biblioteca/busca?tipo=processo` e `?tipo=pop`; "Áreas", com o ícone `areas`, o nome e `processosDaArea` (os nomes separados por vírgula e ", e mais N" quando sobra); "Publicados recentemente" com `recentes`, a data à direita e o link "Ver todos os documentos" para `/biblioteca/busca`. Sem nada no catálogo: no lugar das áreas e dos recentes, "Nenhum documento publicado.".

- [ ] **Step 2: Implementar a área**

Segue `paginaArea()`: caminho com a organização, `h1` com o nome, a descrição quando há, "Processos" com a lista sem etiqueta de tipo. Segunda linha: o resumo, ou "Processo não publicado". À direita: "1 POP" ou "N POPs", vazio com zero. Se a área não está no catálogo, pede `obterCatalogo({ area: id })` antes de mostrar "Documento não encontrado".

- [ ] **Step 3: Conferir as telas**

- início a 1280 e 390: 2 cartões de área, 4 recentes em ordem de data, exemplos que são nomes de processos publicados; clicar num exemplo abre `/biblioteca/busca?q=<nome>`;
- catálogo vazio simulado: "Nenhum documento publicado." e nenhum título "Áreas";
- enquanto a resposta não chega: "Carregando…", nunca "Nenhum documento publicado.";
- área: o processo não publicado aparece com "Processo não publicado" e "1 POP";
- endereço de área de outra organização: a tela abre e o seletor do topo troca.

- [ ] **Step 4: Commit** (`Biblioteca: início e página da área`)

### Task 8: Página do processo

**Files:**
- Create: `app/biblioteca/processo/[id]/page.tsx`, `components/biblioteca/CabecalhoDoDocumento.tsx`, `components/biblioteca/NestaPagina.tsx`
- Modify: `components/publico/EtapasPublicas.tsx`

**Interfaces:**
- Consumes: `obterProcesso`, `urlDoSvg`, `urlDoPdf` (tarefa 6); `contagemDeEtapas` (tarefa 3); `RicoPublico` (com `de={null}`), `VisualizadorImagens`, `EtapasPublicas`, `textoPuro`.
- Produces: `EtapasPublicas` ganha a propriedade opcional `ancoras?: boolean`; com ela, cada etapa recebe `id="etapa-N"`. Sem ela, nada muda nas páginas públicas.
- Produces: `CabecalhoDoDocumento({ tipo, caminho, nome, texto, fatos, pdf, editar }: { tipo: 'processo' | 'pop'; caminho: { nome: string; href: string }[]; nome: string; texto: ReactNode; fatos: { icone: string; rotulo: string; valor: string }[]; pdf?: string; editar?: string })`. Mostra só os fatos com valor; com mais de seis, em quatro colunas.
- Produces: `NestaPagina({ itens }: { itens: { ancora: string; rotulo: string; sub?: boolean }[] })`, aberto ao lado a partir de 901 px, barra que abre abaixo disso, com a seção visível marcada.

- [ ] **Step 1: Implementar**

Segue `paginaProcesso()` e `faixa()` do protótipo.
- Cabeçalho: caminho (organização para `/biblioteca`, área para `/biblioteca/area/<id>`), "Processo", nome, descrição com `RicoPublico` (cortada com "Ler tudo" e "Ler menos" só quando o texto puro passa de 700 caracteres), fatos Área, Código, Versão, Publicado em (`dataBr`), Etapas (`contagemDeEtapas`) e POPs (a quantidade, quando maior que zero). "Baixar em PDF" (link para `urlDoPdf`, com `download`) quando há etapas. "Abrir no INCFlow" (`/app/processos/<id>`) com `pode_editar`.
- Corpo, nesta ordem e só o que existe: `EtapasPublicas` com `ancoras` (a seção já tem `id="etapas"`); "Fluxograma" (`id="fluxograma"`) com a imagem de `urlDoSvg`, que amplia no `VisualizadorImagens`; "POPs deste processo" (`id="pops"`; identificação à direita; vazio: "Nenhum POP publicado."); "Processos anteriores" e "Processos posteriores" (`id="vizinhos"`; o lado vazio mostra "Nenhum."; sem nenhum dos dois, a seção não aparece).
- `NestaPagina`: "Etapas do processo" com uma entrada por etapa, "Fluxograma", "POPs deste processo" e "Processos relacionados".
- Não publicado: caminho, "Processo", nome, o fato Área, o aviso "Este processo ainda não foi publicado. Os POPs abaixo já estão disponíveis." e a lista de POPs. Sem índice.
- Ao carregar, `garantirOrganizacao(processo.organizacao.id)` e `document.title = '<nome> · Biblioteca'`. 404 mostra `NaoEncontrado`.

- [ ] **Step 2: Conferir as telas**

- publicado, a 1280 e 390: fatos "Área | Código | Versão | Publicado em | Etapas | POPs" com os valores do exemplo; `#etapa-2` no endereço rola até a segunda etapa e marca a entrada no índice; no celular, o índice abre e fecha ao escolher;
- fluxograma: um clique abre o visualizador, e Esc fecha;
- "Baixar em PDF" aponta para `/api/biblioteca/processos/<id>/pdf`; "Abrir no INCFlow" só aparece com `pode_editar`;
- publicação antiga simulada (sem versão, sem etapas, sem fluxograma, sem conexões): a página abre com Área, Código e Publicado em, sem as seções que faltam;
- não publicado: o aviso, a lista com 1 POP, nenhum texto de descrição, nenhuma imagem;
- uma referência no texto para um POP visível é um link para `/biblioteca/pop/<id>`; uma referência sem registro aparece como texto, sem a marca de indisponível;
- `/pr/<link>` de uma página pública continua igual (as etapas sem `id`).

- [ ] **Step 3: Rodar `npm run lint`**

- [ ] **Step 4: Commit** (`Biblioteca: página do processo`)

### Task 9: Página do POP

**Files:**
- Create: `app/biblioteca/pop/[id]/page.tsx`, `components/biblioteca/PassosDoPop.tsx`

**Interfaces:**
- Consumes: `obterPop`, `abrirArquivoDoPop`, `urlDoPdf`; `CabecalhoDoDocumento`, `NestaPagina` (tarefa 8); `outrosEnvolvidos` (tarefa 4); `etapasDoDocumento` (`lib/pop/documento.ts`); `textoDoTempo`, `textoDaFrequencia` (`lib/pop/tempo.ts`); `RicoPublico`, `VisualizadorImagens`, `VisualizadorDeArquivo`, `IconeDoArquivo`.
- Produces: `PassosDoPop({ etapas, imagens, refs, aoAmpliar, aoFalharImagem })`.

- [ ] **Step 1: Implementar**

Segue `paginaPop()` do protótipo.
- Cabeçalho: caminho (organização, área e processo, este para `/biblioteca/processo/<id>`), "POP · Procedimento Operacional Padrão", nome, objetivo, fatos Área, Processo, Identificação (a identificação, ou o código quando falta), Versão, Quem executa, Tempo de execução, Frequência, Publicado em e "Áreas e cargos envolvidos" (`outrosEnvolvidos`). "Baixar em PDF" sempre. "Abrir no INCFlow" (`/app/pops/<id>`) com `pode_editar`.
- Passos: `etapasDoDocumento` dá as etapas e a numeração corrida. Cada etapa tem `id="etapa-N"`, "Etapa N de T" e o nome. Em cada passo, o número, o texto e depois a imagem, com `width` e `height` da publicação. Um clique na imagem abre o `VisualizadorImagens` com todas as imagens do POP.
- "Arquivos", depois dos passos, com `id="arquivos"`, quando `arquivos.length > 0`: nome ou descrição, formato e tamanho, e o botão "Abrir", que usa `VisualizadorDeArquivo` com `abrirArquivoDoPop`. Com `?arquivo=<id>` no endereço, abre esse arquivo ao chegar.
- "Outros POPs deste processo", quando há.
- `NestaPagina`: uma entrada por etapa e "Arquivos", quando há.
- Imagem que falha ao carregar: pede o POP de novo, uma vez só por visita, e troca os endereços das imagens.

- [ ] **Step 2: Conferir as telas**

- a 1280 e 390: os fatos na ordem acima; "Áreas e cargos envolvidos" só no POP do exemplo que tem outra área;
- a linha liga os números do primeiro ao último passo, inclusive entre etapas, sem buraco e sem sobra depois do último (a mesma medição do protótipo);
- imagem: abre ampliada; com a primeira resposta da imagem simulada como 403, a página pede `/api/biblioteca/pops/<id>` de novo uma vez e a imagem aparece;
- arquivos: "Abrir" chama `/api/biblioteca/pops/<id>/arquivos/<arquivoId>`; `?arquivo=<id>` abre o visualizador ao chegar; POP sem arquivos não tem a seção;
- POP de processo não publicado: o nome do processo no caminho leva à página do processo com o aviso.

- [ ] **Step 3: Rodar `npm run lint`**

- [ ] **Step 4: Commit** (`Biblioteca: página do POP`)

### Task 10: Página de busca

**Files:**
- Create: `app/biblioteca/busca/page.tsx`

**Interfaces:**
- Consumes: `buscarNoCatalogo` (tarefa 5); `useBiblioteca`, `CampoDeBusca`, `ListaDeDocumentos` (tarefa 6).

- [ ] **Step 1: Implementar**

Segue `paginaBusca()` do protótipo, sem o trecho encontrado, que é da etapa 2.
- `h1` "Busca", o campo grande com o valor de `q`, o filtro "Tipo" (Todos, Processos, POPs) e o filtro "Área" ("Todas as áreas" e as áreas do catálogo).
- O endereço acompanha o que a pessoa escolhe, com `router.replace`: `?q=&tipo=&area=`, só com o que tem valor.
- Contagem: "N resultados para “termo”" (ou "1 resultado"); sem termo, "N documentos" (ou "1 documento").
- Lista com a etiqueta de tipo, a área (e o processo, no POP) na segunda linha, e a identificação ou o código à direita.
- Sem resultado com filtro, e com resultado sem ele: "Nenhum resultado com esses filtros", "Há N resultados para “termo” em outras áreas ou tipos." e o botão "Limpar filtros".
- Sem resultado nenhum: "Nada encontrado para “termo”", "Confira a escrita ou tente uma palavra só." e os links das áreas, com "Procure pela área".

- [ ] **Step 2: Conferir as telas**

- `?q=compra`: resultados com o processo antes dos POPs; a contagem certa; o endereço muda ao digitar e ao filtrar; o botão voltar do navegador devolve à tela anterior, e não a cada letra digitada;
- `?tipo=pop`: só POPs, com "POPs" marcado; filtro de área sem resultado mostra "Limpar filtros", que devolve a lista;
- `xyzxyz`: "Nada encontrado" com os links das áreas;
- `<img src=x onerror=alert(1)>` no campo: nenhuma imagem criada na página;
- a 390: os filtros ocupam a largura, sem rolagem lateral.

- [ ] **Step 3: Rodar `npm run lint`**

- [ ] **Step 4: Commit** (`Biblioteca: página de busca por nome`)

### Task 11: Ligação com o INCFlow, documentação e conferência final

**Files:**
- Modify: `app/app/layout.tsx`, `docs/decisoes.md`, `docs/controle-de-acesso.md`

- [ ] **Step 1: Item no menu do INCFlow**

Em `app/app/layout.tsx`, depois de "Áreas": `<NavLink href="/biblioteca" titulo="Biblioteca"><Icone nome="livro" /><span className="nav-texto">Biblioteca</span></NavLink>`.

- [ ] **Step 2: Conferência completa**

Run: `npm run testar:biblioteca && npm run lint && node scripts/conferir-regras-de-acesso.mjs && npx next build`
Expected: todas as conferências certas, sem erro de tipo, "tudo certo: 115 rotas com regra" e build sem erro.

Depois, as conferências de tela das tarefas 6 a 10 de novo, a 1280 e 390, e o caminho inteiro com dados reais, só leitura: início, uma área, um processo publicado, um processo não publicado com POP, um POP com imagens e arquivos, o PDF dos dois e a busca. Comparar o conteúdo com as páginas públicas de hoje.

- [ ] **Step 3: Documentar**

- `docs/decisoes.md`: decisão 324, "Biblioteca, etapa 1: leitura e busca por nome", com o que entrou, o que fica para as etapas 2 a 4, "Sem migração" e a linha "Verificado" só com o que foi rodado de fato.
- `docs/controle-de-acesso.md`: a exigência `consultar`, as rotas da biblioteca e o que cada uma entrega.
- `docs/superpowers/specs/2026-12-28-biblioteca-design.md`: a situação passa a "etapa 1 implementada".

- [ ] **Step 4: Commit e envio**

```bash
git add app/app/layout.tsx docs/decisoes.md docs/controle-de-acesso.md docs/superpowers/specs/2026-12-28-biblioteca-design.md
git commit -m "Biblioteca, etapa 1: item no menu do INCFlow e documentação (decisão 324)"
git push -u origin claude/focused-wright-20uxbi
```

O Rafael confere na prévia e promove para a produção.
