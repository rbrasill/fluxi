# Biblioteca, etapa 2 (Busca completa): plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A busca da Biblioteca passa a achar o documento também pelo texto de dentro (descrição, objetivo, etapas, atividades e passos), mostra o trecho encontrado em destaque e abre o resultado na etapa em que ele está.

**Architecture:** O servidor monta, para a organização escolhida, um índice só com os textos publicados que a pessoa consulta (`GET /api/biblioteca/indice`). A busca continua rodando no navegador, sobre o catálogo e esse índice, com as regras do protótipo (`docs/design/biblioteca/_busca.js`). O índice é pedido no primeiro uso da busca e trocado quando o catálogo mostra uma publicação nova.

**Tech Stack:** Next.js 16 (App Router), TypeScript, Supabase (PostgREST), Node 22 para o roteiro de teste, Playwright para as conferências de tela.

**Spec:** `docs/superpowers/specs/2026-12-28-biblioteca-design.md`, seções "Busca", "Rotas de dados" e "Como conferir". Referência das regras e do desenho: `docs/design/biblioteca/_busca.js`, `_sug.js`, `paginas.js` e `fim.js`.

Este plano cobre só a etapa 2. A etapa 1 já está no código (decisões 324 a 326), com a busca e as sugestões por nome.

## Global Constraints

- O índice só leva texto da versão publicada (`processos.publicacao`, `pops.publicacao`). Nenhum campo de trabalho entra.
- O índice só leva documento que a pessoa consulta (`Acesso.consulta`), da organização escolhida. Processo não publicado não tem texto no índice.
- Rota nova de API precisa de regra em `lib/server/guarda.ts`. `node scripts/conferir-regras-de-acesso.mjs` precisa terminar com "tudo certo: 116 rotas com regra".
- Toda consulta ao banco leva `.eq('tenant_id', TENANT_PADRAO)`.
- A busca roda no navegador: digitar não gera pedido ao servidor.
- As regras de casar palavra (sem acento, começo de palavra, mesma raiz, um erro de digitação em palavras de cinco letras ou mais) e os pesos são os do protótipo: nome 10, processo do POP 5, área 4, rótulo da parte 3, texto da parte 2, código 60.
- Sem migração nesta etapa.
- O estilo fica em `app/biblioteca/biblioteca.css`, debaixo de `.bib`. Nada em `app/globals.css` muda.
- Textos da interface em português, com os termos do INCFlow. Sem travessão em texto de tela ou de documentação.
- Nenhum nome de pessoa em exemplo ou teste. Testes só com dados fictícios.
- Commits pequenos, um por tarefa, com a atribuição pedida pela sessão.

## Decisões deste plano, para o Rafael rever

1. **Resultado aberto no ponto encontrado:** o link do resultado leva à etapa (`#etapa-N`). Achado na descrição ou no objetivo abre o documento no topo.
2. **Índice atualizado:** o desenho diz que o índice fica guardado enquanto a aba está aberta. Aqui ele é trocado quando o catálogo mostra uma publicação nova, para a busca não ficar com texto antigo.
3. **"Mostrar mais":** a página de busca mostra 50 resultados e um botão "Mostrar mais", em vez de desenhar tudo de uma vez (ponto em aberto da decisão 326).
4. **Quem executa o POP** também é buscado, numa parte "Quem executa".
5. **Campo de busca:** volta a dizer "Nome, código ou assunto", como no protótipo.
6. **Índice grande:** o servidor avisa no registro quando o índice de uma organização passa de 2 MB, o limite que o desenho deu para levar a busca ao servidor.

## Review Focus

1. **O índice não chega (rede ou erro do servidor):** a busca continua funcionando por nome, sem mensagem de erro, e o índice é pedido de novo no próximo uso. Teste de tela na tarefa 5.
2. **Termo que está no nome e no texto:** o resultado não mostra trecho, porque o nome já explica o achado. Teste na tarefa 2.
3. **Publicação nova com a aba aberta:** o índice antigo não é usado com o catálogo novo. Teste na tarefa 4 (assinatura) e de tela na tarefa 5.
4. **Troca de organização no meio da digitação:** o índice de uma organização nunca é usado com o catálogo de outra. Teste na tarefa 2 (índice de outra organização é ignorado).
5. **Etapa do POP sem passo:** a etapa que a página não mostra não entra na numeração do índice, para o link cair na etapa certa. Teste na tarefa 1.
6. **Texto vazio, só com pontuação ou muito longo:** a parte vazia não entra no índice, e o trecho nunca passa de uma linha e meia. Testes nas tarefas 1 e 2.

## Como conferir

- **Roteiro guardado:** `npm run testar:biblioteca` (ou `npm run testar:biblioteca -- <parte>`). Termina com `tudo certo: N conferências` ou sai com código 1.
- **Telas:** fora do repositório, como nas outras entregas: `npx next dev -p 3007` e um roteiro do Playwright que responde às rotas `/api/biblioteca*` com os dados fictícios de `scripts/biblioteca/dados.mjs`, a 1280 e 390 px.
- **Com dados reais, só leitura:** antes de entregar, pedir o índice no servidor local ligado ao banco, conferir o tamanho e buscar termos que só existem no texto de dentro.

## Arquivos

| Arquivo | Responsabilidade |
|---|---|
| `lib/biblioteca/tipos.ts` (modificar) | Tipos `ParteDoIndice` e `Indice` |
| `lib/biblioteca/indice.ts` (criar) | Regras puras: as partes buscáveis de um processo e de um POP |
| `lib/biblioteca/busca.ts` (modificar) | Busca sobre o catálogo e o índice, e o trecho em destaque |
| `lib/biblioteca/catalogo.ts` (modificar) | Assinatura do catálogo, para saber quando o índice ficou velho |
| `lib/biblioteca/enderecos.ts` (modificar) | Endereço com a âncora da etapa |
| `lib/biblioteca/cliente.ts` (modificar) | `obterIndice` |
| `lib/server/textos-da-busca.ts` (criar) | Lê e guarda as partes de cada documento publicado |
| `lib/server/biblioteca.ts` (modificar) | `indice(acesso, pedido)` |
| `app/api/biblioteca/indice/route.ts` (criar) | A rota |
| `lib/server/guarda.ts` (modificar) | A regra da rota |
| `components/biblioteca/Contexto.tsx` (modificar) | Guarda o índice, pede no primeiro uso e troca quando o catálogo muda |
| `components/biblioteca/ListaDeDocumentos.tsx` (modificar) | Destaque no nome, linha do trecho e link com âncora |
| `app/biblioteca/busca/page.tsx` (modificar) | Resultados com trecho e "Mostrar mais" |
| `components/biblioteca/CampoDeBusca.tsx` (modificar) | Sugestões com o índice e o texto do campo |
| `components/biblioteca/Topo.tsx` (modificar) | A tecla "/" |
| `scripts/biblioteca/indice.mjs`, `textos.mjs` (criar), `busca.mjs`, `catalogo.mjs`, `rotas.mjs` (modificar) | Testes |

---

### Task 1: As partes buscáveis de cada documento

**Files:**
- Modify: `lib/biblioteca/tipos.ts`, `lib/biblioteca/enderecos.ts`
- Create: `lib/biblioteca/indice.ts`
- Test: `scripts/biblioteca/indice.mjs`

**Interfaces:**
- Consumes: `EtapaPublica` (`lib/processo/etapas.ts`), `ConteudoPop` (`lib/pop/schema.ts`), `etapasDoDocumento` (`lib/pop/documento.ts`), `textoPuro` (`lib/pop/texto-rico.ts`).
- Produces:
  - `type ParteDoIndice = { ancora: string; rotulo: string; texto: string }` (âncora vazia: o topo do documento);
  - `type Indice = { organizacao: string | null; documentos: Record<string, ParteDoIndice[]> }`, com a chave `chaveDoDocumento(tipo, id)`;
  - `chaveDoDocumento(tipo: 'processo' | 'pop', id: string): string`, que devolve `` `${tipo}:${id}` ``;
  - `partesDoProcesso(p: { descricao: string; etapas: EtapaPublica[] }): ParteDoIndice[]`;
  - `partesDoPop(c: ConteudoPop): ParteDoIndice[]`;
  - `enderecoNaBiblioteca(tipo, id, ancora?: string)`: com âncora, termina em `#${ancora}`.

- [ ] **Step 1: Escrever o teste que falha**

```js
// scripts/biblioteca/indice.mjs
import { chaveDoDocumento, partesDoPop, partesDoProcesso } from '../../lib/biblioteca/indice.ts';
import { enderecoNaBiblioteca } from '../../lib/biblioteca/enderecos.ts';
import { P1, popDeExemplo, processoDeExemplo } from './dados.mjs';

export default async function (confere) {
  const pr = partesDoProcesso(processoDeExemplo);
  confere('processo: descrição no topo, sem as marcas do texto', pr[0].ancora === '' && pr[0].rotulo === 'Descrição' && pr[0].texto.startsWith('Atende os pedidos de material.') && !pr[0].texto.includes('<'));
  confere('processo: etapa com o texto e quem executa', pr[1].ancora === 'etapa-1' && pr[1].rotulo === 'Etapa 1: Receber o pedido' && pr[1].texto.includes('Confere se o pedido') && pr[1].texto.includes('Comprador'));
  confere('processo: atividade aponta para a etapa dela', pr.some((x) => x.ancora === 'etapa-2' && x.rotulo === 'Atividade 2.1: Abrir o pedido de compra' && x.texto.includes('Registra o pedido no sistema.')));
  confere('processo: atividade sem texto entra pelo nome e por quem executa', pr.some((x) => x.rotulo === 'Atividade 2.2: Aprovar o valor' && x.texto.includes('Analista financeiro')));
  confere('processo: sem descrição e sem etapas, nenhuma parte', partesDoProcesso({ descricao: '', etapas: [] }).length === 0);

  const po = partesDoPop(popDeExemplo.conteudo);
  confere('POP: objetivo e quem executa no topo', po[0].rotulo === 'Objetivo' && po[0].ancora === '' && po.some((x) => x.rotulo === 'Quem executa' && x.texto === 'Comprador' && x.ancora === ''));
  confere('POP: um passo por parte, com a etapa no rótulo', po.filter((x) => x.ancora === 'etapa-1').length === 2 && po.some((x) => x.rotulo === 'Etapa 2: Enviar para aprovação' && x.texto === 'Confira os dados e envie o pedido para aprovação.'));
  confere('POP: o texto do passo sai sem as marcas', po.some((x) => x.texto === 'Abra a tela Pedidos de compra e escolha Novo pedido.'));
  // A etapa sem passo não aparece na página: a seguinte é a "Etapa 1" lá e aqui.
  const comVazia = partesDoPop({ ...popDeExemplo.conteudo, procedimentos: [{ nome: 'Vazia', passos: [{ texto: '' }] }, { nome: 'Conferir', passos: [{ texto: 'Confira o saldo.' }] }] });
  confere('POP: etapa sem passo não conta na numeração', comVazia.some((x) => x.ancora === 'etapa-1' && x.rotulo === 'Etapa 1: Conferir') && !comVazia.some((x) => x.rotulo.includes('Vazia')));
  confere('POP: passo só com imagem não vira parte vazia', partesDoPop({ ...popDeExemplo.conteudo, objetivo: '', executor: '', procedimentos: [{ nome: 'Ver', passos: [{ texto: '', imagem_caminho: 'x.png' }] }] }).length === 0);
  confere('chave e endereço com âncora', chaveDoDocumento('pop', P1) === `pop:${P1}` && enderecoNaBiblioteca('processo', P1, 'etapa-2') === `/biblioteca/processo/${P1}#etapa-2` && enderecoNaBiblioteca('processo', P1) === `/biblioteca/processo/${P1}`);
}
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npm run testar:biblioteca -- indice`
Expected: falha com "Cannot find module" de `lib/biblioteca/indice.ts`.

- [ ] **Step 3: Implementar**

Em `lib/biblioteca/indice.ts`, as três funções. Regras:
- Processo: a parte "Descrição" (texto puro) e, para cada etapa `i`, a parte `Etapa ${i + 1}: ${nome}` com o texto e quem executa; para cada atividade `k`, a parte `Atividade ${i + 1}.${k + 1}: ${nome}` com o texto e quem executa. Todas as partes de uma etapa levam a âncora `etapa-${i + 1}`.
- POP: as partes "Objetivo" e "Quem executa" no topo; depois, com `etapasDoDocumento(c.procedimentos, () => true)`, uma parte por passo com texto, com o rótulo `Etapa ${n}` (mais `: ${nome}` quando a etapa tem nome) e a âncora `etapa-${n}`, em que `n` é a posição na lista devolvida.
- A parte com o texto vazio depois de `textoPuro(...).trim()` só entra quando é etapa ou atividade de processo (o nome delas já é buscável pelo rótulo).

Em `lib/biblioteca/tipos.ts`, os dois tipos. Em `lib/biblioteca/enderecos.ts`, o terceiro parâmetro.

- [ ] **Step 4: Rodar e ver passar**

Run: `npm run testar:biblioteca -- indice && npm run lint`
Expected: `tudo certo: 11 conferências` e nenhum erro de tipo.

- [ ] **Step 5: Commit**

```bash
git add lib/biblioteca/tipos.ts lib/biblioteca/enderecos.ts lib/biblioteca/indice.ts scripts/biblioteca/indice.mjs
git commit -m "Biblioteca: as partes buscáveis de processo e POP"
```

---

### Task 2: Busca com o texto de dentro e o trecho em destaque

**Files:**
- Modify: `lib/biblioteca/busca.ts`, `app/biblioteca/busca/page.tsx`, `components/biblioteca/CampoDeBusca.tsx` (só a troca do nome da função, para compilar)
- Test: `scripts/biblioteca/busca.mjs`

**Interfaces:**
- Consumes: `Indice`, `ParteDoIndice`, `chaveDoDocumento` (tarefa 1).
- Produces:
  - `type Achado = { item: ItemDoCatalogo; parte: ParteDoIndice | null }`;
  - `buscar(c: Catalogo, q: string, filtros?: { tipo?: 'processo' | 'pop' | ''; area?: string }, indice?: Indice | null): Achado[]`, que substitui `buscarNoCatalogo` (a função antiga sai);
  - `trecho(texto: string, q: string): { texto: string; marcado: boolean }[]`: vazio quando nenhuma palavra casa;
  - `realcar` e `codigoAchado` continuam como estão.

- [ ] **Step 1: Escrever os testes que falham**

Em `scripts/biblioteca/busca.mjs`, trocar `buscarNoCatalogo(c, q, f).map((x) => x.nome)` por `buscar(c, q, f).map((x) => x.item.nome)` em `nomes` (as conferências de hoje continuam valendo) e acrescentar:

```js
import { partesDoPop, partesDoProcesso, chaveDoDocumento } from '../../lib/biblioteca/indice.ts';
import { O1, O2, P1, Q1, popDeExemplo, processoDeExemplo } from './dados.mjs';

const indice = { organizacao: O1, documentos: { [chaveDoDocumento('processo', P1)]: partesDoProcesso(processoDeExemplo), [chaveDoDocumento('pop', Q1)]: partesDoPop(popDeExemplo.conteudo) } };
const achar = (q, f) => buscar(c, q, f, indice);

// "prazo" só está na etapa 3 do processo; "fornecedor" está nas etapas 2 e 3. A parte é a do primeiro termo.
confere('texto de dentro: acha pelo que só está numa etapa', achar('prazo fornecedor')[0]?.item.id === P1 && achar('prazo fornecedor')[0].parte.ancora === 'etapa-3');
confere('texto de dentro: acha pelo passo do POP, com a etapa', achar('informe')[0]?.item.id === Q1 && achar('informe')[0].parte.rotulo === 'Etapa 1: Preencher o pedido' && achar('informe')[0].parte.ancora === 'etapa-1');
confere('texto de dentro: sem acento, mesma raiz e um erro de digitação', achar('aprovacao')[0]?.item.id === Q1 && achar('escolher')[0]?.item.id === P1 && achar('imforme')[0]?.item.id === Q1);
confere('achado no nome não mostra parte', achar('compra')[0].item.nome === 'Compra de materiais' && achar('compra')[0].parte === null);
confere('nome vem antes do texto de dentro', achar('pedido').findIndex((x) => x.parte === null) === 0);
confere('todos os termos precisam casar, no nome ou no texto', achar('compra fornecedor')[0]?.item.id === P1 && achar('compra xyzxyz').length === 0);
confere('sem índice: só por nome, como antes', buscar(c, 'informe').length === 0 && buscar(c, 'informe', {}, null).length === 0);
confere('índice de outra organização é ignorado', buscar(c, 'informe', {}, { ...indice, organizacao: O2 }).length === 0);
confere('filtro de tipo vale para o achado no texto', achar('informe', { tipo: 'processo' }).length === 0 && achar('informe', { tipo: 'pop' }).length === 1);
confere('uma letra só não procura no texto', achar('q').every((x) => x.parte === null));

const longo = 'Escolhe o fornecedor e registra a compra. '.repeat(8);
const inteiro = (pedacos) => pedacos.map((p) => p.texto).join('');
const doComeco = trecho(longo, 'registra');
const corpo = inteiro(doComeco).slice(0, -2);
confere('trecho: a palavra em destaque, com reticências no fim e sem cortar palavra', doComeco.some((p) => p.marcado && p.texto === 'registra') && inteiro(doComeco).endsWith(' …') && inteiro(doComeco).length <= 180 && longo.startsWith(corpo) && longo[corpo.length] === ' ');
confere('trecho: no começo do texto não leva reticências na frente', !inteiro(doComeco).startsWith('…') && inteiro(trecho('Confere o saldo do estoque.', 'saldo')) === 'Confere o saldo do estoque.');
const doMeio = inteiro(trecho(`${'palavra '.repeat(20)}saldo final.`, 'saldo'));
confere('trecho: no meio do texto, reticências na frente e palavra inteira depois delas', doMeio.startsWith('… palavra ') && doMeio.endsWith('saldo final.'));
confere('trecho: sem palavra que case, vazio', trecho('Confere o saldo.', 'xyzxyz').length === 0 && trecho('', 'saldo').length === 0);
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npm run testar:biblioteca -- busca`
Expected: falha com "does not provide an export named 'buscar'".

- [ ] **Step 3: Implementar em `lib/biblioteca/busca.ts`**

A conta de cada documento segue `buscar` de `docs/design/biblioteca/_busca.js`:
- código com três caracteres ou mais contido num dos códigos do item: 60 pontos, sem parte;
- para cada termo, `fora = max(nome × 10, processo do POP × 5, área × 4)` e `dentro = max(texto da parte × 2, rótulo da parte × 3)` entre as partes; o termo vale `max(fora, dentro)`, e o documento só entra quando todos os termos valem mais que zero;
- a parte do achado é a primeira que melhora `dentro` no primeiro termo sem `fora`;
- com uma letra só, ou sem índice, ou com `indice.organizacao` diferente de `c.organizacao?.id`, vale a regra de hoje, só por nome.

As palavras de cada parte são separadas uma vez por índice (um `WeakMap<Indice, …>`), e não a cada letra digitada.

`trecho`: acha a primeira palavra do texto que casa com um termo, recorta de 60 caracteres antes a 110 depois, ajusta os dois cortes para o espaço mais próximo, põe `… ` na frente e ` …` no fim quando cortou e devolve os pedaços de `realcar` sobre o recorte.

Em `app/biblioteca/busca/page.tsx` e `components/biblioteca/CampoDeBusca.tsx`, trocar `buscarNoCatalogo(...)` por `buscar(...).map((x) => x.item)`, sem outra mudança.

- [ ] **Step 4: Rodar e ver passar**

Run: `npm run testar:biblioteca -- busca && npm run lint`
Expected: `tudo certo`, com as conferências novas, e nenhum erro de tipo.

- [ ] **Step 5: Commit**

```bash
git add lib/biblioteca/busca.ts app/biblioteca/busca/page.tsx components/biblioteca/CampoDeBusca.tsx scripts/biblioteca/busca.mjs
git commit -m "Biblioteca: busca pelo texto de dentro e trecho em destaque"
```

---

### Task 3: O índice no servidor

**Files:**
- Create: `lib/server/textos-da-busca.ts`, `app/api/biblioteca/indice/route.ts`
- Modify: `lib/server/biblioteca.ts`, `lib/server/guarda.ts`, `scripts/biblioteca/rotas.mjs`
- Test: `scripts/biblioteca/textos.mjs`

**Interfaces:**
- Consumes: `partesDoProcesso`, `partesDoPop`, `chaveDoDocumento` (tarefa 1); `catalogo(acesso, pedido)` (`lib/server/biblioteca.ts`).
- Produces:
  - `criarTextos(): (docs: { tipo: 'processo' | 'pop'; id: string; publicado_em: string }[]) => Promise<Map<string, ParteDoIndice[]>>` e `textosDaBusca`, a instância do servidor;
  - `indice(acesso: Acesso, pedido: { org?: string | null }): Promise<Indice>` em `lib/server/biblioteca.ts`;
  - `GET /api/biblioteca/indice?org=`, com a regra `'biblioteca/indice': { GET: 'livre' }`.

- [ ] **Step 1: Escrever o teste que falha**

`scripts/biblioteca/textos.mjs`, no molde de `scripts/biblioteca/acervo.mjs` (banco de mentira no lugar de `fetch`, que só devolve os campos pedidos) e com as pessoas de `servidor.mjs` (`leitorEm`). O banco tem, além de `linhas`, o POP restrito `Q_RESTRITO` em `P2` e, em toda linha, um campo de trabalho com o texto `TRABALHO`. Conferências:

```js
const doAdmin = await indice(admin, {});
confere('índice: só a organização escolhida', doAdmin.organizacao === O1 && !Object.keys(doAdmin.documentos).some((k) => k.includes(P_DA_O2)));
confere('índice: processo publicado e POP publicado têm partes', doAdmin.documentos[`processo:${P1}`]?.some((p) => p.rotulo === 'Etapa 1: Receber o pedido') && doAdmin.documentos[`pop:${Q1}`]?.some((p) => p.rotulo === 'Objetivo'));
confere('índice: processo não publicado, rascunho e arquivado ficam de fora', ![P2, P_ARQUIVADO].some((id) => `processo:${id}` in doAdmin.documentos) && ![Q_RASCUNHO, Q_ARQUIVADO].some((id) => `pop:${id}` in doAdmin.documentos));
confere('índice: nada de trabalho', !JSON.stringify(doAdmin).includes('TRABALHO'));
confere('índice: POP restrito só para quem está na lista dele', !(`pop:${Q_RESTRITO}` in (await indice(daOrganizacao, {})).documentos) && `pop:${Q_RESTRITO}` in (await indice(naLista, {})).documentos);
confere('índice: sem acesso, vazio', Object.keys((await indice(semNada, {})).documentos).length === 0);
confere('índice: outra organização, quando pedida', (await indice(admin, { org: O2 })).organizacao === O2);
// O texto de cada documento é lido uma vez e só de novo quando ele é publicado de novo.
const antes = pedidos.length; await indice(admin, {});
confere('índice: segundo pedido não relê texto', !pedidos.slice(antes).some((p) => /publicacao->(etapas|conteudo)/.test(p.campos)));
// O teste muda `publicado_em` e o texto do primeiro passo de Q1 no banco de mentira para 'Texto novo.' e avança o relógio 31 s.
// `novo` é o índice pedido depois disso, e `relidos`, os pedidos de texto (`publicacao->etapas` ou `publicacao->conteudo`) feitos nesse pedido.
confere('índice: publicação nova aparece, e só ela é relida', relidos.length === 1 && relidos[0].ids.join() === Q1 && novo.documentos[`pop:${Q1}`].some((p) => p.texto === 'Texto novo.'));
confere('toda consulta filtra o cliente', pedidos.every((p) => p.filtros.tenant_id === `eq.${TENANT_PADRAO}`));
```

Em `scripts/biblioteca/rotas.mjs`, acrescentar a conferência de que `regraDe('/api/biblioteca/indice', 'GET').regra === 'livre'`.

- [ ] **Step 2: Rodar e ver falhar**

Run: `npm run testar:biblioteca -- textos rotas`
Expected: falha com "does not provide an export named 'indice'".

- [ ] **Step 3: Implementar**

`lib/server/textos-da-busca.ts`: guarda, por documento, a data da publicação e as partes. Para os documentos pedidos que não conhece ou que têm outra `publicado_em`, lê em lotes de 100 ids: de `processos`, `id, descricao:publicacao->>descricao, etapas:publicacao->etapas`; de `pops`, `id, conteudo:publicacao->conteudo`. Passa o resultado por `partesDoProcesso` e `partesDoPop`.

`indice(acesso, pedido)`: monta o catálogo da pessoa para a organização pedida, pede os textos dos processos com `publicado` e de todos os POPs do catálogo e devolve `{ organizacao: c.organizacao?.id ?? null, documentos }`. Quando o JSON de `documentos` passa de 2 MB, um `console.warn` com a organização e o tamanho.

`app/api/biblioteca/indice/route.ts`: como `app/api/biblioteca/route.ts`, com `export const dynamic = 'force-dynamic'`.

- [ ] **Step 4: Rodar e ver passar**

Run: `npm run testar:biblioteca && npm run lint && node scripts/conferir-regras-de-acesso.mjs`
Expected: `tudo certo`, nenhum erro de tipo e "tudo certo: 116 rotas com regra".

- [ ] **Step 5: Commit**

```bash
git add lib/server/textos-da-busca.ts lib/server/biblioteca.ts lib/server/guarda.ts app/api/biblioteca/indice scripts/biblioteca/textos.mjs scripts/biblioteca/rotas.mjs
git commit -m "Biblioteca: índice da busca, só com o publicado que a pessoa consulta"
```

---

### Task 4: O índice no navegador

**Files:**
- Modify: `lib/biblioteca/catalogo.ts`, `lib/biblioteca/cliente.ts`, `components/biblioteca/Contexto.tsx`
- Test: `scripts/biblioteca/catalogo.mjs`

**Interfaces:**
- Consumes: `Indice` (tarefa 1), a rota da tarefa 3.
- Produces:
  - `assinaturaDoCatalogo(c: Catalogo | null): string` em `lib/biblioteca/catalogo.ts`: muda quando muda a organização, entra ou sai um documento ou muda a data de publicação de um deles;
  - `obterIndice(org: string | null): Promise<Indice>` em `lib/biblioteca/cliente.ts`;
  - em `useBiblioteca()`: `indice: Indice | null` e `pedirIndice(): void`.

- [ ] **Step 1: Escrever o teste que falha**

Em `scripts/biblioteca/catalogo.mjs`:

```js
const a0 = assinaturaDoCatalogo(c);
confere('assinatura: igual para o mesmo catálogo', a0 === assinaturaDoCatalogo(structuredClone(c)));
confere('assinatura: muda com publicação nova, documento a menos e outra organização',
  a0 !== assinaturaDoCatalogo({ ...c, pops: c.pops.map((o, i) => (i ? o : { ...o, publicado_em: '2027-01-01T00:00:00.000Z' })) })
  && a0 !== assinaturaDoCatalogo({ ...c, pops: c.pops.slice(1) })
  && a0 !== assinaturaDoCatalogo(montarCatalogo(acervo, () => true, { org: O2 })));
confere('assinatura: sem catálogo, vazia', assinaturaDoCatalogo(null) === '');
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npm run testar:biblioteca -- catalogo`
Expected: falha com "does not provide an export named 'assinaturaDoCatalogo'".

- [ ] **Step 3: Implementar**

`assinaturaDoCatalogo`: a organização e, em ordem de id, `tipo:id:publicado_em` de cada processo e POP.

`Contexto.tsx`:
- `pedirIndice()` não faz nada sem catálogo pronto, com um pedido em andamento ou quando o índice guardado já é o da assinatura atual; senão, chama `obterIndice(catalogo.organizacao?.id ?? null)` e guarda o resultado com a assinatura do catálogo daquele momento;
- a resposta de um pedido feito com outra assinatura é descartada;
- quando o catálogo muda de assinatura, o índice guardado sai (`indice` volta a `null`) e, se a busca já tinha sido usada, é pedido de novo;
- pedido que falha não guarda nada: o próximo `pedirIndice()` tenta de novo.

- [ ] **Step 4: Rodar e ver passar**

Run: `npm run testar:biblioteca -- catalogo && npm run lint`
Expected: `tudo certo` e nenhum erro de tipo.

- [ ] **Step 5: Commit**

```bash
git add lib/biblioteca/catalogo.ts lib/biblioteca/cliente.ts components/biblioteca/Contexto.tsx scripts/biblioteca/catalogo.mjs
git commit -m "Biblioteca: índice pedido no primeiro uso da busca e trocado quando há publicação nova"
```

---

### Task 5: Página de busca com trecho, etapa e "Mostrar mais"

**Files:**
- Modify: `app/biblioteca/busca/page.tsx`, `components/biblioteca/ListaDeDocumentos.tsx`, `app/biblioteca/biblioteca.css`

**Interfaces:**
- Consumes: `buscar`, `trecho`, `realcar`, `Achado` (tarefa 2); `indice`, `pedirIndice` (tarefa 4); `enderecoNaBiblioteca(tipo, id, ancora)` (tarefa 1).
- Produces: em `ListaDeDocumentos`, três propriedades opcionais: `termo?: string` (destaca no nome e na linha de onde o documento está), `complemento?: (i: ItemDoCatalogo) => ReactNode` (uma linha a mais, abaixo) e `ancora?: (i: ItemDoCatalogo) => string`. Sem elas, a lista fica como é hoje.

- [ ] **Step 1: Implementar**

- A página chama `pedirIndice()` ao abrir e busca com `buscar(catalogo, termo, { tipo, area }, indice)`.
- Cada resultado com parte mostra, numa linha abaixo de onde o documento está, o rótulo da parte com destaque e, depois de um ponto, o `trecho` do texto. O link leva a `enderecoNaBiblioteca(tipo, id, parte.ancora)`.
- O nome e a linha de onde o documento está ganham o destaque de `realcar`. O achado pelo código continua sem destaque no nome.
- A lista mostra os 50 primeiros. Abaixo, o botão `Mostrar mais` acrescenta 50; some quando não há mais. A contagem (`N resultados para “termo”`) continua sendo a do total. Mudar o termo ou um filtro volta aos 50.
- O anúncio para o leitor de tela continua com o total.

- [ ] **Step 2: Conferir na tela, a 1280 e 390 px, com dados fictícios**

Roteiro fora do repositório. Esperado:
- buscar "informe" mostra o POP com a linha `Etapa 1: Preencher o pedido. Informe o material, a quantidade e o prazo.`, com "Informe" em destaque, e o clique abre o POP com a etapa 1 no alto da tela;
- buscar "compra" mostra "Compra" em destaque no nome, sem linha de trecho;
- com a rota do índice respondendo 500, "informe" diz "Nada encontrado" e "compra" continua achando; ao limpar e digitar de novo, a rota é pedida outra vez;
- com 120 documentos fictícios e sem termo, aparecem 50, depois 100, depois 120, e o botão some;
- com a publicação de um POP trocada no catálogo (aba volta a ficar visível depois de um minuto), a rota do índice é pedida de novo;
- sem rolagem lateral e sem erro de script.

- [ ] **Step 3: Rodar o que já existe**

Run: `npm run testar:biblioteca && npm run lint`
Expected: `tudo certo` e nenhum erro de tipo.

- [ ] **Step 4: Commit**

```bash
git add app/biblioteca/busca/page.tsx components/biblioteca/ListaDeDocumentos.tsx app/biblioteca/biblioteca.css
git commit -m "Biblioteca: resultado da busca com o trecho, a etapa e Mostrar mais"
```

---

### Task 6: Sugestões com o texto de dentro e a tecla "/"

**Files:**
- Modify: `components/biblioteca/CampoDeBusca.tsx`, `components/biblioteca/Topo.tsx`

**Interfaces:**
- Consumes: `buscar`, `Achado` (tarefa 2); `indice`, `pedirIndice` (tarefa 4).

- [ ] **Step 1: Implementar**

- O campo chama `pedirIndice()` quando ganha o foco e passa o índice para `buscar`.
- A sugestão de um achado no texto mostra, na segunda linha, o rótulo da parte com destaque quando ele começa com "Etapa" ou "Atividade"; senão, onde o documento está, como hoje. O link leva à âncora da parte.
- O texto do campo passa a ser `Nome, código ou assunto`.
- Em `Topo.tsx`, a tecla "/" leva o foco ao campo de busca da tela (`#q-inicio`, `#q-busca` ou `#q-topo`, nessa ordem), menos quando a pessoa está num campo, numa lista de escolha ou numa área de texto, ou quando há uma janela aberta (`.bib [role="dialog"]`, ou as janelas de imagem e de arquivo).

- [ ] **Step 2: Conferir na tela, a 1280 e 390 px, com dados fictícios**

Esperado:
- no início, digitar "informe" sugere o POP com `Etapa 1: Preencher o pedido` na segunda linha, e o Enter na sugestão abre o POP na etapa 1;
- digitar "compra" sugere como hoje, com a área e o processo na segunda linha;
- "/" numa página de documento leva o foco ao campo do topo, sem escrever a barra; "/" dentro do campo escreve a barra; com a imagem ampliada, não faz nada;
- as 41 conferências de tela da etapa 1 continuam passando.

- [ ] **Step 3: Rodar o que já existe**

Run: `npm run testar:biblioteca && npm run lint`
Expected: `tudo certo` e nenhum erro de tipo.

- [ ] **Step 4: Commit**

```bash
git add components/biblioteca/CampoDeBusca.tsx components/biblioteca/Topo.tsx
git commit -m "Biblioteca: sugestões pelo texto de dentro e a tecla de atalho da busca"
```

---

### Task 7: Conferência final e documentação

**Files:**
- Modify: `docs/decisoes.md`, `docs/controle-de-acesso.md`, `docs/superpowers/specs/2026-12-28-biblioteca-design.md`

- [ ] **Step 1: Conferência completa**

Run: `npm run testar:biblioteca && npm run lint && node scripts/conferir-regras-de-acesso.mjs && npx next build`
Expected: todas as conferências certas, sem erro de tipo, "tudo certo: 116 rotas com regra" e build sem erro.

Depois, com dados reais e só leitura, no servidor local:
- o índice de cada organização responde 200, e o tamanho dele fica anotado;
- cada documento do índice está no catálogo da mesma organização, e nenhum processo não publicado tem texto nele;
- três termos que só existem no texto de dentro acham o documento certo, com o trecho, e o clique cai na etapa;
- as telas a 1280 e 390 px.

- [ ] **Step 2: Documentar**

- `docs/decisoes.md`: decisão 327, "Biblioteca, etapa 2: busca completa", com o que entrou, as seis decisões deste plano, "Sem migração" e a linha "Verificado" só com o que foi rodado de fato. Em "Em aberto", sai o ponto das listas grandes que foi resolvido, e fica o do catálogo inteiro no navegador.
- `docs/controle-de-acesso.md`: a rota do índice na tabela da Biblioteca.
- `docs/superpowers/specs/2026-12-28-biblioteca-design.md`: a situação passa a "etapas 1 e 2 implementadas".

- [ ] **Step 3: Commit e envio**

```bash
git add docs/decisoes.md docs/controle-de-acesso.md docs/superpowers/specs/2026-12-28-biblioteca-design.md
git commit -m "Biblioteca, etapa 2: documentação (decisão 327)"
git push -u origin claude/focused-wright-20uxbi
```

O Rafael confere na prévia e promove para a produção.
