// O som de teclado enquanto a Maia consulta algo durante a entrevista (decisão 202): a consulta comum ("deixa eu ver
// aqui") e a conferência das anotações. Toca baixo, de fundo, em repetição, entra aos poucos (decisão 247) e some com um corte suave quando a
// resposta chega ou ela volta a falar. Passa só pela caixa de som: não entra na gravação da conversa.
// Nada aqui pode atrapalhar a entrevista: se o arquivo não carregar ou o navegador bloquear o áudio, fica em silêncio.

export const SOM_DA_CONSULTA = '/sons/digitando.mp3';
const VOLUME = 0.7; // de fundo, abaixo da voz da Maia (decisão 203: 70%)
const FADE_S = 0.2; // saída suave (e a volta, se o som já estava tocando)
// A entrada é devagar (decisão 247): o som começa quando a consulta começa, e nessa hora a Maia ainda está dizendo que
// vai consultar. Ele entra quase mudo e só chega ao volume depois que a frase dela acabou.
const ENTRADA_S = 3; // do silêncio ao volume
const ENTRADA_BAIXA_S = 1.5; // nesse começo, fica bem baixo
const VOLUME_BAIXO = 0.08; // fração do volume no fim desse começo
const LIMITE_MS = 15_000; // segurança: para sozinho se a espera passar disso

export class SomDeConsulta {
  private buffer: AudioBuffer | null = null;
  private carregamento: Promise<void> | null = null;
  private fonte: AudioBufferSourceNode | null = null;
  private ganho: GainNode | null = null;
  private desligar: ReturnType<typeof setTimeout> | null = null;
  private limite: ReturnType<typeof setTimeout> | null = null;
  private querTocar = false; // pediram o som antes de o arquivo terminar de carregar

  constructor(
    private ctx: () => AudioContext | null,
    private url = SOM_DA_CONSULTA,
    // Os testes encurtam o limite (window.__somConsultaLimiteMs).
    private limiteMs = (globalThis as { __somConsultaLimiteMs?: number }).__somConsultaLimiteMs ?? LIMITE_MS,
  ) {}

  /** Baixa e decodifica o som uma vez, no começo da ligação (sem bloquear nada). */
  carregar(): Promise<void> {
    if (this.carregamento) return this.carregamento;
    const ctx = this.ctx();
    if (!ctx || typeof fetch !== 'function') return Promise.resolve();
    this.carregamento = fetch(this.url)
      .then((r) => { if (!r.ok) throw new Error(`som ${r.status}`); return r.arrayBuffer(); })
      .then((dados) => ctx.decodeAudioData(dados))
      .then((buffer) => { this.buffer = buffer; if (this.querTocar) this.tocar(); })
      .catch(() => { this.buffer = null; }); // sem som: a entrevista segue igual
    return this.carregamento;
  }

  /** Está tocando (ou entrando/saindo no fade). */
  get tocando() { return !!this.fonte; }

  /** Começa (ou mantém) o som. Chamado de novo enquanto toca, não reinicia nem dobra: só cancela a saída, se houver. */
  tocar() {
    try {
      const ctx = this.ctx();
      if (!ctx || ctx.state === 'closed') return;
      if (!this.buffer) { this.querTocar = true; void this.carregar(); return; }
      this.querTocar = false;
      if (ctx.state === 'suspended') void ctx.resume().catch(() => {});
      const agora = ctx.currentTime;
      if (this.fonte && this.ganho) {
        // Já está tocando: se estava saindo, volta ao volume sem recomeçar o áudio. Se não estava saindo, não mexe no
        // volume: um segundo pedido logo depois do primeiro (a consulta e a conferência juntas) cortaria a entrada devagar.
        if (this.desligar) { clearTimeout(this.desligar); this.desligar = null; this.rampa(this.ganho.gain, VOLUME, agora); }
        this.armarLimite();
        return;
      }
      const ganho = ctx.createGain();
      ganho.gain.setValueAtTime(0, agora);
      ganho.gain.linearRampToValueAtTime(VOLUME * VOLUME_BAIXO, agora + ENTRADA_BAIXA_S);
      ganho.gain.linearRampToValueAtTime(VOLUME, agora + ENTRADA_S);
      ganho.connect(ctx.destination);
      const fonte = ctx.createBufferSource();
      fonte.buffer = this.buffer;
      fonte.loop = true;
      fonte.connect(ganho);
      fonte.start();
      this.fonte = fonte;
      this.ganho = ganho;
      this.armarLimite();
    } catch { this.limpar(); }
  }

  /** Some com o corte suave. */
  parar() {
    this.querTocar = false;
    if (this.limite) { clearTimeout(this.limite); this.limite = null; }
    try {
      const ctx = this.ctx();
      if (!this.fonte || !this.ganho || !ctx || this.desligar) return;
      this.rampa(this.ganho.gain, 0, ctx.currentTime);
      this.desligar = setTimeout(() => this.limpar(), FADE_S * 1000 + 60);
    } catch { this.limpar(); }
  }

  /** Para na hora, sem fade (a ligação acabou). */
  encerrar() {
    this.querTocar = false;
    if (this.limite) { clearTimeout(this.limite); this.limite = null; }
    this.limpar();
  }

  private armarLimite() {
    if (this.limite) clearTimeout(this.limite);
    this.limite = setTimeout(() => { this.limite = null; this.parar(); }, this.limiteMs);
  }

  private rampa(p: AudioParam, alvo: number, agora: number) {
    p.cancelScheduledValues(agora);
    p.setValueAtTime(p.value, agora);
    p.linearRampToValueAtTime(alvo, agora + FADE_S);
  }

  private limpar() {
    if (this.desligar) { clearTimeout(this.desligar); this.desligar = null; }
    try { this.fonte?.stop(); } catch { /* já parado */ }
    try { this.fonte?.disconnect(); this.ganho?.disconnect(); } catch { /* já desligado */ }
    this.fonte = null;
    this.ganho = null;
  }
}
