# Fluxi — Modelo de dados

PostgreSQL 17 (Supabase no MVP). O que está aqui é o que existe no banco; as migrações ficam em `supabase/migrations/` e são aplicadas pela Management API (`scripts/supabase-api.sh`).

## Hierarquia

```
conta (tenants)            quem usa o Fluxi: membros, convites (créditos de IA suspensos, decisão 20)
└─ organizacoes            empresas cujos processos são modelados
   └─ areas                Comercial, Financeiro… (nome único na organização)
      └─ processos         a unidade central (código XXXX-XXXX), com duas frentes:
         ├─ fluxogramas    o fluxograma do processo (um por processo): XML draw.io + FluxoSchema
         └─ pops           os POPs do processo: conteúdo (Modelo v3) + histórico
            └─ gravacoes   vídeo em segmentos + telas marcadas (do POP; `processo_id` vem dele)
```

Regras (decisão 31): toda área tem organização e todo processo tem área (obrigatórios); o fluxograma e o POP têm processo; a gravação tem POP. Organização só é excluída sem áreas; área só é excluída sem processos (contando os arquivados). Processo e POP são **arquivados** (`arquivado_em`), não excluídos: somem das listas com tudo o que têm; só o que está arquivado pode ser excluído definitivamente, e aí vai tudo junto (POPs, gravações e seus arquivos, fluxograma). Nunca sobra item sem processo. Enquanto não há login, tudo usa a conta padrão `00000000-0000-4000-8000-000000000001` (INC).

## Convenções
- Toda tabela de dados de cliente tem `tenant_id` e RLS ligado, sem políticas: só o servidor (chave `service_role`) lê e escreve.
- Chaves `uuid`, datas `timestamptz` (`criado_em`, `atualizado_em`).
- Arquivos (vídeo, telas, áudio) ficam no bucket privado `gravacoes`, em `tenants/<tenant>/gravacoes/<gravacao>/` (prints anexados no POP: `tenants/<tenant>/pops/<pop>/`; cópias dos prints da versão publicada: `tenants/<tenant>/publicacoes/<pop>/`; áudio da entrevista com a IA: `tenants/<tenant>/entrevistas/<entrevista>/conversa-<n>.webm`, um por sessão de voz); o banco guarda só o caminho.

## Tabelas

| Tabela | O que guarda | Migração |
|---|---|---|
| `tenants` | conta: nome, slug, `creditos_ia` (sem uso no momento) | 0001 |
| `uso_ia` | cada débito de crédito (tipo `fluxograma`, `transcricao`, `pop`); sem uso no momento | 0001, 0004 |
| `fluxogramas` | código (o do processo), nome, `xml`, `schema` (FluxoSchema), origem `manual`/`ia`/`modelo`, miniatura, `processo_id` (único: um fluxograma por processo), `link_publico` (página `/f/<link>`), `svg` (exportado pelo editor, o que a página pública mostra) e `tem_svg` (gerada) | 0001, 0005, 0012, 0013 |
| `gravacoes` | nome, status (`gravando`, `pausada`, `pronta`, `interrompida`, `erro`), duração, `pop_id` (o POP dono) e `processo_id` (o do POP), `processamento` da antiga transcrição sob demanda e `fluxograma_id` ficaram sem uso (decisão 33) | 0002, 0004, 0005, 0011, 0012 |
| `gravacao_segmentos` | um arquivo WebM por 3 min: caminho, `inicio_ms`; `transcricao_id`, `transcricao_status` e `falas` (jsonb) ficaram sem uso (decisão 33) | 0002, 0004 |
| `gravacao_marcacoes` | telas: dona é a gravação (`gravacao_id` + `tempo_ms`) ou o POP (`pop_id`, print anexado no editor, ou tela de uma gravação excluída que estava num passo, decisão 34); imagem, `instrucao` (digitada), `instrucao_ia`, `incluir_no_pop`; marcações desenhadas em `anotacoes` e a imagem final em `imagem_anotada_caminho` (+ largura/altura) | 0002, 0009, 0011 |
| `referencias` | índice das referências que estão no texto dos documentos (decisão 35): `origem_tipo`/`origem_id` (`pop` ou `processo`), `destino_tipo`/`destino_id`, `relacao` (`proxima`, `anterior`, `depende`, `consulta`) e `campo`. Derivado ao salvar; o texto é a fonte | 0015 |
| `pops` | nome, código (o do processo), identificação, `versao` (a versão publicada atual, X.Y.Z, dada na publicação; vazia enquanto não publica, decisão 138), status (`rascunho`/`publicado`), `arquivado_em`, `link_publico` (página `/p/<link>`) e `link_publico_ativo` (chave online/offline, decisão 34), `publicacao` (jsonb: a versão publicada, com os prints copiados para `publicacoes/`) e `publicado_em`, `autor` (elaborado por), `conteudo` (jsonb, ver `lib/pop/schema.ts`), `historico`, `processo_id`; `fluxograma_id`, `gravacao_id` e `posicao` (onde a pessoa parou no editor, decisão 235) ficaram sem uso (a gravação aponta para o POP) | 0003, 0005, 0010, 0011, 0012, 0013, 0014 |
| `pop_versoes` | uma linha por versão publicada do POP (decisão 138, migração 0031): `maior`, `menor`, `correcao` (o X.Y.Z, único por POP), `tipo` (`primeira`, `correcao`, `ajuste`, `mudanca`), `o_que_mudou`, `publicado_por` (nome) e `publicado_por_id`, `publicado_em`, `publicacao` (jsonb: o documento como saiu naquele dia, no formato de `pops.publicacao`) e `copias` (jsonb: de qual print veio cada cópia, para a versão seguinte reaproveitar). Apagar o POP apaga as versões. |
| `processo_versoes` | uma linha por versão publicada do processo (decisão 139, migração 0032), com as mesmas colunas de `pop_versoes` (`maior`, `menor`, `correcao`, `tipo`, `o_que_mudou`, `publicado_por`, `publicado_por_id`, `publicado_em`, `publicacao`), mais `publicacao_svg` (a imagem do fluxograma daquele dia). A versão atual do processo é a linha mais nova e também fica em `processos.publicacao.versao`. Apagar o processo apaga as versões. |
| `pop_arquivos` | os arquivos anexados ao POP (decisão 141, migração 0033): `nome` (o do arquivo enviado), `descricao`, `caminho` (no Storage, bucket `gravacoes`, pasta `tenants/<t>/pops/<pop>/arquivos/`), `tipo` (MIME), `tamanho`, `validade` (último dia de uso; nula = sem validade definida), `avisar_dias` (com quantos dias de antecedência vira "Próximo do vencimento"; 30 por padrão), `criado_por` e `criado_por_id`. Em que etapas o arquivo está fica no conteúdo do POP, em `pops.conteudo.procedimentos[].arquivos` (lista de ids desta tabela); a versão publicada guarda a lista dos arquivos daquele dia em `pops.publicacao.arquivos` (`id`, `nome`, `descricao`). Não há versões nem histórico do arquivo. Apagar o POP apaga o cadastro; o servidor apaga os arquivos do Storage antes. |
| `uso_da_maia` | um registro por uso da Maia fora das entrevistas (decisão 257, migração 0047): `processo_id` (nulo quando o uso não pertence a um processo; excluir o processo mantém o custo, sem processo), `recurso` (`fluxograma`, `texto`, `ordem`, `transcricao`), `provedor`, `modelo`, `entrada_tokens`, `saida_tokens`, `segundos` (duração do áudio transcrito), `custo_usd`, `origem_id` (o id do uso no serviço de origem; único por recurso, para não gravar duas vezes a mesma transcrição), `pessoa_id` e `criado_em`. As entrevistas não entram aqui: o custo delas fica em `entrevistas.metricas`. |
| `cotacoes_do_dolar` | a cotação de referência do dólar em reais, uma linha por dia (decisão 257, migração 0047): `dia`, `brl` e `obtida_em`. Vem de api.frankfurter.dev; o dia já encerrado fica guardado e não muda. Não é por tenant. |
| `pops.criado_por_id` e `processos.criado_por_id` | quem criou o POP e o processo (decisão 149, migração 0034): a pessoa que criou ou copiou. A prévia antes de publicar só abre para ela. No que já existia, a migração preenche com a pessoa do "Elaborado por" (POP) ou com quem publicou a primeira versão; o que ficar vazio só abre para administradores. |
| `processos` | código, nome, `descricao` (texto rico com referências, decisão 35), `area_id`, `arquivado_em`, `link_publico` (página `/pr/<link>`) e `link_publico_ativo` (chave online/offline; nasce desligada, decisão 128; só liga depois de publicado), a versão publicada (`publicacao` jsonb com nome, código, descrição e o fluxograma; `publicacao_svg`, a imagem do fluxograma publicada; `publicado_em`; decisão 129) e o ícone escolhido (`icone` jsonb: nome no Lucide, cor de 0 a 7 ou nula, e o desenho; decisão 133) | 0005, 0006, 0012, 0015, 0027, 0028, 0029, 0030 |
| `entrevistas` | entrevista por voz com a Maia (decisões 39, 41 e 53): nasce por convite dentro de um processo (`processo_id`; `tema` é o nome do processo e `contexto` é montado da organização, da área, da descrição e da nota do convite), `motor` (`gpt-live`), status (`convidada`, `em_andamento`, `processando`, `concluida`, `erro`), `entrevistado_id` (a pessoa convidada, única que abre a sessão de voz), `convidado_por`, `convidado_em`, `nota_convite`, `convite_enviado_em`, `iniciada_em`, `em_ligacao_ate` (até quando a pessoa conta como "na ligação com a Maia": o navegador dela renova a cada 15 s e apaga ao pausar ou encerrar; decisão 69), `complemento` (jsonb: voltar para fechar pontos em aberto, decisão 56), `arquivado_em` e `arquivado_por` (entrevista arquivada: fora do fluxo do processo, guardada inteira; só a arquivada pode ser excluída; decisão 72), `turnos` (jsonb: quem falou, `ia` ou `pessoa`, o texto, `inicio_ms`/`fim_ms` na linha do tempo da conversa e `sobreposta` quando a pessoa falou por cima da IA), `sessoes` (ids das sessões de voz no GPT-Live), `metricas` (jsonb: reação, falas sobrepostas, duração, eventos), `resultado` (jsonb: descrição em HTML, ficha e pendências), `erro`, `audio_caminho` (última gravação), `encerrado_em`; `cobertos` e `anotacoes` ficaram sem uso | 0016, 0017, 0018, 0019, 0020, 0021, 0022 |
| `regras` | regras de negócio do processo (decisão 89): `processo_id`, `tipo` (`negocio`/`comportamento`/`definicao`, decisão 91), `texto`, `situacao` (`sugerida` pela Maia, `confirmada`, `descartada`, `arquivada`), `numero` (só depois de confirmada: a sequência por processo e por tipo, que vira RN-01, RC-01 e DF-01), `pop_id` (a que se aplica; vazio: o processo inteiro), `origem` (`maia`/`manual`), `entrevista_id`, `trecho` e `trecho_ms` (a fala de onde saiu e o ponto dela na conversa), `conflito_regra_id` e `conflito` (possível conflito com uma regra confirmada), `perguntar_em` (marcada para a Maia perguntar na próxima entrevista de regras), `esclarecimento` e `esclarecimento_entrevista_id` (o que foi respondido), quem criou, quem confirmou e quando, e o pedido de ajuste de quem confirma (`ajuste`, `ajuste_por`, `ajuste_em`, decisão 108). Em `entrevistas`, `finalidade` (`processo`/`regras`); em `processos`, `confirmador_regras_id` (quem confirma as regras) | 0024, 0025, 0026 |
| `areas` | nome, descrição, `organizacao_id` | 0006, 0007 |
| `organizacoes` | nome (único na conta) | 0007 |
| `pessoas` | quem pode entrar (decisão 50): nome, `email` (único, minúsculo), `nivel` (`comum`/`gestor`/`admin`), `versao_sessao` (incrementa ao sair, remover ou mudar o nível: derruba as sessões abertas); o perfil que a própria pessoa preenche (decisão 84): `cargo`, `area_id` (uma área cadastrada), `gestor` e `atividades`, todos opcionais | 0018, 0023 |
| `login_codigos` | código pendente por e-mail: só o hash, validade, tentativas | 0018 |
| `login_limites` | contagem de pedidos de login por chave (IP ou e-mail) e janela de tempo | 0018 |
| `membros` | pessoa ↔ conta: papel `dono`/`admin`/`membro`, `todas_organizacoes`. Sem uso: era para o Supabase Auth, trocado pelo login da decisão 50 | 0008 |
| `membro_organizacoes` | organizações que um membro comum vê/edita | 0008 |
| `convites` | e-mail, papel, organizações liberadas, token, validade | 0008 |

Funções do login (decisão 50, migração 0018; só o `service_role` executa): `login_gravar_codigo` (grava o código respeitando a carência), `login_consumir_tentativa` (consome a tentativa antes de comparar, num comando só), `login_usar_codigo` (uso único) e `login_contar` (limite por janela).

Função: `debitar_creditos(tenant, qtd, tipo, detalhes)` debita de forma atômica e registra em `uso_ia`; devolve `null` se não há saldo. O app não usa créditos no momento (decisão 20); a função e as tabelas ficam para quando a cobrança voltar.

## Característica: relacional com conteúdo em JSON (decisão 214)

O banco é relacional (Postgres, no Supabase), mas o corpo dos documentos fica em colunas `jsonb`.

- **Colunas normais:** o que se filtra, ordena e relaciona (`id`, `tenant_id`, `codigo`, `nome`, `status`, datas, `processo_id`, `criado_por_id`).
- **JSON:** o que tem forma de árvore e muda com o produto. No POP, o `conteudo` (objetivo, envolvidos, etapas e passos, tempo e frequência) e o `historico`. A versão publicada também é JSON (`publicacao`).
- **Por quê:** a estrutura evolui só no código, sem migração a cada campo novo. O código lê pelo schema (Zod), que também converte formatos antigos na leitura.
- **Custo:** somar, filtrar e relatar em cima do JSON dá mais trabalho. Quando um relatório entre vários POPs ou processos for prioridade (ex.: somar o tempo), o dado vai para uma coluna própria, preenchida a partir do JSON, com migração.
- **O que fica fora do JSON:** tudo o que tem vida própria e precisa de consulta: comentários (`pop_comentarios`), arquivos (`pop_arquivos`), versões (`pop_versoes`, `processo_versoes`), referências.

## Próximos passos (com o login)
- O login da decisão 50 usa `pessoas`; a API ainda usa a conta fixa (todas as pessoas são da conta INC). Com mais de uma conta, a conta vem da pessoa logada.
- RLS por membro: `tenant_id in (select tenant_id from membros where usuario_id = auth.uid())`, e para membro comum ainda filtrar `organizacao_id` por `membro_organizacoes`.
- Cargos e envolvidos (área · cargo) do POP viram tabelas quando entrar "Pessoas e acessos".
