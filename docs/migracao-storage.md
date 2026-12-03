# Migração dos arquivos: Supabase Storage → Backblaze B2

Plano de 02/12/2026, pedido pelo Rafael. **Nada foi migrado nem alterado.** Só houve leitura no Supabase e um teste no Backblaze, com arquivos de teste que já foram apagados. A execução começa depois que este plano for aprovado.

As chaves do Backblaze ficam só no `.env` (fora do repositório) e, na execução, nas variáveis da Vercel.

## 1. Diagnóstico do armazenamento atual (Supabase)

| Item | Situação |
|---|---|
| Bucket | Um só: `gravacoes`, privado, limite de 50 MB por arquivo |
| Arquivos | 1.692, somando **1.224,5 MB** (o plano gratuito inclui 1 GB: já passou) |
| Maior arquivo | 23 MB |
| Período | 27/10 a 02/12/2026 |
| Raiz | Tudo em `tenants/00000000-0000-4000-8000-000000000001/…` |
| Banco de dados | 25 MB (não entra nesta migração) |

**Por pasta**

| Pasta | Arquivos | Tamanho | O que é |
|---|---|---|---|
| `gravacoes/` | 520 | 707,8 MB | Gravações de tela (vídeo) e prints das marcações |
| `entrevistas/` | 61 | 215,6 MB | Áudio das conversas com a Maia |
| `pops/` | 767 | 171,1 MB | Prints dos POPs e arquivos anexos |
| `publicacoes/` | 342 | 83,2 MB | Cópias dos prints de cada versão publicada |
| `audios/` | 2 | 46,8 MB | Áudios enviados para transcrição (sem referência no banco) |

**Por tipo:** vídeo WebM (110 arquivos, 514 MB), PNG (1.517, 445 MB), áudio WebM (61, 216 MB), WAV (2, 47 MB), PDF (2, 2,6 MB).

**Como a plataforma usa o Storage**

- Só o servidor fala com o Storage (39 chamadas em 8 arquivos de `lib/server`): `telas.ts`, `gravacoes.ts`, `pops.ts`, `publicacao.ts`, `anexos.ts`, `entrevistas.ts`, `transcricao.ts`, `reparo.ts`.
- Operações usadas: link assinado de leitura (1 e 6 horas, 2 horas para telas e anexos), link assinado de envio, envio pelo servidor, download pelo servidor, cópia, listagem de pasta, informação do arquivo e exclusão.
- O **navegador** envia arquivos direto ao Storage com link assinado (gravações de tela, prints, anexos, áudio da Maia e os pedaços de 10 s) e lê por link assinado (imagens, vídeo, áudio; o reprodutor da Maia também baixa o áudio para desenhar a onda).
- A AssemblyAI baixa o áudio por link assinado para transcrever.
- Não há arquivo público: as páginas públicas recebem links assinados gerados pelo servidor.

**Como o banco aponta para os arquivos**

Os registros guardam só o **caminho** do arquivo (por exemplo `tenants/<cliente>/pops/<id>/tela.png`), nunca o endereço completo. Não achei nenhuma URL do Supabase guardada no banco.

| Onde | Referências | Com arquivo |
|---|---|---|
| `gravacao_segmentos.caminho` | 110 | 110 |
| `gravacao_marcacoes.imagem_caminho` | 795 | 795 |
| `gravacao_marcacoes.imagem_anotada_caminho` | 380 | 380 |
| `pop_arquivos.caminho` | 2 | 2 |
| `entrevistas.audio_caminho` | 23 | 23 |
| `pops.conteudo` (JSON) | 721 caminhos | 721 |
| `pops.publicacao` (JSON) | 333 | 333 |
| `pop_versoes.publicacao` (JSON) | 341 | 341 |
| `pop_versoes.copias` (JSON) | 502 | 501 |

- O único caminho sem arquivo está em `pop_versoes.copias`, que guarda de qual print original veio cada cópia; o original foi apagado depois, o que é esperado. Não afeta nada.
- Arquivos sem referência direta no banco: 38 em `entrevistas/` (gravações de sessões anteriores, que a plataforma encontra listando a pasta: são válidos), 2 em `audios/` (46,8 MB) e 1 em `publicacoes/`. **Todos serão migrados**; nada é descartado na migração.

**Metadados de cada arquivo:** tipo (`mimetype`), tamanho, `cacheControl` (1.688 com `no-cache`, 4 com `max-age=3600`), data de modificação e ETag. Em 1.689 arquivos o ETag é o MD5 do conteúdo; em 3 (envio em partes) não é.

## 2. Análise do novo ambiente (Backblaze B2, API S3)

Teste feito em 02/12 com a chave informada, só no prefixo `_teste-migracao/`, apagado no fim (inclusive as versões antigas).

**Funciona (24 verificações)**

| Verificação | Resultado |
|---|---|
| Acesso ao endpoint e aos dois buckets | Sim; os dois estão vazios |
| Enviar arquivo com tipo, cache e metadados próprios | Sim; o ETag devolvido é o MD5 do conteúdo |
| Baixar e comparar byte a byte | Igual, inclusive com espaço e acento no nome |
| Leitura parcial (Range), para avançar vídeo e áudio | Sim |
| Link assinado de leitura (2 h) e link vencido recusado | Sim |
| Arquivo privado sem assinatura | Não abre (401) |
| Link de download com o nome do arquivo | Sim |
| Link assinado de envio (PUT), inclusive substituir | Sim |
| Cópia dentro do bucket, mantendo tipo e conteúdo | Sim |
| Listar por pasta, com subpastas e tamanhos | Sim |
| Arquivo de 50 MB: enviar e baixar íntegro | Sim (1,4 s e 1,0 s daqui) |
| Apagar vários de uma vez | Sim |
| Bucket público pela URL pública | Sim |

**Precisa de ajuste antes da execução (3 pontos)**

1. **CORS não está configurado nos buckets.** O navegador não consegue enviar nem ler direto: o teste de envio pelo navegador foi recusado (403) e a leitura veio sem a permissão de origem. Sem isso, param: gravação de tela, prints, anexos, áudio da Maia e a onda do reprodutor. É preciso criar a regra de CORS no bucket privado, liberando `GET`, `HEAD` e `PUT` para os endereços da plataforma (`https://incflow.vercel.app` e os de preview). A chave informada não tem permissão para configurar o bucket, então **isso é feito no painel do Backblaze** (ou com uma chave com essa permissão).
2. **O bucket guarda versões antigas.** Depois de apagar, sobraram no teste 6 versões antigas e 4 marcas de exclusão: o arquivo "apagado" continua ocupando espaço e existindo. Para a plataforma, apagar tem de apagar de verdade (exclusão de entrevista, por exemplo). Duas saídas, que podem ser combinadas: regra de ciclo de vida **"manter só a última versão"** no painel do Backblaze, e a plataforma apagar todas as versões ao excluir (testado: a chave consegue).
3. **A chave não lê as configurações do bucket** (CORS, versionamento, ciclo de vida) nem lista os buckets. Não impede o uso; só significa que não consigo conferir daqui se os ajustes 1 e 2 foram feitos, a não ser testando o efeito (o que farei).

**Diferenças para o Supabase que a aplicação precisa tratar**

- **Limite de tamanho:** no Supabase o bucket recusa arquivo acima de 50 MB; no link assinado do S3 não há limite. A plataforma passa a conferir o tamanho depois do envio (já faz isso nos anexos).
- **Substituir arquivo:** no Supabase, o envio sem a opção de substituir falha se o arquivo existe; no S3 sempre substitui. Onde hoje a falha é esperada, a plataforma confere antes.
- **Listagem:** o S3 devolve subpastas e arquivos de formas diferentes das do Supabase; a camada nova uniformiza.
- **Bucket público:** hoje nada é público. Recomendo **usar só o bucket privado** e deixar o público vazio, para o comportamento continuar igual (tudo por link assinado).

**Custos e limites (confirmar no painel do Backblaze):** pelo que conheço, o B2 cobra por volume guardado (cerca de US$ 6 por TB ao mês, ou seja, centavos para 1,2 GB), tem download gratuito até três vezes o volume guardado e cotas diárias gratuitas de operações de leitura e de listagem. Os links assinados contam como leitura. Não medi o uso diário da plataforma contra essas cotas.

## 3. Estratégia de transferência

**Princípio:** copiar, nunca mover. O Supabase fica intocado até a desativação (seção 8).

1. **Inventário (manifesto):** lista de todos os arquivos do Supabase, tirada do banco (`storage.objects`): caminho, tamanho, tipo, `cacheControl`, data e ETag. Fica guardada em arquivo, com data e hora.
2. **Cópia em fluxo:** para cada arquivo, baixar do Supabase e enviar ao B2 com o **mesmo caminho**, calculando MD5 e SHA-256 durante a passagem. Poucos arquivos em paralelo (4), com novas tentativas em caso de falha de rede.
3. **Conferência imediata de cada arquivo:** tamanho igual ao do manifesto; ETag do B2 igual ao MD5 calculado; MD5 igual ao ETag do Supabase (nos 1.689 arquivos em que ele é MD5). Nos 3 de envio em partes, vale o SHA-256 de uma segunda leitura do Supabase.
4. **Retomável e sem repetição perigosa:** arquivo já copiado e conferido é pulado; nunca se sobrescreve no B2 um arquivo mais novo que o do Supabase.
5. **Relatório:** total copiado, pulado e com falha; qualquer falha interrompe a etapa seguinte.

**Onde roda:** nesta sessão, com um script. Para ler os arquivos do Supabase preciso da chave de serviço (`SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY`) no `.env` daqui; hoje só tenho acesso de leitura ao banco. São 1,2 GB; pelo teste de velocidade, a cópia leva poucos minutos.

**Arquivos criados durante a migração:** ver a virada, na seção 5.

## 4. Caminhos, referências e metadados

- **Caminhos:** idênticos no B2 (`tenants/<cliente>/…`). Como o banco guarda só o caminho, **nenhum registro precisa mudar**: 100% dos vínculos continuam valendo sem tocar no banco.
- **Tipo do arquivo (`Content-Type`) e `Cache-Control`:** copiados do Supabase para o B2 em cada arquivo.
- **Data original e ETag original:** guardados como metadados do arquivo no B2 (`modificado-em`, `etag-original`) e no manifesto.
- **Hash:** o SHA-256 de cada arquivo fica no metadado (`sha256`) e no manifesto, para conferências futuras.
- **Identificadores:** os IDs internos do Supabase (`storage.objects.id`, `version`) não são usados pela plataforma; ficam no manifesto, para histórico.

## 5. Adequações na aplicação

1. **Camada de armazenamento** (`lib/server/armazenamento.ts`): um único ponto com as operações que a plataforma usa (assinar leitura, assinar envio, enviar, baixar, copiar, listar, informação, apagar), com dois motores: Supabase e S3. Os 8 arquivos do servidor passam a chamar a camada; nenhuma regra de negócio muda.
2. **Chave de troca** por variável na Vercel (`ARMAZENAMENTO`):
   - `supabase`: como hoje;
   - `s3-com-reserva`: lê e grava no B2 e, se um arquivo ainda não estiver lá, lê do Supabase;
   - `s3`: só o B2.
3. **Apagar de verdade** no B2 (todas as versões), **conferência de tamanho** depois do envio e os ajustes de listagem e de substituição (seção 2).
4. **Variáveis na Vercel:** as do S3 (endpoint, região, bucket, chaves).
5. **Navegador:** não muda. Ele continua recebendo um link e enviando com `PUT`; só o endereço do link passa a ser do Backblaze. Não há política de segurança de conteúdo (CSP) na plataforma restringindo endereços.

**Ordem da execução**

| Etapa | O que acontece | Efeito para os usuários |
|---|---|---|
| A | Ajustes no Backblaze (CORS e versões) e teste do efeito | Nenhum |
| B | Camada de armazenamento no ar, ainda em `supabase` | Nenhum (mesmo comportamento) |
| C | Primeira cópia completa e conferência | Nenhum |
| D | Teste no preview da Vercel apontando para o B2 | Nenhum |
| E | **Virada:** produção em `s3-com-reserva` | Nenhum esperado |
| F | Cópia do que foi criado no Supabase entre C e E, e nova conferência total | Nenhum |
| G | Período de observação | Nenhum |
| H | Produção em `s3`; Supabase só como cópia de segurança | Nenhum |
| I | Desativação do Supabase Storage (seção 8) | Nenhum |

Com a reserva de leitura, não é preciso tirar a plataforma do ar nem bloquear envios. Recomendo fazer a virada (E e F) fora do horário de uso, para a diferença ser mínima.

## 6. Testes de integridade e de funcionamento

**Automáticos (todos os arquivos, depois de C e de F)**

- Contagem: 1.692 (mais os criados até a virada) no Supabase = no B2.
- Arquivo por arquivo: existe no B2, tamanho igual, MD5 igual, tipo igual.
- Releitura por amostra: baixar do B2 5% dos arquivos (e todos os acima de 10 MB) e conferir o SHA-256.
- Vínculos: cada caminho citado no banco (as 9 fontes da seção 1) existe no B2.
- Nada a mais: nenhum arquivo no B2 fora do manifesto, a não ser os criados depois da virada.

**De funcionamento (no preview, etapa D, e de novo em produção, etapa E)**

| Recurso | O que conferir |
|---|---|
| Gravação de tela | Gravar, enviar, assistir, avançar o vídeo |
| Marcações e prints | Criar marcação, anotar a imagem, ver a imagem anotada |
| POP | Abrir um POP antigo com prints; enviar print novo; duplicar ou mover; gerar PDF |
| Publicação | Publicar versão nova (copia os prints); abrir a página pública e uma versão antiga |
| Anexos do POP | Enviar, ver, baixar com o nome certo, apagar |
| Maia | Ligação curta com envio dos pedaços; recarregar no meio e conferir a junção; ouvir no reprodutor, com a onda; "ouvir o trecho" nas regras |
| Transcrição | Enviar áudio e transcrever (a AssemblyAI lê pelo link) |
| Exclusão | Apagar um item de teste e conferir que o arquivo sumiu do B2, sem versão antiga |
| Entrevistas antigas | Abrir as do Fábio, da Sara e do Gabriel e ouvir |

## 7. Contingência e reversão

- **O Supabase não é alterado em nenhuma etapa até a I.** Enquanto ele existir, voltar é trocar uma variável.
- **Antes da virada (A a D):** qualquer problema, basta não virar. Nada mudou para os usuários.
- **Depois da virada (E a H):** voltar `ARMAZENAMENTO` para `supabase` na Vercel e reimplantar (cerca de 1 minuto). Os arquivos criados no B2 depois da virada são copiados de volta para o Supabase por um script de retorno (mesma conferência da ida), para não se perder nada do período.
- **Falha na cópia ou na conferência:** a etapa para; corrige-se e repete-se só o que falhou. A virada só acontece com 100% conferido.
- **Arquivo não encontrado no B2 depois da virada:** a reserva de leitura busca no Supabase e o caso fica registrado, para ser copiado.
- **Cópia de segurança extra (opcional):** baixar o conjunto inteiro (1,2 GB) para um computador ou disco seu antes da etapa I.

## 8. Desativação do armazenamento antigo

Só depois de **todos** estes pontos:

1. Pelo menos 14 dias em `s3-com-reserva` sem nenhuma leitura caindo na reserva do Supabase (isso fica registrado).
2. Conferência total repetida (seção 6), com 100%.
3. Testes de funcionamento refeitos em produção.
4. Sua confirmação explícita.

Então: produção em `s3` (etapa H), mais 7 dias de observação, e a exclusão dos arquivos do Supabase (etapa I), por pasta, começando pelas maiores. A exclusão é feita por você ou por mim com a sua autorização expressa, nunca automaticamente. O bucket vazio pode ficar; o banco de dados continua no Supabase.

## O que preciso de você para começar

1. **Aprovar este plano** (ou pedir ajustes).
2. **No Backblaze, bucket privado:** criar a regra de CORS (`GET`, `HEAD`, `PUT`; origens da plataforma; cabeçalho `content-type`) e a regra de ciclo de vida "manter só a última versão". Se preferir, uma chave com permissão de configurar o bucket, e eu aplico.
3. **Chave de serviço do Supabase** no `.env` desta sessão (ou autorização para eu obtê-la pela API de gestão, a que já tenho acesso), para ler os arquivos na cópia.
4. **Variáveis do S3 na Vercel** (na etapa B; eu passo a lista).
5. Confirmar: **usar só o bucket privado**, mantendo tudo por link assinado, como hoje.

## Riscos

| Risco | Como é tratado |
|---|---|
| Arquivo corrompido na cópia | MD5 e SHA-256 de cada arquivo; a virada exige 100% |
| Arquivo criado durante a migração ficar para trás | Reserva de leitura e segunda cópia (etapa F) |
| Navegador bloqueado pelo CORS | Testado no preview antes da virada (etapa D) |
| Arquivo "apagado" continuar existindo | Regra de versões e exclusão de todas as versões |
| Envio acima do limite | Conferência de tamanho depois do envio |
| Supabase bloquear envios por estar acima de 1 GB | É o motivo da urgência: as etapas A a E podem ser feitas em um dia |
| Cotas diárias gratuitas do B2 | Medir o uso nos primeiros dias depois da virada |

## Teste de 03/12/2026

O Rafael informou que os passos 1 (versões) e 2 (chave de configuração) foram feitos no painel. Teste com a chave do `.env`:
- **CORS:** ainda não configurado. O envio pelo navegador foi recusado (403), e a leitura veio sem a permissão de origem. Para configurar, falta a chave `incflow-configuracao` (keyID e applicationKey) no `.env`, como `S3_CONFIG_ACCESS_KEY` e `S3_CONFIG_SECRET_KEY`.
- **Versões (ciclo de vida):** a chave atual não lê a configuração do bucket, então só dá para conferir pelo efeito. A sentinela continua com 2 versões antigas e 1 marca de exclusão. O resultado ainda não é conclusivo: a regra "manter só a última versão" remove o que foi escondido há mais de 1 dia, numa rotina diária do Backblaze, e a sentinela foi escondida às 19:08 UTC de 02/12. A conferência vale a partir de 04/12. Com a chave de configuração, dá para ler a regra na hora.
- **Gravar 2 vezes e apagar:** ainda deixa 2 versões e 1 marca de exclusão no momento. É o esperado mesmo com a regra ligada, porque ela não age na hora. A plataforma vai apagar todas as versões ao excluir, como já estava previsto. O arquivo de teste foi limpo; a sentinela ficou.

## Configuração concluída em 03/12/2026

Com a chave temporária `incflow-configuracao` (só o bucket privado), guardada só no `.env` como `S3_CONFIG_ACCESS_KEY` e `S3_CONFIG_SECRET_KEY`:
- **Versões:** confirmado pela leitura da configuração. A regra "manter só a última versão" está ligada no bucket inteiro: a versão antiga sai 1 dia depois de escondida. O versionamento segue ligado, como é padrão no B2.
- **CORS aplicado no bucket privado** (regra `incflow-navegador`):
  - Origens: `https://incflow.vercel.app`, os previews do projeto (`https://incflow-*-inc-design-de-processos.vercel.app`) e `http://localhost:3000`.
  - Métodos: `GET`, `HEAD` e `PUT`, com qualquer cabeçalho.
  - Cabeçalhos expostos: `ETag`, `Content-Length`, `Content-Range`, `Accept-Ranges` e `Content-Type`.
  - Cache do pré-voo: 1 h.
  - **Domínio próprio:** se a plataforma ganhar um, ele precisa entrar nessa regra.
- **Teste num navegador de verdade (Chromium), 10 de 10 conferências passando:**
  - Pré-voo liberado para produção e previews, e recusado para outros sites (inclusive outros projetos da Vercel).
  - Envio (PUT) com ETag visível.
  - Leitura com acento.
  - Leitura de um trecho (206), usada pelo reprodutor de áudio e vídeo.
  - Envio bloqueado a partir de outro site.
- **Limpeza:** o prefixo `_teste-migracao/` foi apagado, com todas as versões. O bucket está vazio.
- **Falta:** apagar a chave `incflow-configuracao` no painel do Backblaze ("Application Keys"), porque ela só servia para a configuração. Depois disso, tirar as duas variáveis do `.env`.

Com isso, as pendências do Backblaze acabaram. O que falta para a migração é do lado da aplicação: a camada de armazenamento no código e a chave de serviço do Supabase para a cópia.

## Situação em 02/12/2026 (pausado)

Plano salvo; a migração fica para depois. Onde paramos:

- **Backblaze, passo 1 (versões):** pedido a uma pessoa da equipe ("Lifecycle Settings" → "Keep only the last version of the file" no bucket privado). Ainda não confirmado. Para conferir, ficou no bucket privado o arquivo de teste `_teste-migracao/sentinela-versoes.txt`, apagado e com 2 versões antigas (criado às 19:08 UTC de 02/12). Se a regra estiver ligada, o Backblaze remove tudo em até 1 dia. Depois de conferir, apagar o que sobrar desse prefixo.
- **Backblaze, CORS:** não feito (teste de 02/12: envio pelo navegador recusado com 403). Depende de uma chave temporária com permissão de configurar o bucket ("Application Keys" → nome `incflow-configuracao`, todos os buckets, "Read and Write") ou de a pessoa aplicar pela ferramenta `b2` no terminal. As instruções passadas à pessoa estão na conversa de 02/12.
- **Chave de serviço do Supabase:** ainda não disponível nesta sessão; é necessária para a cópia (ou autorização do Rafael para buscá-la pela API de gestão).
- **Pode começar sem o CORS:** camada de armazenamento no código (ainda em `supabase`), cópia completa e conferência. **Precisa do CORS:** teste no preview e virada.
- **Urgência:** o Supabase já passou de 1 GB no plano gratuito; não se sabe se ele vai só avisar ou bloquear envios.
