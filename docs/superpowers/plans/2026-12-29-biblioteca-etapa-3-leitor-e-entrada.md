# Biblioteca, etapa 3 (Leitor da biblioteca e entrada): plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Criar o papel Leitor da biblioteca, que consulta o publicado na Biblioteca e não entra no INCFlow, torná-lo opção do acesso padrão e levar para a Biblioteca, depois do login, quem não tem nada no INCFlow.

**Architecture:** O papel novo entra na tabela de papéis com uma capacidade só, `consultar`. No servidor, "ter à vista" (`Acesso.visivel`), que hoje vale para qualquer papel, passa a pedir a capacidade `ver`: como todas as listas e as regras `navegar` do INCFlow decidem por ele, quem só consulta fica de fora de tudo sem mexer rota por rota. `Acesso.consulta` continua valendo para qualquer papel. A entrada usa uma pergunta só, "esta pessoa usa o INCFlow?", respondida pelo servidor em `/api/auth/eu`.

**Tech Stack:** Next.js 16 (App Router), TypeScript, Supabase (PostgREST), Node 22 para o roteiro de teste, Playwright para as conferências de tela, PostgreSQL 16 local e descartável para ensaiar a migração.

**Spec:** `docs/superpowers/specs/2026-12-28-biblioteca-design.md`, seções "O que o Rafael decidiu", "Papel novo: Leitor da biblioteca", "Topo", "Entrada depois do login e ligação com o INCFlow" e "Como conferir". Regras de acesso de hoje: `docs/controle-de-acesso.md`.

As etapas 1 e 2 já estão no código (decisões 324 a 327). Esta etapa não cria rota de API.

## Global Constraints

- O papel novo tem o id `leitor_biblioteca` e o nome "Leitor da biblioteca". A capacidade nova tem o id `consultar` e o nome "Consultar o publicado na Biblioteca". Todos os papéis têm essa capacidade.
- No servidor, o papel novo só vale para consultar. Para todo o resto do INCFlow, quem só tem Leitor da biblioteca é tratado como quem não tem acesso: não tem o recurso à vista, não passa nas regras `navegar` e não aparece nada para ele nas listas.
- Na Biblioteca, sem acesso a resposta é sempre "não encontrado" (404), nunca 403.
- Quem é responsável por criar um POP, valida um POP, confirma regras ou foi convidado para uma conversa com a Maia continua recebendo o acesso daquela tarefa (decisão 179), com qualquer papel.
- Antes da migração 0050, nada muda para ninguém: o código novo precisa funcionar com o banco de hoje.
- A migração é aplicada pelo Rafael. Nenhum agente lê `.env` nem acessa o banco de verdade. O ensaio da migração é num PostgreSQL local, criado e apagado para isso.
- Toda consulta ao banco leva `.eq('tenant_id', TENANT_PADRAO)`.
- `node scripts/conferir-regras-de-acesso.mjs` continua terminando com "tudo certo: 116 rotas com regra".
- Estilo das telas do INCFlow em `app/globals.css`, só nas classes dos componentes tocados. Estilo da Biblioteca em `app/biblioteca/biblioteca.css`, debaixo de `.bib`.
- Textos da interface em português, com os termos do INCFlow. Sem travessão em texto de tela ou de documentação.
- Nenhum nome de pessoa em exemplo ou teste. Testes só com dados fictícios.
- Commits pequenos, um por tarefa, com a atribuição pedida pela sessão.

## O que os dados de hoje dizem (só leitura, em 29/12/2026)

- 27 pessoas: 1 administradora, 15 com papel próprio (individual ou de grupo), 1 só com tarefa atribuída e 10 sem nada.
- Nenhuma das duas organizações tem acesso padrão definido: o grupo "Todas as pessoas" não tem papel em lugar nenhum.
- Consequência: a migração, como o desenho descreve (o padrão que é Leitor vira Leitor da biblioteca), não muda o acesso de ninguém hoje. Para as 10 pessoas sem nada passarem a consultar a Biblioteca, alguém precisa escolher "Leitor da biblioteca" como acesso padrão de cada organização.

## Decisões deste plano, para o Rafael rever

1. **Quem liga o acesso padrão:** a migração só converte o padrão que hoje é Leitor. Ela traz um bloco opcional, comentado, que dá "Leitor da biblioteca" como padrão às organizações que hoje não têm padrão nenhum. Recomendo deixar comentado e escolher o padrão à mão, no popup Acessos de cada organização: são duas, e a mudança fica visível para quem administra.
2. **Onde o papel pode ser dado:** além de acesso padrão, "Leitor da biblioteca" pode ser dado a uma pessoa ou a um grupo, na organização, na área, no processo ou no POP, como qualquer papel. Serve, por exemplo, para listar quem só consulta um POP restrito.
3. **Antes da migração:** escolher o papel novo mostra "O papel Leitor da biblioteca ainda não está disponível. Falta aplicar a migração 0050.", e nada é gravado. Organização criada antes da migração nasce sem acesso padrão, como hoje.
4. **Organização nova:** depois da migração, nasce com o acesso padrão Leitor da biblioteca (hoje nasce sem padrão).
5. **"Não ter nada no INCFlow":** a pessoa não é administradora, não tem Leitor ou papel maior em lugar nenhum, não cria nem valida POP, não confirma regras e está com "Minhas tarefas" vazia (o que cobre a conversa com a Maia).
6. **O desvio:** a entrada (`/`) decide no servidor. Abrir um endereço do INCFlow sem ter nada lá leva à Biblioteca pelo navegador, logo depois de a tela abrir: a moldura do INCFlow aparece por um instante.
7. **"Ir para o INCFlow":** some do menu da conta da Biblioteca para quem não tem nada no INCFlow.
8. **Correção de passagem:** o relatório da organização em Excel escolhia os POPs por "tem papel", e passa a escolher por "vê no INCFlow", para o papel novo não entrar nele.
9. **Tabela de papéis:** a linha "Ver processos, POPs, fluxogramas e regras" ganha "no INCFlow" no fim.

## Review Focus

1. **Quem só consulta chama direto uma rota do INCFlow:** toda rota que não é da Biblioteca responde 404 ou 403, e toda lista vem vazia. Teste na tarefa 3, que percorre a tabela de regras inteira.
2. **Rota aberta ("livre") criada depois:** o teste falha enquanto a rota não disser o que quem só consulta recebe. Teste na tarefa 3.
3. **Banco sem a migração 0050:** dar o papel responde com a mensagem clara, e criar organização não falha. Testes na tarefa 4.
4. **Papel menor num lugar mais específico:** Leitor na organização e Leitor da biblioteca numa área: aquela área some do INCFlow para a pessoa e continua na Biblioteca. Teste na tarefa 2.
5. **Quem só consulta e tem uma tarefa:** cai em "Minhas tarefas" e vê só o que a tarefa dá. Testes nas tarefas 2 e 5.
6. **A conferência da entrada falha (banco fora do ar):** a pessoa não fica presa: segue para "Minhas tarefas", como hoje. Teste na tarefa 5.

## Como conferir

- **Roteiro guardado:** `npm run testar:biblioteca` (ou `-- <parte>`). Termina com `tudo certo: N conferências` ou sai com código 1. Hoje são 269.
- **As partes rodam em ordem alfabética, no mesmo processo.** `acessosAtivos()` (`lib/server/acesso.ts`) guarda a resposta por 30 s, e a estrutura e as concessões, por 5 s. A parte que usa o banco de mentira com essas funções adianta o relógio em mais de um minuto antes do primeiro uso, chama `esquecerAcessos()` e devolve `fetch`, `Date.now`, `console` e `process.env` no fim.
- **Telas:** fora do repositório, com `npx next dev -p 3007` e um roteiro do Playwright que responde às rotas de dados com dados fictícios, a 1280 e 390 px.
- **Migração:** num PostgreSQL 16 local, descartável (tarefa 7).
- **Com dados reais, só leitura:** antes de entregar, comparar o acesso de cada pessoa no código de antes e no de agora (tarefa 7).

## Arquivos

| Arquivo | Responsabilidade |
|---|---|
| `lib/acesso/papeis.ts` (modificar) | O papel, a capacidade, o pacote de cada papel e as opções do acesso padrão |
| `lib/server/acesso.ts` (modificar) | À vista só com `ver`; consultar com qualquer papel; `usaOIncflow()` |
| `lib/server/relatorio-da-organizacao.ts` (modificar) | POPs do relatório por "vê no INCFlow" |
| `lib/server/guarda.ts` (modificar) | `conferirRegra`, para o teste percorrer a tabela com um acesso montado |
| `lib/server/gestao-de-acessos.ts` (modificar) | Aceitar o papel novo; mensagens do padrão e de antes da migração |
| `lib/server/organizacoes.ts` (modificar) | Organização nova com o acesso padrão Leitor da biblioteca |
| `supabase/migrations/0050_leitor_da_biblioteca.sql` (criar) | A tabela de acessos aceita o papel; o padrão Leitor vira Leitor da biblioteca |
| `lib/server/entrada.ts` (criar) | "Esta pessoa usa o INCFlow?" e o destino da entrada |
| `app/api/auth/eu/route.ts`, `lib/auth/eu.ts` (modificar) | O campo `incflow` de quem está logado |
| `app/page.tsx` (modificar) | A entrada decide entre "Minhas tarefas" e a Biblioteca |
| `components/DesvioParaABiblioteca.tsx` (criar), `app/app/layout.tsx` (modificar) | Quem não tem nada no INCFlow e abre um endereço dele vai para a Biblioteca |
| `components/biblioteca/Topo.tsx` (modificar) | "Ir para o INCFlow" só para quem usa o INCFlow |
| `components/acesso/TabelaDePapeis.tsx`, `components/acesso/DialogoDeAcessos.tsx` (modificar) | A coluna e a linha novas; o papel nas escolhas |
| `scripts/biblioteca/papeis.mjs`, `leitor.mjs`, `gestao.mjs`, `entrada.mjs` (criar), `acesso.mjs` (modificar) | Os testes |
| `docs/decisoes.md`, `docs/controle-de-acesso.md`, o desenho (modificar) | Decisão 328 e as regras de acesso |

---

### Task 1: O papel e a capacidade

**Files:**
- Modify: `lib/acesso/papeis.ts`
- Test: `scripts/biblioteca/papeis.mjs`

**Interfaces:**
- Produces:
  - `type Papel = 'gestor' | 'editor' | 'colaborador' | 'leitor' | 'leitor_biblioteca'`;
  - `type Capacidade`: ganha `'consultar'`;
  - `PAPEIS`: quinto item `{ id: 'leitor_biblioteca', nome: 'Leitor da biblioteca', resumo: 'Só consulta, na Biblioteca, o que está publicado. Não entra no INCFlow.' }`;
  - `CAPACIDADES`: primeiro item `{ id: 'consultar', nome: 'Consultar o publicado na Biblioteca' }`; o nome de `ver` passa a ser `'Ver processos, POPs, fluxogramas e regras no INCFlow'`;
  - `PACOTE`: `leitor_biblioteca: ['consultar']`, e `'consultar'` no começo de todos os outros;
  - `PAPEIS_DO_PADRAO: Papel[] = ['leitor_biblioteca', 'leitor', 'editor']`;
  - `veOIncflow(papel: Papel | null | undefined): boolean`, o mesmo que `pode(papel, 'ver')`.

- [ ] **Step 1: Escrever o teste que falha**

```js
// scripts/biblioteca/papeis.mjs
import { CAPACIDADES, NOME_DO_PAPEL, PACOTE, PAPEIS, PAPEIS_DO_PADRAO, ehPapel, maiorPapel, pode, veOIncflow } from '../../lib/acesso/papeis.ts';

export default async function (confere) {
  const semConsultar = (p) => PACOTE[p].filter((c) => c !== 'consultar').join();
  confere('leitor da biblioteca: só consulta', PACOTE.leitor_biblioteca.join() === 'consultar' && pode('leitor_biblioteca', 'consultar') && !pode('leitor_biblioteca', 'ver'));
  confere('todo papel consulta', PAPEIS.length === 5 && PAPEIS.every((p) => pode(p.id, 'consultar')));
  confere('os outros papéis ficam como eram', semConsultar('leitor') === 'ver' && semConsultar('colaborador') === 'ver,validar,confirmar,criar'
    && semConsultar('editor') === 'ver,validar,confirmar,criar,editar,publicar,conversas' && semConsultar('gestor') === 'ver,validar,confirmar,criar,editar,publicar,conversas,organizar,entrevistas,atribuir,acessos');
  confere('o maior de dois: o leitor da biblioteca perde de todos', maiorPapel('leitor_biblioteca', 'leitor') === 'leitor' && maiorPapel('leitor', 'leitor_biblioteca') === 'leitor'
    && maiorPapel('leitor_biblioteca', null) === 'leitor_biblioteca' && maiorPapel(null, 'leitor_biblioteca') === 'leitor_biblioteca' && maiorPapel(null, null) === null);
  confere('acesso padrão: leitor da biblioteca, leitor e editor', PAPEIS_DO_PADRAO.join() === 'leitor_biblioteca,leitor,editor');
  confere('nome e reconhecimento', NOME_DO_PAPEL.leitor_biblioteca === 'Leitor da biblioteca' && PAPEIS[4].id === 'leitor_biblioteca' && ehPapel('leitor_biblioteca') && !ehPapel('biblioteca'));
  confere('vê o INCFlow: do leitor para cima', !veOIncflow('leitor_biblioteca') && !veOIncflow(null) && ['leitor', 'colaborador', 'editor', 'gestor'].every((p) => veOIncflow(p)));
  confere('a tabela de capacidades começa por consultar', CAPACIDADES[0].id === 'consultar' && CAPACIDADES[0].nome === 'Consultar o publicado na Biblioteca' && CAPACIDADES.length === 12);
}
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npm run testar:biblioteca -- papeis`
Expected: falha com "does not provide an export named 'veOIncflow'".

- [ ] **Step 3: Implementar em `lib/acesso/papeis.ts`**

O peso do papel novo fica abaixo do Leitor. O comentário do alto do pacote ganha uma linha dizendo que o Leitor da biblioteca só consulta e não entra no INCFlow.

- [ ] **Step 4: Rodar e ver passar**

Run: `npm run testar:biblioteca && npm run lint`
Expected: `tudo certo`, com as 8 conferências novas, e nenhum erro de tipo (se outro arquivo enumerar os papéis num `Record<Papel, …>`, o erro de tipo aponta onde completar).

- [ ] **Step 5: Commit**

```bash
git add lib/acesso/papeis.ts scripts/biblioteca/papeis.mjs
git commit -m "Acesso: papel Leitor da biblioteca e capacidade de consultar"
```

---

### Task 2: No servidor, o papel novo só vale para consultar

**Files:**
- Modify: `lib/server/acesso.ts`, `lib/server/relatorio-da-organizacao.ts`
- Test: `scripts/biblioteca/acesso.mjs`

**Interfaces:**
- Consumes: `veOIncflow` (tarefa 1).
- Produces, em `class Acesso`:
  - `visivel(tipo, id)`: verdadeiro quando o papel da pessoa no recurso tem `ver`, ou quando há algo dentro que ela vê (como hoje, trocando "tem papel" por "tem papel com `ver`"). Quem confirma as regras do processo continua vendo o processo;
  - `consulta(tipo, id)`: no POP, ter qualquer papel nele; no processo, ter qualquer papel nele, confirmar as regras dele ou ter qualquer papel num POP dele;
  - `usaOIncflow(): boolean`: administrador ou modo antigo, sim; senão, `temAlgum('ver')`, ou ser responsável ou quem valida algum POP, ou quem confirma as regras de algum processo;
  - `resumo(recurso, id)`: `contexto` passa a ser verdadeiro para quem não tem `ver` no processo (sem papel, ou só com Leitor da biblioteca) e tem algo dentro dele. Hoje ele pede "sem papel", e quem só consulta e valida um POP ficaria sem a tela do processo;
  - no modo antigo (`ativo` falso), `pode(…, 'consultar')` é verdadeiro.

- [ ] **Step 1: Escrever os testes que falham**

Em `scripts/biblioteca/acesso.mjs`, com a estrutura que o arquivo já tem (`Q2` tem `EU` como responsável), acrescentar:

```js
const OUTRA = '50000000-0000-4000-8000-000000000002';
const com = (id, ...concessoes) => new Acesso({ ...pessoa, id }, true, estrutura(), new Map(concessoes));
const padraoBib = [`organizacao:${O1}`, { individual: null, grupo: null, padrao: 'leitor_biblioteca' }];
const soConsulta = com(OUTRA, padraoBib);
const DO_INCFLOW = ['ver', 'validar', 'confirmar', 'criar', 'editar', 'publicar', 'conversas', 'organizar', 'entrevistas', 'atribuir', 'acessos'];
const status = (a, r, id, e) => a.exigir(r, id, e).then(() => 0, (x) => x.status);

confere('leitor da biblioteca: consulta o processo e o POP', soConsulta.consulta('processo', P1) && soConsulta.consulta('pop', Q1) && soConsulta.papel('pop', Q1) === 'leitor_biblioteca');
confere('leitor da biblioteca: nada à vista no INCFlow', !soConsulta.visivel('organizacao', O1) && !soConsulta.visivel('area', A1) && !soConsulta.visivel('processo', P1) && !soConsulta.visivel('pop', Q1));
confere('leitor da biblioteca: nenhuma capacidade do INCFlow', DO_INCFLOW.every((c) => !soConsulta.pode('processo', P1, c) && !soConsulta.pode('pop', Q1, c)) && !soConsulta.temAlgum(...DO_INCFLOW) && !soConsulta.veRegras(P1) && !soConsulta.moveOuCopia(Q1) && !soConsulta.donoDoPop(Q1));
confere('leitor da biblioteca: navegar e ver respondem 404, consultar passa', await status(soConsulta, 'processo', P1, 'navegar') === 404 && await status(soConsulta, 'pop', Q1, 'ver') === 404 && await status(soConsulta, 'organizacao', O1, 'navegar') === 404 && await status(soConsulta, 'pop', Q1, 'consultar') === 0 && await status(soConsulta, 'processo', P1, 'consultar') === 0);
confere('leitor da biblioteca: restrito continua fechado', !soConsulta.consulta('processo', P2) && !soConsulta.consulta('pop', Q2) && !soConsulta.consulta('processo', P3) && await status(soConsulta, 'pop', Q3, 'consultar') === 404);
// EU é responsável pelo Q2: a tarefa dá o POP e o caminho até ele, e mais nada.
const comTarefa = com(EU, padraoBib);
confere('leitor da biblioteca com tarefa: vê só o que a tarefa dá', comTarefa.visivel('pop', Q2) && comTarefa.pode('pop', Q2, 'editar') && comTarefa.visivel('processo', P2) && comTarefa.visivel('area', A1) && !comTarefa.visivel('pop', Q1) && !comTarefa.visivel('processo', P1) && !comTarefa.pode('processo', P2, 'ver'));
confere('papel individual Leitor vence o padrão da biblioteca no mesmo lugar', com(OUTRA, [`organizacao:${O1}`, { individual: 'leitor', grupo: null, padrao: 'leitor_biblioteca' }]).visivel('pop', Q1));
const rebaixada = com(OUTRA, [`organizacao:${O1}`, { individual: 'leitor', grupo: null, padrao: null }], [`processo:${P1}`, { individual: 'leitor_biblioteca', grupo: null, padrao: null }]);
confere('leitor da biblioteca num lugar mais específico: ali só consulta', !rebaixada.visivel('processo', P1) && !rebaixada.visivel('pop', Q1) && rebaixada.consulta('processo', P1) && rebaixada.consulta('pop', Q1) && rebaixada.visivel('organizacao', O1));
confere('o padrão da biblioteca não rebaixa quem herda um papel maior', com(OUTRA, [`organizacao:${O1}`, { individual: null, grupo: 'editor', padrao: null }], [`area:${A1}`, { individual: null, grupo: null, padrao: 'leitor_biblioteca' }]).pode('pop', Q1, 'editar'));
confere('usa o INCFlow: quem vê, quem tem tarefa, administrador e modo antigo', !soConsulta.usaOIncflow() && comTarefa.usaOIncflow() && com(OUTRA, [`area:${A1}`, { individual: null, grupo: 'leitor', padrao: null }]).usaOIncflow()
  && new Acesso({ ...pessoa, nivel: 'admin' }, true, null, null).usaOIncflow() && new Acesso(pessoa, false, null, null).usaOIncflow() && !com(OUTRA).usaOIncflow());
confere('modo antigo: todo mundo consulta', new Acesso(pessoa, false, null, null).pode('pop', Q1, 'consultar'));
```

Mais duas conferências, com uma estrutura em que `OUTRA` é quem valida o `Q1` e outra em que confirma as regras do `P1`, as duas com o padrão Leitor da biblioteca na organização: nas duas, `usaOIncflow()` é verdadeiro e `visivel('processo', P1)` também. Na primeira (`queValida` é o acesso dela), o que a tela recebe do processo:

```js
const r = await queValida.resumo('processo', P1);
confere('leitor da biblioteca que valida um POP: o processo vem como contexto', r.contexto === true && r.papel === 'leitor_biblioteca' && !r.pode.includes('ver') && r.regras === false);
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npm run testar:biblioteca -- acesso`
Expected: falha em "leitor da biblioteca: nada à vista no INCFlow" e em `usaOIncflow is not a function`.

- [ ] **Step 3: Implementar**

Em `lib/server/acesso.ts`: `visivel`, `consulta`, `usaOIncflow`, o `contexto` de `resumo` e `'consultar'` nas capacidades do modo antigo, como em "Interfaces". O comentário do alto do arquivo ganha o item do papel novo. `papel()`, `subir()` e `concedido()` não mudam.

Em `lib/server/relatorio-da-organizacao.ts`, a escolha dos POPs troca `!!acesso.papel('pop', p.id)` por `acesso.visivel('pop', p.id)`.

O uso de `acesso.papel('processo', p.id)` em `lib/server/biblioteca.ts` (os processos vizinhos) fica como está: lá vale qualquer papel.

- [ ] **Step 4: Rodar e ver passar**

Run: `npm run testar:biblioteca && npm run lint`
Expected: `tudo certo` e nenhum erro de tipo. As conferências antigas de `acesso.mjs` e de `servidor.mjs` passam sem mudar o que esperam.

- [ ] **Step 5: Commit**

```bash
git add lib/server/acesso.ts lib/server/relatorio-da-organizacao.ts scripts/biblioteca/acesso.mjs
git commit -m "Acesso: o Leitor da biblioteca consulta e não tem nada à vista no INCFlow"
```

---

### Task 3: A tabela de regras inteira, para quem só consulta

**Files:**
- Modify: `lib/server/guarda.ts`
- Test: `scripts/biblioteca/leitor.mjs`

**Interfaces:**
- Consumes: `Acesso` com as regras da tarefa 2.
- Produces: `export type Regra` e `conferirRegra(regra: Regra, id: string | null, acesso: Acesso, pessoa: Pessoa): Promise<void>` em `lib/server/guarda.ts`. `guardar` passa a ser: achar a regra, recusar com 403 quando não há, e chamar `conferirRegra` com `await acessoDe(pessoa)`. O comportamento de `guardar` não muda.

- [ ] **Step 1: Escrever o teste que falha**

`scripts/biblioteca/leitor.mjs`. A pessoa só tem o acesso padrão Leitor da biblioteca na organização `O1`, sem tarefa. A estrutura é a de `acesso.mjs`, sem responsável. O banco de mentira (no lugar de `fetch`, como em `acervo.mjs`) só responde ao que `alvoDe` lê: um fluxograma e uma regra do `P1`, uma gravação do `Q1` e uma conversa do `P1` com outra pessoa convidada.

Para cada rota e método de `REGRAS`, o teste monta o endereço trocando `[id]` pelo id do recurso da regra (organização, área, processo, POP, fluxograma, gravação, conversa ou regra) e os outros parâmetros por um id qualquer, e chama `conferirRegra`:

```js
// esperado(regra): o que a regra responde a quem só consulta
const esperado = (regra) => (regra === 'livre' ? 'livre' : regra === 'admin' || 'algum' in regra ? 403 : regra[1] === 'consultar' ? 0 : 404);
confere('toda regra com recurso responde 404, menos consultar', falhas.length === 0, falhas);          // falhas: `${rota} ${metodo}: veio X, esperado Y`
confere('as rotas da Biblioteca passam', ['biblioteca/processos/[id]', 'biblioteca/pops/[id]', 'biblioteca/pops/[id]/pdf'].every((r) => passou(r, 'GET')));
```

As rotas "livre" não têm recurso no endereço: cada uma precisa estar nesta tabela do teste, dizendo como quem só consulta fica de fora, e o arquivo da rota precisa ter a chamada que a classe promete:

```js
const LIVRES = {
  'organizacoes GET': 'filtra', 'areas GET': 'filtra', 'processos GET': 'filtra', 'pops GET': 'filtra', 'fluxogramas GET': 'filtra', 'gravacoes GET': 'filtra', 'referencias GET': 'filtra', 'entrevistas GET': 'filtra',
  'areas POST': 'exige', 'processos POST': 'exige', 'pops POST': 'exige', 'fluxogramas POST': 'exige', 'gravacoes POST': 'exige', 'processos/[id]/conexoes GET': 'exige',
  'ia/melhorar-texto POST': 'exige', 'ia/ordem-da-etapa POST': 'exige', 'acessos GET': 'exige', 'acessos PUT': 'exige', 'acessos/restrito PUT': 'exige',
  'regras/pendentes GET': 'propria', 'perfil GET': 'propria', 'perfil PATCH': 'propria', 'tarefas GET': 'propria', 'acessos/meu GET': 'propria',
  'icones GET': 'aberta', 'biblioteca GET': 'biblioteca', 'biblioteca/indice GET': 'biblioteca',
};
// 'filtra': o arquivo da rota chama .visivel( ou .pode( ou temAlgum(.  'exige': chama exigirEm( ou .exigir(.
confere('toda rota livre diz o que quem só consulta recebe', semClasse.length === 0 && sobrando.length === 0, { semClasse, sobrando });
confere('as rotas livres que filtram ou exigem fazem isso no arquivo delas', semChamada.length === 0, semChamada);
```

E a trava para o código de depois: fora de `lib/server/acesso.ts`, `.papel(` só pode aparecer em `lib/server/biblioteca.ts`, uma vez.

```js
confere('papel() fora do controle de acesso: só o uso da Biblioteca', usosDePapel.join() === 'lib/server/biblioteca.ts', usosDePapel);   // percorre lib/ e app/, arquivos .ts e .tsx
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npm run testar:biblioteca -- leitor`
Expected: falha com "does not provide an export named 'conferirRegra'".

- [ ] **Step 3: Implementar `conferirRegra` em `lib/server/guarda.ts`**

- [ ] **Step 4: Rodar e ver passar**

Run: `npm run testar:biblioteca && npm run lint && node scripts/conferir-regras-de-acesso.mjs`
Expected: `tudo certo`, nenhum erro de tipo e "tudo certo: 116 rotas com regra". Se uma rota livre responder diferente do que a tabela diz, o defeito é da rota (ou da tarefa 2), e não da tabela: pare e relate.

- [ ] **Step 5: Commit**

```bash
git add lib/server/guarda.ts scripts/biblioteca/leitor.mjs
git commit -m "Acesso: teste que percorre todas as regras com quem só consulta a Biblioteca"
```

---

### Task 4: Dar o papel, o acesso padrão, a organização nova e a migração

**Files:**
- Modify: `lib/server/gestao-de-acessos.ts`, `lib/server/organizacoes.ts`
- Create: `supabase/migrations/0050_leitor_da_biblioteca.sql`
- Test: `scripts/biblioteca/gestao.mjs`

**Interfaces:**
- Consumes: `Papel`, `PAPEIS_DO_PADRAO` (tarefa 1).
- Produces:
  - `DefinirSchema` aceita `papel: 'leitor_biblioteca'`;
  - `definir(d, quem)`: o grupo padrão aceita os três papéis de `PAPEIS_DO_PADRAO`; para outro papel, 409 com `O acesso padrão só pode ser Leitor da biblioteca, Leitor ou Editor.`; quando o banco recusa o papel novo (erro `23514`, a migração 0050 não foi aplicada), 409 com `O papel Leitor da biblioteca ainda não está disponível. Falta aplicar a migração 0050.`;
  - `criar(d)` em `lib/server/organizacoes.ts`: depois de criar a organização, dá ao grupo padrão o papel `leitor_biblioteca` nela e chama `esquecerAcessos()`. Sem as tabelas de acesso, sem grupo padrão ou com o banco recusando o papel (`23514`), a organização é criada do mesmo jeito, sem acesso padrão. Outro erro nessa etapa vai para o registro (`console.error`) e não desfaz a organização.

- [ ] **Step 1: Escrever o teste que falha**

`scripts/biblioteca/gestao.mjs`, com um banco de mentira que também recebe escritas: guarda cada uma em `escritas` (`{ tabela, metodo, corpo }`) e deixa o teste escolher a resposta da tabela `acessos` (aceitar, ou recusar com `{ code: '23514' }`). Relógio adiantado e `esquecerAcessos()` no começo, como em "Como conferir".

```js
const noAcesso = (papel) => escritas.find((e) => e.tabela === 'acessos' && e.metodo === 'POST' && e.corpo.papel === papel);
const org = await criar({ nome: 'Empresa Nova' });
confere('organização nova: nasce com o acesso padrão Leitor da biblioteca', org.nome === 'Empresa Nova' && noAcesso('leitor_biblioteca')?.corpo.recurso_tipo === 'organizacao' && noAcesso('leitor_biblioteca').corpo.recurso_id === org.id && noAcesso('leitor_biblioteca').corpo.grupo_id === G_PADRAO && noAcesso('leitor_biblioteca').corpo.tenant_id === TENANT_PADRAO);
// com o banco recusando o papel novo
confere('organização nova, antes da migração 0050: criada sem acesso padrão, sem erro', (await criar({ nome: 'Outra Empresa' })).nome === 'Outra Empresa');
confere('antes da migração 0050: dar o papel responde com a mensagem clara', (await recusa(() => definir({ recurso: 'organizacao', id: O1, titular: { tipo: 'grupo', id: G_PADRAO }, papel: 'leitor_biblioteca' }, null))) === '409 O papel Leitor da biblioteca ainda não está disponível. Falta aplicar a migração 0050.');
// com o banco aceitando
confere('acesso padrão: aceita Leitor da biblioteca', (await definir({ recurso: 'organizacao', id: O1, titular: { tipo: 'grupo', id: G_PADRAO }, papel: 'leitor_biblioteca' }, null)) && !!noAcesso('leitor_biblioteca'));
confere('acesso padrão: recusa Gestor', (await recusa(() => definir({ recurso: 'organizacao', id: O1, titular: { tipo: 'grupo', id: G_PADRAO }, papel: 'gestor' }, null))) === '409 O acesso padrão só pode ser Leitor da biblioteca, Leitor ou Editor.');
confere('papel dado a uma pessoa: Leitor da biblioteca é aceito, e um nome qualquer não', DefinirSchema.safeParse({ recurso: 'pop', id: Q1, titular: { tipo: 'pessoa', id: EU }, papel: 'leitor_biblioteca' }).success && !DefinirSchema.safeParse({ recurso: 'pop', id: Q1, titular: { tipo: 'pessoa', id: EU }, papel: 'biblioteca' }).success);
confere('os acessos gravados levam o cliente', escritas.filter((e) => e.tabela === 'acessos' && e.metodo === 'POST').every((e) => e.corpo.tenant_id === TENANT_PADRAO));
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npm run testar:biblioteca -- gestao`
Expected: falha em "organização nova: nasce com o acesso padrão Leitor da biblioteca".

- [ ] **Step 3: Implementar em `gestao-de-acessos.ts` e `organizacoes.ts`**

- [ ] **Step 4: Criar `supabase/migrations/0050_leitor_da_biblioteca.sql`, com este conteúdo**

```sql
-- Leitor da biblioteca (decisão 328): o papel que só consulta, na Biblioteca, o que está publicado, sem entrar no
-- INCFlow. Enquanto esta migração não for aplicada, nada muda: o papel não pode ser dado, e o acesso padrão segue
-- como está.

-- A tabela de acessos passa a aceitar o papel novo.
alter table public.acessos drop constraint if exists acessos_papel_check;
alter table public.acessos add constraint acessos_papel_check check (papel in ('gestor', 'editor', 'colaborador', 'leitor', 'leitor_biblioteca'));

-- O acesso padrão das organizações que hoje é Leitor vira Leitor da biblioteca: quem só tinha o acesso padrão deixa
-- de ver o INCFlow e passa a ver só a Biblioteca. O Leitor dado à mão, a uma pessoa ou a um grupo, fica como está,
-- e o acesso padrão definido numa área, num processo ou num POP também.
-- ANTES DE APLICAR: dê o papel Leitor a quem precisa continuar vendo o INCFlow sem editar.
update public.acessos a
set papel = 'leitor_biblioteca', atualizado_em = now()
from public.grupos g
where a.grupo_id = g.id and g.padrao and a.recurso_tipo = 'organizacao' and a.papel = 'leitor';

-- OPCIONAL. Organização sem acesso padrão continua sem. Para toda pessoa cadastrada passar a consultar a Biblioteca
-- de todas as organizações, tire o comentário do bloco abaixo antes de rodar (ou escolha "Leitor da biblioteca" em
-- Organização › Acessos › Acesso padrão, uma organização por vez).
-- insert into public.acessos (tenant_id, recurso_tipo, recurso_id, grupo_id, papel)
-- select o.tenant_id, 'organizacao', o.id, g.id, 'leitor_biblioteca'
-- from public.organizacoes o
-- join public.grupos g on g.tenant_id = o.tenant_id and g.padrao
-- on conflict do nothing;
```

- [ ] **Step 5: Rodar e ver passar**

Run: `npm run testar:biblioteca && npm run lint`
Expected: `tudo certo` e nenhum erro de tipo. A migração não é rodada aqui: o ensaio é da tarefa 7.

- [ ] **Step 6: Commit**

```bash
git add lib/server/gestao-de-acessos.ts lib/server/organizacoes.ts supabase/migrations/0050_leitor_da_biblioteca.sql scripts/biblioteca/gestao.mjs
git commit -m "Acesso: dar o papel Leitor da biblioteca, o acesso padrão e a migração 0050"
```

---

### Task 5: A entrada depois do login

**Files:**
- Create: `lib/server/entrada.ts`, `components/DesvioParaABiblioteca.tsx`
- Modify: `app/api/auth/eu/route.ts`, `lib/auth/eu.ts`, `app/page.tsx`, `app/app/layout.tsx`, `components/biblioteca/Topo.tsx`
- Test: `scripts/biblioteca/entrada.mjs`

**Interfaces:**
- Consumes: `Acesso.usaOIncflow()` (tarefa 2), `minhasTarefas(pessoa, acesso)` (`lib/server/tarefas.ts`).
- Produces:
  - `usaOIncflow(pessoa: Pessoa | null, acesso: Acesso): Promise<boolean>` em `lib/server/entrada.ts`: `acesso.usaOIncflow()` ou "Minhas tarefas" com algum item. As tarefas só são lidas quando a primeira parte é falsa;
  - `destinoDaEntrada(ler: () => Promise<boolean>): Promise<'/app/tarefas' | '/biblioteca' | '/login'>`: `/biblioteca` quando `ler` responde falso; `/login` quando `ler` lança `ErroApi` 401; `/app/tarefas` nos outros casos, inclusive qualquer outro erro;
  - `/api/auth/eu`: a resposta de quem está logado ganha `incflow: boolean`;
  - `type Eu` (`lib/auth/eu.ts`): `incflow?: boolean` e `entraNoIncflow(eu: Eu | null | undefined): boolean`, que só é falso quando `eu.enabled` e `eu.incflow === false` (sem resposta ainda, ou com a resposta antiga, sem o campo, é verdadeiro).

- [ ] **Step 1: Escrever o teste que falha**

`scripts/biblioteca/entrada.mjs`, com o banco de mentira respondendo vazio a todas as tabelas, menos quando o teste põe uma conversa aberta com a pessoa convidada. Para saber quais tabelas e campos "Minhas tarefas" lê, veja `minhasTarefas` e o que ela chama.

```js
confere('só consulta e sem tarefa: não usa o INCFlow', await usaOIncflow(pessoa, soConsulta) === false);
confere('só consulta, convidada para uma conversa com a Maia: usa', await usaOIncflow(pessoa, soConsulta) === true);   // com a conversa no banco
const antes = pedidos.length;
confere('quem vê o INCFlow: usa, sem ler as tarefas', await usaOIncflow(pessoa, leitor) === true && pedidos.length === antes);
confere('administrador e desenvolvimento sem login: usam', await usaOIncflow(admin.pessoa, admin) === true && await usaOIncflow(null, semLogin) === true);
confere('destino: Biblioteca para quem não usa, tarefas para quem usa', await destinoDaEntrada(async () => false) === '/biblioteca' && await destinoDaEntrada(async () => true) === '/app/tarefas');
confere('destino: sessão que caiu vai para o login', await destinoDaEntrada(async () => { throw new ErroApi(401, 'Faça login para continuar.'); }) === '/login');
confere('destino: a conferência que falha não prende a pessoa', await destinoDaEntrada(async () => { throw new Error('banco fora do ar'); }) === '/app/tarefas');
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npm run testar:biblioteca -- entrada`
Expected: falha com "Cannot find module" de `lib/server/entrada.ts`.

- [ ] **Step 3: Implementar**

- `app/page.tsx`: componente de servidor assíncrono que chama `destinoDaEntrada(async () => { const a = await meuAcesso(); return usaOIncflow(a.pessoa, a); })` e redireciona. O `redirect` fica fora de qualquer `try` (ele funciona lançando um erro próprio do Next).
- `/api/auth/eu`: `incflow` com `usaOIncflow`. No modo de desenvolvimento sem login a resposta continua `{ enabled: false }`.
- `components/DesvioParaABiblioteca.tsx`: componente de cliente, sem desenho, posto em `app/app/layout.tsx`. Com `useEu()`, quando `entraNoIncflow(eu)` é falso, troca o endereço por `/biblioteca` (`router.replace`).
- `components/biblioteca/Topo.tsx`: o item "Ir para o INCFlow" do menu da conta só aparece quando `entraNoIncflow(eu)` é verdadeiro. Sem ele, o menu fica com o nome e "Sair".

- [ ] **Step 4: Conferir na tela, a 1280 e 390 px, com dados fictícios**

Roteiro fora do repositório, respondendo a `/api/auth/eu`:
- com `incflow: false`: abrir `/app/tarefas` e `/app/areas` termina em `/biblioteca`; na Biblioteca, o menu da conta tem o nome e "Sair", sem "Ir para o INCFlow";
- com `incflow: true` e sem o campo (resposta antiga): `/app/tarefas` fica onde está, e o menu da conta tem "Ir para o INCFlow";
- sem rolagem lateral e sem erro de script.

A decisão da raiz (`/`) roda no servidor e não é alcançada por esse roteiro: fica com o teste do passo 1 e com a conferência do Rafael na prévia.

- [ ] **Step 5: Rodar o que já existe**

Run: `npm run testar:biblioteca && npm run lint && node scripts/conferir-regras-de-acesso.mjs`
Expected: `tudo certo`, nenhum erro de tipo e "tudo certo: 116 rotas com regra".

- [ ] **Step 6: Commit**

```bash
git add lib/server/entrada.ts components/DesvioParaABiblioteca.tsx app/api/auth/eu/route.ts lib/auth/eu.ts app/page.tsx app/app/layout.tsx components/biblioteca/Topo.tsx scripts/biblioteca/entrada.mjs
git commit -m "Biblioteca: quem não tem nada no INCFlow entra pela Biblioteca"
```

---

### Task 6: As telas do Controle de acesso

**Files:**
- Modify: `components/acesso/TabelaDePapeis.tsx`, `components/acesso/DialogoDeAcessos.tsx`, `app/globals.css` (só as classes desses dois componentes, se a tabela não couber)

**Interfaces:**
- Consumes: `PAPEIS`, `CAPACIDADES`, `PACOTE`, `PAPEIS_DO_PADRAO` (tarefa 1); as mensagens da tarefa 4.

- [ ] **Step 1: Implementar**

- **Tabela de papéis:** a coluna "Leitor da biblioteca" e a linha "Consultar o publicado na Biblioteca" já vêm da tarefa 1. Nas linhas de editar e de publicar, o Leitor da biblioteca mostra "Só o POP atribuído", como o Leitor. A tabela precisa caber com cinco papéis: a 390 px, rola dentro da própria caixa, sem a página rolar de lado.
- **Popup Acessos:** o seletor do acesso padrão oferece, nessa ordem, a opção de hoje para nenhum ("Nenhum" ou "Herdado: …"), "Leitor da biblioteca", "Leitor" e "Editor". O seletor de papel para pessoa ou grupo oferece os cinco papéis, e o resumo abaixo dele mostra o texto do papel escolhido. O papel inicial para incluir alguém continua "Leitor". A mensagem do servidor de antes da migração aparece no aviso de erro que o popup já tem.
- **"Por que esta pessoa tem acesso"** (`app/app/pessoas/page.tsx`): já mostra o nome do papel pela tabela de nomes. Só conferir.

- [ ] **Step 2: Conferir na tela, a 1280 e 390 px, com dados fictícios**

Roteiro fora do repositório, respondendo às rotas de `/api/acessos*`, `/api/pessoas*`, `/api/grupos*` e `/api/auth/eu`:
- a tabela de papéis (na aba Papéis de `/app/pessoas` e em "Ver o que cada papel pode", no popup) tem cinco colunas de papel e doze linhas; a primeira linha é "Consultar o publicado na Biblioteca", com "sim" nos cinco; a coluna "Leitor da biblioteca" só tem "sim" nessa linha, e "Só o POP atribuído" em editar e publicar;
- no popup Acessos de uma organização, o acesso padrão tem as quatro opções na ordem pedida; escolher "Leitor da biblioteca" envia `papel: 'leitor_biblioteca'` para o grupo padrão;
- incluir uma pessoa com "Leitor da biblioteca" envia `papel: 'leitor_biblioteca'`, e a lista mostra "Leitor da biblioteca" ao lado dela;
- com a rota respondendo 409 e a mensagem da migração, o popup mostra a mensagem inteira e não fecha;
- "Por que esta pessoa tem acesso" mostra "Leitor da biblioteca" e "Acesso padrão";
- sem rolagem lateral da página e sem erro de script. Capturas da tabela e do popup nas duas larguras.

- [ ] **Step 3: Rodar o que já existe**

Run: `npm run testar:biblioteca && npm run lint`
Expected: `tudo certo` e nenhum erro de tipo.

- [ ] **Step 4: Commit**

```bash
git add components/acesso/TabelaDePapeis.tsx components/acesso/DialogoDeAcessos.tsx app/globals.css
git commit -m "Acesso: Leitor da biblioteca na tabela de papéis e no popup Acessos"
```

---

### Task 7: Conferência final e documentação

**Files:**
- Modify: `docs/decisoes.md`, `docs/controle-de-acesso.md`, `docs/superpowers/specs/2026-12-28-biblioteca-design.md`

- [ ] **Step 1: Rodar tudo**

Run: `npm run testar:biblioteca && npm run lint && node scripts/conferir-regras-de-acesso.mjs && npx next build`
Expected: `tudo certo`, nenhum erro de tipo, "tudo certo: 116 rotas com regra" e a compilação sem erro.

- [ ] **Step 2: Ensaiar a migração num PostgreSQL local, descartável**

Fora do repositório: criar um banco com as tabelas `tenants`, `organizacoes`, `grupos` e `acessos` no formato das migrações 0039 e 0040 (a restrição do papel criada como lá, para ter o mesmo nome), com três organizações (padrão Leitor, padrão Editor e sem padrão), um Leitor dado a uma pessoa e um padrão Leitor numa área. Conferir:
- antes da migração, gravar `leitor_biblioteca` é recusado com o código `23514`;
- depois, o padrão Leitor da organização virou `leitor_biblioteca`; o padrão Editor, a organização sem padrão, o Leitor da pessoa e o padrão da área ficaram como estavam; gravar `leitor_biblioteca` é aceito e um papel inventado é recusado;
- rodar a migração de novo não muda nada e não dá erro;
- com o bloco opcional sem o comentário, a organização sem padrão ganha `leitor_biblioteca`, e as outras não mudam.

Apagar o banco no fim.

- [ ] **Step 3: Conferir com dados reais, só leitura**

Fora do repositório, direto nas funções do servidor, bloqueando o que não for GET e sem imprimir nomes:
- para cada pessoa cadastrada e cada organização, área, processo e POP, `visivel`, `consulta` e as capacidades saem iguais no código de antes (`24f446f`) e no de agora. Como ninguém tem o papel novo, nada pode mudar;
- simulando "Leitor da biblioteca" como acesso padrão das duas organizações (só na memória): para cada pessoa que hoje não tem nada, o catálogo da Biblioteca tem documentos, e `visivel` é falso para todo recurso; para as pessoas com papel próprio ou tarefa, `visivel` não muda;
- quantas pessoas cairiam na Biblioteca e quantas em "Minhas tarefas" ao entrar, hoje e na simulação.

- [ ] **Step 4: Conferir as telas**

A 1280 e 390 px, com dados fictícios: os roteiros das tarefas 5 e 6, as 180 conferências da busca e da etapa 1 e as 54 das janelas de etapa e atividade continuam passando.

- [ ] **Step 5: Documentar**

- `docs/decisoes.md`: decisão 328, com o que mudou, as nove decisões deste plano, o que os dados de hoje dizem, o que foi verificado e o que não foi. Em "Em aberto": o passo a passo do Rafael para a migração (dar Leitor a quem precisa continuar vendo o INCFlow, aplicar a 0050, escolher o acesso padrão de cada organização) e a conferência depois dela.
- `docs/controle-de-acesso.md`: o papel e a capacidade novos na tabela de papéis, a regra "à vista só com ver", a exigência `consultar` com o papel novo, a entrada e o desvio, e a migração 0050 na lista.
- O desenho: situação "etapas 1, 2 e 3 implementadas", e o que saiu diferente dele.

- [ ] **Step 6: Commit e envio**

```bash
git add docs/decisoes.md docs/controle-de-acesso.md docs/superpowers/specs/2026-12-28-biblioteca-design.md
git commit -m "Biblioteca: decisão 328 (Leitor da biblioteca e entrada) e documentação"
git push -u origin claude/focused-wright-20uxbi
```
