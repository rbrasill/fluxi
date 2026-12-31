# Maia: protótipo da demonstração com a câmera. Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** uma página de teste, só para administradores, em que uma pessoa mostra uma atividade pela câmera do telefone, a Maia vê e pergunta, e a conversa termina num rascunho de POP ilustrado, para o Rafael comparar com a mesma conversa sem câmera.

**Architecture:** tudo novo e separado das entrevistas: rotas em `app/api/laboratorio/demonstracao/`, servidor em `lib/server/demonstracao*.ts`, navegador em `lib/demonstracao/` e `components/demonstracao/`. Cada teste é uma pasta no armazenamento (um `teste.json` e as fotos aprovadas), sem banco e sem migração. A voz e o vídeo vão direto do telefone para o GPT-Live por WebRTC; o rascunho é uma chamada ao Claude com a conversa e as fotos.

**Tech Stack:** Next.js 16 (App Router), React 19, TypeScript, zod, `@anthropic-ai/sdk`, GPT-Live (`gpt-live-1.2`) por WebRTC, armazenamento por `lib/server/armazenamento.ts`.

**Spec:** `docs/superpowers/specs/2026-12-29-maia-demonstracao-com-camera-design.md` (telas em `docs/design/demonstracao/telas.png`). Quem executa lê os dois.

## Global Constraints

- **Entrevistas de hoje não mudam.** Proibido alterar `lib/entrevista/motor.ts`, `app/app/entrevistas/**` e `app/api/entrevistas/**`. Em `lib/server/entrevistas.ts` só entra a palavra `export` em `MODELO_VOZ`, `VOZ`, `URL_SESSOES`, `MODELO_ANALISE`, `NOME_IA` e `COM_QUEM`. Em `lib/server/ia.ts` só muda o tipo do parâmetro `conteudo` de `chamarEstruturado`.
- **Só administradores:** toda rota nova tem regra `'admin'` em `lib/server/guarda.ts` e chama `exigirAdmin()`. São 7 rotas novas: `node scripts/conferir-regras-de-acesso.mjs` passa de 123 para 130.
- **Sem banco, sem migração.** Pasta do teste: `tenants/<TENANT_PADRAO>/laboratorio/demonstracao/<id>/`, com `teste.json` e `fotos/NN.jpg`.
- **Sem gravar áudio nem vídeo.** Foto descartada nunca sai do telefone.
- **Limites:** 20 minutos por teste, somando as religadas; silêncio de 5 minutos com a câmera ligada e 2 sem ela, com aviso 30 segundos antes; 30 fotos por teste; JPEG de até 1.920 pixels no lado maior e 5 MB.
- **Câmera:** só a traseira (`facingMode: { ideal: 'environment' }`), só no telefone. No computador a página não liga.
- **Publicação:** nada aqui cria, altera ou publica um POP.
- **Textos da tela:** os do desenho, ao pé da letra. Português, sem travessão. Nomes de pessoas não entram no rascunho. Testes só com dados inventados.
- **Antes de usar a API de vídeo do GPT-Live,** ler a seção "Share video" de https://developers.openai.com/api/docs/guides/voice-webrtc.md?api=live e a página https://developers.openai.com/api/docs/guides/live-delegation.md. Antes de usar uma API do Next que não esteja em uso no projeto, ler `node_modules/next/dist/docs/`.
- **Conferência a cada tarefa:** `npm run -s testar:biblioteca`, `npm run -s lint` e `node scripts/conferir-regras-de-acesso.mjs`. Os testes novos ficam em `scripts/biblioteca/demonstracao.mjs`, com o armazenamento e o Claude trocados por dublês passados por parâmetro.
- **Telas:** conferidas com o Playwright a 390 px, com câmera e microfone de mentira do Chromium (`--use-fake-device-for-media-stream --use-fake-ui-for-media-stream`) e um dublê de `RTCPeerConnection` posto na página. O roteiro fica fora do repositório, como os outros.
- **Commits** terminam com as duas linhas de atribuição em uso na sessão.

## Review Focus

O que os testes automáticos não alcançam e mais pode atrapalhar quem usa:

1. **O iPhone corta o microfone ou a voz** ao ligar ou desligar a câmera, ao bloquear a tela ou ao trocar de aplicativo. Esperado: a tela diz o que houve e oferece "Ligar de novo", sem perder o texto nem as fotos. (Tarefa 1 prova no aparelho; tarefa 4 testa a faixa do microfone encerrada.)
2. **A Maia fala de uma imagem antiga** como se fosse a de agora, depois de a câmera desligar. Esperado: ela é avisada a cada liga e desliga. (Tarefa 4.)
3. **Foto preta ou vazia,** tirada antes de a câmera entregar imagem. Esperado: não é guardada nem contada. (Tarefa 4.)
4. **A página fecha ou recarrega no meio.** Esperado: o teste aparece como "Sem rascunho", com o texto salvo, e abre oferecendo ligar de novo ou gerar o rascunho. (Tarefas 2 e 4.)
5. **O Claude devolve foto que não existe, a mesma foto em dois passos, ou deixa executor, tempo e frequência em branco.** Esperado: o servidor corrige e manda o que falta para "Para confirmar". (Tarefa 5.)

---

## Estrutura dos arquivos

| Arquivo | Responsabilidade |
|---|---|
| `lib/demonstracao/tipos.ts` | Tipos, limites, e as contas puras: situação, resumo, frase da foto, aparelho |
| `lib/demonstracao/foto.ts` | Tirar um quadro da câmera em JPEG |
| `lib/demonstracao/motor.ts` | A ligação no navegador: voz, câmera, fotos, avisos e limites |
| `lib/demonstracao.ts` | Chamadas do navegador às rotas |
| `lib/server/demonstracao.ts` | Guardar, ler, listar e excluir testes |
| `lib/server/demonstracao-sessao.ts` | Instruções da Maia e abertura da sessão no GPT-Live |
| `lib/server/demonstracao-rascunho.ts` | Fotos aprovadas e rascunho com o Claude |
| `app/api/laboratorio/demonstracao/**` | As 7 rotas |
| `app/app/laboratorio/demonstracao/**` | Página da prova, lista e página do teste |
| `components/demonstracao/*` | Antes de ligar, ligação, lista (tarefa 4); fotos e rascunho (tarefa 5); anotações (tarefa 6) |
| `scripts/biblioteca/demonstracao.mjs` | Testes |

---

### Task 1: A prova nos dois telefones

Uma página mínima que responde às três perguntas do desenho antes de o resto ser construído.

**Files:**
- Create: `lib/server/demonstracao-sessao.ts`, `app/api/laboratorio/demonstracao/prova/sessao/route.ts`, `app/app/laboratorio/demonstracao/prova/page.tsx`, `lib/demonstracao/foto.ts`, `scripts/biblioteca/demonstracao.mjs`
- Modify: `lib/server/entrevistas.ts` (só `export`), `lib/server/guarda.ts`

**Interfaces:**
- Produces:
  - `pedidoDaSessao(p: { instrucoes: string; comVideo: boolean; historico?: ReturnType<typeof historicoParaSessao> }): Record<string, unknown>`
  - `abrirSessaoDaProva(sdp: string): Promise<{ sdp: string }>`
  - `quadroEmJpeg(video: HTMLVideoElement, ladoMaximo?: number, qualidade?: number): Promise<{ blob: Blob; largura: number; altura: number } | null>`

- [ ] **Step 1: Ler a documentação** citada em Global Constraints e anotar no commit o que ela diz sobre negociar o vídeo, ligar e desligar a câmera e avisar o modelo.
- [ ] **Step 2: Teste que falha**, em `scripts/biblioteca/demonstracao.mjs`:

```js
const p = pedidoDaSessao({ instrucoes: 'x', comVideo: true });
confere('sessão: modelo, voz, sem guardar e consulta no app', p.model === MODELO_VOZ && p.audio.output.voice === VOZ && p.store === false && p.delegation.type === 'client');
confere('sessão: o navegador só encerra, entrega fala e avisa', p.client.data_channel.allowed_client_events.join() === 'session.close,session.commentary.append,session.thinking.append');
confere('sessão: ritmo calmo', p.speech_eagerness === 'low');
confere('sessão: religada leva o histórico', pedidoDaSessao({ instrucoes: 'x', comVideo: false, historico: [{ role: 'user', content: [] }] }).input.length === 1 && !('input' in p));
confere('rota da prova: só administradores', regraDe('/api/laboratorio/demonstracao/prova/sessao', 'POST').regra === 'admin');
```

- [ ] **Step 3: Rodar e ver falhar.** `npm run -s testar:biblioteca -- demonstracao`. Expected: a parte falha, porque `demonstracao-sessao.ts` não existe.
- [ ] **Step 4: Implementar** `pedidoDaSessao` e `abrirSessaoDaProva` (mesma chamada de `abrirSessao`, sem entrevista; com vídeo e modelo anterior ao 1.2, erro 503 "A câmera precisa do GPT-Live 1.2."), a rota e a regra.
- [ ] **Step 5: Implementar `quadroEmJpeg`:** desenha o quadro atual num canvas, reduz para `ladoMaximo` (padrão 1.920) mantendo a proporção, JPEG com qualidade 0,85. Devolve `null` se `video.videoWidth` for 0.
- [ ] **Step 6: Implementar a página da prova**, dentro de `SoAdministradores`. Botões: Ligar, Câmera, Foto, Encerrar. As instruções da Maia: "Teste técnico. Quando perguntarem o que você vê, descreva em uma frase o que aparece na câmera. Se não estiver vendo nada, diga que não vê. Não invente." A página mostra, e deixa copiar com um botão:
  - aparelho e navegador;
  - a transcrição dos dois lados, ao vivo;
  - para o microfone, nos 5 segundos depois de cada liga e desliga da câmera: estado da faixa (`readyState`, `muted`) e maior volume medido;
  - o que o navegador negociou de vídeo (codec, largura, altura);
  - cada foto em tamanho real, com largura, altura e tamanho em KB;
  - os tipos de evento que o app não conhece;
  - três respostas que o Rafael marca: a Maia descreveu o que a câmera mostrava? a voz continuou depois de ligar e desligar a câmera? dá para ler o rótulo na foto?
- [ ] **Step 7: Conferir a tela** a 390 px com o dublê: ligar, câmera, foto, copiar. Rodar as três conferências do plano. Expected: tudo certo, 124 rotas.
- [ ] **Step 8: Commit e envio.**

Feito em 29/12/2026. Além do que está acima, a prova confere três pontos pedidos pelas análises (câmera desligada, foto pedida por voz, volta de chamada ou tela bloqueada) e deixa trocar a resolução da câmera. `FRASE_DA_FOTO` e `disseQueVaiRegistrar` já existem, em `lib/demonstracao/frase.ts`; `abrirNaOpenAI`, em `lib/server/demonstracao-sessao.ts`, é o que a tarefa 3 usa para abrir a sessão do teste.

**PARADA 1. O Rafael testa no iPhone e no Android** (na prévia ou depois de promover; a página não tem item no menu) e devolve o resultado copiado. Só então o plano segue:

| Resultado | O que fazer |
|---|---|
| A Maia não vê a câmera | Parar e voltar ao Rafael com o que foi visto e as opções |
| O microfone ou a voz param no iPhone | Voltar ao Rafael com o que foi visto. Pedir os dois juntos em "Ligar" já é o jeito definitivo (decidido em 29/12/2026, `pedirAcesso` em `lib/demonstracao/acesso.ts`) |
| A foto não dá para ler | Tentar resolução maior na prova; se não resolver, voltar ao Rafael |
| Os três certos | Seguir |

**Resultado (29/12/2026):** 1 e 3 certos nos dois aparelhos; 2 certo ao ligar a câmera e não testado ao desligar. O Rafael adiou o que falta (`docs/decisoes-pendentes.md`, ponto 27). As tarefas 2 a 6 seguem quando ele responder quais ajustes A a H entram, e a tarefa 4 trata o microfone que para como caso esperado.

## Ajustes A a H, aprovados pelo Rafael em 29/12/2026

O Rafael aprovou os oito ajustes do desenho ("Depois das três análises") e pediu, no fim, três agentes: lógica de uso; revisão de código, rotas e acessos; e um terceiro à escolha de quem executa (ficou um agente que usa o protótipo num navegador com câmera de mentira e tenta quebrá-lo). Onde este bloco e as tarefas abaixo divergem, vale este bloco.

- **Tipos (tarefa 2).** `Rascunho.etapas: { nome; passos: (Item & { foto })[] }[]` no lugar de `passos`; `cuidados: (Item & { passo: number | null })[]`, com o número corrido do passo ou nulo para o cuidado geral. `Ligacao.camera: [de_s, ate_s][]` guarda os momentos em que a câmera ligou e desligou. `FimDaLigacao` ganha `pausa`. `Situacao` ganha `gerando` (vale por 5 minutos a partir de `gerando_desde`). `Anotacoes` aceita campo vazio (`number | null`) e troca `pessoa_repetida` por `pessoa` (A, B ou C) e `conversa_n` (1ª ou 2ª); ganha `pontos_da_lista` e `minutos_para_publicar`. `Contagens` ganha `fotos_que_nao_sairam`. Limites: silêncio de 5 minutos no teste com câmera (ligada ou não) e 2 no teste sem câmera; avisos de tempo à Maia aos 15 e aos 19 minutos; foto 1 segundo depois do fim do som da frase; frase repetida em menos de 5 segundos não tira outra foto.
- **Instruções (tarefa 3), ajuste E.** O que é perigoso se conta, não se mostra. A Maia pergunta se alguém segura o telefone, diz o que vê e o que fica guardado e pergunta se está tudo bem, diz que não avalia, repete medidas e quantidades, pergunta como a pessoa chama o objeto antes de sugerir um nome, e usa a palavra dela. Cargo na abertura; tempo (e a que quantidade ele se refere) e frequência antes de pedir para mostrar. Pedido de foto: ela mesma registra, sem consulta, em fala separada da pergunta. Antes de se despedir, confirma se a atividade toda terminou e resume em duas frases. Despedida neutra, igual nos dois modos: "Então é isso, obrigada pela conversa."
- **Ligação (tarefa 4), ajustes A, B, C, D e F.** Um botão só para sair, "Pausar", que fecha a ligação sem gastar o teto e leva a uma tela com "Voltar à conversa" e o próximo passo ("Escolher as fotos" ou, sem câmera, "Gerar rascunho"); a despedida da Maia, a queda, o silêncio e o teto levam à mesma tela, com o motivo. Com a câmera desligada, o botão grande é "Ligar câmera". A foto dá sinal na hora: clarão, som curto e a miniatura por 2 segundos; quando não sai, a tela e a Maia ficam sabendo. As fotos ficam guardadas no navegador (IndexedDB) até a escolha. Aviso de silêncio falado pela Maia 30 segundos antes; "Faltam N min" nos últimos 5. Microfone mudo por 3 segundos, conexão em `disconnected`, tela que pode apagar e navegador sem câmera têm cada um a sua mensagem. A última fala da Maia em letra de 22 px.
- **Fotos e rascunho (tarefa 5), ajustes D e G.** "Gerar rascunho" espera a conversa inteira salva. Se faltar foto no servidor e o telefone não a tiver mais, a tela oferece gerar com as que chegaram. Na escolha, tocar amplia a foto, com o lembrete de rosto, crachá e documento. As fotos guardadas no navegador são apagadas quando o rascunho sai. O pedido ao Claude manda devolver etapas, ligar cada cuidado ao passo e pôr em "Para confirmar" todo número ou marca lido só na foto.
- **Comparação (tarefa 6), ajuste H.** A página do teste tem a leitura "sem fotos e sem marcas" e, no computador, "Comparar com" outro teste da mesma atividade, lado a lado. O formulário de anotações salva pela metade e esconde, no teste sem câmera, o que não se aplica.
- **Rotas:** as mesmas sete (130 no total).

### Task 2: O teste guardado

**Files:**
- Create: `lib/demonstracao/tipos.ts`, `lib/server/demonstracao.ts`, `lib/demonstracao.ts`, `app/api/laboratorio/demonstracao/route.ts`, `app/api/laboratorio/demonstracao/[id]/route.ts`, `app/api/laboratorio/demonstracao/[id]/conversa/route.ts`
- Modify: `lib/server/guarda.ts`, `scripts/biblioteca/demonstracao.mjs`

**Interfaces:**
- Produces, em `tipos.ts`:

```ts
export const LIMITES_DA_DEMONSTRACAO = { teste_min: 20, silencio_com_camera_min: 5, silencio_sem_camera_min: 2, aviso_antes_s: 30, fotos: 30, lado_px: 1920, foto_mb: 5, atividade_max: 120 } as const;
export const PRECO_VIDEO_USD_MIN = 0.02; // a mais, só com a câmera ligada
export const FRASE_DA_FOTO = 'vou registrar essa imagem'; // a Maia diz antes de o app tirar a foto
export type Modo = 'com_camera' | 'sem_camera';
export type Aparelho = 'iPhone' | 'Android' | 'Outro';
export type FimDaLigacao = 'encerrada' | 'queda' | 'silencio' | 'teto' | 'pagina';
export type Ligacao = { inicio: string; duracao_s: number; camera_s: number; fim: FimDaLigacao | null };
export type Foto = { n: number; momento_ms: number; quem: 'pessoa' | 'maia'; largura: number; altura: number };
export type Contagens = { fotos_tiradas: number; fotos_da_maia: number; consultas_recusadas: number; demora_apos_foto_ms: number[] };
export type Item = { texto: string; origem: 'dito' | 'imagem' };
export type Rascunho = {
  executor: string; tempo: Tempo | null; frequencia: Frequencia | null; objetivo: string;
  envolvidos: { area: string; cargo: string }[]; materiais: Item[]; ferramentas: Item[];
  passos: (Item & { foto: number | null })[]; cuidados: Item[]; para_confirmar: string[]; fotos_sem_passo: number[];
};
export type Anotacoes = {
  pessoa_repetida: boolean; surgidos_certos: number; erros_na_conversa: number; erros_no_rascunho: number;
  passos_certos: number; passos_errados: number; passos_faltando: number; fotos_que_ajudam: number;
  avisos_sem_foto: number; comparacao: 'melhor' | 'igual' | 'pior' | null; observacoes: string;
};
export type Teste = {
  id: string; atividade: string; modo: Modo; aparelho: Aparelho; criado_em: string; criado_por: string | null;
  turnos: Turno[]; ligacoes: Ligacao[]; contagens: Contagens; fotos: Foto[];
  rascunho: Rascunho | null; erro: string | null; custo_analise_usd: number; modelo_analise: string | null; anotacoes: Anotacoes | null;
};
export type Situacao = 'sem_rascunho' | 'com_rascunho' | 'erro';
export const situacaoDe: (t: Pick<Teste, 'rascunho' | 'erro'>) => Situacao;
export function resumoDoTeste(t: Teste): { duracao_s: number; camera_s: number; quedas: number; religadas: number; fotos_tiradas: number; fotos_da_maia: number; fotos_aprovadas: number; passos: number; passos_com_foto: number; surgiram_da_imagem: number; demora_apos_foto_ms: number | null; custo_voz_usd: number; custo_total_usd: number };
export const aparelhoDe: (userAgent: string) => Aparelho;
```

  `Tempo` e `Frequencia` vêm de `lib/pop/tempo.ts`, e `Turno` de `lib/entrevista/topicos.ts`. `surgiram_da_imagem` conta os itens de materiais, ferramentas, passos e cuidados com origem `imagem`. `demora_apos_foto_ms` é a mediana. O custo da voz é `duracao_s / 60 × 0,05 + camera_s / 60 × 0,02`.
- Produces, em `lib/server/demonstracao.ts`:

```ts
export type Disco = Pick<Motor, 'gravar' | 'baixar' | 'listar' | 'apagar' | 'info' | 'urlDeEnvio' | 'urlsDeLeitura'>;
export const pastaDoTeste: (id: string) => string;
export type TesteNaLista = Pick<Teste, 'id' | 'atividade' | 'modo' | 'aparelho' | 'criado_em' | 'anotacoes'> & { situacao: Situacao; resumo: ReturnType<typeof resumoDoTeste> };
export function criarTeste(p: { atividade: string; modo: Modo; aparelho: Aparelho }, pessoa: Pessoa | null, disco?: Disco): Promise<Teste>;
export function lerTeste(id: string, disco?: Disco): Promise<Teste>;            // 404 "Teste não encontrado"
export function listarTestes(disco?: Disco): Promise<TesteNaLista[]>;           // mais novos primeiro
export function guardarConversa(id: string, p: Pick<Teste, 'turnos' | 'ligacoes' | 'contagens'>, disco?: Disco): Promise<void>;
export function anotar(id: string, a: Anotacoes, disco?: Disco): Promise<Teste>;
export function excluirTeste(id: string, disco?: Disco): Promise<void>;
```

- Rotas: `GET` e `POST /api/laboratorio/demonstracao`; `GET`, `PATCH` (anotações) e `DELETE /api/laboratorio/demonstracao/[id]`; `PUT /api/laboratorio/demonstracao/[id]/conversa`.

- [ ] **Step 1: Testes que falham**, com um disco de mentira em memória (`Map` de caminho para bytes):
  - criar, ler e listar: o teste novo vem com `situacao: 'sem_rascunho'`, sem turnos, e a lista traz os mais novos primeiro;
  - `criarTeste` recusa (400) atividade vazia ou com mais de 120 caracteres, e guarda `criado_por`;
  - `guardarConversa` troca turnos, ligações e contagens e não mexe em fotos, rascunho e anotações;
  - `guardarConversa` recusa (409) quando a soma de `duracao_s` passa de 20 minutos mais 60 segundos de folga;
  - `lerTeste` com id que não é UUID ou que não existe: 404;
  - `excluirTeste` apaga `teste.json` e as fotos; com um disco cujo `apagar` não apaga nada, falha com 500 "Não foi possível excluir tudo. Tente de novo.";
  - `resumoDoTeste`: duas ligações (uma com fim `queda`), 90 s de câmera em 300 s, três fotos tiradas e duas aprovadas, rascunho com 4 passos (2 com foto) e 3 itens de origem `imagem` → `quedas 1`, `religadas 1`, `passos_com_foto 2`, `surgiram_da_imagem 3`, `custo_voz_usd 0.28`;
  - `aparelhoDe`: um user agent de iPhone, um de Android e um de computador;
  - as seis combinações de rota e método novas respondem `'admin'` em `regraDe`.
- [ ] **Step 2: Ver falhar.** `npm run -s testar:biblioteca -- demonstracao`.
- [ ] **Step 3: Implementar** tipos, contas, disco, rotas (com `exigirAdmin()` e zod em toda entrada) e as chamadas em `lib/demonstracao.ts`.
- [ ] **Step 4: Ver passar**, com lint e regras. Expected: 127 rotas.
- [ ] **Step 5: Commit.**

### Task 3: As instruções da Maia e a sessão do teste

**Files:**
- Modify: `lib/server/demonstracao-sessao.ts`, `lib/server/guarda.ts`, `lib/demonstracao.ts`, `scripts/biblioteca/demonstracao.mjs`
- Create: `app/api/laboratorio/demonstracao/[id]/sessao/route.ts`

**Interfaces:**
- Consumes: `lerTeste`, `pedidoDaSessao`, `FRASE_DA_FOTO`, `historicoParaSessao`, `saudacaoDaHora`, `comoSeFala`.
- Produces:
  - `instrucoesDaDemonstracao(p: { atividade: string; comCamera: boolean; continuando: boolean; quando?: Date }): string`
  - `abrirSessaoDoTeste(id: string, sdp: string, disco?: Disco): Promise<{ sdp: string; openai_ms: number }>`

- [ ] **Step 1: Testes que falham.** As instruções, para `comCamera: true`:
  - trazem "Ínqui" e nunca "INC"; dizem que a conversa "fica guardada em texto" e não contêm "fica gravada";
  - mandam perguntar o nome de quem vai mostrar, o cargo de quem executa, o tempo e a frequência;
  - trazem a frase da foto, ao pé da letra, e a ordem "primeiro conta, depois mostra";
  - trazem a regra de segurança (máquina parada, não tirar equipamento de proteção), a de rostos e documentos, e a de pedir para ler em voz alta medidas e textos pequenos;
  - na `Delegation policy`, dizem para nunca gerar consulta;
  - não contêm "anotações", "supervisor" nem "Vamos concluir por aqui".

  Para `comCamera: false`: o mesmo texto sem a seção da câmera e sem a frase da foto; tudo o mais igual (comparar as duas depois de tirar a seção). Para `continuando: true`: pedem para retomar e dizem que as imagens de antes não estão mais à vista.

  A sessão: `abrirSessaoDoTeste` recusa (409) teste que já tem rascunho ou que já usou os 20 minutos; para teste com turnos, manda o histórico; com `fetch` de mentira, o corpo enviado à OpenAI leva as instruções do modo do teste.
- [ ] **Step 2: Ver falhar.**
- [ ] **Step 3: Escrever as instruções,** no esqueleto das atuais (papel, personalidade, jeito de falar e as três políticas com os rótulos em inglês), adaptadas como o desenho pede: silêncio é normal com a câmera ligada; ver não é saber; uma coisa por vez; diz o que não enxerga; encerra com "Então é isso, obrigada por me mostrar." quando a pessoa disser que acabou. Implementar a rota e a regra.
- [ ] **Step 4: Ver passar**, com lint e regras. Expected: 128 rotas.
- [ ] **Step 5: Commit.**

### Task 4: A ligação: o motor e as telas 1 e 2

O motor só se testa dentro de uma página, por isso vem junto das telas que o usam.

**Files:**
- Create: `lib/demonstracao/motor.ts`, `app/app/laboratorio/demonstracao/page.tsx`, `app/app/laboratorio/demonstracao/[id]/page.tsx`, `components/demonstracao/AntesDeLigar.tsx`, `components/demonstracao/Ligacao.tsx`, `components/demonstracao/ListaDeTestes.tsx`
- Modify: `lib/demonstracao/tipos.ts`, `scripts/biblioteca/demonstracao.mjs`, `app/globals.css` (bloco `.demo-*`), `components/Trilha.tsx` se a trilha precisar do nível novo. O menu não ganha item.

**Interfaces:**
- Consumes: `abrirSessaoDoTeste`, `guardarConversa`, `criarTeste`, `lerTeste` e `listarTestes` (cliente), `Conversa` de `lib/entrevista/conversa.ts`, `normalizar` de `lib/entrevista/motor.ts`, `quadroEmJpeg`, `aparelhoDe`, `situacaoDe`.
- Produces, em `tipos.ts`:
  - `disseQueVaiRegistrar(dito: string): boolean` (recebe a fala já normalizada)
  - `limiteDeSilencioS(cameraLigada: boolean): number` (300 ou 120)
- Produces, em `motor.ts`:

```ts
export type FotoTirada = Foto & { blob: Blob; url: string; dizia: string };
export type EventoDaDemonstracao =
  | { tipo: 'fase'; fase: 'parado' | 'conectando' | 'conversa' | 'encerrando' }
  | { tipo: 'fala'; texto: string }            // a última fala da Maia, para a tela
  | { tipo: 'camera'; ligada: boolean }
  | { tipo: 'foto'; foto: FotoTirada }
  | { tipo: 'tempo'; usado_s: number }
  | { tipo: 'aviso'; texto: string }
  | { tipo: 'fim'; motivo: FimDaLigacao };
export class MotorDaDemonstracao {
  constructor(p: { teste: Teste; fotosJaTiradas: number; aoEvento: (e: EventoDaDemonstracao) => void });
  iniciar(): Promise<void>;
  ligarCamera(): Promise<void>;
  desligarCamera(): void;
  tirarFoto(quem: 'pessoa' | 'maia'): Promise<FotoTirada | null>;
  alternarMicrofone(): boolean;
  encerrar(motivo?: FimDaLigacao): Promise<void>;
  imagem(): MediaStream | null;                // a câmera, para a tela mostrar
}
```

- Produces: a página do teste guarda as fotos tiradas (`FotoTirada[]`) no estado dela, entre uma ligação e outra, e as entrega à tarefa 5.

- [ ] **Step 1: Testes que falham** (parte pura):
  - `disseQueVaiRegistrar` é verdadeiro para "segura um instante vou registrar essa imagem", "vou registrar aqui essa imagem", "deixa eu registrar isso" e "vou tirar uma foto disso"; falso para "voce registra isso no sistema", "a foto ficou boa" e "depois eu registro o pedido";
  - `limiteDeSilencioS(true) === 300` e `limiteDeSilencioS(false) === 120`.
- [ ] **Step 2: Roteiro de telas que falha**, a 390 px com user agent de telefone e o dublê.

  As telas:
  - tela 1: campo "Qual atividade você vai mostrar?", escolha "Com câmera" e "Sem câmera", o aviso do desenho ao pé da letra, e "Ligar" apagado até marcar "Entendi e quero participar";
  - sem câmera, o aviso não fala de imagem nem de fotos;
  - dá para escolher uma atividade já usada;
  - ao ligar, o teste é criado com o aparelho certo, e o navegador pede microfone e câmera juntos, uma vez (sem câmera, só o microfone); câmera negada segue por voz;
  - tela 2: "Câmera ligada", o tempo, "3 fotos", a última fala da Maia escrita, e os botões de microfone, câmera, Foto e Encerrar; cada botão com nome para leitor de tela e pelo menos 44 px;
  - sem câmera, não há botão de câmera nem de foto;
  - no computador: "Abra esta página no telefone" e a lista, sem "Ligar";
  - quem não é administrador vê o aviso de `SoAdministradores`;
  - sem rolagem lateral e sem erro de script.

  O comportamento:
  - a frase da foto gera uma foto e o aviso "Foto 1 registrada." à Maia; a mesma fala não gera duas;
  - ligar e desligar a câmera mandam os dois avisos à Maia;
  - foto com a câmera desligada, ou antes de a câmera entregar imagem, não é guardada nem contada;
  - a 31ª foto não sai;
  - a consulta recebe a recusa na hora;
  - a conversa é guardada a cada 15 s e ao encerrar;
  - o aviso de silêncio aparece 30 s antes;
  - queda (inclusive a faixa do microfone encerrada), silêncio e teto mostram o que houve, com "Ligar de novo" e "Escolher as fotos"; no teto, só "Escolher as fotos";
  - ligar de novo continua no mesmo teste, com as fotos já tiradas;
  - recarregar a página no meio: o teste abre com o texto salvo e as mesmas duas saídas, sem as fotos.
- [ ] **Step 3: Ver falhar.**
- [ ] **Step 4: Implementar o motor.** Regras que o código precisa cumprir:
  - Com câmera, negocia o vídeo antes da oferta (`addTransceiver('video', { direction: 'sendonly' })`), com `pedirAcesso` em `iniciar`: microfone e câmera pedidos juntos, e a câmera desligada até o botão. Sem câmera, o vídeo não é negociado nem a câmera pedida.
  - `ligarCamera` pede a traseira (ideal 1.920 × 1.080) e entra com `replaceTrack`; `desligarCamera` usa `replaceTrack(null)` e para a faixa. Cada mudança manda `session.thinking.append` com `delegation_id: null`: "A câmera foi ligada: o que você vê agora é ao vivo." ou "A câmera foi desligada: você não está vendo nada agora. As imagens de antes são do passado."
  - A Maia disse a frase da foto (uma vez por fala): 600 ms depois, `tirarFoto('maia')`.
  - `tirarFoto` usa `quadroEmJpeg` num `<video>` próprio. Devolve `null`, sem contar, se a câmera está desligada, se o quadro veio vazio ou se o teste já tem 30 fotos. Senão conta, guarda o momento, anexa a última fala da pessoa em `dizia`, e manda `session.thinking.append`: "Foto N registrada." A primeira fala da Maia depois da foto fecha a medida de `demora_apos_foto_ms`.
  - `session.delegation.created`: responde na hora com `session.commentary.append` e o `delegation_id` recebido: "Não há consulta nesta conversa. Diga em uma frase que não consegue verificar isso agora e siga." Conta em `consultas_recusadas`.
  - Silêncio: encerra com motivo `silencio`. Tempo: encerra com `teto` aos 20 minutos somados. Conexão em `failed` ou faixa do microfone encerrada: `queda`. Página fechando: `pagina`.
  - Pede para a tela não apagar (`navigator.wakeLock`), e pede de novo quando a página volta a ficar visível.
  - Ao abrir, pede a abertura à Maia como o motor atual faz: apresentação, ou "a pessoa voltou" quando há turnos.
- [ ] **Step 5: Implementar as telas, ver passar** e olhar as capturas ao lado de `docs/design/demonstracao/telas.png`.
- [ ] **Step 6:** as três conferências do plano e `npx next build`.
- [ ] **Step 7: Commit.**

### Task 5: Fotos aprovadas e rascunho

**Files:**
- Create: `lib/server/demonstracao-rascunho.ts`, `app/api/laboratorio/demonstracao/[id]/fotos/route.ts`, `app/api/laboratorio/demonstracao/[id]/rascunho/route.ts`, `components/demonstracao/EscolherFotos.tsx`, `components/demonstracao/Rascunho.tsx`
- Modify: `lib/server/ia.ts` (tipo de `conteudo`), `lib/server/guarda.ts`, `lib/demonstracao.ts`, `app/app/laboratorio/demonstracao/[id]/page.tsx`, `scripts/biblioteca/demonstracao.mjs`

**Interfaces:**
- Consumes: `lerTeste`, `Disco`, `chamarEstruturado`, `custoAnalise`, `MODELO_ANALISE`, `TempoSchema`, `FrequenciaSchema`.
- Produces:

```ts
export const RascunhoDaMaiaSchema: z.ZodObject<...>;   // o que o Claude devolve, plano
export function registrarFotos(id: string, fotos: Foto[], disco?: Disco): Promise<{ n: number; url: string }[]>;
export function pedidoDoRascunho(teste: Teste, urls: Map<number, string>): { sistema: string; blocos: unknown[] };
export function arrumarRascunho(bruto: z.infer<typeof RascunhoDaMaiaSchema>, teste: Teste): Rascunho;
export function gerarRascunho(id: string, deps?: { disco?: Disco; chamar?: typeof chamarEstruturado }): Promise<Teste>;
```

  O schema do Claude é plano, para caber na saída estruturada: `executor`, `objetivo`, `tempo_dias`, `tempo_horas`, `tempo_minutos` (zero se ninguém disse), `frequencia_tipo` (`'cada' | 'vezes' | 'sob_demanda' | 'nao_dito'`), `frequencia_numero`, `frequencia_unidade`, `envolvidos`, `materiais`, `ferramentas`, `passos` (com `foto`, número ou nulo), `cuidados` e `para_confirmar`. O servidor converte para `Tempo` e `Frequencia`.

- [ ] **Step 1: Testes que falham:**
  - `registrarFotos` troca a lista de fotos do teste, devolve um endereço de envio por foto (`fotos/01.jpg`…), recusa (400) mais de 30 fotos e número repetido, e recusa (409) teste sem câmera;
  - `pedidoDoRascunho`: os blocos trazem a atividade, cada fala com o tempo (`[03:05] Pessoa: …`) e, para cada foto, um texto ("Foto 2, aos 03:05, tirada pela Maia") seguido da imagem por endereço; sem fotos, nenhum bloco de imagem; o sistema traz as regras do desenho (ensinar e não descrever, só visto não vira item, sem nomes de pessoas, não inventar);
  - `arrumarRascunho`: foto que não existe vira nula; a mesma foto em dois passos fica só no primeiro; foto aprovada sem passo vai para `fotos_sem_passo`; executor vazio acrescenta "Qual é o cargo de quem executa?" a `para_confirmar`, e o mesmo para "Quanto tempo a atividade leva?" e "Com que frequência ela acontece?", sem repetir pergunta que já esteja lá; teste sem câmera fica com toda origem `dito` e sem fotos; `tempo 0/0/0` vira nulo; `frequencia_tipo: 'cada'` com 2 e `semana` vira `{ cada: 2, unidade: 'semana' }`;
  - `gerarRascunho` com `chamar` de mentira: guarda o rascunho, o custo e o modelo, e a situação vira `com_rascunho`; se uma foto registrada não chegou ao disco, recusa (409) "Faltou enviar 1 foto. Tente de novo."; foto com mais de 5 MB é apagada e recusada (413); quando `chamar` falha, o erro fica em `teste.erro`, a situação vira `erro` e chamar de novo funciona;
  - as duas rotas novas respondem `'admin'`.
- [ ] **Step 2: Ver falhar.**
- [ ] **Step 3: Implementar.** Em `ia.ts`, `conteudo` passa a aceitar `string | Anthropic.Beta.BetaContentBlockParam[]`, sem outra mudança. As imagens vão ao Claude por endereço assinado, válido por 15 minutos. Esforço médio, o mesmo da análise das entrevistas. O custo fica só no teste: não chama `registrarUso`, para não entrar nos Custos da Maia.
- [ ] **Step 4: Roteiro de telas que falha, a 390 px:**
  - tela 3: as fotos na ordem, todas marcadas, cada uma com o tempo e o que se dizia; texto "Escolha as fotos do rascunho. As desmarcadas são apagadas."; o botão diz "Gerar rascunho com 3 fotos", "com 1 foto" ou "Gerar rascunho sem fotos";
  - só as fotos marcadas são enviadas (conferir os pedidos de envio);
  - sem câmera, a tela 3 não aparece: encerrar leva direto a "Gerando o rascunho…";
  - tela 4: selo "Rascunho"; executor, tempo e frequência; objetivo; envolvidos; materiais; ferramentas; passos numerados com foto; "Cuidados"; "Para confirmar"; "Fotos sem passo" só quando há; a marca "Surgiu da imagem" só nos itens de origem `imagem`; a conversa em texto no fim;
  - falha ao gerar: a mensagem do servidor e "Tentar de novo", que não repete a conversa nem o envio das fotos já enviadas.
- [ ] **Step 5: Implementar as duas telas, ver passar** e olhar as capturas ao lado do desenho.
- [ ] **Step 6:** as três conferências e `npx next build`. Expected: 130 rotas.
- [ ] **Step 7: Commit.**

### Task 6: Anotações, comparação e exclusão

**Files:**
- Create: `components/demonstracao/Anotacoes.tsx`
- Modify: `components/demonstracao/ListaDeTestes.tsx`, `app/app/laboratorio/demonstracao/page.tsx`, `app/app/laboratorio/demonstracao/[id]/page.tsx`, `app/globals.css`

**Interfaces:**
- Consumes: `anotarTeste`, `excluirTeste`, `listarTestes`, `resumoDoTeste`.

- [ ] **Step 1: Roteiro de telas que falha**, a 1280 e a 390 px:
  - a página do teste mostra o que o app contou (aparelho, duração, câmera ligada, fotos tiradas por quem e aprovadas, quedas e religadas, passos com foto, itens que surgiram da imagem, demora depois da foto, custo da voz e da análise) e o formulário com os onze campos de `Anotacoes`, com os rótulos do desenho; salvar guarda e mostra "Anotações salvas";
  - a lista agrupa por atividade, sem diferenciar maiúsculas, acentos e espaços nas pontas; cada linha tem modo, aparelho, situação ("Sem rascunho", "Com rascunho", "Falhou ao gerar"), o que o app contou e o que foi anotado; o toque abre o teste;
  - a 390 px a lista vira cartões, sem rolagem lateral;
  - excluir pede confirmação, dizendo que o texto e as fotos são apagados; se o servidor recusar, a mensagem aparece e o teste continua na lista.
- [ ] **Step 2: Ver falhar, implementar, ver passar.**
- [ ] **Step 3: Commit.**

### Task 7: Conferência final, revisão e documentação

- [ ] `npm run -s testar:biblioteca`, `npm run -s lint`, regras (130) e `npx next build`.
- [ ] O roteiro de telas inteiro, a 390 e a 1280 px. As telas das entrevistas de hoje abrem e ligam como antes (uma conferência com o dublê).
- [ ] Um agente revisor lê a entrega inteira, com o Review Focus e as decisões tomadas na execução. Corrigir o que for importante, cada correção com teste que falhou antes.
- [ ] Documentação: decisão nova em `docs/decisoes.md` (o que é, o que foi conferido e o que não foi: aparelhos de verdade); uma seção em `docs/entrevista-maia.md`; as decisões do protótipo que o Rafael ainda não reviu em `docs/decisoes-pendentes.md`; a descrição do PR.
- [ ] Commit e envio.

**PARADA 2. O piloto é do Rafael:** três conversas com a mesma atividade (sem câmera, iPhone, Android), as anotações de cada uma, e a decisão pelos critérios do desenho. O que este plano entrega é o protótipo pronto para isso.

---

## Decisões deste plano, para o Rafael rever

- **A prova vai para produção antes do resto,** numa página sem item no menu, porque só dá para testar em telefone de verdade.
- **A foto tirada pela Maia sai 0,6 segundo depois da frase,** para dar tempo de a pessoa segurar a imagem.
- **As fotos vão ao Claude por endereço temporário** de 15 minutos, e não dentro do pedido.
- **A Maia se despede com uma frase própria** quando a pessoa diz que acabou; quem encerra a ligação é o botão.
- **A chamada ao Claude existente passa a aceitar imagens,** em vez de o protótipo ter uma cópia dela. O desenho foi ajustado para dizer isso.
- **A lista não calcula sozinha o "seguir ou não":** mostra os números, e a decisão é do Rafael.
