'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SoAdministradores } from '@/components/SoAdministradores';
import { abrirSessaoDaProva } from '@/lib/demonstracao';
import { pedirAcesso } from '@/lib/demonstracao/acesso';
import { quadroEmJpeg } from '@/lib/demonstracao/foto';
import { disseQueVaiRegistrar } from '@/lib/demonstracao/frase';
import { PASSOS_DA_PROVA, PERGUNTAS_DA_PROVA, RESPOSTAS_DA_PROVA, proximoPasso, textoDoResultado, videoNaOferta, videoNaResposta, type IdDaPergunta, type IdDoPasso, type RespostaDaProva } from '@/lib/demonstracao/prova';
import { aparelhoDe } from '@/lib/demonstracao/tipos';

// A prova nos dois telefones (protótipo da demonstração com a câmera), só administradores e sem item no menu. Uma conversa
// mínima com a Maia para responder, em cada aparelho, antes de o resto ser construído: ela vê a câmera? o microfone
// continua quando a câmera liga e desliga? a foto sai nítida? Nada é guardado: o resultado é copiado da própria tela.

const TITULO = 'Prova da câmera';
const LIMITE_MS = 10 * 60_000; // a prova se encerra sozinha
const MEDIR_MS = 5_000; // quanto tempo o microfone é medido depois de cada liga e desliga da câmera
const ESPERA_DA_FOTO_MS = 600; // entre a Maia avisar e a foto sair
const MICROFONE: MediaTrackConstraints = { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true };
const RESOLUCOES = [{ lado: 1280, rotulo: '1.280 × 720' }, { lado: 1920, rotulo: '1.920 × 1.080' }, { lado: 3840, rotulo: '3.840 × 2.160' }] as const;
const daCamera = (lado: number): MediaTrackConstraints => ({ facingMode: { ideal: 'environment' }, width: { ideal: lado }, height: { ideal: Math.round((lado * 9) / 16) } });
const CONHECIDOS = new Set(['session.started', 'session.input_transcript.delta', 'session.output_transcript.delta', 'session.usage.updated', 'session.closed', 'session.delegation.created', 'session.thinking.appended', 'session.commentary.appended', 'session.instructions.appended', 'session.updated', 'error']);

type Fase = 'parada' | 'conectando' | 'ligada' | 'encerrada';
type Turno = { quem: 'pessoa' | 'ia' | 'marca'; texto: string };
type Foto = { n: number; url: string; largura: number; altura: number; kb: number; origem: string };
type Mensagem = { type: string; delta?: string; start_ms?: number; end_ms?: number; delegation?: { id?: string }; error?: { message?: string } };
type Trava = { release: () => Promise<void> };

const relogio = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const motivoDe = (e: unknown) => (e instanceof Error ? `${e.name}: ${e.message}` : String(e));

function Prova() {
  const [fase, setFase] = useState<Fase>('parada');
  const [camera, setCamera] = useState(false);
  const [medindo, setMedindo] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [segundos, setSegundos] = useState(0);
  const [resolucao, setResolucao] = useState<number>(1920);
  const [registro, setRegistro] = useState<{ s: number; texto: string }[]>([]);
  const [conversa, setConversa] = useState<Turno[]>([]);
  const [fotos, setFotos] = useState<Foto[]>([]);
  const [desconhecidos, setDesconhecidos] = useState<string[]>([]);
  const [respostas, setRespostas] = useState<Partial<Record<IdDaPergunta, RespostaDaProva>>>({});
  const [copiado, setCopiado] = useState(false);
  const [feitos, setFeitos] = useState<IdDoPasso[]>([]);
  const [quando, setQuando] = useState('');
  const [aparelho, setAparelho] = useState({ nome: '', tela: '' });

  const video = useRef<HTMLVideoElement>(null);
  const r = useRef({
    pc: null as RTCPeerConnection | null, dc: null as RTCDataChannel | null, envio: null as RTCRtpSender | null,
    microfone: null as MediaStream | null, imagem: null as MediaStream | null, som: null as HTMLAudioElement | null,
    ctx: null as AudioContext | null, medidor: null as AnalyserNode | null, trava: null as Trava | null,
    zero: 0, inicio: 0, falaDaMaia: '', fotos: 0, camera: false, ligada: false,
    // Em ms da ligação: quando a câmera mudou e quando a página voltou. Só vale a fala que começou depois.
    cameraLigouEm: null as number | null, cameraDesligouEm: null as number | null, sumiuEm: null as number | null, voltouEm: null as number | null,
    relogios: [] as ReturnType<typeof setTimeout>[], urls: [] as string[],
  });

  const anotar = useCallback((texto: string) => {
    const s = r.current.zero ? (performance.now() - r.current.zero) / 1000 : 0;
    setRegistro((antes) => [...antes, { s, texto }]);
  }, []);
  const fazer = useCallback((passo: IdDoPasso) => setFeitos((antes) => (antes.includes(passo) ? antes : [...antes, passo])), []);
  const enviar = useCallback((m: Record<string, unknown>) => {
    // Cada aviso leva um identificador próprio, como a OpenAI pede; o pedido de encerrar vai sem.
    try { if (r.current.dc?.readyState === 'open') r.current.dc.send(JSON.stringify(m.type === 'session.close' ? m : { event_id: crypto.randomUUID(), ...m })); } catch { /* canal fechado */ }
  }, []);
  const avisarAMaia = useCallback((content: string) => enviar({ type: 'session.thinking.append', delegation_id: null, content }), [enviar]);
  const depois = useCallback((ms: number, f: () => void) => { r.current.relogios.push(setTimeout(f, ms)); }, []);

  const microfoneAgora = useCallback(() => {
    const faixa = r.current.microfone?.getAudioTracks()[0];
    return faixa ? `${faixa.readyState === 'live' ? 'ativo' : 'encerrado'}, ${faixa.muted ? 'mudo' : 'com som'}` : 'sem faixa';
  }, []);

  /** Mede o microfone por 5 segundos: o estado da faixa e o maior volume. É a resposta de "a voz continuou?". */
  const medirMicrofone = useCallback((motivo: string) => {
    const medidor = r.current.medidor;
    if (!medidor) return;
    setMedindo(true);
    const amostra = new Uint8Array(medidor.fftSize);
    let pico = 0;
    const cada = setInterval(() => {
      medidor.getByteTimeDomainData(amostra);
      for (const v of amostra) pico = Math.max(pico, Math.abs(v - 128));
    }, 100);
    depois(MEDIR_MS, () => {
      clearInterval(cada);
      setMedindo(false);
      anotar(`Microfone ${motivo}: ${microfoneAgora()}, volume máximo ${Math.round((pico / 128) * 100)}%`);
    });
  }, [anotar, depois, microfoneAgora]);

  /** O que o navegador está enviando de vídeo: codec, tamanho e quanto já foi. */
  const videoEnviado = useCallback(async (momento: string) => {
    const pc = r.current.pc;
    if (!pc) return;
    try {
      const dados = await pc.getStats();
      let achou = false;
      dados.forEach((d) => {
        if (d.type !== 'outbound-rtp' || d.kind !== 'video') return;
        achou = true;
        const codec = d.codecId ? (dados.get(d.codecId) as { mimeType?: string } | undefined)?.mimeType : undefined;
        anotar(`Vídeo enviado ${momento}: ${codec ?? 'codec não informado'}, ${d.frameWidth ?? '?'} × ${d.frameHeight ?? '?'}, ${d.framesPerSecond ?? '?'} quadros por segundo, ${Math.round((d.bytesSent ?? 0) / 1024)} KB`);
      });
      if (!achou) anotar(`Vídeo enviado ${momento}: o navegador não informou`);
    } catch (e) {
      anotar(`Vídeo enviado ${momento}: sem dados (${motivoDe(e)})`);
    }
  }, [anotar]);

  const tirarFoto = useCallback(async (origem: string) => {
    if (!r.current.camera || !video.current) { anotar(`Foto ${origem}: não saiu, a câmera está desligada`); avisarAMaia('A foto não saiu: a câmera está desligada.'); return; }
    const quadro = await quadroEmJpeg(video.current, Math.max(1920, video.current.videoWidth, video.current.videoHeight));
    if (!quadro) { anotar(`Foto ${origem}: não saiu, a câmera ainda não tem imagem`); avisarAMaia('A foto não saiu: a câmera ainda não tem imagem.'); return; }
    const n = ++r.current.fotos;
    const url = URL.createObjectURL(quadro.blob);
    r.current.urls.push(url);
    const kb = Math.round(quadro.blob.size / 1024);
    setFotos((antes) => [...antes, { n, url, largura: quadro.largura, altura: quadro.altura, kb, origem }]);
    anotar(`Foto ${n} ${origem}: ${quadro.largura} × ${quadro.altura}, ${kb} KB`);
    avisarAMaia(`Foto ${n} registrada.`);
    fazer(origem === 'pelo botão' ? 'foto' : 'frase');
  }, [anotar, avisarAMaia, fazer]);

  const desligarCamera = useCallback(async (porque: string) => {
    if (!r.current.camera) return;
    r.current.camera = false;
    r.current.cameraLigouEm = null;
    r.current.cameraDesligouEm = performance.now() - r.current.inicio;
    await videoEnviado('até desligar a câmera');
    try { await r.current.envio?.replaceTrack(null); } catch (e) { anotar(`Câmera: erro ao parar o envio (${motivoDe(e)})`); }
    r.current.imagem?.getTracks().forEach((t) => { t.onended = null; t.stop(); });
    r.current.imagem = null;
    if (video.current) video.current.srcObject = null;
    setCamera(false);
    anotar(`Câmera desligada${porque}`);
    if (!r.current.ligada) return;
    avisarAMaia('A pessoa desligou a câmera. Você não está vendo nada agora, e o que viu antes pode ter mudado. Não anuncie esta mudança.');
    medirMicrofone('depois de desligar a câmera');
  }, [anotar, avisarAMaia, medirMicrofone, videoEnviado]);

  const ligarCamera = useCallback(async () => {
    setErro(null);
    let imagem: MediaStream;
    const pedida = performance.now();
    try {
      imagem = await navigator.mediaDevices.getUserMedia({ video: daCamera(resolucao) });
    } catch (e) {
      anotar(`Câmera: não ligou (${motivoDe(e)})`);
      setErro('A câmera não ligou. Libere a câmera para este site nas configurações do navegador e tente de novo.');
      return;
    }
    const faixa = imagem.getVideoTracks()[0];
    try { await r.current.envio?.replaceTrack(faixa); } catch (e) { anotar(`Câmera: erro ao começar o envio (${motivoDe(e)})`); }
    r.current.imagem = imagem;
    r.current.camera = true;
    r.current.cameraLigouEm = performance.now() - r.current.inicio;
    r.current.cameraDesligouEm = null;
    if (video.current) { video.current.srcObject = imagem; void video.current.play().catch(() => {}); }
    const c = faixa.getSettings();
    anotar(`Câmera ligada: ${c.width ?? '?'} × ${c.height ?? '?'}, ${c.facingMode === 'environment' ? 'traseira' : c.facingMode === 'user' ? 'frontal' : 'lado não informado'}, em ${((performance.now() - pedida) / 1000).toFixed(1)} s`); // muito tempo aqui é sinal de que o navegador perguntou de novo
    faixa.onended = () => { void desligarCamera(': a faixa terminou sozinha'); };
    setCamera(true);
    avisarAMaia('A pessoa ligou a câmera. Não anuncie esta mudança.');
    medirMicrofone('depois de ligar a câmera');
    depois(3_000, () => { void videoEnviado('3 segundos depois de ligar a câmera'); });
  }, [anotar, avisarAMaia, depois, desligarCamera, medirMicrofone, resolucao, videoEnviado]);

  /** Desliga tudo o que a ligação abriu. O registro, a conversa e as fotos ficam na tela. */
  const desligarTudo = useCallback(() => {
    const x = r.current;
    x.ligada = false;
    x.camera = false;
    x.relogios.forEach(clearTimeout);
    x.relogios = [];
    try { x.dc?.close(); } catch { /* já fechado */ }
    try { x.pc?.close(); } catch { /* já fechada */ }
    [x.microfone, x.imagem].forEach((s) => s?.getTracks().forEach((t) => { t.onmute = t.onunmute = t.onended = null; t.stop(); }));
    if (x.som) { x.som.pause(); x.som.srcObject = null; }
    void x.ctx?.close().catch(() => {});
    void x.trava?.release().catch(() => {});
    Object.assign(x, { pc: null, dc: null, envio: null, microfone: null, imagem: null, som: null, ctx: null, medidor: null, trava: null, falaDaMaia: '' });
    if (video.current) video.current.srcObject = null;
    setCamera(false);
    setMedindo(false);
  }, []);

  const encerrar = useCallback(async (motivo = '') => {
    if (!r.current.ligada) return;
    if (r.current.camera) await videoEnviado('até encerrar');
    enviar({ type: 'session.close' });
    anotar(`Ligação encerrada${motivo}`);
    desligarTudo();
    setFase('encerrada');
  }, [anotar, desligarTudo, enviar, videoEnviado]);

  const manterATelaAcesa = useCallback(async () => {
    const travas = (navigator as Navigator & { wakeLock?: { request: (tipo: 'screen') => Promise<Trava> } }).wakeLock;
    if (!travas) { anotar('Tela acesa: o navegador não oferece'); return; }
    try { r.current.trava = await travas.request('screen'); anotar('Tela acesa: pedido aceito'); }
    catch (e) { anotar(`Tela acesa: pedido recusado (${motivoDe(e)})`); }
  }, [anotar]);

  const aoReceber = useCallback((m: Mensagem) => {
    if (!CONHECIDOS.has(m.type)) setDesconhecidos((antes) => (antes.includes(m.type) || antes.length >= 30 ? antes : [...antes, m.type]));
    const junta = (quem: Turno['quem'], delta: string) => setConversa((antes) => {
      const ultimo = antes[antes.length - 1];
      return ultimo?.quem === quem ? [...antes.slice(0, -1), { quem, texto: ultimo.texto + delta }] : [...antes, { quem, texto: delta }];
    });
    switch (m.type) {
      case 'session.input_transcript.delta':
        if (!m.delta) break;
        r.current.falaDaMaia = '';
        junta('pessoa', m.delta);
        if (m.delta.trim()) {
          const x = r.current, comecou = m.start_ms ?? performance.now() - x.inicio;
          if (x.cameraLigouEm !== null && comecou > x.cameraLigouEm) fazer('ver');
          if (x.cameraDesligouEm !== null && comecou > x.cameraDesligouEm) fazer('desligada');
          if (x.voltouEm !== null && comecou > x.voltouEm) fazer('volta');
        }
        break;
      case 'session.output_transcript.delta':
        if (!m.delta) break;
        junta('ia', m.delta);
        fazer('ligar');
        r.current.falaDaMaia += m.delta;
        if (disseQueVaiRegistrar(r.current.falaDaMaia)) {
          r.current.falaDaMaia = '';
          // O texto da fala pode chegar antes do som: fica anotado quanto, para acertar a espera da foto.
          const agora = r.current.inicio ? Math.round(performance.now() - r.current.inicio) : null;
          anotar(`A Maia avisou da foto${typeof m.end_ms === 'number' && agora !== null ? `: o texto chegou com ${(agora / 1000).toFixed(1)} s de ligação e o som da frase vai até ${(m.end_ms / 1000).toFixed(1)} s` : ''}`);
          depois(ESPERA_DA_FOTO_MS, () => { void tirarFoto('pela frase da Maia'); });
        }
        break;
      case 'session.delegation.created':
        anotar('A Maia pediu uma consulta: recusada');
        enviar({ type: 'session.commentary.append', delegation_id: m.delegation?.id ?? null, content: 'Não dá para consultar nada neste teste. Diga isso em uma frase e siga.' });
        break;
      case 'session.closed':
        anotar('A OpenAI fechou a sessão');
        break;
      case 'error':
        anotar(`Erro da OpenAI: ${m.error?.message ?? 'sem mensagem'}`);
        break;
    }
  }, [anotar, depois, enviar, fazer, tirarFoto]);

  const ligar = useCallback(async () => {
    setErro(null);
    setCopiado(false);
    setFase('conectando');
    const x = r.current;
    if (!x.zero) { x.zero = performance.now(); setQuando(new Date().toISOString()); }
    anotar(x.fotos || registro.length ? 'Nova ligação pedida' : 'Ligação pedida');
    Object.assign(x, { cameraLigouEm: null, cameraDesligouEm: null, sumiuEm: null, voltouEm: null });
    setConversa((antes) => (antes.length ? [...antes, { quem: 'marca', texto: 'Nova ligação' }] : antes));
    try {
      // No Android o som só é aberto depois do microfone, para sair no volume de chamada, que é o que as teclas do telefone
      // controlam durante a ligação (ver lib/demonstracao/motor.ts). No iPhone, nasce dentro do toque.
      const somDepoisDoMicrofone = aparelhoDe(navigator.userAgent) === 'Android';
      const abrirSom = () => { const novo = new AudioContext(); x.ctx = novo; void novo.resume().catch(() => {}); return novo; };
      let ctx = somDepoisDoMicrofone ? null : abrirSom();
      // Microfone e câmera pedidos juntos, uma vez só; a câmera fica liberada e desligada.
      const acesso = await pedirAcesso({ audio: MICROFONE, video: daCamera(resolucao) });
      x.microfone = acesso.microfone;
      ctx ??= abrirSom();
      anotar(acesso.camera ? 'Acesso: microfone e câmera liberados juntos' : `Acesso: só o microfone, câmera não liberada (${acesso.motivo})`);
      if (!acesso.camera) setErro('A câmera não foi liberada. A conversa segue por voz. Para usar a câmera, libere-a para este site nas configurações do navegador.');
      const pc = new RTCPeerConnection();
      x.pc = pc;
      x.microfone.getTracks().forEach((t) => pc.addTrack(t, x.microfone!));
      // O vídeo é negociado já na oferta, sem abrir a câmera: ela só liga no botão.
      x.envio = pc.addTransceiver('video', { direction: 'sendonly' }).sender;
      x.medidor = ctx.createAnalyser();
      ctx.createMediaStreamSource(x.microfone).connect(x.medidor);
      const faixa = x.microfone.getAudioTracks()[0];
      faixa.onmute = () => anotar('Microfone: ficou mudo');
      faixa.onunmute = () => anotar('Microfone: voltou a ter som');
      faixa.onended = () => anotar('Microfone: a faixa foi encerrada');
      pc.ontrack = (e) => {
        x.som = new Audio();
        x.som.autoplay = true;
        x.som.srcObject = e.streams[0] ?? new MediaStream([e.track]);
        void x.som.play().catch((erroDoSom) => anotar(`Som da Maia: não tocou (${motivoDe(erroDoSom)})`));
      };
      pc.onconnectionstatechange = () => {
        anotar(`Conexão: ${pc.connectionState}`);
        if (pc.connectionState === 'failed' && x.ligada) { setErro('A ligação caiu. Toque em Ligar de novo.'); void encerrar(': a conexão caiu'); }
      };
      const dc = pc.createDataChannel('oai-events');
      x.dc = dc;
      const comecou = new Promise<void>((certo, errado) => {
        const prazo = setTimeout(() => errado(new Error('a sessão de voz não começou em 20 segundos')), 20_000);
        dc.onmessage = (ev) => {
          let m: Mensagem;
          try { m = JSON.parse(typeof ev.data === 'string' ? ev.data : ''); } catch { return; }
          if (m.type === 'session.started') { clearTimeout(prazo); certo(); }
          aoReceber(m);
        };
      });
      await pc.setLocalDescription(await pc.createOffer());
      await new Promise<void>((pronto) => {
        if (pc.iceGatheringState === 'complete') return pronto();
        pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') pronto(); });
        setTimeout(pronto, 800);
      });
      const oferta = pc.localDescription!.sdp;
      const pedido = videoNaOferta(oferta);
      anotar(`Oferta do navegador: vídeo ${pedido.video ? 'pedido' : 'ausente'}, H.264 ${pedido.h264 ? 'oferecido' : 'ausente'}`);
      const { sdp } = await abrirSessaoDaProva(oferta);
      anotar(`Resposta da OpenAI: vídeo ${videoNaResposta(sdp) ? 'aceito' : 'recusado'}`);
      await pc.setRemoteDescription({ type: 'answer', sdp });
      await comecou;
      x.inicio = performance.now();
      x.ligada = true;
      setSegundos(0);
      setFase('ligada');
      anotar(`Ligação aberta. Microfone: ${microfoneAgora()}`);
      enviar({ type: 'session.commentary.append', delegation_id: null, content: 'Cumprimente em uma frase e diga que a pessoa pode ligar a câmera e perguntar o que você vê.' });
      void manterATelaAcesa();
      depois(LIMITE_MS, () => { void encerrar(': limite de 10 minutos da prova'); });
    } catch (e) {
      anotar(`A ligação não abriu (${motivoDe(e)})`);
      desligarTudo();
      setErro(e instanceof DOMException && e.name === 'NotAllowedError' ? 'O microfone não foi liberado. Libere o microfone para este site e tente de novo.' : `A ligação não abriu. ${e instanceof Error ? e.message : ''}`.trim());
      setFase(x.fotos || registro.length ? 'encerrada' : 'parada');
    }
  }, [anotar, aoReceber, depois, desligarTudo, encerrar, enviar, manterATelaAcesa, microfoneAgora, registro.length, resolucao]);

  // O relógio da ligação.
  useEffect(() => {
    if (fase !== 'ligada') return;
    const cada = setInterval(() => setSegundos(Math.floor((performance.now() - r.current.inicio) / 1000)), 1000);
    return () => clearInterval(cada);
  }, [fase]);

  // Chamada recebida, tela bloqueada, outro aplicativo: fica anotado como a página saiu e como o microfone voltou.
  useEffect(() => {
    const aoMudar = () => {
      if (!r.current.ligada) return;
      const x = r.current, agora = performance.now() - x.inicio;
      if (document.hidden) { x.sumiuEm = agora; anotar('Página escondida'); return; }
      if (x.sumiuEm !== null && agora - x.sumiuEm >= 5_000) x.voltouEm = agora; // uma saída rápida não prova nada
      x.sumiuEm = null;
      anotar(`Página de volta. Microfone: ${microfoneAgora()}. Conexão: ${r.current.pc?.connectionState ?? 'sem conexão'}`);
      void manterATelaAcesa();
    };
    document.addEventListener('visibilitychange', aoMudar);
    return () => document.removeEventListener('visibilitychange', aoMudar);
  }, [anotar, manterATelaAcesa, microfoneAgora]);

  useEffect(() => {
    setAparelho({ nome: navigator.userAgent, tela: `${screen.width} × ${screen.height}, densidade ${window.devicePixelRatio}` });
    const x = r.current;
    const aoSair = () => { try { if (x.dc?.readyState === 'open') x.dc.send(JSON.stringify({ type: 'session.close' })); } catch { /* canal fechado */ } };
    window.addEventListener('pagehide', aoSair);
    return () => { window.removeEventListener('pagehide', aoSair); aoSair(); desligarTudo(); x.urls.forEach((u) => URL.revokeObjectURL(u)); };
  }, [desligarTudo]);

  const resultado = useMemo(() => textoDoResultado({ aparelho: aparelho.nome, tela: aparelho.tela, quando: quando || 'Ainda não ligou', respostas, registro, conversa, desconhecidos, passos: feitos }), [aparelho, conversa, desconhecidos, feitos, quando, registro, respostas]);
  const passo = proximoPasso(feitos);
  const copiar = async () => {
    // O texto copiado já conta este passo como feito.
    const texto = textoDoResultado({ aparelho: aparelho.nome, tela: aparelho.tela, quando: quando || 'Ainda não ligou', respostas, registro, conversa, desconhecidos, passos: [...feitos, 'copiar'] });
    try { await navigator.clipboard.writeText(texto); fazer('copiar'); setCopiado(true); }
    catch { setCopiado(false); setErro('Não foi possível copiar. Selecione o texto do resultado e copie.'); }
  };

  return (
    <div className="page page-estreita prova">
      <div className="page-head"><div><h1>{TITULO}</h1></div></div>
      {erro && <p className="aviso erro" role="alert">{erro}</p>}

      <section className="cartao prova-ligacao" aria-label="Ligação">
        <p className="prova-estado" role="status">
          {fase === 'parada' && 'Desligada'}
          {fase === 'conectando' && 'Conectando…'}
          {fase === 'ligada' && `Ligada · ${relogio(segundos)} · câmera ${camera ? 'ligada' : 'desligada'}`}
          {fase === 'encerrada' && 'Encerrada'}
        </p>
        {passo && <p className="prova-passo" role="status"><strong>Passo {PASSOS_DA_PROVA.indexOf(passo) + 1} de {PASSOS_DA_PROVA.length}</strong> {passo.texto}</p>}
        <video ref={video} className="prova-video" hidden={!camera} muted playsInline autoPlay aria-label="O que a câmera mostra" />
        {medindo && <p className="aviso" role="status">Fale agora. O microfone está sendo medido por 5 segundos.</p>}
        <div className="prova-botoes">
          {fase === 'ligada' ? (
            <>
              <button type="button" className="btn" onClick={() => void (camera ? desligarCamera('') : ligarCamera())}>{camera ? 'Desligar câmera' : 'Ligar câmera'}</button>
              <button type="button" className="btn btn-primary" disabled={!camera} onClick={() => void tirarFoto('pelo botão')}>Foto</button>
              <button type="button" className="btn btn-perigo prova-encerrar" onClick={() => void encerrar()}>Encerrar</button>
            </>
          ) : (
            <button type="button" className="btn btn-primary" disabled={fase === 'conectando'} onClick={() => void ligar()}>{fase === 'encerrada' ? 'Ligar de novo' : 'Ligar'}</button>
          )}
        </div>
        <label className="field">
          Resolução da câmera
          <select value={resolucao} disabled={camera} onChange={(e) => setResolucao(Number(e.target.value))}>
            {RESOLUCOES.map((o) => <option key={o.lado} value={o.lado}>{o.rotulo}</option>)}
          </select>
        </label>
      </section>

      <section className="cartao">
        <h2>Roteiro</h2>
        <ol className="prova-roteiro">
          {PASSOS_DA_PROVA.map((x) => <li key={x.id} data-feito={feitos.includes(x.id) || undefined}>{x.texto}{feitos.includes(x.id) && <strong> Feito</strong>}</li>)}
        </ol>
      </section>

      {conversa.length > 0 && (
        <section className="cartao">
          <h2>Conversa</h2>
          <div className="prova-conversa" aria-live="polite">
            {conversa.map((t, i) => t.quem === 'marca' ? <p key={i} className="notice">{t.texto}</p> : <p key={i}><strong>{t.quem === 'ia' ? 'Maia' : 'Pessoa'}:</strong> {t.texto}</p>)}
          </div>
        </section>
      )}

      {fotos.length > 0 && (
        <section className="cartao">
          <h2>Fotos</h2>
          {fotos.map((f) => (
            <figure key={f.n} className="prova-foto">
              <a href={f.url} target="_blank" rel="noreferrer" aria-label={`Abrir a foto ${f.n} em tamanho real`}><img src={f.url} alt={`Foto ${f.n}`} width={f.largura} height={f.altura} /></a>
              <figcaption>Foto {f.n} · {f.largura} × {f.altura} · {f.kb} KB · {f.origem}</figcaption>
            </figure>
          ))}
        </section>
      )}

      <section className="cartao">
        <h2>Perguntas</h2>
        {PERGUNTAS_DA_PROVA.map((q) => (
          <fieldset key={q.id} className="prova-pergunta">
            <legend>{q.texto}</legend>
            {(Object.keys(RESPOSTAS_DA_PROVA) as RespostaDaProva[]).map((valor) => (
              <label key={valor}>
                <input type="radio" name={`prova-${q.id}`} checked={respostas[q.id] === valor} onChange={() => { setCopiado(false); setRespostas((antes) => ({ ...antes, [q.id]: valor })); }} />
                {RESPOSTAS_DA_PROVA[valor]}
              </label>
            ))}
          </fieldset>
        ))}
      </section>

      <section className="cartao">
        <h2>Resultado</h2>
        <div className="prova-botoes">
          <button type="button" className="btn btn-primary" onClick={() => void copiar()}>Copiar resultado</button>
          {copiado && <span className="notice" role="status">Copiado</span>}
        </div>
        <textarea className="prova-resultado" readOnly rows={12} value={resultado} aria-label="Resultado da prova" />
      </section>
    </div>
  );
}

export default function Pagina() {
  return <SoAdministradores titulo={TITULO}><Prova /></SoAdministradores>;
}
