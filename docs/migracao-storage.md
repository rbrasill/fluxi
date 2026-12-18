# Migração dos arquivos: Supabase Storage → Backblaze B2

**Plano técnico, versão 2 (03/12/2026), aprovado pelo Rafael em 03/12.** Em execução: as etapas A a F estão feitas (ver "Andamento"). **Desde 04/12, 00h30 UTC, a produção usa só o Backblaze** (modo `s3`). O Supabase Storage segue intacto, sem uso, como cópia de segurança.

O Supabase não foi alterado: os arquivos foram **copiados**, e nenhum foi apagado ou movido.

As chaves do Backblaze e a chave de serviço do Supabase ficam só no `.env` (fora do repositório) e nas variáveis da Vercel.

## Andamento

| Etapa | Situação |
|---|---|
| A. Backblaze configurado | Concluída (03/12) |
| B. Camada de armazenamento no código | Concluída (03/12) |
| C. Cópia completa com conferência | **Concluída (03/12): 1.696 arquivos, 1.266.541.692 bytes, 100% conferidos** |
| D. Testes no preview em `s3-com-reserva` | Pulada a pedido do Rafael (sem usuários no momento): os testes foram feitos direto na produção, logo após a virada |
| E. Virada: produção em `s3-com-reserva` | **Concluída (04/12, 00h03 UTC).** Conferido na produção: 3 POPs públicos, 67 prints servidos pelo Backblaze, todos abrindo; os 3 PDFs com os mesmos bytes de antes |
| F. Cópia complementar e nova conferência | Concluída (04/12): nada novo entrou no Supabase entre a cópia e a virada; conferência total de novo com 100% |
| G. Observação | Encurtada por decisão do Rafael (04/12): em vez dos 7 dias, nova varredura completa no mesmo dia. Conferência total, auditoria independente dos dados e revisão do código para o modo `s3`: nada impedia. Os 10 arquivos criados no uso real depois da virada (gravação, prints, conversa com a Maia, anexos) estavam íntegros no Backblaze |
| H. Produção em `s3` | **Concluída (04/12, 00h30 UTC),** variável trocada pelo Rafael. Conferido na produção logo depois |
| I. Desativação do Supabase Storage | Aguardando. **Nada é apagado no Supabase sem a confirmação explícita do Rafael** |

**Atenção, a partir do modo `s3`:** o que é apagado na plataforma sai só do Backblaze e continua no Supabase até a limpeza final. Por isso, voltar para `s3-com-reserva` faria arquivos apagados reaparecerem; voltar para `supabase` deixaria de fora o que foi criado depois da virada (seria preciso copiar de volta antes).

**Resultado da cópia e da conferência (03/12, 23h30 UTC):**
- **Cópia:** 1.696 copiados, nenhuma falha. Cada arquivo foi conferido na hora: tamanho, MD5 contra o Supabase e contra o Backblaze (o próprio Backblaze recusa o envio se os bytes chegarem diferentes).
- **Conferência total** (script separado, só de leitura):
  - quantidade e volume iguais, no total e nas 5 pastas;
  - 1.693 arquivos conferidos por MD5 e os 3 enviados em partes por SHA-256;
  - tipo e `Cache-Control` iguais em todos;
  - 1.696 versões no Backblaze (nenhuma escondida, nenhuma marca de exclusão);
  - nenhum arquivo a mais nem a menos.
- **Releitura independente:** 141 arquivos (410 MB) baixados do Backblaze e com o hash recalculado: todos os de mais de 10 MB, todos os áudios, os 3 enviados em partes e 5% do restante. Nenhuma divergência.
- **Vínculos do banco:** as 3.358 referências (9 fontes) têm arquivo no Backblaze, fora a 1 ausência antiga já explicada (seção 2.1).
- **Teste da camada:** 80 verificações contra os dois serviços e o modo de troca, todas passando (`scripts/migracao-storage/testar-camada.mjs`).
- **Teste pela aplicação** (servidor local em `s3-com-reserva`, dados reais, só leitura): 3 POPs públicos, 67 prints servidos pelo Backblaze, idênticos aos do Supabase (caminho, tipo e MD5); os 3 PDFs saíram com os mesmos bytes. Nenhuma leitura caiu na reserva.
- **Testes de acesso de ponta a ponta:** 207 conferências, todas passando com a camada nova.

Os registros ficam em `docs/migracao-storage/`: o manifesto (`manifesto.json.gz`, com tamanho, tipo, MD5 e SHA-256 de cada arquivo), o relatório da cópia e o da conferência.

**Dois achados durante a execução, já tratados:**
- O Backblaze responde "acesso negado" (403), e não "não encontrado" (404), ao pedido de um arquivo que não existe. A camada confirma a ausência pela listagem, que responde com certeza. Uma chave errada continua dando erro, e não "arquivo não existe".
- O Supabase entrega os downloads por uma CDN que, por alguns segundos, ainda devolve o conteúdo anterior de um arquivo substituído ou apagado. É comportamento do serviço e já era assim. No Backblaze, o arquivo apagado some na hora.

---

## 1. Diagnóstico do armazenamento atual (Supabase)

Números de 03/12/2026, tirados de `storage.objects` e `storage.buckets`.

| Item | Situação |
|---|---|
| Projeto | Supabase "Fluxi", região São Paulo (`sa-east-1`) |
| Bucket | Um só: `gravacoes`, **privado**, limite de 50 MB por arquivo, sem restrição de tipo |
| Arquivos | **1.696**, somando **1.207,9 MB** (o plano gratuito inclui 1 GB: já passou) |
| Maior arquivo | 23 MB |
| Período | 27/10 a 03/12/2026 |
| Raiz | 100% em `tenants/00000000-0000-4000-8000-000000000001/…` (nenhum fora) |
| Nomes | Só caracteres ASCII, sem espaço; o maior tem 142 caracteres; nenhum arquivo vazio |
| Cache | Todos com `Cache-Control: no-cache` |
| ETag | É o MD5 do conteúdo em 1.693 arquivos; em 3 (envio em partes), não é |

**Por pasta**

| Pasta | Arquivos | Tamanho | O que é | Quem grava |
|---|---|---|---|---|
| `gravacoes/<id>/` | 514 | 701,1 MB | Pedaços de vídeo da gravação de tela, prints das marcações e as versões anotadas | Navegador (link assinado de envio) |
| `entrevistas/<id>/` | 48 | 203,4 MB | Áudio das conversas com a Maia (`conversa-<ms>.webm`) e, durante a ligação, as partes de 10 s (`partes-<chave>/00001.webm`) | Navegador envia as partes; o servidor junta e grava o arquivo final |
| `pops/<id>/` | 767 | 171,1 MB | Prints anexados ao POP, cópias de prints (POP copiado ou movido) e arquivos anexos (`pops/<id>/arquivos/`) | Navegador e servidor (cópia) |
| `publicacoes/<id>/` | 365 | 85,6 MB | Cópia congelada dos prints de cada versão publicada | Servidor (cópia ao publicar) |
| `audios/` | 2 | 46,8 MB | Áudio avulso enviado para transcrever | Navegador |

**Por tipo:** vídeo WebM (109 arquivos, 510,5 MB), PNG (1.535, 444,6 MB), áudio WebM/Opus (48, 203,4 MB), WAV (2, 46,8 MB) e PDF (2, 2,6 MB).

**Fora do Storage (não entram nesta migração):** o banco de dados (26 MB), as imagens do fluxograma (miniatura e SVG ficam em colunas do banco), os ícones dos processos e as fontes e modelos do PDF (vêm do pacote da aplicação).

## 2. Mapeamento: arquivos, referências no banco e identificadores

### 2.1 Como o banco aponta para os arquivos

O banco guarda **só o caminho relativo** do arquivo (por exemplo `tenants/<cliente>/pops/<id>/tela-<uuid>.png`), nunca o endereço completo. Conferido hoje: **nenhuma URL do Supabase** aparece no banco (conteúdo dos POPs, publicações, conversas e fluxogramas). Por isso, **mantido o mesmo caminho no Backblaze, nenhum registro do banco precisa mudar.**

| Onde | Referências | Com arquivo | Sem arquivo |
|---|---|---|---|
| `gravacao_segmentos.caminho` | 109 | 109 | 0 |
| `gravacao_marcacoes.imagem_caminho` | 791 | 791 | 0 |
| `gravacao_marcacoes.imagem_anotada_caminho` | 379 | 379 | 0 |
| `pop_arquivos.caminho` | 2 | 2 | 0 |
| `entrevistas.audio_caminho` | 13 | 13 | 0 |
| `pops.conteudo` (JSON dos passos) | 721 | 721 | 0 |
| `pops.publicacao` (JSON) | 359 | 359 | 0 |
| `pop_versoes.publicacao` (JSON) | 388 | 388 | 0 |
| `pop_versoes.copias` (JSON) | 596 | 595 | 1 |

- O único caminho sem arquivo está em `pop_versoes.copias`, que guarda de qual print original veio cada cópia publicada. O original foi apagado depois, o que é normal; a cópia publicada existe. Situação anterior à migração, sem efeito.

### 2.2 Arquivos sem referência direta no banco

| Pasta | Arquivos | Tamanho | Explicação |
|---|---|---|---|
| `entrevistas/` | 35 | 136,6 MB | Gravações de sessões anteriores da mesma conversa. A plataforma as encontra **listando a pasta** da entrevista, não pelo banco. São válidas. |
| `audios/` | 2 | 46,8 MB | Áudios enviados para transcrição. Não ficam registrados no banco. |
| `publicacoes/` | 1 | 0,1 MB | Sobra de uma publicação antiga. |

**Todos serão migrados.** A migração não descarta nada; limpezas, se você quiser, viram uma decisão separada.

### 2.3 Identificadores e metadados

| Dado | Uso na plataforma | No Backblaze |
|---|---|---|
| Caminho (`name`) | É a chave de tudo: banco, listagens e links | **Idêntico** |
| Tipo (`mimetype`) | Navegador exibe imagem, vídeo, áudio e PDF | `Content-Type` igual |
| Tamanho | Conferência de anexos (limite) | Igual (conferido) |
| `Cache-Control` | `no-cache` em todos | Igual |
| ETag / MD5 | Não é usado pela plataforma | Conferido na cópia; guardado no manifesto |
| Data de criação | Ordem das sessões da Maia vem do **nome** (`conversa-<ms>`), não da data | Guardada como metadado `x-amz-meta-criado-em` e no manifesto |
| `storage.objects.id` e `version` | Não são usados | Só no manifesto, para histórico |

## 3. Como a plataforma usa o Storage hoje

### 3.1 Quem fala com o Storage

Só o **servidor** fala com o Storage com a chave de serviço: as chamadas ficam em 8 arquivos de `lib/server` (`telas.ts`, `gravacoes.ts`, `pops.ts`, `publicacao.ts`, `anexos.ts`, `entrevistas.ts`, `transcricao.ts` e `reparo.ts`). O navegador nunca recebe chave: recebe **links assinados**, que valem por pouco tempo e só para um arquivo.

### 3.2 Operações usadas

| Operação no Supabase | Onde | Para quê |
|---|---|---|
| `createSignedUrl` / `createSignedUrls` | telas, anexos, entrevistas, transcrição, reparo | Link de leitura: 2 h (telas e anexos), 1 h (áudio da Maia), 6 h (transcrição), 10 min (reparo) |
| `createSignedUrl(…, { download: nome })` | anexos | Link de download com o nome original do arquivo |
| `createSignedUploadUrl` (com e sem `upsert`) | telas, anexos, entrevistas, transcrição | Link para o navegador enviar o arquivo com `PUT` |
| `upload` (servidor) | entrevistas, reparo | Juntar as partes do áudio da Maia; reparar um pedaço de gravação |
| `download` (servidor) | entrevistas, pops | Ler as partes do áudio; ler imagens para o PDF do POP |
| `copy` | pops, publicacao, anexos | Copiar prints ao copiar/mover POP e ao publicar; copiar anexos |
| `list` (com `search`, `sortBy` e `limit`) | entrevistas, pops, gravacoes, telas | Achar as sessões e as partes da Maia; apagar pastas |
| `info` | anexos | Conferir o tamanho do anexo depois do envio |
| `remove` (em lotes de até 200) | vários | Apagar arquivos e pastas |

### 3.3 Fluxos de envio (upload)

1. O navegador pede ao servidor um link de envio. O **porteiro de acesso** (`lib/server/guarda.ts`) confere a permissão antes: por exemplo, só quem edita o POP pede link para anexar.
2. O servidor monta o caminho (com um `uuid` no nome, nunca o nome do usuário) e devolve o link assinado.
3. O navegador envia com `PUT` direto ao Storage (`lib/gravacoes.ts`, `lib/entrevistas.ts`, `lib/entrevista/motor.ts`).
4. O navegador avisa o servidor, que confere o caminho (prefixo da pasta, sem `..`) e grava o registro no banco.

### 3.4 Fluxos de leitura (download e visualização)

1. A tela pede os dados ao servidor; o porteiro confere a permissão (a pessoa vê aquele POP, processo ou conversa).
2. O servidor devolve links assinados de leitura.
3. O navegador mostra a imagem ou o vídeo (com avanço por trechos, `Range`), toca o áudio e abre o PDF no leitor.
4. Três leituras precisam de **CORS**, porque o navegador lê o conteúdo e não só exibe:
   - o reprodutor da Maia baixa o áudio para desenhar a onda;
   - o leitor de PDF dos anexos lê o arquivo;
   - o editor de marcação carrega a imagem com `crossOrigin` para gerar a versão anotada.
5. A **AssemblyAI** baixa o áudio por link assinado de 6 h para transcrever.
6. As **páginas públicas** (POP e processo com link público ligado) recebem links assinados gerados pelo servidor. Elas leem as cópias de `publicacoes/`. **Não existe arquivo público.**

### 3.5 Permissões

A proteção dos arquivos não depende do Storage: depende de quem consegue um link assinado, e quem decide isso é o servidor (decisão 184). O bucket é privado; sem link assinado, nada abre. **Essa lógica não muda na migração**: o porteiro, as regras por rota e a conferência dos caminhos continuam iguais. Muda só quem assina o link (o Backblaze em vez do Supabase).

## 4. O novo ambiente: Backblaze B2

| Item | Situação |
|---|---|
| Bucket privado | `apps-inc-flow-9f668673` (é o que será usado) |
| Bucket público | Existe, vazio, **não será usado** (mantém tudo por link assinado, como hoje) |
| Região | **`us-east-005`** (Estados Unidos). O Supabase está em São Paulo: ver o risco R1. |
| Versões | Versionamento ligado (padrão do B2) e regra "manter só a última versão": versão antiga sai 1 dia depois. Confirmado em 03/12. |
| CORS | Regra `incflow-navegador`: produção, previews do projeto e `localhost`; `GET`, `HEAD` e `PUT`. Testada em navegador real em 03/12 (10 de 10). |
| Chave da aplicação | No `.env` (lê e grava só no bucket). A chave temporária de configuração foi apagada. |
| Teste de 02/12 (24 verificações) | Envio e leitura íntegros (inclusive 50 MB), `Range`, link assinado e link vencido, arquivo privado sem assinatura recusado, download com nome, cópia, listagem e exclusão em lote |

## 5. Diferenças entre Supabase e B2, e como a plataforma trata cada uma

| Diferença | Risco se ignorada | Tratamento na camada nova |
|---|---|---|
| **Limite de 50 MB:** o Supabase recusa no envio; o link `PUT` do S3 não tem limite | Arquivo enorme entrar | Onde o tamanho é conhecido (anexos), ele entra na assinatura do link. Nos demais, o servidor confere o tamanho (`HEAD`) ao registrar e apaga o que passar do limite |
| **Substituir:** sem `upsert`, o Supabase recusa se o arquivo existe; o S3 sempre substitui | Sobrescrever um arquivo | Hoje todo envio sem `upsert` usa nome com `uuid` novo, então não há colisão. Fica uma conferência na camada para manter a regra |
| **Listagem:** formatos e paginação diferentes; `search` e `sortBy` do Supabase não existem no S3 | Sessão ou parte da Maia não encontrada; áudio montado fora de ordem | A camada lista por prefixo, pagina até o fim e ordena pelo nome (os nomes já têm zeros à esquerda e o horário em milissegundos). Teste específico com 3 sessões e 30 partes |
| **Apagar:** com versionamento, apagar só esconde por até 1 dia | Arquivo "apagado" ainda existir (conversa da Maia, por exemplo) | A camada apaga **todas as versões** do arquivo. A regra de ciclo de vida fica como segunda proteção |
| **Download com nome** | Anexo baixar com o nome do caminho | `ResponseContentDisposition` com o nome original (UTF-8) no link assinado |
| **Lote de links assinados:** o Supabase faz uma chamada; no S3 a assinatura é calculada no servidor | Nenhum (fica mais rápido) | Sem chamada de rede por link |
| **Tipo no envio:** o S3 guarda o `Content-Type` que o navegador mandar | Arquivo sem tipo | O navegador já manda o tipo nos três pontos de envio; a camada põe o tipo esperado na assinatura quando ele é fixo (PNG, WebM) |
| **Cópia:** `CopyObject` precisa manter tipo e cache | Cópia perder o tipo | `MetadataDirective: COPY` (testado em 02/12) |
| **Validade máxima do link:** 7 dias no S3 | Nenhum (a maior usada é 6 h) | Mesmas validades de hoje |
| **Arquivo que não existe:** o B2 responde 403, e não 404 (achado na execução) | Tratar arquivo ausente como erro, ou erro de chave como ausência | A camada confirma a ausência pela listagem do arquivo |

## 6. Estratégia de cópia (integridade em primeiro lugar)

**Princípios:**
- Copiar, nunca mover. O Supabase fica **intocado** até a desativação (seção 13), que depende da sua confirmação.
- Mesmo caminho, mesmo tipo, mesmo `Cache-Control`.
- Cada arquivo é conferido na hora da cópia; a virada só acontece com 100% conferido.

**Passo a passo:**
1. **Manifesto da origem:** lista completa tirada de `storage.objects`, com caminho, tamanho, tipo, `Cache-Control`, data, ETag, `id` e `version`. É gravada em arquivo com data e hora, junto com a soma total de arquivos e de bytes.
2. **Cópia em fluxo** (script, 4 arquivos por vez, novas tentativas com espera em falha de rede):
   - baixa do Supabase e envia ao B2 com o mesmo caminho;
   - calcula MD5 e SHA-256 durante a passagem;
   - grava no B2 os metadados `sha256`, `etag-original` e `criado-em`.
3. **Conferência imediata de cada arquivo:**
   - tamanho no B2 = tamanho no manifesto;
   - ETag do B2 = MD5 calculado;
   - MD5 calculado = ETag do Supabase (nos 1.693 em que ele é MD5);
   - nos 3 enviados em partes: SHA-256 de uma segunda leitura do Supabase = SHA-256 da cópia.
4. **Retomável e sem duplicar:** arquivo já copiado e conferido (mesmo tamanho e mesmo `sha256` no metadado) é pulado. Como a chave é o caminho, não existe duplicata possível. Um arquivo do B2 nunca é sobrescrito por uma versão mais velha.
5. **Relatório da cópia:** copiados, pulados, com falha. Qualquer falha impede a etapa seguinte.

**Onde roda:** nesta sessão, com um script que fica no repositório (`scripts/migracao-storage/`). A sessão fala com o Supabase e com o B2 por HTTPS, que funciona daqui. Para ler os arquivos do Supabase, preciso da **chave de serviço** (`SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY`) no `.env`. Hoje tenho só leitura do banco. Pelo teste de velocidade, 1,2 GB levam poucos minutos.

## 7. Compatibilidade e transição entre os dois serviços

### 7.1 Camada de armazenamento

Um arquivo novo, `lib/server/armazenamento.ts`, concentra as operações da seção 3.2, com dois motores: **Supabase** e **S3 (B2)**. Os 8 arquivos do servidor passam a chamar a camada em vez do Supabase direto. **Regras de negócio, caminhos, validades dos links e permissões não mudam.** O navegador também não muda: continua recebendo um link e enviando com `PUT`; só o endereço do link passa a ser do Backblaze. Não há política de conteúdo (CSP) nem configuração de imagens (`next.config`) que restrinja endereços.

### 7.2 Chave de troca (variável `ARMAZENAMENTO` na Vercel)

| Modo | Gravação | Leitura | Para quê |
|---|---|---|---|
| `supabase` | Supabase | Supabase | Como hoje (a camada entra no ar sem mudar nada) |
| `s3-com-reserva` | B2 | B2; se o arquivo não estiver lá, Supabase | A virada, sem parar a plataforma |
| `s3` | B2 | B2 | Estado final |

**Detalhes do modo `s3-com-reserva`:**
- **Leitura:** antes de assinar, a camada confere se o arquivo existe no B2 (`HEAD`, com cache curto em memória). Se não existir, assina pelo Supabase e **registra o caso**, para ser copiado.
- **Listagem** (sessões e partes da Maia): junta o que está no B2 e no Supabase, sem repetir.
- **Cópia** (publicar, copiar POP): se a origem ainda estiver só no Supabase, a camada lê de lá e grava no B2.
- **Exclusão:** apaga nos dois.
- **Envio que já estava em andamento na hora da virada** (link do Supabase emitido antes): o arquivo cai no Supabase. A reserva de leitura cobre, e a cópia complementar (etapa F) traz para o B2.

### 7.3 Ordem de execução

| Etapa | O que acontece | Efeito para os usuários | Critério para seguir |
|---|---|---|---|
| A | Backblaze configurado (CORS, versões) | Nenhum | **Concluída em 03/12** |
| B | Camada de armazenamento no ar, ainda em `supabase` | Nenhum | Testes automáticos de hoje (acesso e telas) passando, mais os testes da camada com os dois motores |
| C | Manifesto e primeira cópia completa | Nenhum | 100% copiado e conferido (seção 9) |
| D | Preview da Vercel em `s3-com-reserva` | Nenhum | Matriz de testes funcionais (seção 10) 100%; tempo de carga medido (risco R1) |
| E | **Virada:** produção em `s3-com-reserva`, fora do horário de uso | Nenhum esperado | Smoke test em produção (gravar, abrir POP, ouvir conversa) |
| F | Cópia complementar do que entrou no Supabase entre C e E; nova conferência total | Nenhum | 100% conferido; nenhuma leitura caindo na reserva |
| G | Observação (mínimo 7 dias) | Nenhum | Zero leituras na reserva; zero erros de armazenamento nos registros |
| H | Produção em `s3`; Supabase como cópia de segurança | Nenhum | Conferência total de novo, 100% |
| I | Desativação do Supabase Storage (seção 13) | Nenhum | Sua confirmação explícita |

Com a reserva de leitura, **não é preciso tirar a plataforma do ar nem bloquear envios**.

## 8. Arquivos privados, públicos e acessos temporários

- **Privados:** continuam todos privados, no bucket privado. Sem link assinado, o B2 recusa (testado: 401).
- **Públicos:** não há arquivo público hoje e continuará não havendo. As páginas públicas seguem recebendo links assinados do servidor, só quando o link público do POP ou do processo está ligado. O bucket público do B2 fica vazio.
- **Acessos temporários:** as mesmas validades de hoje (10 min, 1 h, 2 h e 6 h). Link vencido é recusado (testado). Links do Supabase emitidos antes da virada continuam valendo até vencer, porque o Supabase não é alterado.
- **Terceiros:** a AssemblyAI continua lendo por link assinado de 6 h.

## 9. Validação da integridade

**Automática, sobre todos os arquivos (depois de C, de F e de H):**
1. **Quantidade:** total de arquivos do manifesto = total no B2 (por pasta também). Hoje: 1.696.
2. **Volume:** soma de bytes igual. Hoje: 1.266.541.692 bytes.
3. **Arquivo por arquivo:** existe no B2; tamanho igual; tipo igual; `Cache-Control` igual; MD5 igual ao do Supabase (ou SHA-256, nos 3 enviados em partes).
4. **Releitura independente:** baixar do B2 uma amostra de 5% dos arquivos, mais **todos** os acima de 10 MB e todos os áudios da Maia, e recalcular o SHA-256.
5. **Vínculos do banco:** cada caminho citado nas 9 fontes da seção 2.1 existe no B2 (hoje: 3.358 referências, com 1 ausência anterior e já explicada).
6. **Nada a mais nem a menos:** nenhum arquivo no B2 fora do manifesto, salvo os criados depois da virada (que entram no manifesto complementar). Arquivo apagado no Supabase durante a janela é **listado no relatório, nunca apagado automaticamente** no B2.
7. **Sem versão escondida inesperada:** nenhuma versão antiga no B2 além das previstas.

**Saída:** relatório com os números acima, guardado junto com o manifesto. A virada exige 100% em todos os itens.

## 10. Testes funcionais (preview na etapa D; de novo em produção na E e na H)

| Recurso | O que conferir |
|---|---|
| Gravação de tela | Gravar, enviar os pedaços, assistir, avançar e voltar o vídeo |
| Reparo de gravação | Pedaço reenviado pelo reparo é lido e regravado |
| Marcações e prints | Criar marcação; anotar a imagem (editor com `crossOrigin`); ver a anotada |
| POP | Abrir POP antigo com prints; anexar print novo; copiar e mover POP; gerar PDF |
| Publicação | Publicar versão nova (copia prints); abrir a página pública; abrir uma versão antiga |
| Anexos do POP | Enviar, ver no leitor de PDF, baixar com o nome certo, apagar; recusar acima do limite |
| Maia | Ligação curta com envio das partes; recarregar no meio e retomar; juntar as partes; ouvir no reprodutor com a onda; "ouvir o trecho" nas regras |
| Maia na virada | Ligação em andamento durante a troca do modo: o áudio final fica completo |
| Transcrição | Enviar áudio e transcrever (a AssemblyAI lê pelo link) |
| Exclusão | Apagar gravação, conversa e anexo de teste: o arquivo some do B2, sem versão antiga |
| Conversas antigas | Abrir as do Fábio, da Sara e do Gabriel e ouvir (sessões encontradas pela listagem) |
| Permissões | Quem não tem acesso ao POP não recebe link (404); link vencido recusado; sem assinatura, 401 |
| Testes automáticos | Os de acesso de ponta a ponta e os de tela, com o motor S3 |

## 11. Plano de rollback

- **Enquanto o Supabase existir, voltar é trocar uma variável.** Ele não é alterado em nenhuma etapa até a I.
- **Antes da virada (A a D):** qualquer problema, basta não virar. Nada mudou para os usuários.
- **Depois da virada (E a H):** `ARMAZENAMENTO=supabase` na Vercel e nova publicação (cerca de 1 minuto). Os arquivos criados no B2 depois da virada são copiados de volta para o Supabase por um script de retorno, com a mesma conferência da ida, para não se perder nada do período.
- **Falha na cópia ou na conferência:** a etapa para; corrige-se e repete-se só o que falhou.
- **Arquivo não encontrado no B2 depois da virada:** a reserva busca no Supabase e registra o caso, para ser copiado.
- **Cópia de segurança extra (recomendada antes da etapa I):** o conjunto inteiro (1,2 GB) baixado para um disco seu, com o manifesto.

## 12. Riscos e medidas preventivas

| # | Risco | Prob. | Impacto | Medida |
|---|---|---|---|---|
| R1 | **Lentidão:** o B2 está nos EUA (`us-east-005`); hoje os arquivos vêm de São Paulo. Telas com muitos prints e o avanço de vídeo podem ficar mais lentos | Média | Médio | Medir na etapa D (tempo para abrir um POP com 30 prints, iniciar vídeo e áudio) e comparar com hoje. Se ficar ruim: CDN na frente do B2 (a Cloudflare não cobra a transferência do B2) ou outro serviço em região mais próxima. **A virada não acontece sem essa medição aceita por você.** |
| R2 | Arquivo corrompido ou incompleto na cópia | Baixa | Alto | MD5 e SHA-256 por arquivo; releitura por amostra; virada só com 100% |
| R3 | Arquivo criado ou apagado durante a migração | Média | Médio | Reserva de leitura, cópia complementar (F), relatório de diferenças sem exclusão automática |
| R4 | Áudio da Maia montado fora de ordem (listagem diferente) | Baixa | Alto | Ordenação pelo nome na camada; teste com várias sessões e partes; teste de ligação durante a virada |
| R5 | Arquivo "apagado" continuar existindo no B2 | Baixa | Médio | Exclusão de todas as versões e regra de ciclo de vida |
| R6 | Envio acima de 50 MB | Baixa | Baixo | Tamanho na assinatura (anexos) e conferência ao registrar |
| R7 | Navegador bloqueado (CORS) | Baixa | Alto | Já configurado e testado; refeito no preview; domínio novo entra na regra |
| R8 | Chave do B2 vazar | Baixa | Alto | Só no `.env` e na Vercel; chave restrita ao bucket; nunca no navegador |
| R9 | Cotas e custos do B2 (operações de leitura, transferência) | Baixa | Baixo | Volume pequeno (centavos por mês); acompanhar o painel nos primeiros dias |
| R10 | Supabase bloquear envios por passar de 1 GB antes da migração | Média | Alto | Motivo da urgência: as etapas B a E cabem em poucos dias |
| R11 | Dados pessoais (voz das conversas) em outro país | Média | Médio | Bucket privado, acesso só por link assinado curto. Recomendo ligar a criptografia padrão do bucket (SSE-B2, sem custo) no painel e registrar a mudança de localização nos termos de uso, quando eles existirem |

## 13. Desativação do Supabase Storage

Só depois de **todos** estes pontos:
1. Pelo menos 14 dias em `s3-com-reserva` ou `s3` sem nenhuma leitura caindo na reserva (fica registrado).
2. Conferência total repetida (seção 9), com 100%.
3. Testes funcionais refeitos em produção.
4. Cópia de segurança extra guardada (seção 11).
5. **Sua confirmação explícita.**

Então: modo `s3` por mais 7 dias e exclusão dos arquivos do Supabase, por pasta, feita por você ou por mim com a sua autorização expressa, nunca automaticamente. O banco de dados continua no Supabase (a migração dele é outro plano, `docs/migracao-banco.md`).

## 14. Critérios para considerar a migração bem-sucedida

1. **Integridade:** 100% dos arquivos do manifesto no B2, com quantidade, volume, tamanho, tipo e hash iguais; releitura da amostra sem divergência.
2. **Vínculos:** 100% dos caminhos citados no banco encontrados no B2 (fora a 1 ausência anterior já explicada).
3. **Funcionamento:** matriz da seção 10 inteira passando em produção; testes automáticos passando.
4. **Permissões:** nenhum arquivo acessível sem link assinado; nenhuma regra de acesso alterada.
5. **Desempenho:** tempos medidos na etapa D aceitos por você.
6. **Estabilidade:** 14 dias sem leitura na reserva e sem erro de armazenamento.
7. **Reversível até o fim:** o Supabase intacto até a sua confirmação.

## 15. O que preciso de você

Decidido em 03/12: plano aprovado; chave de serviço do Supabase obtida pela API de gestão (com autorização); sem SSE-B2; a lentidão (R1) será medida por você no preview.

**Para a etapa D (preview),** cadastre na Vercel, em Settings → Environment Variables, **só no ambiente Preview**:

| Variável | Valor |
|---|---|
| `ARMAZENAMENTO` | `s3-com-reserva` |
| `S3_ENDPOINT` | o endpoint S3 do Backblaze (o mesmo do `.env`) |
| `S3_REGION` | `us-east-005` |
| `S3_BUCKET_PRIVATE` | `apps-inc-flow-9f668673` |
| `S3_ACCESS_KEY` | o keyID da chave da aplicação |
| `S3_SECRET_KEY` | a applicationKey da chave da aplicação |

Depois, gere de novo o preview (Redeploy) e faça os testes da seção 10 nele. A produção não muda: sem a variável `ARMAZENAMENTO`, ela segue no Supabase.

**Para a etapa E (virada),** as mesmas seis variáveis no ambiente Production, e a promoção.

---

## Histórico

- **02/12/2026:** primeira versão do plano; teste do B2 com 24 verificações (seção 4); pedidos de configuração do bucket.
- **03/12/2026, tarde:** regra de versões confirmada; CORS aplicado e testado em navegador real (10 de 10); arquivos de teste apagados (bucket vazio); chave temporária de configuração apagada pelo Rafael.
- **03/12/2026, noite:** esta versão 2, com o levantamento refeito. Plano aprovado. Etapas B e C executadas: camada de armazenamento no código, cópia completa e conferência total (ver "Andamento").
