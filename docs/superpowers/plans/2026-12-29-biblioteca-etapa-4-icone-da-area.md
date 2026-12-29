# Biblioteca, etapa 4 (ícone da área): plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Quem organiza uma área escolhe um ícone para ela, e o ícone aparece nos cartões de área do INCFlow e da Biblioteca.

**Architecture:** A área ganha a coluna `icone`, no formato do ícone do processo e sempre sem cor. O navegador manda só o nome do ícone, e o servidor guarda o desenho do catálogo dele. O seletor do processo passa a servir aos dois. Toda leitura da coluna tenta com ela e, no banco que ainda não a tem, lê de novo sem ela.

**Tech Stack:** Next.js 16 (App Router), TypeScript, Supabase (PostgREST), Node 22 para o roteiro de teste, Playwright para as conferências de tela, PostgreSQL 16 local e descartável para ensaiar a migração.

**Spec:** `docs/superpowers/specs/2026-12-28-biblioteca-design.md`, seção "Ícone da área". O ícone do processo, que serve de modelo: decisões 133 a 136 em `docs/decisoes.md`.

As etapas 1, 2 e 3 já estão em produção (decisões 324 a 329).

## Global Constraints

- **Campo novo:** `areas.icone`, no mesmo formato do ícone do processo (`{ nome, cor, nos }`), com `cor` sempre nula. Migração `0051_icone_da_area.sql`, aplicada pelo Rafael.
- **Quem escolhe:** quem pode organizar a área (Gestor dela ou de cima, e administrador).
- **Onde aparece:** nos cartões de área da Biblioteca, na cor da marca, e no cartão da área no INCFlow, no lugar do ícone fixo.
- **Sem ícone ou sem a migração:** o ícone padrão de área.
- O código funciona antes e depois da migração, em qualquer ordem, sem reiniciar nada.
- O desenho guardado sai sempre do catálogo do servidor. Desenho ou cor que venham no pedido são ignorados.
- Escolher o ícone não muda a data de atualização da área.
- O seletor do processo continua igual: 12 cores, "Sem ícone" e os mesmos pedidos ao servidor.
- Toda consulta ao banco leva `.eq('tenant_id', TENANT_PADRAO)`. Rota nova tem regra em `lib/server/guarda.ts`: `node scripts/conferir-regras-de-acesso.mjs` passa a terminar com "tudo certo: 117 rotas com regra".
- Nenhum acesso de escrita ao banco de verdade. Nenhum segredo em arquivo, comando ou registro.
- Textos em português, com os termos do INCFlow, sem travessão. Testes só com dados fictícios e sem nome de pessoa.
- Commits pequenos, um por tarefa, com a atribuição pedida pela sessão.

## O que existe hoje (só leitura, em 29/12/2026)

- São 11 áreas, em duas organizações (9 e 2). A tabela não tem a coluna `icone`; pedi-la responde 400 com o código `42703`, que é o que o código precisa reconhecer.
- O ícone de um processo guardado ocupa 249 caracteres em média e 889 no maior: não pesa nas listas nem no catálogo da Biblioteca.
- **Defeito que já está em produção:** no celular, o menu "…" da página da área e o da organização abrem 41 px para fora da tela, à esquerda, e cortam o ícone de cada item.

## Para o Rafael decidir antes de começar: onde se escolhe

O desenho aprovado põe "Escolher ícone" no menu de ações. Montando a tela, apareceu um problema: a página da área não mostra o ícone em lugar nenhum, então a pessoa salva e nada muda à vista dela.

```
A, a do desenho                              B, a sugestão
Compras          [Acessos] […] [Novo]        [ícone] Compras      [Acessos] […] [Novo]
4 processos            ┌────────────────┐    4 processos
                       │ ▢ Escolher ícone│
                       │ ───────────────│    Clicar no quadro abre a escolha,
                       │ ▢ Excluir área  │    como na página do processo.
                       └────────────────┘
```

- **A:** "Escolher ícone" no menu, com o ícone atual da área ao lado do texto. A escolha só se vê ao abrir o menu de novo ou nos cartões.
- **B (recomendo):** o quadro com o ícone fica ao lado do nome da área, na cor do cartão dela, e clicar nele abre a escolha. É o padrão que a página do processo já usa (decisão 133). O item do menu deixa de existir.

De uma opção para a outra só muda o passo 5 da tarefa 3 (e onde o roteiro de tela clica).

## Decisões deste plano, para o Rafael rever

1. **"Ícone padrão"** no lugar de "Sem ícone", na janela: a área sempre mostra um ícone, então "sem" não seria verdade.
2. **Antes da migração**, a escolha não é oferecida, em vez de aparecer e dar erro ao salvar.
3. **Só nos cartões:** na vista em lista das áreas continuam as iniciais. O menu lateral, a trilha e a página da área na Biblioteca não mudam.
4. **Quanto demora para aparecer na Biblioteca:** até 30 segundos para quem abre a página. Quem já está com ela aberta vê ao mudar de página ou voltar para a aba, depois de um minuto. É o tempo de qualquer mudança no catálogo.
5. **Correção de passagem:** no celular, o menu "…" da área e o da organização passam a abrir dentro da tela.

## Review Focus

1. **Banco sem a migração 0051:** a lista de áreas, a página da área, a da organização e a Biblioteca inteira continuam abrindo, iguais às de hoje. Testes nas tarefas 1 e 2.
2. **Outra falha do banco na mesma leitura:** continua sendo erro, e não vira "área sem ícone". Testes nas tarefas 1 e 2.
3. **Pedido com desenho próprio no corpo:** o que vem do navegador não é guardado nem mostrado. Teste na tarefa 1.
4. **Quem não organiza a área chama a rota:** 403, ou 404 para quem não vê a área. Tarefa 1 (`leitor.mjs` já percorre toda regra nova).
5. **O seletor do processo mexido por engano:** cor, "Sem ícone" e o pedido ao servidor continuam os de hoje. Conferência na tarefa 3.

## Como conferir

- **Roteiro guardado:** `npm run testar:biblioteca` (ou `-- <parte>`). Termina com `tudo certo: N conferências` ou sai com código 1. Hoje são 475.
- **Telas:** fora do repositório, com o servidor de desenvolvimento sem banco e um roteiro do Playwright que responde às rotas com dados fictícios, a 1280 e 390 px.
- **Migração:** num PostgreSQL 16 local, descartável (tarefa 4).
- **Com dados reais, só leitura:** as mesmas leituras no código de antes e no de agora (tarefa 4).

## Arquivos

| Arquivo | Responsabilidade |
|---|---|
| `supabase/migrations/0051_icone_da_area.sql` (criar) | A coluna `areas.icone` |
| `lib/server/icone-da-area.ts` (criar) | Ler com a coluna e, sem ela, sem o campo |
| `lib/server/areas.ts`, `lib/server/organizacoes.ts` (modificar) | O ícone nas leituras; `definirIcone` |
| `app/api/areas/[id]/icone/route.ts` (criar), `lib/server/guarda.ts` (modificar) | A rota que grava a escolha e a regra dela |
| `lib/server/acervo.ts`, `lib/biblioteca/catalogo.ts`, `lib/biblioteca/tipos.ts` (modificar) | O ícone no catálogo da Biblioteca |
| `components/IconeDaArea.tsx` (criar) | O ícone escolhido ou o padrão, na cor do lugar |
| `app/biblioteca/page.tsx` (modificar) | O cartão de área da Biblioteca |
| `components/CartaoArea.tsx`, `components/ListaDeAreas.tsx`, `lib/areas.ts`, `lib/organizacoes.ts` (modificar) | O cartão de área do INCFlow |
| `components/SeletorDeIcone.tsx`, `app/app/processos/[id]/page.tsx` (modificar) | O seletor serve ao processo e à área |
| `app/app/areas/[id]/page.tsx`, `app/globals.css` (modificar) | Onde se escolhe; o menu no celular |
| `scripts/biblioteca/areas.mjs` (criar), `acervo.mjs`, `catalogo.mjs`, `dados.mjs` (modificar) | Os testes |
| `docs/decisoes.md`, `docs/controle-de-acesso.md`, o desenho (modificar) | Decisão 330 |

---

### Task 1: A coluna, as leituras e a escolha no servidor

**Files:**
- Create: `supabase/migrations/0051_icone_da_area.sql`, `lib/server/icone-da-area.ts`, `app/api/areas/[id]/icone/route.ts`
- Modify: `lib/server/areas.ts`, `lib/server/organizacoes.ts`, `lib/server/guarda.ts`
- Test: `scripts/biblioteca/areas.mjs`

**Interfaces:**
- Consumes: `montarIcone(nome: string, cor: number | null): IconeDoProcesso` (`lib/server/icones.ts`), que recusa nome fora do Lucide com 400 e "Ícone desconhecido.".
- Produces:
  - `comIconeDaArea<T>(ler: (coluna: string) => Promise<T>): Promise<T>`: chama `ler(', icone')`; se o erro lançado tiver o código `42703` ou `PGRST204`, chama `ler('')`. Qualquer outro erro sobe. Não guarda a resposta: depois da migração, a leitura seguinte já traz o ícone;
  - `semIconeDaArea(e: unknown): boolean`, o reconhecimento desses dois códigos;
  - `areas.ts`: `definirIcone(id: string, nome: string | null): Promise<{ icone: IconeDoProcesso | null }>`;
  - `listar()`, `obter(id)` e `organizacoes.obter(id).areas[]` com `icone?: IconeDoProcesso | null`. O campo ausente quer dizer "banco sem a coluna"; nulo, "sem ícone escolhido";
  - `PUT /api/areas/[id]/icone`, corpo `{ nome: string | null }`, resposta `{ icone }`.

- [ ] **Step 1: Escrever o teste que falha**

Um banco de mentira como o de `livres.mjs`, que anota cada pedido (`tabela`, `metodo`, `campos`, `filtros`, `corpo`), com dois interruptores: `coluna = false` responde 400 com `42703` a quem lê `icone` de `areas` e com `PGRST204` a quem grava; `falha = true` responde 400 com `XX000` em `areas`. As linhas: `A1` com `{ nome: 'shopping-cart', cor: null, nos: [['path', { d: 'M3 3h2' }]] }`, `A2` sem ícone, e um processo com ícone próprio em `A1`, que a comparação da página também cobre.

```js
const tirar = ({ icone, ...resto }) => resto;
const LEITURAS = [
  ['lista', listar, (com) => com.map(tirar), (r) => r.find((a) => a.id === A1)],
  ['página', () => obter(A1), tirar, (r) => r],
  ['organização', () => obterOrganizacao(O1), (com) => ({ ...com, areas: com.areas.map(tirar) }), (r) => r.areas.find((a) => a.id === A1)],
];
for (const [nome, ler, semOCampo, aArea] of LEITURAS) {
  coluna = true; const com = await ler();
  confere(`${nome}: traz o ícone da área`, aArea(com).icone.nome === 'shopping-cart');
  coluna = false; const sem = await ler();
  confere(`${nome}: sem a coluna, o mesmo de antes e sem o campo`, isDeepStrictEqual(sem, semOCampo(com)) && !('icone' in aArea(sem)));
  coluna = true; falha = true; pedidos.length = 0;
  const erro = await ler().then(() => null, (e) => e);
  confere(`${nome}: outra falha do banco continua sendo falha`, erro?.code === 'XX000' && pedidos.filter((p) => p.tabela === 'areas').length === 1);
  falha = false;
}

const r = await definirIcone(A1, 'shopping-cart'), gravou = pedidos.at(-1);
confere('escolher: grava só o ícone, com o desenho do servidor e sem cor', Object.keys(gravou.corpo).join() === 'icone' && gravou.corpo.icone.cor === null && gravou.corpo.icone.nos.length > 0 && isDeepStrictEqual(r.icone, gravou.corpo.icone));
confere('escolher: só na área pedida', gravou.filtros.id === `eq.${A1}` && gravou.filtros.tenant_id === `eq.${TENANT_PADRAO}`);
confere('ícone padrão: grava nulo', (await definirIcone(A1, null)).icone === null && pedidos.at(-1).corpo.icone === null);
const recusa = (fazer) => fazer().then(() => 'passou', (e) => [e.status, e.message, e.codigo]);
pedidos.length = 0;
confere('nome fora do Lucide: 400, sem ir ao banco', isDeepStrictEqual(await recusa(() => definirIcone(A1, 'nao-existe')), [400, 'Ícone desconhecido.', undefined]) && pedidos.length === 0);
confere('área que não existe: 404', (await recusa(() => definirIcone(A_VAZIA, null)))[0] === 404);
coluna = false;
confere('escolher sem a coluna: 503 com o motivo', isDeepStrictEqual(await recusa(() => definirIcone(A1, 'shopping-cart')),
  [503, 'A escolha do ícone da área ainda não está disponível: falta aplicar a migração 0051 no banco.', 'falta_migracao']));
coluna = true;

const rota = async (corpo) => {
  const r = await PUT(new Request('https://x.test/', { method: 'PUT', body: JSON.stringify(corpo) }), { params: Promise.resolve({ id: A1 }) });
  return { status: r.status, corpo: await r.json() };
};
const { corpo: daRota } = await rota({ nome: 'shopping-cart', cor: 3, nos: [['script', {}]] });
confere('rota: desenho e cor do navegador são ignorados', daRota.icone.cor === null && !JSON.stringify([daRota, pedidos.at(-1).corpo]).includes('script'));
confere('rota: sem nome, com nome vazio ou que não é texto, 400', (await Promise.all([{}, { nome: ' ' }, { nome: 3 }].map(rota))).every((x) => x.status === 400));
confere('regra: quem organiza a área', regraDe(`/api/areas/${A1}/icone`, 'PUT').regra.join() === 'area,organizar');
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npm run testar:biblioteca -- areas`
Expected: falha porque `app/api/areas/[id]/icone/route.ts` não existe.

- [ ] **Step 3: Criar a migração**

```sql
-- Decisão 330: ícone da área, escolhido pela pessoa entre os ícones do Lucide. Guarda o nome do ícone e o desenho, no
-- formato do ícone do processo (migração 0030), com a cor sempre nula: a área não tem escolha de cor. Sem ícone, aparece
-- o ícone padrão de área. Enquanto esta migração não for aplicada, a escolha não é oferecida.
-- Pode ser aplicada antes ou depois do código, e rodar de novo não muda nada.
alter table public.areas add column if not exists icone jsonb;
```

- [ ] **Step 4: Implementar as leituras, `definirIcone`, a rota e a regra**

`definirIcone` segue a do processo (`lib/server/processos.ts`): atualiza só `icone`, sem tocar em `atualizado_em`; nenhuma linha atualizada é 404, "Área não encontrada". A rota valida `nome` com `z.string().trim().min(1).max(80).nullable()`. A regra fica logo abaixo de `'areas/[id]'`: `'areas/[id]/icone': { PUT: ['area', 'organizar'] }`. `criar` não muda: a área nasce sem ícone.

- [ ] **Step 5: Rodar e ver passar**

Run: `npm run testar:biblioteca && npm run lint && node scripts/conferir-regras-de-acesso.mjs`
Expected: `tudo certo`, nenhum erro de tipo e "tudo certo: 117 rotas com regra".

- [ ] **Step 6: Commit**

```bash
git add supabase/migrations/0051_icone_da_area.sql lib/server/icone-da-area.ts lib/server/areas.ts lib/server/organizacoes.ts lib/server/guarda.ts "app/api/areas/[id]/icone/route.ts" scripts/biblioteca/areas.mjs
git commit -m "Ícone da área: a coluna, as leituras e a rota da escolha"
```

---

### Task 2: O ícone na Biblioteca

**Files:**
- Create: `components/IconeDaArea.tsx`
- Modify: `lib/server/acervo.ts`, `lib/biblioteca/catalogo.ts`, `lib/biblioteca/tipos.ts`, `app/biblioteca/page.tsx`
- Test: `scripts/biblioteca/acervo.mjs`, `scripts/biblioteca/catalogo.mjs`, `scripts/biblioteca/dados.mjs`

**Interfaces:**
- Consumes: `comIconeDaArea` (tarefa 1).
- Produces:
  - `AreaDaBiblioteca` com `icone: IconeDoProcesso | null`; `LinhasDoCatalogo['areas'][number]` com `icone?: IconeDoProcesso | null`. O catálogo entrega nulo quando o campo falta;
  - `IconeDaArea({ icone, tamanho = 18 }: { icone?: IconeDoProcesso | null; tamanho?: number })`: o desenho escolhido ou `<Icone nome="areas">`, sempre um `svg` só, sem elemento em volta, na cor do lugar.

- [ ] **Step 1: Escrever os testes que falham**

Em `dados.mjs`, `A1` ganha `icone: ICONE_DE_COMPRAS` (exportado: `{ nome: 'shopping-cart', cor: null, nos: [['path', { d: 'M3 3h2' }]] }`), e `catalogoDeExemplo.areas` passa a ter `icone: null` em `A2` e `icone: ICONE_DE_COMPRAS` em `A1`.

```js
// catalogo.mjs: o catálogo inteiro já é comparado com o exemplo. A assinatura de valor fixo ('2clfdgl4l2w') não muda.
confere('assinatura: o ícone da área não a muda', a0 === assinaturaDoCatalogo({ ...c, areas: c.areas.map((a) => ({ ...a, icone: null })) }));

// acervo.mjs, logo depois da leitura sem novidade: `semIcone` faz o banco responder 400 com 42703 a quem pede a coluna
confere('acervo: a área vem com o ícone', primeira.a.areas.get(A1).icone?.nome === 'shopping-cart' && primeira.a.areas.get(A2).icone === null);
semIcone = true; agora += 31_000;
const antesDaMigracao = await lido(acervo);
confere('acervo: sem a coluna do ícone, a Biblioteca abre igual', antesDaMigracao.a.areas.size === linhas.areas.length && antesDaMigracao.a.processos.has(P1) && !antesDaMigracao.a.areas.get(A1).icone && antesDaMigracao.pedidos.length === 5);
semIcone = false; agora += 31_000;
confere('acervo: aplicada a migração, a leitura seguinte já traz o ícone', (await lido(acervo)).a.areas.get(A1).icone?.nome === 'shopping-cart');
```

As conferências de hoje que contam 4 pedidos e a da leitura que falha não mudam: provam que, com a coluna, não há leitura a mais, e que outra falha continua sendo falha.

- [ ] **Step 2: Rodar e ver falhar**

Run: `npm run testar:biblioteca -- acervo catalogo`
Expected: falham "o catálogo de exemplo, inteiro" e "acervo: a área vem com o ícone".

- [ ] **Step 3: Implementar o servidor, o catálogo e o cartão**

Em `app/biblioteca/page.tsx`, `<Icone nome="areas" tamanho={26} />` dá lugar a `<IconeDaArea icone={a.icone} tamanho={26} />`. O estilo não muda: `.bib .areas svg` já usa a cor da marca, e no celular a coluna do ícone tem 26 px.

- [ ] **Step 4: Rodar e ver passar**

Run: `npm run testar:biblioteca && npm run lint`
Expected: `tudo certo` e nenhum erro de tipo.

- [ ] **Step 5: Conferir na tela**

A 1280 e 390 px: a área com ícone mostra o desenho escolhido e a sem ícone mostra o padrão, os dois com 26 px e na cor da marca (`rgb(67, 56, 202)`); o nome da área continua alinhado ao ícone no celular; sem rolagem lateral e sem erro de script.

- [ ] **Step 6: Commit**

```bash
git add components/IconeDaArea.tsx lib/server/acervo.ts lib/biblioteca/catalogo.ts lib/biblioteca/tipos.ts app/biblioteca/page.tsx scripts/biblioteca/acervo.mjs scripts/biblioteca/catalogo.mjs scripts/biblioteca/dados.mjs
git commit -m "Biblioteca: o ícone escolhido no cartão da área"
```

---

### Task 3: O cartão e a escolha no INCFlow

**Files:**
- Modify: `lib/areas.ts`, `lib/organizacoes.ts`, `components/CartaoArea.tsx`, `components/ListaDeAreas.tsx`, `components/SeletorDeIcone.tsx`, `app/app/processos/[id]/page.tsx`, `app/app/areas/[id]/page.tsx`, `app/globals.css`

**Interfaces:**
- Consumes: `IconeDaArea` (tarefa 2) e `PUT /api/areas/[id]/icone` (tarefa 1).
- Produces:
  - `lib/areas.ts`: `icone?: IconeDoProcesso | null` em `AreaResumo` e `Area`; `definirIconeDaArea(id: string, nome: string | null): Promise<{ icone: IconeDoProcesso | null }>`;
  - `CartaoArea` e `AreaNaLista` com `icone?: IconeDoProcesso | null`;
  - `SeletorDeIcone({ alvo, aoSalvar, aoFechar })`, com `alvo: { tipo: 'processo' | 'area'; id: string; nome: string; icone: IconeDoProcesso | null }`.

- [ ] **Step 1: Escrever o roteiro de tela, que falha**

Fora do repositório, a 1280 e 390 px, com as rotas respondidas pelo roteiro:
- **cartões** (tela Áreas e página da organização): o ícone escolhido no quadro, na cor de hoje; sem ícone, o padrão; na vista em lista, as iniciais de hoje;
- **quem escolhe:** Gestor e administrador têm a escolha; Editor e Leitor, não; com a resposta sem o campo `icone` (antes da migração), ninguém;
- **a janela da área:** título com o nome da área, `aria-label` "Ícone da área Compras", sem a seção "Cor", prévia na cor da área; sem ícone, a prévia mostra o padrão; buscar "carrinho" acha "Carrinho de compras"; "Salvar" só acende depois de uma mudança;
- **salvar:** o corpo do pedido é exatamente `{"nome":"shopping-cart"}`; a janela fecha e a página mostra o ícone novo sem recarregar; reabrindo, ele está marcado;
- **"Ícone padrão":** a prévia volta ao padrão e o corpo é `{"nome":null}`;
- **erro do servidor:** a mensagem aparece na janela, que continua aberta e deixa tentar de novo;
- **a janela do processo, como hoje:** `aria-label` "Ícone do processo …", as 12 cores, "Sem ícone", e o corpo com `nome` e `cor`;
- **menu no celular:** nas páginas da área, da organização e da gravação, o menu "…" cabe inteiro na tela;
- nome de área com 120 letras, a 390 px: sem rolagem lateral. Nenhum erro de script em nenhuma tela.

- [ ] **Step 2: Rodar e ver falhar**

Expected: falham os cartões com ícone, a escolha e o menu no celular; passam a janela do processo e a vista em lista.

- [ ] **Step 3: Tipos, cartão e lista**

`CartaoArea` troca `<Icone nome="areas" tamanho={20} />` por `<IconeDaArea icone={icone} tamanho={20} />`. A cor do quadro continua `corDoAvatar(id)`.

- [ ] **Step 4: O seletor para os dois**

O que muda com `alvo.tipo`:

| | processo (como hoje) | área |
|---|---|---|
| `aria-label` da janela | Ícone do processo {nome} | Ícone da área {nome} |
| Prévia | cor escolhida; sem ícone, o quadradinho | `avatar-${corDoAvatar(id)}`; sem ícone, `<Icone nome="areas" tamanho={26} />` |
| Seção "Cor" | sim | não |
| Botão que tira o ícone | "Sem ícone", dica "Volta ao quadradinho colorido" | "Ícone padrão", dica "Volta ao ícone de área" |
| Salva com | `definirIconeDoProcesso(id, nome, nome ? cor : null)` | `definirIconeDaArea(id, nome)` |

A página do processo passa a chamar `alvo={{ tipo: 'processo', id: p.id, nome: nome.trim() || p.nome, icone: p.icone }}`.

- [ ] **Step 5: Onde se escolhe, na página da área**

`const escolheIcone = organiza && a.icone !== undefined`. Ao salvar, `setA((x) => x && { ...x, icone })` e a janela fecha. Depois, só a opção que o Rafael escolher:

- **Opção A:** `<IconeDaArea icone={a.icone} tamanho={18} />Escolher ícone` como primeiro item do menu, quando `escolheIcone`. A linha que separa "Excluir área" aparece quando há item antes dela. Em `app/globals.css`, `.menu-com-icones .menu-perigo { gap: 12px; }`, para o texto de "Excluir área" alinhar com os outros.
- **Opção B:** o nome da área fica numa `.proc-nome-linha`, depois de um `<button className="proc-icone" disabled={!escolheIcone}>` com `<span className={`pasta-cor com-icone avatar-${corDoAvatar(a.id)}`}><IconeDaArea icone={a.icone} tamanho={22} /></span>`. Dica e `aria-label`: "Trocar o ícone da área" quando há ícone e "Escolher um ícone para a área" quando não há, como no processo. Sem CSS novo.

- [ ] **Step 6: O menu no celular**

Em `app/globals.css`, junto de `.page-head .actions` na faixa de até 700 px: o menu abre a partir da margem esquerda da fileira de botões (`.page-head > .actions` com `position: relative`, `.menu` com `position: static`, `.menu-list` com `left: 0; right: auto`). Só para o menu que é filho direto de `.page-head > .actions`: os do processo e do POP não mudam.

- [ ] **Step 7: Rodar e ver passar**

Run: o roteiro de tela, `npm run testar:biblioteca` e `npm run lint`
Expected: todas as conferências certas nas duas larguras, `tudo certo` e nenhum erro de tipo. Olhar as capturas das duas larguras.

- [ ] **Step 8: Commit**

```bash
git add lib/areas.ts lib/organizacoes.ts components/CartaoArea.tsx components/ListaDeAreas.tsx components/SeletorDeIcone.tsx "app/app/processos/[id]/page.tsx" "app/app/areas/[id]/page.tsx" app/globals.css
git commit -m "Áreas: escolher o ícone, no cartão e na página da área"
```

---

### Task 4: Conferência final e documentação

**Files:**
- Modify: `docs/decisoes.md`, `docs/controle-de-acesso.md`, `docs/superpowers/specs/2026-12-28-biblioteca-design.md`

- [ ] **Step 1: Rodar tudo**

Run: `npm run testar:biblioteca && npm run lint && node scripts/conferir-regras-de-acesso.mjs && npx next build`
Expected: `tudo certo`, nenhum erro de tipo, "tudo certo: 117 rotas com regra" e a compilação sem erro. Rodar também as conferências de tela da etapa 1 (o início e a área da Biblioteca).

- [ ] **Step 2: Ensaiar a migração num PostgreSQL local, descartável**

Com a tabela `areas` de hoje e algumas linhas: depois da 0051, a coluna existe, é `jsonb`, aceita nulo, e as linhas ficaram como estavam; rodar de novo não dá erro nem apaga um ícone já guardado. Apagar o banco no fim.

- [ ] **Step 3: Conferir com dados reais, só leitura**

Bloqueando o que não for GET e sem imprimir nomes, no banco de hoje, ainda sem a coluna: `listar()`, `obter()` das 11 áreas, `obter()` das duas organizações e o catálogo da Biblioteca das duas saem iguais no código de antes e no de agora, fora o `icone: null` das áreas no catálogo.

- [ ] **Step 4: Documentar**

- `docs/decisoes.md`: decisão 330, com a opção escolhida pelo Rafael, as decisões deste plano, o que foi conferido e o que não foi. Em "Em aberto", sai a "próxima etapa" da Biblioteca e entra a aplicação da 0051.
- `docs/controle-de-acesso.md`: escolher o ícone da área entra em "organizar".
- O desenho: as quatro etapas implementadas e, se for a opção B, onde ficou a escolha.
- A descrição do PR ganha a seção da etapa 4.

- [ ] **Step 5: Commit e envio**

```bash
git add docs/decisoes.md docs/controle-de-acesso.md docs/superpowers/specs/2026-12-28-biblioteca-design.md
git commit -m "Biblioteca: decisão 330 (ícone da área) e documentação"
git push -u origin claude/focused-wright-20uxbi
```

## Depois da entrega, pelo Rafael

Aplicar a `0051_icone_da_area.sql` e promover a prévia, em qualquer ordem. Com as duas coisas feitas, a escolha aparece na página da área. Voltar a produção para uma versão anterior também é seguro: ela ignora a coluna.
