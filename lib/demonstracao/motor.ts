'use client';
// O motor da ligação da demonstração com a câmera (protótipo). É próprio: o das entrevistas (lib/entrevista/motor.ts) não
// muda. Cuida da ligação por voz com a Maia, da câmera que entra e sai sem ligar de novo, das fotos (tiradas no telefone,
// porque os quadros que a OpenAI recebe não chegam ao app), do silêncio, do tempo e de guardar a conversa.
import { Conversa } from '@/lib/entrevista/conversa';
import { abrirSessaoDoTeste, guardarConversaDoTeste } from '@/lib/demonstracao';
import { pedirAcesso } from './acesso';
import { quadroEmJpeg } from './foto';
import { guardarFoto, type FotoGuardada } from './fotos-guardadas';
import { disseQueVaiRegistrar } from './frase';
import { TEXTO_DO_AVISO_DE_TEMPO, avisoDeTempo, disseADespedida, oQueFazerNoSilencio } from './regras';
import { LIMITES_DA_DEMONSTRACAO, esperaDaFotoMs, limiteDeSilencioS, usadoS, type Contagens, type FimDaLigacao, type Ligacao, type Teste } from './tipos';

const MICROFONE: MediaTrackConstraints = { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true };
const CAMERA: MediaTrackConstraints = { facingMode: { ideal: 'environment' }, width: { ideal: LIMITES_DA_DEMONSTRACAO.lado_px }, height: { ideal: 1080 } };
const SALVAR_MS = 15_000;
const MUDO_MS = 3_000; // microfone mudo por esse tempo, e a tela avisa
const TETO_S = LIMITES_DA_DEMONSTRACAO.teste_min * 60;

/** O que a tela precisa dizer enquanto durar: cada um tem a sua mensagem. */
export type AvisoDaLigacao = 'mudo' | 'sinal' | 'tela' | 'silencio' | 'camera_negada' | 'camera_falhou';
export type ConversaGuardada = Pick<Teste, 'turnos' | 'ligacoes' | 'contagens'>;
export type EventoDaDemonstracao =
  | { tipo: 'fase'; fase: 'conectando' | 'conversa' }
  | { tipo: 'fala'; texto: string } // a fala da Maia em andamento, para a tela
  | { tipo: 'camera'; ligada: boolean }
  | { tipo: 'microfone'; ligado: boolean }
  | { tipo: 'foto'; foto: FotoGuardada }
  | { tipo: 'foto_falhou'; motivo: string }
  | { tipo: 'tempo'; ligacao_s: number; resta_s: number }
  | { tipo: 'aviso'; aviso: AvisoDaLigacao; ativo: boolean }
  | { tipo: 'fim'; motivo: FimDaLigacao; conversa: ConversaGuardada; salvou: boolean };

type Mensagem = { type: string; delta?: string; start_ms?: number; end_ms?: number; delegation?: { id?: string }; error?: { message?: string } };
type Trava = { release: () => Promise<void> };

/** O navegador não oferece câmera e microfone (em geral, a página foi aberta dentro de outro aplicativo). */
export class SemMidia extends Error {}

export class MotorDaDemonstracao {
  private pc: RTCPeerConnection | null = null;
  private dc: RTCDataChannel | null = null;
  private envio: RTCRtpSender | null = null;
  private microfone: MediaStream | null = null;
  private imagem: MediaStream | null = null;
  private som: HTMLAudioElement | null = null;
  private ctx: AudioContext | null = null;
  private trava: Trava | null = null;
  private conversa: Conversa;
  private ligacao: Ligacao;
  private contagens: Contagens;
  private antes_s: number; // o que o teste já tinha usado antes desta ligação
  private inicio = 0; // performance.now() do começo da sessão
  private ativo = false;
  private encerrando = false;
  private relogios: ReturnType<typeof setTimeout>[] = [];
  private cadencias: ReturnType<typeof setInterval>[] = [];
  private ultimaFala = 0;
  private perguntouEm: number | null = null; // a Maia perguntou se a pessoa ainda está aí
  private despediuEm: number | null = null; // quando acaba o som da despedida da Maia
  private avisosDeTempo: number[] = [];
  private maiaFalou = false;
  private falaDaMaia = ''; // a fala em andamento, para achar as frases combinadas
  private falaDaPessoa = ''; // o que a pessoa dizia, para acompanhar a foto
  private falaDaPessoaFim = 0;
  private fotos: number;
  private fotoDaMaiaEm = -Infinity;
  private fotoEm: number | null = null; // espera a primeira fala da Maia depois da foto
  private cameraDesde: number | null = null;
  private mudoDesde: number | null = null;
  private avisos = new Set<AvisoDaLigacao>();

  constructor(private p: { teste: Teste; fotosJaTiradas: number; video: () => HTMLVideoElement | null; aoEvento: (e: EventoDaDemonstracao) => void }) {
    this.antes_s = usadoS(p.teste);
    this.conversa = new Conversa(p.teste.turnos, this.antes_s * 1000);
    this.contagens = { ...p.teste.contagens, demora_apos_foto_ms: [...p.teste.contagens.demora_apos_foto_ms] };
    this.ligacao = { inicio: new Date().toISOString(), duracao_s: 0, camera: [], fim: null };
    this.fotos = Math.max(p.fotosJaTiradas, p.teste.contagens.fotos_tiradas);
  }

  get cameraLigada() { return !!this.imagem; }
  private get comCamera() { return this.p.teste.modo === 'com_camera'; }
  private get agora_ms() { return this.inicio ? performance.now() - this.inicio : 0; }

  // --- ligar ---

  /** Liga. Pede microfone e câmera juntos, uma vez só; a câmera fica liberada e desligada. Se falhar, lança e não deixa nada aberto. */
  async iniciar() {
    this.ativo = true;
    this.p.aoEvento({ tipo: 'fase', fase: 'conectando' });
    try {
      if (!navigator.mediaDevices?.getUserMedia || typeof RTCPeerConnection === 'undefined') throw new SemMidia();
      this.ctx = new AudioContext(); // nasce dentro do toque, para o som sair
      void this.ctx.resume().catch(() => {});
      const acesso = await pedirAcesso(this.comCamera ? { audio: MICROFONE, video: CAMERA } : { audio: MICROFONE });
      this.microfone = acesso.microfone;
      if (this.comCamera && !acesso.camera) this.avisar('camera_negada', true);
      const pc = new RTCPeerConnection();
      this.pc = pc;
      this.microfone.getTracks().forEach((t) => pc.addTrack(t, this.microfone!));
      // O vídeo é negociado já na oferta, sem a câmera filmar: ela entra e sai depois, sem ligar de novo.
      if (this.comCamera) this.envio = pc.addTransceiver('video', { direction: 'sendonly' }).sender;
      const faixa = this.microfone.getAudioTracks()[0];
      faixa.onended = () => { void this.encerrar('queda'); };
      pc.ontrack = (e) => {
        this.som = new Audio();
        this.som.autoplay = true;
        this.som.srcObject = e.streams[0] ?? new MediaStream([e.track]);
        void this.som.play().catch(() => {});
      };
      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed') void this.encerrar('queda');
        else if (pc.connectionState === 'disconnected') this.avisar('sinal', true);
        else if (pc.connectionState === 'connected') this.avisar('sinal', false);
      };
      const dc = pc.createDataChannel('oai-events');
      this.dc = dc;
      const comecou = new Promise<void>((certo, errado) => {
        const prazo = setTimeout(() => errado(new Error('A sessão de voz não começou em 20 segundos.')), 20_000);
        dc.onmessage = (ev) => {
          let m: Mensagem;
          try { m = JSON.parse(typeof ev.data === 'string' ? ev.data : ''); } catch { return; }
          if (m.type === 'session.started') { clearTimeout(prazo); certo(); }
          this.aoMensagem(m);
        };
      });
      await pc.setLocalDescription(await pc.createOffer());
      await new Promise<void>((pronto) => {
        if (pc.iceGatheringState === 'complete') return pronto();
        pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') pronto(); });
        setTimeout(pronto, 800);
      });
      const { sdp, continuando } = await abrirSessaoDoTeste(this.p.teste.id, pc.localDescription!.sdp);
      if (!this.ativo) return;
      await pc.setRemoteDescription({ type: 'answer', sdp });
      await comecou;
      this.inicio = performance.now();
      this.ultimaFala = this.inicio;
      this.p.aoEvento({ tipo: 'fase', fase: 'conversa' });
      this.cadencias.push(setInterval(() => this.tique(), 1000), setInterval(() => { void this.salvar().catch(() => {}); }, SALVAR_MS));
      // A Maia costuma começar sozinha; se não começar, o app pede a abertura.
      this.depois(1500, () => {
        if (!this.maiaFalou) this.dizer(continuando ? 'A pessoa voltou para continuar a conversa: diga que bom que ela voltou, lembre em uma frase onde vocês pararam e siga com a próxima pergunta.' : 'Cumprimente, apresente-se e comece a conversa.');
      });
      window.addEventListener('pagehide', this.aoSair);
      document.addEventListener('visibilitychange', this.aoVoltar);
      void this.manterATelaAcesa();
    } catch (e) {
      this.ativo = false;
      this.soltarTudo();
      throw e;
    }
  }

  // --- o que chega da OpenAI ---

  private aoMensagem(m: Mensagem) {
    const agora = performance.now(), agora_ms = this.agora_ms;
    const inicio = typeof m.start_ms === 'number' ? m.start_ms : agora_ms, fim = typeof m.end_ms === 'number' ? m.end_ms : inicio;
    switch (m.type) {
      case 'session.input_transcript.delta':
        if (!m.delta) break;
        this.conversa.adicionar({ quem: 'pessoa', texto: m.delta, inicio_ms: inicio, fim_ms: fim });
        if (!m.delta.trim()) break;
        // A vez mudou, ou ela ficou calada um tempo: é outra fala, e não a continuação da anterior.
        if (this.falaDaMaia || inicio - this.falaDaPessoaFim > 4000) this.falaDaPessoa = '';
        this.falaDaPessoa += m.delta;
        this.falaDaPessoaFim = fim;
        this.falaDaMaia = '';
        this.ultimaFala = agora;
        this.despediuEm = null; // a pessoa falou depois da despedida: a conversa continua
        if (this.perguntouEm !== null) { this.perguntouEm = null; this.avisar('silencio', false); }
        break;
      case 'session.output_transcript.delta':
        if (!m.delta) break;
        this.maiaFalou = true;
        this.conversa.adicionar({ quem: 'ia', texto: m.delta, inicio_ms: inicio, fim_ms: fim });
        // Depois de ela perguntar se a pessoa ainda está aí, a fala dela não conta como fim do silêncio.
        if (this.perguntouEm === null) this.ultimaFala = agora;
        if (this.fotoEm !== null) { this.contagens.demora_apos_foto_ms.push(Math.round(agora - this.fotoEm)); this.fotoEm = null; }
        this.falaDaMaia += m.delta;
        this.p.aoEvento({ tipo: 'fala', texto: this.falaDaMaia.trim() });
        if (this.comCamera && disseQueVaiRegistrar(this.falaDaMaia)) {
          this.falaDaMaia = '';
          // A frase dita de novo logo em seguida é a mesma foto, e não outra.
          if (agora - this.fotoDaMaiaEm > LIMITES_DA_DEMONSTRACAO.frase_repetida_ms) {
            this.fotoDaMaiaEm = agora;
            this.depois(esperaDaFotoMs(agora_ms, m.end_ms), () => { void this.tirarFoto('maia'); });
          }
        } else if (disseADespedida(this.falaDaMaia)) {
          this.despediuEm = agora + Math.max(0, fim - agora_ms);
        }
        break;
      case 'session.delegation.created':
        // Não há consulta nesta conversa: a resposta vai na hora, para a Maia não ficar calada esperando.
        this.contagens.consultas_recusadas++;
        this.enviar({ type: 'session.commentary.append', delegation_id: m.delegation?.id ?? null, content: 'Não há consulta nesta conversa. Diga em uma frase que não consegue verificar isso agora e siga.' });
        break;
      case 'session.closed':
        if (this.ativo && !this.encerrando) void this.encerrar('queda');
        break;
      case 'error':
        console.warn('GPT-Live:', m.error?.message ?? m);
        break;
    }
  }

  /** A cada segundo: o tempo, o teto, a despedida, o silêncio e o microfone mudo. */
  private tique() {
    if (!this.ativo || this.encerrando) return;
    const agora = performance.now(), ligacao_s = (agora - this.inicio) / 1000, usado_s = this.antes_s + ligacao_s;
    this.ligacao.duracao_s = Math.round(ligacao_s);
    this.p.aoEvento({ tipo: 'tempo', ligacao_s, resta_s: Math.max(0, TETO_S - usado_s) });
    if (usado_s >= TETO_S) return void this.encerrar('teto');
    const marco = avisoDeTempo(usado_s, this.avisosDeTempo);
    if (marco !== null) { this.avisosDeTempo.push(marco); this.avisarAMaia(TEXTO_DO_AVISO_DE_TEMPO[marco]); }
    if (this.despediuEm !== null && agora - this.despediuEm >= LIMITES_DA_DEMONSTRACAO.despedida_s * 1000) return void this.encerrar('encerrada');
    const acao = oQueFazerNoSilencio({ semFalaS: (agora - this.ultimaFala) / 1000, limiteS: limiteDeSilencioS(this.p.teste.modo), perguntouHaS: this.perguntouEm === null ? null : (agora - this.perguntouEm) / 1000 });
    if (acao === 'encerrar') return void this.encerrar('silencio');
    if (acao === 'perguntar') {
      this.perguntouEm = agora;
      this.avisar('silencio', true);
      this.dizer('A pessoa está em silêncio há um tempo. Pergunte, em uma frase curta, se ela ainda está aí, e diga que, se precisar de mais tempo, é só falar.');
    }
    const faixa = this.microfone?.getAudioTracks()[0];
    if (faixa?.muted && faixa.enabled) {
      this.mudoDesde ??= agora;
      if (agora - this.mudoDesde >= MUDO_MS) this.avisar('mudo', true);
    } else {
      this.mudoDesde = null;
      this.avisar('mudo', false);
    }
  }

  // --- a câmera e as fotos ---

  async ligarCamera() {
    if (!this.ativo || !this.comCamera || this.imagem) return;
    let imagem: MediaStream;
    try {
      imagem = await navigator.mediaDevices.getUserMedia({ video: CAMERA });
    } catch (e) {
      this.avisar(e instanceof DOMException && e.name === 'NotAllowedError' ? 'camera_negada' : 'camera_falhou', true);
      return;
    }
    if (!this.ativo) { imagem.getTracks().forEach((t) => t.stop()); return; }
    const faixa = imagem.getVideoTracks()[0];
    try { await this.envio?.replaceTrack(faixa); } catch { /* a foto continua funcionando; a Maia é que não vê */ }
    faixa.onended = () => { void this.desligarCamera(); };
    this.imagem = imagem;
    this.cameraDesde = this.agora_ms / 1000;
    const video = this.p.video();
    if (video) { video.srcObject = imagem; void video.play().catch(() => {}); }
    this.avisar('camera_negada', false);
    this.avisar('camera_falhou', false);
    this.p.aoEvento({ tipo: 'camera', ligada: true });
    this.avisarAMaia('A câmera foi ligada: o que você vê agora é ao vivo. Não anuncie esta mudança.');
  }

  async desligarCamera() {
    if (!this.imagem) return;
    const imagem = this.imagem;
    this.imagem = null;
    this.fecharTrechoDaCamera();
    try { await this.envio?.replaceTrack(null); } catch { /* a conexão já caiu */ }
    imagem.getTracks().forEach((t) => { t.onended = null; t.stop(); });
    const video = this.p.video();
    if (video) video.srcObject = null;
    this.p.aoEvento({ tipo: 'camera', ligada: false });
    if (this.ativo && !this.encerrando) this.avisarAMaia('A câmera foi desligada: você não está vendo nada agora. O que viu antes é passado e pode ter mudado. Não anuncie esta mudança.');
  }

  private fecharTrechoDaCamera() {
    if (this.cameraDesde === null) return;
    this.ligacao.camera.push([Math.round(this.cameraDesde), Math.round(this.agora_ms / 1000)]);
    this.cameraDesde = null;
  }

  /** Tira uma foto: um quadro da câmera, guardado só no telefone. Quando não sai, a tela e a Maia ficam sabendo. */
  async tirarFoto(quem: 'pessoa' | 'maia'): Promise<FotoGuardada | null> {
    if (!this.ativo || this.encerrando) return null;
    const video = this.p.video();
    const falhou = (motivo: string) => {
      this.contagens.fotos_que_nao_sairam++;
      this.p.aoEvento({ tipo: 'foto_falhou', motivo });
      this.avisarAMaia(`A foto não saiu: ${motivo}.`);
      return null;
    };
    if (!this.imagem || !video) return falhou('a câmera está desligada');
    if (this.fotos >= LIMITES_DA_DEMONSTRACAO.fotos) return falhou(`o teste já tem ${LIMITES_DA_DEMONSTRACAO.fotos} fotos`);
    const momento_ms = Math.round(this.antes_s * 1000 + this.agora_ms);
    const quadro = await quadroEmJpeg(video, LIMITES_DA_DEMONSTRACAO.lado_px);
    if (!quadro) return falhou('a câmera ainda não tem imagem');
    const foto: FotoGuardada = { n: ++this.fotos, momento_ms, quem, largura: quadro.largura, altura: quadro.altura, blob: quadro.blob, dizia: this.falaDaPessoa.trim().slice(-160) };
    this.contagens.fotos_tiradas++;
    if (quem === 'maia') this.contagens.fotos_da_maia++;
    this.fotoEm = performance.now();
    await guardarFoto(this.p.teste.id, foto);
    this.bipe();
    this.p.aoEvento({ tipo: 'foto', foto });
    this.avisarAMaia(`Foto registrada (foto ${foto.n}).`);
    return foto;
  }

  /** Um som curto quando a foto sai: quem mostra a atividade não está olhando para a tela. */
  private bipe() {
    const ctx = this.ctx;
    if (!ctx) return;
    try {
      const nota = ctx.createOscillator(), volume = ctx.createGain();
      nota.frequency.value = 1320;
      volume.gain.setValueAtTime(0.25, ctx.currentTime);
      volume.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.18);
      nota.connect(volume).connect(ctx.destination);
      nota.start();
      nota.stop(ctx.currentTime + 0.2);
    } catch { /* sem som */ }
  }

  /** Liga e desliga o microfone, sem derrubar a ligação. Devolve se ficou ligado. */
  alternarMicrofone(): boolean {
    const faixa = this.microfone?.getAudioTracks()[0];
    if (!faixa) return false;
    faixa.enabled = !faixa.enabled;
    this.p.aoEvento({ tipo: 'microfone', ligado: faixa.enabled });
    return faixa.enabled;
  }

  // --- guardar e encerrar ---

  private dados(): ConversaGuardada {
    const aberto: [number, number][] = this.cameraDesde === null ? [] : [[Math.round(this.cameraDesde), Math.round(this.agora_ms / 1000)]];
    return { turnos: this.conversa.turnos(), ligacoes: [...this.p.teste.ligacoes, { ...this.ligacao, camera: [...this.ligacao.camera, ...aberto] }], contagens: this.contagens };
  }
  private salvar(aoSair = false) {
    return guardarConversaDoTeste(this.p.teste.id, this.dados(), aoSair);
  }

  /** Fecha a ligação e guarda a conversa. `pausa`: a pessoa parou, e pode voltar. */
  async encerrar(motivo: FimDaLigacao = 'pausa') {
    if (!this.ativo || this.encerrando) return;
    this.encerrando = true;
    this.ligacao.duracao_s = Math.round(this.agora_ms / 1000);
    this.ligacao.fim = motivo;
    this.fecharTrechoDaCamera();
    this.enviar({ type: 'session.close' });
    const conversa = this.dados();
    this.soltarTudo();
    let salvou = true;
    try { await guardarConversaDoTeste(this.p.teste.id, conversa); } catch { salvou = false; }
    this.ativo = false;
    this.p.aoEvento({ tipo: 'fim', motivo, conversa, salvou });
  }

  private aoSair = () => {
    if (!this.ativo || this.encerrando) return;
    this.ligacao.duracao_s = Math.round(this.agora_ms / 1000);
    this.ligacao.fim = 'pagina';
    this.enviar({ type: 'session.close' });
    void this.salvar(true).catch(() => {});
  };
  private aoVoltar = () => { if (!document.hidden && this.ativo) void this.manterATelaAcesa(); };

  private async manterATelaAcesa() {
    const travas = (navigator as Navigator & { wakeLock?: { request: (tipo: 'screen') => Promise<Trava> } }).wakeLock;
    try {
      if (!travas) throw new Error('sem trava de tela');
      this.trava = await travas.request('screen');
      this.avisar('tela', false);
    } catch {
      this.avisar('tela', true);
    }
  }

  private soltarTudo() {
    this.relogios.forEach(clearTimeout);
    this.cadencias.forEach(clearInterval);
    this.relogios = [];
    this.cadencias = [];
    window.removeEventListener('pagehide', this.aoSair);
    document.removeEventListener('visibilitychange', this.aoVoltar);
    try { this.dc?.close(); } catch { /* já fechado */ }
    try { this.pc?.close(); } catch { /* já fechada */ }
    [this.microfone, this.imagem].forEach((s) => s?.getTracks().forEach((t) => { t.onended = null; t.stop(); }));
    if (this.som) { this.som.pause(); this.som.srcObject = null; }
    void this.ctx?.close().catch(() => {});
    void this.trava?.release().catch(() => {});
    const video = this.p.video();
    if (video) video.srcObject = null;
    this.pc = null; this.dc = null; this.envio = null; this.microfone = null; this.imagem = null; this.som = null; this.ctx = null; this.trava = null;
  }

  // --- miúdos ---

  private depois(ms: number, f: () => void) { this.relogios.push(setTimeout(f, ms)); }
  private avisar(aviso: AvisoDaLigacao, ativo: boolean) {
    if (this.avisos.has(aviso) === ativo) return;
    if (ativo) this.avisos.add(aviso); else this.avisos.delete(aviso);
    this.p.aoEvento({ tipo: 'aviso', aviso, ativo });
  }
  /** Cada aviso leva um identificador próprio, como a OpenAI pede; o pedido de encerrar vai sem. */
  private enviar(m: Record<string, unknown>) {
    try { if (this.dc?.readyState === 'open') this.dc.send(JSON.stringify(m.type === 'session.close' ? m : { event_id: crypto.randomUUID(), ...m })); } catch { /* canal fechado */ }
  }
  /** Conta algo à Maia, sem ela falar por causa disso (a câmera mudou, a foto saiu, o tempo está acabando). */
  private avisarAMaia(content: string) { this.enviar({ type: 'session.thinking.append', delegation_id: null, content }); }
  /** Pede uma fala à Maia. */
  private dizer(content: string) { this.enviar({ type: 'session.commentary.append', delegation_id: null, content }); }
}
