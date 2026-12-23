// O lado do navegador da entrevista por voz, só com o GPT-Live da OpenAI (decisão 41). O áudio vai e vem
// por WebRTC ao mesmo tempo nos dois sentidos (full duplex): a IA continua ouvindo enquanto fala, e quem
// decide parar, encaixar uma correção ou seguir falando é o próprio modelo. O microfone usa o cancelamento
// de eco do navegador. Pelo canal de dados chegam os pedaços de transcrição dos dois lados (com o tempo de
// cada um); daqui sai a conversa, as métricas (reação, duração) e a gravação.
// Quando a IA quer verificar algo ("deixa eu ver aqui"), o GPT-Live avisa e o app pergunta ao Claude,
// devolvendo a resposta para ela falar (decisão 44).
import { abrirSessaoDeVoz, acompanharEntrevista, consultarDuranteEntrevista, pulsoDaLigacao, salvarConversa, supervisionarEntrevista, urlsDasPartesDoAudio } from '@/lib/entrevistas';
import { Conversa, metricasDaConversa } from './conversa';
import { SomDeConsulta } from './som-de-consulta';
import { FRASE_CONFERENCIA, LIMITES_ENTREVISTA, ligacoesDe, type Consulta, type Ligacao, type Metricas, type Turno, type Ritmo } from './topicos';

export type Fase = 'parado' | 'conectando' | 'falando' | 'ouvindo' | 'juntos' | 'encerrando';
export type Evento =
  | { tipo: 'fase'; fase: Fase }
  | { tipo: 'metricas'; metricas: Metricas; duracao_s: number }
  | { tipo: 'nivel'; ia: number; pessoa: number } // volume de cada lado (0 a 1), várias vezes por segundo, para a esfera
  | { tipo: 'aviso'; texto: string }
  | { tipo: 'revisando'; ativo: boolean } // a Maia está conferindo as anotações (decisão 169): do pedido até ela voltar a falar
  | { tipo: 'erro'; texto: string; repetir?: () => void }
  | { tipo: 'fim' } // a IA se despediu: hora de encerrar e processar
  | { tipo: 'pausa' }; // pausar e continuar depois: desliga a sessão (sem custo) e a entrevista fica aberta

type Mensagem = { type: string; delta?: string; start_ms?: number; end_ms?: number; usage?: { seconds?: number }; error?: { message?: string }; reason?: string; [k: string]: unknown };

/** O microfone como a ligação precisa: mono, com cancelamento de eco (a voz da Maia sai pela caixa de som). */
export const RESTRICOES_MICROFONE: MediaTrackConstraints = { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true };
const SALVAR_MS = 15_000; // guarda a conversa durante a sessão (nada se perde se a página fechar) e avisa que a ligação continua (decisão 69)
const PEDACO_MS = 5_000; // o tamanho de cada pedaço da gravação: é o máximo de áudio que se perde se a página fechar (decisão 297)
const LIMITE_MS = LIMITES_ENTREVISTA.sessao_min * 60_000; // teto de uma sessão (custo): pausa sozinha
const INATIVIDADE_MS = LIMITES_ENTREVISTA.inatividade_min * 60_000; // ninguém falou nesse tempo: pausa sozinha (a sessão parada também é cobrada)
const NIVEL_VOZ = 0.02; // volume (RMS) a partir do qual alguém está falando
const MAX_CONSULTAS = LIMITES_ENTREVISTA.max_consultas; // por sessão (custo)
// O resultado da consulta chegou e ninguém falou nesse tempo: um lembrete faz ela contar (decisão 206).
const COBRAR_RESULTADO_MS = 5000;
const SOM_SEM_CORTE_MS = 2500; // o som da consulta não sai com o que ela diz logo no começo dela (decisão 204)
// O supervisor silencioso (decisões 245 e 247): quando o app pede ao Claude que olhe a conversa, e a fila do recado.
export const ACOMPANHAMENTO = {
  fala_longa_ms: 40_000, // a pessoa fala há esse tempo sem parar: a chamada sai ainda durante a fala
  de_novo_ms: 45_000, // a mesma fala cresceu mais isso: olha de novo (o recado do fim da fala não fica velho)
  periodo_ms: 180_000, // sem nenhuma chamada nesse tempo (e com conversa nova): olha
  intervalo_ms: 45_000, // o mínimo entre duas chamadas
  palavras_novas: 60, // o mínimo de palavras novas da pessoa para a chamada por tempo
  max: 20, // por sessão (custo): numa conversa de 30 a 45 minutos, 12 acabavam na metade
  falhas_seguidas: 3, // depois disso o acompanhamento se desliga nesta sessão (chave ausente, desligado no servidor)
  max_na_fila: 2, // perguntas esperando a vez
  voltou_a_falar_ms: 2500, // depois de um recado ou de uma consulta, a pessoa precisa falar pelo menos isso para o próximo sair
  entre_recados_ms: 40_000, // o mínimo entre dois recados: tempo de ela fazer a pergunta e ouvir a resposta
  validade_ms: 120_000, // pergunta que o supervisor não confirmou de novo nesse tempo sai da fila
  silencio_ms: 600, // o microfone quieto há esse tempo
  sem_transcricao_ms: 1200, // e nenhum pedaço de transcrição dela nesse tempo: ela terminou de falar
} as const;
const contarPalavras = (s: string) => s.split(/\s+/).filter(Boolean).length;

/**
 * O recado do supervisor, como chega à Maia: uma pergunta só (decisão 247; com duas, ela fazia as duas na mesma fala).
 * Diz "na sua próxima vez de falar", e não "fale agora": se ela já começou a responder, usa na vez seguinte; se a
 * pessoa ainda está pensando ou contando, espera.
 */
export const textoDoRecado = (pergunta: string) => `Recado do seu supervisor, que acompanha a conversa sem a pessoa saber. Não comente o recado, não agradeça e não diga que foi orientada. Não interrompa: se a pessoa ainda estiver falando ou pensando, espere ela concluir. Se ela parou só para tirar uma dúvida com você e ainda estava contando o processo, responda e devolva a palavra a ela; guarde esta pergunta para quando ela terminar de contar. Na sua próxima vez de falar, depois de reagir em poucas palavras ao que ela disse, faça esta pergunta, e só ela, com as palavras da pessoa. Se ela já tiver respondido, deixe para lá.\nPergunta: ${pergunta}`;

const CONHECIDOS = new Set(['session.started', 'session.input_transcript.delta', 'session.output_transcript.delta', 'session.usage.updated', 'session.closed', 'session.delegation.created', 'session.thinking.appended', 'session.commentary.appended', 'session.instructions.appended', 'session.updated', 'error']);

/** Sem acento, pontuação nem maiúsculas, para achar a frase da despedida (ou da pausa) na transcrição. */
export const normalizar = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/**
 * A Maia disse que vai conferir as anotações? A frase combinada nem sempre sai igual ("conferir aqui as minhas
 * anotações", "conferir minhas anotações"), e a conferência não pode depender de uma palavra a mais (decisão 244).
 * Recebe a fala já normalizada.
 */
export const disseQueVaiConferir = (dito: string) => /\b(confer|chec|revis)\w*(?: \w+){0,5} anotac/.test(dito);

const somar = (a: Record<string, number> = {}, b: Record<string, number> = {}) => {
  const r = { ...a };
  for (const [k, v] of Object.entries(b)) r[k] = (r[k] ?? 0) + v;
  return r;
};

export class MotorEntrevista {
  private pc: RTCPeerConnection | null = null;
  private dc: RTCDataChannel | null = null;
  private stream: MediaStream | null = null;
  private ctx: AudioContext | null = null;
  private audio: HTMLAudioElement | null = null;
  private gravador: MediaRecorder | null = null;
  private partes: Blob[] = [];
  private analisadorIa: AnalyserNode | null = null;
  private analisadorPessoa: AnalyserNode | null = null;
  private conversa: Conversa;
  private ativo = false;
  private fase: Fase = 'parado';
  private inicioSessao = 0; // performance.now() do session.started
  private duracaoAnterior_s: number;
  private base_ms = 0; // onde esta sessão começa na linha do tempo da conversa (para achar uma fala na gravação; decisão 89)
  private usoSessao_s = 0;
  private ritmoDaLigacao: Ritmo | null = null;
  private eventos: Record<string, number> = {};
  private desconhecidos: string[] = [];
  private erros: string[] = [];
  private consultas: Consulta[] = [];
  private iaFalou = false;
  private conexaoMs: number | undefined; // do clique até a sessão começar
  private conexaoEtapas: NonNullable<Metricas['conexao_etapas']> = {};
  private aberturaMs: number | undefined; // da sessão começar até a IA falar
  private ultimaFala = 0; // performance.now() do último pedaço de transcrição (de qualquer lado)
  // Os testes encurtam a espera do lembrete (window.__entrevistaCobrarResultadoMs).
  private cobrarMs = (globalThis as { __entrevistaCobrarResultadoMs?: number }).__entrevistaCobrarResultadoMs ?? COBRAR_RESULTADO_MS;
  private consultando = 0; // consultas em andamento (a espera não conta como inatividade)
  // O som de teclado enquanto ela consulta (decisão 202): liga quando a consulta começa e some quando a resposta
  // chega ou ela volta a falar. Duas consultas juntas mantêm o mesmo som.
  private som = new SomDeConsulta(() => this.ctx);
  private esperandoConsulta = 0;
  private lembretes = 0; // vezes em que foi preciso lembrar a Maia de contar o resultado (decisão 206)
  private somLigouEm = 0; // performance.now() de quando a última consulta ligou o som
  private fimFalaIa = -Infinity; // fim do último pedaço da fala dela, no tempo da sessão (ms)
  private pausou = false;
  // Os testes de tela encurtam a espera da pausa por inatividade (window.__entrevistaInatividadeMs).
  private inatividadeMs = (globalThis as { __entrevistaInatividadeMs?: number }).__entrevistaInatividadeMs ?? INATIVIDADE_MS;
  private fimPedido = false;
  private fimTipo: 'fim' | 'pausa' | null = null; // o que a frase dela pediu; a despedida dita depois da pausa vale sobre a pausa
  // A gravação guardada aos poucos (decisão 173): cada pedaço (5 s) vai para o Storage durante a ligação.
  /** Identifica a gravação desta sessão (o instante em que começou): o arquivo inteiro e os pedaços levam esse nome. */
  readonly chaveDaGravacao = String(Date.now());
  private nPartes = 0;
  private filaDePartes: { n: number; blob: Blob }[] = [];
  private urlsDasPartes = new Map<number, string>();
  private enviandoPartes = false;
  private partesParadas = false; // a sessão terminou bem: a gravação inteira vai de uma vez
  // A conferência das anotações antes do resumo final (decisão 168): uma vez por sessão.
  private temSupervisao = false; // esta conversa tem a conferência (mapeamento, fora da volta para completar)
  private supervisao: 'nao' | 'andando' | 'feita' = 'nao';
  private supervisaoDelegacao: string | null = null; // se a Maia abriu uma consulta junto, a resposta vai nela
  private supervisaoEm = 0;
  private despedidaIgnorada = ''; // o que ela já tinha dito quando a despedida foi segurada
  private despedidaIgnoradaEm: number | undefined; // o início da fala em que a despedida foi segurada
  private travaUsada = false;
  private avisoDoResumo = false; // o resumo começou sem a conferência: a Maia já foi avisada uma vez (decisão 174)
  private revisando: 'nao' | 'consultando' | 'voltando' = 'nao'; // o aviso na tela (decisão 169)
  private revisandoTimer: ReturnType<typeof setTimeout> | null = null; // a despedida sem conferência só é segurada uma vez
  private alguemFalando = false;
  // O supervisor silencioso (decisão 245): o Claude olha a conversa enquanto ela acontece e manda, quando vale, um
  // recado com uma pergunta. As perguntas esperam numa fila até a pessoa terminar de falar, e chegam uma por vez.
  // A Maia não avisa a pessoa, não toca som e a tela não muda.
  private temAcompanhamento = false;
  private falhasSeguidas = 0;
  private acompanhando = false; // uma chamada em andamento
  private acompanhouEm = 0; // performance.now() da última chamada (ou do começo da sessão)
  private vezAcompanhada: { inicio: number; duracao: number } | null = null; // a fala da pessoa que disparou a última chamada
  private palavrasAcompanhadas = 0; // palavras da pessoa na conversa quando a última chamada saiu
  private fila: { pergunta: string; em: number }[] = []; // as perguntas esperando a vez (`em`: quando o supervisor a confirmou pela última vez)
  private recadoEm = 0; // performance.now() do último recado entregue
  // Depois de um recado ou de uma consulta, o próximo recado espera a pessoa falar de novo: um aviso por vez. Guarda o
  // instante (no tempo da sessão) a partir do qual uma fala dela conta: um pedaço de transcrição atrasado, de antes, não.
  private aguardaPessoaDesde: number | null = null;
  private falouDepois_ms = 0; // quanto ela já falou desde então (um "tá" ou "aham" dela não conta como voltar a falar)
  private sugeridas: string[] = []; // as perguntas já entregues à Maia (o supervisor não repete)
  private pessoaFalouEm = 0; // performance.now() do último som do microfone acima do nível de voz
  private pessoaTranscritaEm = 0; // e do último pedaço de transcrição dela
  private timers: ReturnType<typeof setInterval>[] = [];
  private fechada: (() => void) | null = null;
  private ultimoSalvo = '';
  // A página está fechando: desliga a sessão, avisa que a ligação acabou (pedido leve, que sai mesmo com a página
  // indo embora) e guarda o que faltava da conversa.
  private saindo = false;
  private aoSair = () => { this.enviar({ type: 'session.close' }); this.saindo = true; void pulsoDaLigacao(this.id, false).catch(() => {}); void this.salvar(); };

  constructor(private id: string, private aoEvento: (e: Evento) => void, private anteriores: Turno[] = [], private metricasAnteriores: Metricas = {}, private fraseFinal = 'Vamos concluir por aqui', private frasePausa = 'A gente continua depois', private ritmo?: Ritmo) {
    // Ao continuar, a sessão nova começa depois do fim da conversa já salva.
    const fim = anteriores.reduce((m, t) => Math.max(m, t.fim_ms ?? t.inicio_ms ?? 0), 0);
    this.base_ms = anteriores.length ? fim + 2000 : 0;
    this.conversa = new Conversa(anteriores, this.base_ms);
    this.duracaoAnterior_s = metricasAnteriores.duracao_s ?? 0;
    // A conferência vale para a entrevista inteira (decisão 174): se já foi feita numa sessão anterior (a ligação
    // caiu ou foi pausada), não é pedida de novo nem segura a despedida.
    if ((this.metricasAnteriores.consultas ?? []).some((c) => c.supervisao && !c.falhou)) this.supervisao = 'feita';
    // O que o supervisor já fez a Maia perguntar numa sessão anterior continua valendo como "já sugerido" (decisão 252).
    this.sugeridas = [...(this.metricasAnteriores.recados ?? [])];
  }

  /** Desliga ou religa o microfone durante a ligação (decisão 86): com ele desligado, a Maia não ouve nada. */
  silenciarMicrofone(mudo: boolean) {
    this.stream?.getAudioTracks().forEach((t) => { t.enabled = !mudo; });
  }

  /** Liga. O microfone pode vir pronto da tela (pedido quando a pessoa marcou a ciência, decisão 55): aí a ligação não espera a permissão. */
  async iniciar(microfone?: MediaStream | null) {
    const clique = performance.now();
    this.ativo = true;
    this.mudar('conectando');
    this.ctx = new AudioContext(); // nasce dentro do clique (política de autoplay)
    void this.som.carregar(); // o som da consulta (decisão 202): baixa já, sem esperar
    const pronto = !!microfone && microfone.getAudioTracks().some((t) => t.readyState === 'live');
    this.stream = pronto ? microfone! : await navigator.mediaDevices.getUserMedia({ audio: RESTRICOES_MICROFONE });
    // Cada etapa da conexão fica medida (para achar onde está a demora: navegador, Vercel ou OpenAI).
    let marca = performance.now();
    const etapa = () => { const agora = performance.now(), ms = Math.round(agora - marca); marca = agora; return ms; };
    this.conexaoEtapas = { microfone_ms: Math.round(marca - clique) };
    if (!this.ativo) return;
    const pc = new RTCPeerConnection();
    this.pc = pc;
    this.stream.getTracks().forEach((t) => pc.addTrack(t, this.stream!));
    // A voz da IA: toca num <audio> e também passa pelo AudioContext para medir o volume e gravar.
    const gravacao = this.ctx.createMediaStreamDestination();
    const mic = this.ctx.createMediaStreamSource(this.stream);
    this.analisadorPessoa = this.ctx.createAnalyser();
    mic.connect(this.analisadorPessoa);
    mic.connect(gravacao);
    pc.ontrack = (e) => {
      const remoto = e.streams[0] ?? new MediaStream([e.track]);
      this.audio = new Audio();
      this.audio.autoplay = true;
      this.audio.srcObject = remoto;
      void this.audio.play().catch(() => {});
      const voz = this.ctx!.createMediaStreamSource(remoto);
      this.analisadorIa = this.ctx!.createAnalyser();
      voz.connect(this.analisadorIa);
      voz.connect(gravacao);
    };
    pc.onconnectionstatechange = () => {
      // Sem conexão, a sessão não serve mais: pausa (desliga tudo; o que foi conversado está guardado).
      if (pc.connectionState === 'failed' && this.ativo) {
        this.registrarErro('A conexão de voz caiu.');
        this.aoEvento({ tipo: 'aviso', texto: 'A ligação com a Maia caiu e a entrevista foi pausada. O que já foi conversado está guardado: clique em Continuar para seguir.' });
        this.aoEvento({ tipo: 'pausa' });
      }
    };
    const dc = pc.createDataChannel('oai-events');
    this.dc = dc;
    const iniciou = new Promise<void>((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('a sessão de voz não começou em 20 s')), 20_000);
      dc.onmessage = (ev) => {
        let m: Mensagem;
        try { m = JSON.parse(typeof ev.data === 'string' ? ev.data : ''); } catch { return; }
        if (m.type === 'session.started') { clearTimeout(t); resolve(); }
        this.aoMensagem(m);
      };
    });
    await pc.setLocalDescription(await pc.createOffer());
    await new Promise<void>((r) => {
      if (pc.iceGatheringState === 'complete') return r();
      const fim = () => { if (pc.iceGatheringState === 'complete') r(); };
      pc.addEventListener('icegatheringstatechange', fim);
      // Os candidatos locais saem em milissegundos; esperar a coleta inteira chegava a 3 s. O servidor da
      // OpenAI tem endereço público e acha o navegador pelas próprias verificações de conexão.
      setTimeout(r, 800);
    });
    this.conexaoEtapas.oferta_ms = etapa();
    const { sdp, openai_ms, complemento, supervisao, acompanhamento, ritmo } = await abrirSessaoDeVoz(this.id, pc.localDescription!.sdp, this.ritmo);
    this.conexaoEtapas.servidor_ms = etapa();
    this.ritmoDaLigacao = ritmo ?? null; // o que valeu de fato: nulo quando a ligação abriu sem o ajuste
    this.temSupervisao = !!supervisao;
    this.temAcompanhamento = !!acompanhamento;
    if (typeof openai_ms === 'number') this.conexaoEtapas.openai_ms = openai_ms;
    if (!this.ativo) return;
    await pc.setRemoteDescription({ type: 'answer', sdp });
    await iniciou;
    this.conexaoEtapas.inicio_ms = etapa();
    this.inicioSessao = performance.now();
    this.ultimaFala = this.inicioSessao;
    this.acompanhouEm = this.inicioSessao;
    this.recadoEm = -Infinity;
    this.palavrasAcompanhadas = this.palavrasDaPessoa(this.conversa.turnos());
    this.conexaoMs = Math.round(this.inicioSessao - clique);
    // O GPT-Live não abre a conversa sozinho (nos quatro primeiros testes, só falou depois do pedido):
    // pede a abertura assim que a sessão começa, sem esperar.
    if (!this.iaFalou) this.enviar({ type: 'session.commentary.append', delegation_id: null, content: complemento ? 'A pessoa voltou para completar a entrevista: cumprimente de volta em uma frase, diga que vocês vão fechar os pontos que ficaram em aberto e faça a primeira pergunta da lista.' : this.anteriores.some((t) => t.quem === 'pessoa') ? 'A pessoa voltou para continuar a entrevista: diga que bom que ela voltou, lembre em uma frase onde vocês pararam e siga com a próxima pergunta.' : 'Apresente-se e faça a primeira pergunta da entrevista.' });
    this.gravar(gravacao.stream);
    await this.ctx.resume();
    window.addEventListener('beforeunload', this.aoSair);
    window.addEventListener('pagehide', this.aoSair);
    this.timers.push(setInterval(() => this.medir(), 50));
    this.timers.push(setInterval(() => { const metricas = this.metricas(); this.aoEvento({ tipo: 'metricas', metricas, duracao_s: metricas.duracao_s ?? 0 }); }, 1000));
    this.timers.push(setInterval(() => void this.salvar(), SALVAR_MS));
    this.timers.push(setInterval(() => this.verificarAcompanhamento(), 1000));
    // Proteções de custo: a sessão nunca fica ligada sem uso. Teto por sessão e pausa por inatividade.
    this.timers.push(setInterval(() => {
      if (!this.ativo || this.fimPedido) return;
      const agora = performance.now();
      if (agora - this.inicioSessao > LIMITE_MS) {
        this.fimPedido = true;
        this.aoEvento({ tipo: 'aviso', texto: `A ligação chegou a ${LIMITES_ENTREVISTA.sessao_min} minutos e foi pausada. O que já foi conversado está guardado: clique em Continuar para seguir.` });
        this.aoEvento({ tipo: 'pausa' });
      } else if (!this.consultando && agora - this.ultimaFala > this.inatividadeMs) { // pela transcrição: ruído de fundo não segura a sessão
        this.fimPedido = true;
        this.aoEvento({ tipo: 'aviso', texto: `Ninguém falou por ${LIMITES_ENTREVISTA.inatividade_min} minutos e a entrevista foi pausada. O que já foi conversado está guardado: clique em Continuar quando quiser.` });
        this.aoEvento({ tipo: 'pausa' });
      }
    }, 5000));
    this.mudar('ouvindo');
  }

  /** Antes de encerrar para continuar depois: a pausa entra nas métricas. */
  marcarPausa() {
    this.pausou = true;
  }

  /** Um erro do lado do navegador (microfone, conexão): fica no diagnóstico da entrevista. */
  registrarErro(texto: string) {
    if (this.erros.length < 30) this.erros.push(texto.slice(0, 500));
  }

  /** Para tudo: fecha a sessão, guarda a conversa e devolve o áudio gravado (null se não gravou). */
  async encerrar(): Promise<Blob | null> {
    if (!this.ativo && this.fase === 'parado') { if (this.erros.length) await this.salvar(true).catch(() => {}); return null; }
    this.ativo = false;
    this.avisarRevisao(false);
    this.som.encerrar();
    this.esperandoConsulta = 0;
    this.mudar('encerrando');
    this.timers.forEach(clearInterval);
    window.removeEventListener('beforeunload', this.aoSair);
    window.removeEventListener('pagehide', this.aoSair);
    // Pede o fim da sessão e espera o "session.closed" (com o uso final) por até 2 s.
    const fechou = new Promise<void>((r) => { this.fechada = r; setTimeout(r, 2000); });
    this.enviar({ type: 'session.close' });
    await fechou;
    this.audio?.pause();
    const blob = await this.pararGravacao();
    this.partesParadas = true; // a página envia a gravação inteira; os pedaços já enviados ficam de reserva até ela chegar
    this.stream?.getTracks().forEach((t) => t.stop());
    this.pc?.close();
    await this.ctx?.close().catch(() => {});
    await this.salvar(true).catch(() => {});
    this.mudar('parado');
    return blob;
  }

  // --- eventos do GPT-Live ---

  private aoMensagem(m: Mensagem) {
    this.eventos[m.type] = (this.eventos[m.type] ?? 0) + 1;
    if (!CONHECIDOS.has(m.type) && this.desconhecidos.length < 30 && !this.desconhecidos.includes(m.type)) this.desconhecidos.push(m.type);
    const agoraMs = this.inicioSessao ? performance.now() - this.inicioSessao : 0;
    const inicio = typeof m.start_ms === 'number' ? m.start_ms : agoraMs;
    const fim = typeof m.end_ms === 'number' ? m.end_ms : inicio;
    switch (m.type) {
      case 'session.input_transcript.delta':
        if (m.delta) {
          this.ultimaFala = performance.now();
          this.pessoaTranscritaEm = this.ultimaFala;
          // Ela voltou a falar de verdade: o próximo recado pode sair quando ela terminar.
          if (this.aguardaPessoaDesde !== null && inicio > this.aguardaPessoaDesde && (this.falouDepois_ms += Math.max(200, fim - inicio)) >= ACOMPANHAMENTO.voltou_a_falar_ms) this.aguardaPessoaDesde = null;
          this.conversa.adicionar({ quem: 'pessoa', texto: m.delta, inicio_ms: inicio, fim_ms: fim });
        }
        break;
      case 'session.output_transcript.delta':
        if (m.delta) {
          if (!this.iaFalou) this.aberturaMs = Math.max(0, Math.round(typeof m.start_ms === 'number' ? m.start_ms : agoraMs));
          this.iaFalou = true;
          this.ultimaFala = performance.now();
          // Ela voltou a falar (uma fala nova, depois de um silêncio) com a consulta já andando: o som sai. O que ela diz
          // logo que a consulta começa ("claro, rapidinho", "deixa eu ver aqui") não conta: só depois de 2,5 s.
          if (this.som.tocando && performance.now() - this.somLigouEm > SOM_SEM_CORTE_MS && inicio - this.fimFalaIa > 600) this.som.parar();
          this.fimFalaIa = Math.max(this.fimFalaIa, fim);
          this.conversa.adicionar({ quem: 'ia', texto: m.delta, inicio_ms: inicio, fim_ms: fim });
          if (this.revisando === 'voltando') this.avisarRevisao(false); // ela voltou a falar depois do resultado
          this.verificarConferencia();
          this.verificarFim();
        }
        break;
      case 'session.usage.updated':
        if (typeof m.usage?.seconds === 'number') this.usoSessao_s = m.usage.seconds; // acumulado: vale o último
        break;
      case 'session.delegation.created':
        // A IA quer verificar algo: o evento não diz o quê, então vai o fim da conversa para o Claude.
        void this.aoDelegar((m.delegation as { id?: string } | undefined)?.id ?? null);
        break;
      case 'session.closed':
        this.fechada?.();
        break;
      case 'error': {
        const texto = m.error?.message || JSON.stringify(m).slice(0, 300);
        if (this.erros.length < 30) this.erros.push(texto);
        console.warn('GPT-Live:', texto);
        break;
      }
    }
  }

  /** Liga ou desliga o aviso "a Maia está revisando as anotações" na tela (decisão 169). */
  private avisarRevisao(ativo: boolean) {
    if (this.revisandoTimer) { clearTimeout(this.revisandoTimer); this.revisandoTimer = null; }
    if (!ativo && this.revisando === 'nao') return;
    this.revisando = ativo ? 'consultando' : 'nao';
    this.aoEvento({ tipo: 'revisando', ativo });
  }

  /** A última fala da IA, normalizada (sem a parte que já tinha sido dita quando a despedida foi segurada). */
  private ultimaFalaDaIa() {
    const ultimaIa = [...this.conversa.turnos()].reverse().find((t) => t.quem === 'ia');
    if (!ultimaIa) return null;
    const dito = normalizar(ultimaIa.texto);
    // Só desconta o que já tinha sido dito se ainda é a mesma fala (a mesma vez dela).
    return this.despedidaIgnorada && ultimaIa.inicio_ms === this.despedidaIgnoradaEm && dito.startsWith(this.despedidaIgnorada) ? dito.slice(this.despedidaIgnorada.length) : dito;
  }

  /**
   * A Maia disse que vai conferir as anotações: o app chama a conferência (decisão 168). Se ela começou o resumo final
   * sem ter conferido (decisão 174), o app pede, uma vez, que ela pare e confira antes: a ordem é conferir, resumir e
   * só então se despedir. "Resumo" só conta depois de alguns minutos de conversa, para não pegar uma paráfrase do começo.
   */
  private verificarConferencia() {
    if (!this.temSupervisao || this.supervisao !== 'nao') return;
    const dito = this.ultimaFalaDaIa();
    if (!dito) return;
    if (disseQueVaiConferir(dito)) { void this.supervisionar(); return; }
    if (!this.avisoDoResumo && /\b(resumir|resumo|resumindo|recapitular)\b/.test(dito) && this.conversa.turnos().filter((t) => t.quem === 'pessoa').length >= 12) {
      this.avisoDoResumo = true;
      this.enviar({ type: 'session.commentary.append', delegation_id: null, content: `Antes do resumo vem a conferência das anotações, que ainda não foi feita. Pare o resumo agora, sem se despedir, e diga exatamente: "Antes de resumir, só um instante: deixa eu ${FRASE_CONFERENCIA}." Depois espere o resultado, faça as perguntas que vierem e só então faça o resumo.` });
    }
  }

  /**
   * A IA abriu uma consulta. Se foi junto com a conferência das anotações (ela acabou de dizer a frase), a resposta
   * da conferência vai por essa consulta; senão, é uma consulta comum. A frase pode chegar na transcrição um
   * instante depois do evento: espera um pouco antes de decidir.
   */
  private async aoDelegar(delegation_id: string | null) {
    this.comecarSom(); // pelo evento da consulta, não pela frase dela
    this.esperarAPessoa(); // a Maia vai consultar: nenhum recado antes de ela contar o resultado e a pessoa seguir
    try {
      if (this.temSupervisao && this.supervisao !== 'feita') {
        if (this.supervisao === 'nao') await new Promise((r) => setTimeout(r, 700));
        if (this.supervisao === 'andando' && performance.now() - this.supervisaoEm < 10_000) { this.supervisaoDelegacao = delegation_id; return; }
      }
      return await this.consultar(delegation_id);
    } finally {
      this.terminarSom();
    }
  }

  /** Uma consulta começou: liga o som (ou mantém, se outra já estava em andamento). */
  private comecarSom() {
    this.esperandoConsulta++;
    this.somLigouEm = performance.now();
    this.som.tocar();
  }

  /** Uma consulta terminou: sem nenhuma outra em andamento, o som sai. */
  private terminarSom() {
    this.esperandoConsulta = Math.max(0, this.esperandoConsulta - 1);
    if (this.esperandoConsulta === 0) this.som.parar();
  }

  /** Manda a conversa inteira ao Claude e entrega à Maia o que ainda falta perguntar antes do resumo final. */
  private async supervisionar() {
    this.supervisao = 'andando';
    this.avisarRevisao(true);
    this.comecarSom();
    this.supervisaoEm = performance.now();
    const inicio = performance.now();
    const responder = (content: string) => this.enviar({ type: 'session.commentary.append', delegation_id: this.supervisaoDelegacao, content });
    this.consultando++;
    try {
      const r = await supervisionarEntrevista(this.id, this.conversa.turnos());
      this.consultas.push({ supervisao: true, lacunas: r.lacunas.length, modelo: r.modelo, pergunta: 'Conferência das anotações antes do resumo final', resposta: (r.lacunas.map((l, i) => `${i + 1}. ${l.pergunta}`).join(' ') || 'Nada faltando.').slice(0, 1500), demora_ms: Math.round(performance.now() - inicio), custo_usd: r.custo_usd });
      if (!this.ativo) return;
      responder(r.lacunas.length
        ? `Resultado da conferência das anotações: ainda falta perguntar ${r.lacunas.length === 1 ? 'um ponto' : `${r.lacunas.length} pontos`}. Agradeça a espera em poucas palavras e faça as perguntas abaixo, uma por vez, esperando a resposta de cada uma. Adapte às palavras da pessoa e pule a que ela já tiver respondido; se ela não souber, pergunte quem saberia e siga. Só depois da última faça o resumo final.\n${r.lacunas.map((l, i) => `${i + 1}. ${l.pergunta}`).join('\n')}`
        : 'Resultado da conferência das anotações: não faltou nada. Diga isso em poucas palavras e faça o resumo final.');
    } catch (e) {
      const texto = e instanceof Error ? e.message : String(e);
      this.consultas.push({ supervisao: true, pergunta: 'Conferência das anotações antes do resumo final', resposta: texto.slice(0, 300), demora_ms: Math.round(performance.now() - inicio), custo_usd: 0, falhou: true });
      this.registrarErro(`Conferência: ${texto}`);
      if (this.ativo) responder('A conferência das anotações não ficou pronta. Siga a entrevista: faça o resumo final.');
    } finally {
      this.supervisao = 'feita';
      this.consultando--;
      this.terminarSom();
      // O aviso some quando ela voltar a falar; se ela não falar em 15 s (ou a sessão acabou), some sozinho.
      if (!this.ativo) this.avisarRevisao(false);
      else { this.revisando = 'voltando'; this.revisandoTimer = setTimeout(() => this.avisarRevisao(false), 15_000); }
      this.ultimaFala = performance.now();
    }
  }

  /** Pergunta ao Claude o que a IA quer verificar e entrega a resposta para ela falar (o GPT-Live parafraseia). */
  private async consultar(delegation_id: string | null) {
    const responder = (content: string) => this.enviar({ type: 'session.commentary.append', delegation_id, content });
    if (this.consultas.filter((c) => !c.acompanhamento).length >= MAX_CONSULTAS) return responder('Não dá para consultar mais nada nesta conversa. Diga isso em uma frase e siga a entrevista.');
    const inicio = performance.now();
    this.consultando++;
    try {
      const r = await consultarDuranteEntrevista(this.id, this.conversa.turnos().slice(-30));
      this.consultas.push({ pergunta: r.pergunta, resposta: r.resposta, modelo: r.modelo, demora_ms: Math.round(performance.now() - inicio), custo_usd: r.custo_usd });
      if (this.ativo) responder(`Resultado da consulta (${r.pergunta}): ${r.resposta}`);
    } catch (e) {
      const texto = e instanceof Error ? e.message : String(e);
      this.consultas.push({ pergunta: '', resposta: texto.slice(0, 300), demora_ms: Math.round(performance.now() - inicio), custo_usd: 0, falhou: true });
      this.registrarErro(`Consulta: ${texto}`);
      if (this.ativo) responder('A consulta não deu certo. Diga em uma frase que não conseguiu verificar agora e siga a entrevista.');
    } finally {
      this.consultando--;
      this.ultimaFala = performance.now();
      this.esperarAPessoa(); // um aviso por vez: primeiro ela conta o resultado e a pessoa segue
      this.cobrarResultado();
    }
  }

  // --- o supervisor silencioso (decisão 245) ---

  private palavrasDaPessoa(turnos: Turno[]) {
    return turnos.reduce((n, t) => (t.quem === 'pessoa' ? n + contarPalavras(t.texto) : n), 0);
  }

  /**
   * O acompanhamento para enquanto a conferência das anotações está andando e enquanto vale um aviso do app para ela
   * conferir (o resumo ou a despedida vieram antes da hora): dois avisos com ordens diferentes, um atrás do outro,
   * confundiriam a Maia. Depois da conferência ele volta, só para assunto novo (decisão 247).
   */
  private acompanhamentoLigado() {
    if (!this.ativo || this.fimPedido || !this.temAcompanhamento || this.supervisao === 'andando') return false;
    return this.supervisao === 'feita' || (!this.avisoDoResumo && !this.travaUsada);
  }
  private esperarAPessoa() {
    this.aguardaPessoaDesde = this.inicioSessao ? performance.now() - this.inicioSessao : 0;
    this.falouDepois_ms = 0;
  }
  private olhadas() {
    return this.consultas.filter((c) => c.acompanhamento).length;
  }

  /**
   * Uma vez por segundo: é hora de o Claude olhar a conversa? Dois gatilhos: a pessoa está falando há muito tempo sem
   * parar (a chamada sai durante a fala, para o recado estar pronto quando ela terminar) ou faz tempo que ninguém olha
   * e há conversa nova. Depois da conferência das anotações só vale o primeiro: a pessoa trouxe assunto novo.
   */
  private verificarAcompanhamento() {
    if (!this.acompanhamentoLigado() || this.acompanhando || this.olhadas() >= ACOMPANHAMENTO.max) return;
    const agora = performance.now();
    if (agora - this.acompanhouEm < ACOMPANHAMENTO.intervalo_ms) return;
    const turnos = this.conversa.turnos();
    const ultima = [...turnos].reverse().find((t) => t.quem === 'pessoa');
    if (!ultima) return;
    const inicio = ultima.inicio_ms ?? 0;
    const duracao = (ultima.fim_ms ?? inicio) - inicio;
    const falando = agora - this.pessoaTranscritaEm < 3000;
    const mesma = this.vezAcompanhada?.inicio === inicio;
    const falaLonga = falando && duracao >= ACOMPANHAMENTO.fala_longa_ms && (!mesma || duracao - this.vezAcompanhada!.duracao >= ACOMPANHAMENTO.de_novo_ms);
    const palavras = this.palavrasDaPessoa(turnos);
    const depoisDaConferencia = this.supervisao === 'feita';
    const porTempo = !depoisDaConferencia && agora - this.acompanhouEm >= ACOMPANHAMENTO.periodo_ms && palavras - this.palavrasAcompanhadas >= ACOMPANHAMENTO.palavras_novas;
    if (!falaLonga && !porTempo) return;
    this.vezAcompanhada = { inicio, duracao };
    this.palavrasAcompanhadas = palavras;
    void this.acompanhar(turnos, depoisDaConferencia);
  }

  /**
   * Manda a conversa até agora ao Claude, com o que ele já sugeriu e o que ainda espera na fila. O que volta é a fila
   * nova: ele devolve de novo a pergunta pendente que continua valendo e deixa de fora a que a pessoa já respondeu.
   */
  private async acompanhar(turnos: Turno[], depoisDaConferencia: boolean) {
    this.acompanhando = true;
    this.acompanhouEm = performance.now();
    const inicio = this.acompanhouEm;
    const registrar = (c: Partial<Consulta>) => this.consultas.push({ acompanhamento: true, pergunta: 'Acompanhamento do supervisor', resposta: '', demora_ms: Math.round(performance.now() - inicio), custo_usd: 0, ...c });
    try {
      const r = await acompanharEntrevista(this.id, turnos, { ja_sugeridas: this.sugeridas.slice(-30), na_fila: this.fila.map((f) => f.pergunta), depois_da_conferencia: depoisDaConferencia });
      // Um recado pode ter saído enquanto o Claude olhava: a pergunta foi no pedido como "na fila" e ele pode devolvê-la
      // de novo. O que já chegou à Maia não volta para a fila.
      const perguntas = r.perguntas.map((p) => p.pergunta).filter((p) => !this.sugeridas.includes(p)).slice(0, ACOMPANHAMENTO.max_na_fila);
      registrar({ lacunas: perguntas.length, modelo: r.modelo, resposta: (perguntas.map((p, i) => `${i + 1}. ${p}`).join(' ') || 'Nada a acrescentar.').slice(0, 1500), custo_usd: r.custo_usd });
      this.falhasSeguidas = 0;
      // A conferência das anotações começou e terminou enquanto o Claude olhava: a resposta é de antes dela e não vale mais.
      if (!this.acompanhamentoLigado() || (this.supervisao === 'feita') !== depoisDaConferencia) return;
      const agora = performance.now();
      this.fila = perguntas.map((pergunta) => ({ pergunta, em: agora }));
    } catch (e) {
      // Falhou: a entrevista segue como estava (o que esperava na fila continua valendo). A Maia nem fica sabendo.
      const texto = e instanceof Error ? e.message : String(e);
      registrar({ resposta: texto.slice(0, 300), falhou: true });
      // Três falhas seguidas (sem chave, desligado no servidor, rede): para de tentar nesta sessão.
      if (++this.falhasSeguidas >= ACOMPANHAMENTO.falhas_seguidas) { this.temAcompanhamento = false; this.fila = []; this.registrarErro(`Acompanhamento desligado nesta sessão depois de ${this.falhasSeguidas} falhas seguidas: ${texto}`); }
    } finally {
      this.acompanhando = false;
    }
  }

  /**
   * A fila do recado: uma pergunta por vez. Ela só chega à Maia quando a pessoa terminou de falar (o microfone quieto e
   * nenhum pedaço de transcrição dela há um instante), nenhuma consulta está andando, o recado anterior já teve tempo
   * de virar pergunta e resposta, e a pessoa falou de novo depois dele (ou depois do resultado de uma consulta).
   * Pergunta velha é descartada.
   */
  private entregarRecado() {
    if (!this.fila.length) return;
    const agora = performance.now();
    if (!this.acompanhamentoLigado()) { this.fila = []; return; }
    this.fila = this.fila.filter((f) => agora - f.em <= ACOMPANHAMENTO.validade_ms);
    if (!this.fila.length || this.consultando || this.aguardaPessoaDesde !== null || agora - this.recadoEm < ACOMPANHAMENTO.entre_recados_ms) return;
    // O ruído de fundo pode manter o microfone acima do nível: sem transcrição dela há 4 s, ela não está falando.
    const semTranscricao = agora - this.pessoaTranscritaEm;
    const calada = semTranscricao > ACOMPANHAMENTO.sem_transcricao_ms && (agora - this.pessoaFalouEm > ACOMPANHAMENTO.silencio_ms || semTranscricao > 4000);
    if (!calada) return;
    const { pergunta } = this.fila.shift()!;
    this.sugeridas.push(pergunta);
    this.recadoEm = agora;
    this.esperarAPessoa();
    this.enviar({ type: 'session.commentary.append', delegation_id: null, content: textoDoRecado(pergunta) });
  }

  /**
   * O resultado chegou e ela ficou calada (decisão 206; aconteceu quando a pessoa pediu a pesquisa por cima da fala
   * dela): se ninguém falar em alguns segundos, um lembrete faz ela contar o que descobriu. Uma vez por consulta.
   */
  private cobrarResultado() {
    const entregue = this.ultimaFala;
    setTimeout(() => {
      if (!this.ativo || this.fimPedido || this.consultando || this.ultimaFala > entregue) return; // a conversa seguiu
      this.lembretes++;
      this.enviar({ type: 'session.commentary.append', delegation_id: null, content: 'O resultado da consulta já chegou e você ainda não contou à pessoa. Conte agora o essencial em uma ou duas frases e siga a entrevista.' });
      this.ultimaFala = performance.now();
    }, this.cobrarMs);
  }

  /**
   * A IA disse a frase da despedida ("vamos concluir por aqui": encerra) ou da pausa ("a gente continua
   * depois": desliga a sessão e a entrevista fica aberta). Age depois que ela terminar de falar e ninguém mais falar.
   */
  private verificarFim() {
    if (this.fimPedido && this.fimTipo !== 'pausa') return;
    const dito = this.ultimaFalaDaIa();
    if (dito === null) return;
    const tipo = dito.includes(normalizar(this.fraseFinal)) ? 'fim' : dito.includes(normalizar(this.frasePausa)) ? 'pausa' : null;
    if (!tipo) return;
    // Ela disse a frase da pausa, a pessoa respondeu que era para encerrar de vez e ela se despediu (decisão 286):
    // a espera pelo silêncio já está contando, e o que ela pede passa a ser o fim. Sem isso, a entrevista ficava
    // pausada e o resultado não era gerado.
    if (this.fimPedido) { if (tipo === 'fim') this.fimTipo = 'fim'; return; }
    // A conferência ainda está chegando: a despedida espera por ela.
    const tudoDito = () => { const u = [...this.conversa.turnos()].reverse().find((t) => t.quem === 'ia')!; this.despedidaIgnoradaEm = u.inicio_ms; return normalizar(u.texto); };
    if (tipo === 'fim' && this.supervisao === 'andando') { this.despedidaIgnorada = tudoDito(); return; }
    // Trava (decisão 168): ela se despediu sem conferir as anotações. A despedida é segurada uma vez e ela é
    // avisada para conferir antes; a frase da conferência, quando ela disser, chama o supervisor.
    if (tipo === 'fim' && this.temSupervisao && this.supervisao === 'nao' && !this.travaUsada) {
      this.travaUsada = true;
      this.despedidaIgnorada = tudoDito();
      this.enviar({ type: 'session.commentary.append', delegation_id: null, content: `Você se despediu sem conferir as anotações, e a conversa ainda não pode terminar. Diga exatamente: "Ah, antes de a gente encerrar, só um instante: deixa eu ${FRASE_CONFERENCIA}." e espere o resultado da conferência.` });
      return;
    }
    this.fimPedido = true;
    this.fimTipo = tipo;
    let silencio = 0;
    const t = setInterval(() => {
      if (!this.ativo) return clearInterval(t);
      silencio = this.alguemFalando ? 0 : silencio + 250;
      if (silencio >= 2500) { clearInterval(t); this.aoEvento({ tipo: this.fimTipo ?? tipo }); }
    }, 250);
  }

  // --- volume: quem está falando agora (só para o sinal na tela) ---

  private nivel(a: AnalyserNode | null) {
    if (!a) return 0;
    const buf = new Float32Array(a.fftSize);
    a.getFloatTimeDomainData(buf);
    let s = 0;
    for (const v of buf) s += v * v;
    return Math.sqrt(s / buf.length);
  }

  private medir() {
    if (!this.ativo) return;
    const nIa = this.nivel(this.analisadorIa);
    const nPessoa = this.nivel(this.analisadorPessoa);
    this.aoEvento({ tipo: 'nivel', ia: Math.min(1, nIa / 0.12), pessoa: Math.min(1, nPessoa / 0.12) });
    const ia = nIa > NIVEL_VOZ;
    const pessoa = nPessoa > NIVEL_VOZ;
    this.alguemFalando = ia || pessoa;
    if (pessoa) this.pessoaFalouEm = performance.now();
    this.entregarRecado();
    const fase: Fase = ia && pessoa ? 'juntos' : ia ? 'falando' : 'ouvindo';
    if (fase !== this.fase) this.mudar(fase);
  }

  // --- conversa e métricas ---

  /** Os números desta ligação sozinha, com o ritmo dela (decisão 290). */
  private estaLigacao(turnos: Turno[], sessao_s: number): Ligacao {
    const { reacao_ms = [] } = metricasDaConversa(turnos.filter((t) => (t.inicio_ms ?? 0) >= this.base_ms));
    return { ritmo: this.ritmoDaLigacao, duracao_s: Math.round(sessao_s), respostas: reacao_ms.length, espera_ms: reacao_ms.reduce((a, b) => a + b, 0) };
  }

  private metricas(): Metricas {
    const turnos = this.conversa.turnos();
    const sessao_s = this.usoSessao_s || (this.inicioSessao ? (performance.now() - this.inicioSessao) / 1000 : 0);
    return {
      ...metricasDaConversa(turnos),
      duracao_s: Math.round(this.duracaoAnterior_s + sessao_s),
      sessoes: (this.metricasAnteriores.sessoes ?? 0) + 1,
      ligacoes: [...ligacoesDe(this.metricasAnteriores), this.estaLigacao(turnos, sessao_s)].slice(-50),
      // Uma base por sessão, na ordem das gravações. Conversa começada antes desta marca: as sessões antigas ficam em 0.
      bases_ms: [...(this.metricasAnteriores.bases_ms ?? Array<number>(this.metricasAnteriores.sessoes ?? 0).fill(0)), this.base_ms].slice(-50),
      eventos: somar(this.metricasAnteriores.eventos, this.eventos), // de todas as sessões (as sessões fechadas aparecem em session.closed)
      desconhecidos: this.desconhecidos,
      erros: [...(this.metricasAnteriores.erros ?? []), ...this.erros].slice(-30),
      consultas: [...(this.metricasAnteriores.consultas ?? []), ...this.consultas].slice(-60), // as olhadas do supervisor entram aqui, na ordem em que aconteceram
      conexao_ms: this.conexaoMs ?? this.metricasAnteriores.conexao_ms,
      conexao_etapas: this.conexaoMs !== undefined ? this.conexaoEtapas : this.metricasAnteriores.conexao_etapas,
      abertura_ms: this.aberturaMs ?? this.metricasAnteriores.abertura_ms,
      pausas: (this.metricasAnteriores.pausas ?? 0) + (this.pausou ? 1 : 0),
      lembretes: (this.metricasAnteriores.lembretes ?? 0) + this.lembretes,
      recados: this.sugeridas.slice(-60), // já inclui os das sessões anteriores
    };
  }

  private async salvar(forcar = false) {
    const turnos = this.conversa.turnos();
    const metricas = this.metricas();
    this.aoEvento({ tipo: 'metricas', metricas, duracao_s: metricas.duracao_s ?? 0 });
    const chave = JSON.stringify(turnos);
    if (!forcar && chave === this.ultimoSalvo) {
      // Nada novo para guardar: só o pulso, para a entrevista seguir aparecendo como "em andamento" (decisão 69).
      if (this.ativo && !this.saindo) await pulsoDaLigacao(this.id).catch(() => {});
      return;
    }
    this.ultimoSalvo = chave;
    // Enquanto a ligação está ativa, cada gravação renova o sinal; a última (pausa, fim ou página fechando) apaga.
    await salvarConversa(this.id, { turnos, metricas, em_ligacao: this.ativo && !this.saindo }).catch((e) => console.warn('salvar conversa:', e));
  }

  // --- gravação da conversa (os dois lados) ---

  private gravar(stream: MediaStream) {
    if (typeof MediaRecorder === 'undefined') return;
    for (const mimeType of ['audio/webm;codecs=opus', 'audio/webm', '']) {
      try { this.gravador = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream); break; } catch { /* tenta o próximo */ }
    }
    if (!this.gravador) return;
    this.gravador.addEventListener('dataavailable', (e) => {
      if (!e.data.size) return;
      this.partes.push(e.data);
      if (this.partesParadas || this.nPartes >= 2000) return;
      this.filaDePartes.push({ n: ++this.nPartes, blob: e.data });
      void this.enviarPartes();
    });
    this.gravador.start(PEDACO_MS);
  }

  /**
   * Envia os pedaços da fila, um por vez e na ordem (o servidor junta até a primeira falha na sequência). Se um envio
   * falha (rede), tenta de novo em 5 s; os pedaços continuam na memória, então nada se perde enquanto a página vive.
   */
  private async enviarPartes() {
    if (this.enviandoPartes) return;
    this.enviandoPartes = true;
    try {
      while (this.filaDePartes.length && !this.partesParadas) {
        const { n, blob } = this.filaDePartes[0];
        if (!this.urlsDasPartes.has(n)) {
          // Pede as URLs de 30 pedaços (2 minutos e meio) de uma vez, para não chamar o servidor a cada pedaço.
          for (const u of (await urlsDasPartesDoAudio(this.id, this.chaveDaGravacao, n, 30)).urls) this.urlsDasPartes.set(u.n, u.url);
        }
        const r = await fetch(this.urlsDasPartes.get(n)!, { method: 'PUT', body: blob, headers: { 'content-type': 'audio/webm' } });
        if (!r.ok) { this.urlsDasPartes.delete(n); throw new Error(`pedaço ${n}: ${r.status}`); }
        this.urlsDasPartes.delete(n);
        this.filaDePartes.shift();
      }
    } catch {
      if (!this.partesParadas) setTimeout(() => void this.enviarPartes(), 5000);
    } finally {
      this.enviandoPartes = false;
    }
  }

  private pararGravacao() {
    return new Promise<Blob | null>((resolve) => {
      const g = this.gravador;
      const pronto = () => resolve(this.partes.length ? new Blob(this.partes, { type: g?.mimeType || 'audio/webm' }) : null);
      if (!g || g.state === 'inactive') return pronto();
      g.addEventListener('stop', pronto, { once: true });
      try { g.stop(); } catch { resolve(null); }
    });
  }

  // --- miudezas ---

  private enviar(m: Record<string, unknown>) {
    try { if (this.dc?.readyState === 'open') this.dc.send(JSON.stringify(m)); } catch { /* canal fechado */ }
  }
  private mudar(fase: Fase) {
    this.fase = fase;
    this.aoEvento({ tipo: 'fase', fase });
  }
}
