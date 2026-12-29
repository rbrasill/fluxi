# Tirar da Biblioteca: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Quem publica um processo ou POP consegue tirá-lo da Biblioteca e pô-lo de volta, sem arquivar e sem perder a versão publicada.

**Architecture:** `processos` e `pops` ganham a coluna `fora_da_biblioteca_em`: nula, o documento publicado está na Biblioteca; com data, está fora. O acervo e as páginas da Biblioteca passam a tratá-lo como tratam o arquivado. No INCFlow, um cartão "Biblioteca" com chave, igual ao "Página pública", mostra o estado e muda. Sem a migração, tudo funciona como hoje.

**Tech Stack:** Next.js 16, TypeScript, Supabase (PostgREST), Node 22 para os testes, Playwright para as telas.

**Spec:** a conversa com o Rafael de 29/12/2026, resumida em "Decisões", e o desenho da Biblioteca (`docs/superpowers/specs/2026-12-28-biblioteca-design.md`). Modelo do cartão e da chave: página pública (decisões 34, 35 e 129).

## Decisões para o Rafael

1. **Onde fica.** A: item "Tirar da Biblioteca" no menu "…". **B (recomendo): cartão "Biblioteca" com chave**, em cima do "Página pública". Mostra se o documento está ou não na Biblioteca, que é o que hoje falta, e serve para tirar e para voltar. O plano está escrito para a B.
2. **Os POPs do processo.** **Recomendo que saiam junto** e voltem junto, como no arquivamento. A alternativa é continuarem na Biblioteca debaixo de "Processo não publicado". Um POP sozinho também pode sair, pela chave dele.
3. **O selo "Offline".** No alto da página e nas listas, ele fala só da página pública, e um processo que está na Biblioteca aparece como "Offline". Sugiro o selo dizer onde o documento está: "Publicado" quando está na Biblioteca e "Fora da Biblioteca" quando não está. A página pública fica só no cartão dela. É a tarefa 4, feita só com o sim do Rafael, porque muda a decisão 130.

O que muda em relação ao que foi dito antes, por causa da chave:
- **Página pública independente:** cada chave cuida do seu lugar. Tirar da Biblioteca não desliga o link público.
- **Publicar de novo não põe de volta:** a chave continua como a pessoa deixou, como já é na página pública.

## Global Constraints

- **Quem pode:** quem pode publicar o documento (`publicar`), como na página pública.
- **Fora da Biblioteca é fora de tudo nela:** listas, busca, sugestões, página, PDF, imagem do fluxograma e arquivos. Endereço aberto direto responde 404, igual a documento que não existe.
- A versão publicada, o histórico de versões e a data de atualização não mudam. Nada sai nem volta sozinho.
- Migração `0052_fora_da_biblioteca.sql`, aplicada pelo Rafael, antes ou depois do código. Sem ela, o cartão não aparece.
- Toda consulta leva `.eq('tenant_id', TENANT_PADRAO)`. Rotas novas têm regra: 119 no total.
- Textos em português, sem travessão. Testes só com dados fictícios.

## Review Focus

1. **Documento fora aberto por endereço guardado, PDF, imagem ou arquivo:** 404 na hora, sem esperar os 30 segundos do acervo. Tarefa 2.
2. **Processo fora com POPs dentro:** nenhum POP dele aparece nem abre. Tarefa 2.
3. **Banco sem a migração:** a Biblioteca, o processo e o POP abrem como hoje. Tarefas 1 e 2.
4. **Página pública ligada e Biblioteca desligada:** o link público continua funcionando. Tarefa 2.
5. **Cópia de processo ou POP:** nasce sem a marca. Tarefa 1.

## Arquivos

| Arquivo | Responsabilidade |
|---|---|
| `supabase/migrations/0052_fora_da_biblioteca.sql` (criar) | A coluna nas duas tabelas |
| `lib/server/na-biblioteca.ts` (criar) | Ler com e sem a coluna; mudar; conferir se está fora |
| `app/api/processos/[id]/biblioteca/route.ts`, `app/api/pops/[id]/biblioteca/route.ts` (criar), `lib/server/guarda.ts` | As rotas da chave e as regras |
| `lib/server/acervo.ts`, `lib/biblioteca/catalogo.ts`, `lib/server/biblioteca.ts` | O que está fora não aparece nem abre |
| `lib/server/processos.ts`, `lib/server/pops.ts`, `lib/processos.ts`, `lib/pops.ts` | O estado na página do documento e a chamada da chave |
| `components/CartaoDaBiblioteca.tsx` (criar), as duas páginas | O cartão |
| `scripts/biblioteca/na-biblioteca.mjs` (criar), `acervo.mjs`, `catalogo.mjs`, `servidor.mjs` | Os testes |

---

### Task 1: A coluna e a chave no servidor

**Interfaces (Produces):**
- `comColunaDaBiblioteca<T>(ler: (coluna: string) => Promise<T>): Promise<T>`: chama `ler(', fora_da_biblioteca_em')` e, com `42703` ou `PGRST204`, `ler('')`. Outro erro sobe.
- `definirNaBiblioteca(tipo: 'processo' | 'pop', id: string, dentro: boolean): Promise<{ fora_da_biblioteca_em: string | null }>`.
- `obter` do processo e do POP com `fora_da_biblioteca_em?: string | null` (ausente: sem a migração). O do POP traz também `processo_fora_da_biblioteca: boolean`.
- `PUT /api/processos/[id]/biblioteca` e `PUT /api/pops/[id]/biblioteca`, corpo `{ dentro: boolean }`.

- [ ] **Step 1: Teste que falha**, em `scripts/biblioteca/na-biblioteca.mjs`, com banco de mentira. Conferências, para processo e POP:
  - tirar grava só `fora_da_biblioteca_em`, com data, no id e no cliente certos; pôr de volta grava nulo;
  - pôr de volta documento não publicado: 409, "Publique o processo para ele aparecer na Biblioteca." (ou "o POP"); arquivado: 409;
  - documento que não existe: 404; sem a coluna: 503, código `falta_migracao`, "Tirar da Biblioteca ainda não está disponível: falta aplicar a migração 0052 no banco.";
  - corpo sem `dentro` ou com texto: 400; regra das duas rotas: `processo,publicar` e `pop,publicar`;
  - `obter` sem a coluna: igual ao de hoje e sem o campo; outra falha do banco continua falha;
  - copiar processo e copiar POP não levam a coluna.
- [ ] **Step 2: Rodar e ver falhar:** `npm run testar:biblioteca -- na-biblioteca`.
- [ ] **Step 3: Migração**

```sql
-- Decisão 332: tirar da Biblioteca um processo ou POP publicado, sem arquivar. Nula: o publicado aparece na Biblioteca.
-- Com data: está fora desde então, e a versão publicada continua guardada. O processo leva os POPs dele junto.
-- Pode ser aplicada antes ou depois do código, e rodar de novo não muda nada.
alter table public.processos add column if not exists fora_da_biblioteca_em timestamptz;
alter table public.pops add column if not exists fora_da_biblioteca_em timestamptz;
```

- [ ] **Step 4: Implementar, rodar tudo** (`npm run testar:biblioteca`, `npm run lint`, `node scripts/conferir-regras-de-acesso.mjs` com 119 rotas) **e commit.**

### Task 2: O que está fora some da Biblioteca

**Interfaces:** `LinhasDoCatalogo['processos' | 'pops'][number]` ganha `fora_da_biblioteca_em?: string | null`. `indexar` deixa de fora o que tem data, junto com o arquivado; o POP de um processo que saiu já sai por não achar o processo. Em `biblioteca.ts`, `lerProcesso` e `lerPop` conferem a coluna direto no banco, e o POP confere também a do processo. `lerVersaoPublicada`, que serve ao link público, não muda.

- [ ] **Step 1: Testes que falham**
  - `catalogo.mjs`: processo fora some com os POPs dele; POP fora some sozinho; área que fica sem documento some; a assinatura do catálogo muda, para a busca reler o índice;
  - `acervo.mjs`: tirar e pôr de volta aparecem na leitura seguinte, sem abrir de novo a publicação; sem a coluna, tudo igual;
  - `servidor.mjs`: com o documento fora, as oito rotas da Biblioteca respondem sem ele: 404 em processo, imagem, PDF, POP, PDF do POP e arquivo, inclusive com o acervo ainda guardado; ausente no catálogo e no índice; citado no texto de outro documento, sem link; a página pública com a chave dela ligada continua abrindo.
- [ ] **Step 2: Ver falhar, implementar, rodar tudo e commit.**

### Task 3: O cartão "Biblioteca"

**Interfaces:** `CartaoDaBiblioteca({ tipo, id, estado, publicadoEm, alterando, aoAlternar })`, com `estado: 'rascunho' | 'dentro' | 'fora' | 'fora-pelo-processo' | 'arquivado'`. Usa as classes do cartão da página pública, sem CSS novo. Fica logo acima dele, no processo e no POP, e não aparece quando o campo não vem.

| Estado | Rótulo | Texto | Chave |
|---|---|---|---|
| dentro | Disponível | Quem tem acesso encontra a versão publicada em {data}, com os POPs publicados. (POP: sem "com os POPs publicados") | ligada |
| fora | Fora da Biblioteca | O processo e os POPs dele não aparecem na Biblioteca. A versão publicada continua guardada: ligue a chave para voltar. (POP: "O POP não aparece na Biblioteca. …") | desligada |
| fora-pelo-processo (só POP) | Fora da Biblioteca | O processo deste POP está fora da Biblioteca, e o POP sai junto. | apagada |
| rascunho | Não publicado | Publique o processo para ele aparecer na Biblioteca. (POP: "Publique o POP …") | apagada |
| arquivado | Fora da Biblioteca | Processo arquivado: não aparece na Biblioteca. (POP: "POP arquivado: …") | apagada |

"Abrir na Biblioteca" só aparece em "dentro", em nova aba. A chave muda na hora e volta se o servidor recusar, com aviso, como a da página pública. Sem permissão de publicar, fica apagada.

- [ ] **Step 1: Roteiro de tela que falha** (1280 e 390 px): os cinco estados nas duas páginas; o corpo exato do pedido; recusa do servidor volta a chave e avisa; quem não publica não muda; sem a migração, sem cartão; publicar de novo não liga a chave; o cartão da página pública como hoje; sem rolagem lateral e sem erro de script.
- [ ] **Step 2: Ver falhar, implementar, ver passar, olhar as capturas e commit.**

### Task 4: O selo (só com o sim do Rafael)

- [ ] `SeloStatus` e a marca das pastas e listas passam a dizer "Rascunho", "Publicado" ou "Fora da Biblioteca". As listas passam a trazer a coluna, com e sem a migração. Conferir a lista de POPs, as pastas, a lista de processos e o alto das duas páginas. Commit.

### Task 5: Conferência final e documentação

- [ ] `npm run testar:biblioteca`, `npm run lint`, regras (119) e `next build`; telas antigas da Biblioteca.
- [ ] Migração num PostgreSQL local, descartável, rodada duas vezes.
- [ ] Dados reais, só leitura, no banco ainda sem a coluna: catálogo, processos e POPs iguais no código de antes e no de agora.
- [ ] Um agente revisor lê a mudança inteira; corrigir o que for importante.
- [ ] Decisão 332 em `docs/decisoes.md`, o desenho, `docs/controle-de-acesso.md` e o PR. Commit e envio.
