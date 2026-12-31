# Banco novo do INCFlow: pedido ao administrador do servidor

Esta página é para quem administra o Coolify e se basta sozinha. O plano inteiro está em `docs/migracao-banco.md`.

**O que é:** o INCFlow (aplicação na Vercel) vai deixar o banco do Supabase e usar o PostgreSQL deste servidor. A aplicação não fala SQL com o banco: fala com um PostgREST, o mesmo programa que o Supabase usa. O banco é pequeno: 30 MB e 27 tabelas.

O pedido tem duas partes. A primeira pode ser feita já. A segunda espera um ensaio nosso, que fixa a versão do PostgREST.

## Parte 1, já: o Postgres

1. **Banco de homologação:** criar `inc_flow_homolog`, ao lado do `inc_flow`.
2. **Configuração:** rodar `scripts/configurar-banco-novo.sql` com superusuário. O arquivo vai anexado a este pedido e diz o que roda uma vez no servidor e o que roda em cada um dos dois bancos. Pode rodar de novo sem estragar nada.
   - Ele cria os papéis `anon`, `authenticated` e `service_role` (os nomes do Supabase), o dono da estrutura `inc_flow_dono` e o papel de leitura `inc_flow_leitura`, e deixa `app_inc_flow` como o usuário do PostgREST.
   - Não cria tabelas: a estrutura entra depois, aplicada pelo Rafael.
   - `app_inc_flow` não pode ser o usuário inicial do contêiner: o script tira dele o superusuário.
3. **Versão:** PostgreSQL 17 (não o 18), UTF8, fuso UTC, SSL ligado.
4. **Cópia de segurança:** automática e diária, do `inc_flow` e do `inc_flow_homolog`, guardada fora do servidor, com pelo menos 14 dias.
5. **Porta 7432:** fechada para a internet, aberta só para os seus endereços e os do Rafael. A aplicação não usa essa porta.

**Três respostas que preciso junto:**
1. Onde fica o servidor (cidade ou região). A aplicação roda em São Paulo, e a distância pesa em cada consulta.
2. Quem cuida do servidor no dia a dia: quem reinicia um contêiner parado e quem atualiza o Postgres e o PostgREST.
3. Se o Rafael pode ter acesso ao painel do Coolify.

**Como se confere:** o Rafael roda `scripts/conferir-banco-novo.sql` nos dois bancos. A resposta é uma linha, com cada item marcado como ok ou a ajustar.

## Parte 2, depois do nosso ensaio: dois PostgREST

Um para a homologação (`inc_flow_homolog`) e um para a produção (`inc_flow`).

| Variável | Valor |
|---|---|
| Imagem | `postgrest/postgrest`, na versão que enviaremos |
| `PGRST_DB_URI` | `postgres://app_inc_flow:SENHA@ENDERECO_INTERNO:5432/BANCO` |
| `PGRST_DB_SCHEMAS` | `public` |
| `PGRST_DB_ANON_ROLE` | enviaremos junto com a versão (a intenção é não definir) |
| `PGRST_DB_EXTRA_SEARCH_PATH` | `public, extensions` |
| `PGRST_JWT_SECRET` | um segredo diferente em cada ambiente (abaixo) |
| `PGRST_DB_MAX_ROWS` | `1000`, salvo aviso |
| `PGRST_DB_POOL` | `10` |

**Endereço:** cada PostgREST precisa de um endereço HTTPS público, com certificado válido. A Vercel não tem endereço fixo de saída.

**No proxy (Traefik):**
- tirar o prefixo `/rest/v1` antes de entregar ao PostgREST, porque a aplicação chama `https://ENDERECO/rest/v1/...`;
- ligar a compressão das respostas.

**Conexão direta:** o PostgREST se liga ao Postgres pelo endereço interno, sem pooler de transação no meio. Ele usa `LISTEN` para reler a estrutura depois de cada migração.

**O segredo,** um por ambiente:

```
openssl rand -base64 48
```

**As chaves.** A aplicação se identifica com um JWT assinado com o segredo, com `role: service_role`. São duas por ambiente:
- a **chave de migração**, que vence em 14 dias, para a cópia e a conferência dos dados;
- a **chave definitiva**, que vai só para a Vercel.

Para gerar, em qualquer máquina com Node (o arquivo vai anexado):

```
PGRST_JWT_SECRET='o segredo' node gerar-chave.mjs --dias 14
PGRST_JWT_SECRET='o segredo' node gerar-chave.mjs
```

O segredo fica só com você. As chaves vão para o Rafael por um canal seguro, nunca por conversa aberta nem para o repositório.

## O que entregar ao Rafael

1. Na parte 1: as três respostas e a confirmação da cópia de segurança.
2. Na parte 2: os dois endereços HTTPS, e as duas chaves de cada ambiente.

## Mais adiante

Durante a migração, vamos pedir duas restaurações de teste num terceiro banco (`inc_flow_restauracao`): uma da homologação e uma da produção, antes da troca. Em cada uma, você roda uma consulta que enviaremos e devolve a linha de resposta. É a prova de que a cópia de segurança volta.
