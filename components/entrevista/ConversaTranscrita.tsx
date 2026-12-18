'use client';
import { Fragment, memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Icone } from '@/components/Icone';
import { mmss } from '@/components/entrevista/Metricas';
import { baixarConversaEmMarkdown } from '@/lib/entrevista/markdown';
import { limparMarcasDeSom, type Turno } from '@/lib/entrevista/topicos';
import type { Entrevista } from '@/lib/entrevistas';

// A conversa com a Maia para ouvir e ler (decisão 171). O reprodutor separa quem fala em duas faixas (a pessoa e a
// Maia), com a onda de cada uma nos momentos em que ela fala, a agulha que corre com o áudio e a navegação por
// clique ou arraste (o cursor muda sobre as faixas e mostra o tempo e a fala daquele ponto). Embaixo, a fala do
// momento aparece em um bloco ligado ao ponto em que começou, acompanhando o áudio palavra a palavra. A gravação
// é uma por sessão de voz; a linha do tempo da conversa soma as sessões e `bases_ms` diz onde cada uma começa.

type Fala = { i: number; quem: 'ia' | 'pessoa'; apoio: boolean; sobreposta: boolean; s: number; e: number; texto: string };
type Parte = { url: string; base: number; falas: Fala[]; estimada: number; numero: number }; // `numero`: a sessão de voz (1, 2…)
type Onda = { env: Float32Array; hz: number; dur: number };

const PASSO_PX = 4; // uma barra de 2 px a cada 4 px, como no desenho de referência
const VELOCIDADES = [1, 1.25, 1.5, 2];

/** As gravações com as falas de cada uma, no tempo da própria gravação (segundos). */
function partesDaConversa(audios: string[], sessoes: (number | null)[] | undefined, bases: number[] | undefined, turnos: Turno[]) {
  const inicios = bases?.length ? bases : [0];
  // Sem a informação do servidor, vale a ordem: a primeira gravação é da primeira sessão.
  const sessaoDe = audios.map((_, i) => (sessoes ? sessoes[i] ?? null : i < inicios.length ? i : null));
  const partes: Parte[] = [], semGravacao: { numero: number; de: number; ate: number }[] = [];
  inicios.forEach((base, k) => {
    const fim = inicios[k + 1] ?? Infinity;
    const falas: Fala[] = [];
    turnos.forEach((t, i) => {
      if (t.inicio_ms === undefined || t.inicio_ms < base || t.inicio_ms >= fim) return;
      const texto = limparMarcasDeSom(t.texto).trim();
      if (!texto) return;
      const s = (t.inicio_ms - base) / 1000;
      falas.push({ i, quem: t.quem, apoio: !!t.apoio, sobreposta: !!t.sobreposta, s, e: Math.max(s + 0.4, ((t.fim_ms ?? t.inicio_ms) - base) / 1000), texto });
    });
    falas.sort((a, b) => a.s - b.s);
    const estimada = falas.reduce((m, f) => Math.max(m, f.e), 0) + 1.5;
    const arquivo = sessaoDe.indexOf(k);
    if (arquivo >= 0) partes.push({ url: audios[arquivo], base, falas, estimada, numero: k + 1 });
    else if (falas.length) semGravacao.push({ numero: k + 1, de: base / 1000, ate: base / 1000 + estimada });
  });
  return { partes, semGravacao, avulsas: audios.filter((_, i) => sessaoDe[i] === null), total: inicios.length };
}

/** O volume da gravação, 20 vezes por segundo (0 a 1): a onda de verdade, montada quando o áudio toca pela primeira vez. */
async function ondaDaGravacao(url: string): Promise<Onda> {
  const buf = await (await fetch(url)).arrayBuffer();
  const audio = await new OfflineAudioContext(1, 1, 8000).decodeAudioData(buf);
  const d = audio.getChannelData(0);
  const hz = 20, passo = Math.max(1, Math.round(audio.sampleRate / hz));
  const env = new Float32Array(Math.ceil(d.length / passo));
  for (let j = 0; j < env.length; j++) {
    let soma = 0;
    const ate = Math.min(d.length, (j + 1) * passo);
    for (let k = j * passo; k < ate; k++) soma += d[k] * d[k];
    env[j] = Math.sqrt(soma / Math.max(1, ate - j * passo));
  }
  const ref = Float32Array.from(env).sort()[Math.floor(env.length * 0.97)] || 1;
  for (let j = 0; j < env.length; j++) env[j] = Math.min(1, env[j] / ref);
  return { env, hz, dur: audio.duration };
}

/** Altura "de fala" sem a gravação decodificada: varia de barra em barra, sempre igual para o mesmo ponto. */
const ruido = (j: number, faixa: number) => {
  const r = (n: number) => { const x = Math.sin(n * 12.9898 + faixa * 78.233) * 43758.5453; return x - Math.floor(x); };
  return 0.3 + 0.7 * (0.5 * r(j) + 0.3 * r(j - 1) + 0.2 * r(j + 1));
};

function desenhar(cv: HTMLCanvasElement, parte: Parte, dur: number, t: number, onda: Onda | undefined, cores: Record<string, string>, fonte: string) {
  const w = cv.clientWidth, h = cv.clientHeight, dpr = window.devicePixelRatio || 1;
  if (!w || !h) return;
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
  const g = cv.getContext('2d')!;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, h);
  const lh = h / 2, xDe = (s: number) => (s / dur) * w, xAgora = xDe(t);
  const faixas: { quem: 'pessoa' | 'ia'; y: number; cor: string }[] = [
    { quem: 'pessoa', y: lh / 2, cor: cores.verde },
    { quem: 'ia', y: lh + lh / 2 + 5, cor: cores.azul },
  ];
  // "Ouvindo": na faixa da Maia, uma linha fina enquanto a pessoa fala (como o LISTENING da referência).
  g.font = `600 9.5px ${fonte}`;
  for (const f of parte.falas) {
    if (f.quem !== 'pessoa' || f.apoio) continue;
    const x0 = xDe(f.s), x1 = xDe(f.e), y = lh + 13;
    if (x1 - x0 < 8) continue;
    let xl = x0;
    if (x1 - x0 >= 96) {
      g.fillStyle = cores.azulSuave;
      if ('letterSpacing' in g) (g as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = '0.08em';
      g.fillText('OUVINDO', x0, y + 3.5);
      xl = x0 + g.measureText('OUVINDO').width + 8;
    }
    const grad = g.createLinearGradient(xl, 0, x1, 0);
    grad.addColorStop(0, cores.azulLinha);
    grad.addColorStop(1, 'rgba(74, 96, 181, 0.04)');
    g.fillStyle = grad;
    g.fillRect(xl, y, Math.max(0, x1 - xl), 1.5);
  }
  for (const [k, fx] of faixas.entries()) {
    // a linha de base tracejada
    g.strokeStyle = cores.base;
    g.lineWidth = 1;
    g.setLineDash([3, 4]);
    g.beginPath(); g.moveTo(0, fx.y + 0.5); g.lineTo(w, fx.y + 0.5); g.stroke();
    g.setLineDash([]);
    const intervalos = parte.falas.filter((f) => f.quem === fx.quem).map((f) => [f.s, f.e] as const);
    const n = Math.floor(w / PASSO_PX), alt = lh * 0.6;
    for (let j = 0; j < n; j++) {
      const t0 = (j * PASSO_PX / w) * dur, t1 = ((j + 1) * PASSO_PX / w) * dur;
      let cobre = 0, pico = 0;
      for (const [s, e] of intervalos) {
        const a = Math.max(s, t0), b = Math.min(e, t1);
        if (b <= a) continue;
        cobre += b - a;
        if (onda) for (let q = Math.floor(a * onda.hz); q <= Math.min(onda.env.length - 1, Math.ceil(b * onda.hz)); q++) pico = Math.max(pico, onda.env[q]);
      }
      if (cobre <= 0) continue;
      const frac = Math.min(1, cobre / (t1 - t0));
      const nivel = onda ? Math.max(0.08, pico) * Math.min(1, 0.55 + frac) : ruido(j, k) * Math.min(1, 0.45 + frac);
      const bh = Math.max(2, nivel * alt), x = j * PASSO_PX + 1;
      g.globalAlpha = x + 1 <= xAgora ? 1 : 0.42;
      g.fillStyle = fx.cor;
      g.beginPath();
      g.roundRect(x, fx.y - bh / 2, 2, bh, 1);
      g.fill();
    }
    g.globalAlpha = 1;
  }
}

/**
 * A fala inteira, com as palavras já ditas destacadas. O texto não muda de lugar: se não couber no bloco, ele rola
 * sozinho, de leve, para manter a linha do áudio à vista (só quando a linha muda).
 */
const TextoNoTempo = memo(function TextoNoTempo({ texto, atual }: { texto: string; atual: number }) {
  const palavras = useMemo(() => texto.split(/\s+/), [texto]);
  const caixa = useRef<HTMLDivElement>(null);
  const linha = useRef<number | null>(null);
  // As bordas esmaecem quando há texto escondido acima ou abaixo.
  const marcar = useCallback(() => {
    const c = caixa.current;
    if (!c) return;
    c.dataset.acima = String(c.scrollTop > 2);
    c.dataset.abaixo = String(c.scrollTop + c.clientHeight < c.scrollHeight - 2);
  }, []);
  useEffect(() => {
    const c = caixa.current;
    if (!c) return;
    marcar();
    if (c.scrollHeight <= c.clientHeight + 2) return;
    const w = c.children[Math.min(Math.max(0, atual - 1), palavras.length - 1)] as HTMLElement | undefined;
    if (!w || w.offsetTop === linha.current) return;
    const primeira = linha.current === null;
    linha.current = w.offsetTop;
    const suave = !primeira && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    c.scrollTo({ top: Math.max(0, w.offsetTop - c.clientHeight * 0.34), behavior: suave ? 'smooth' : 'auto' });
  }, [atual, palavras.length, marcar]);
  return (
    <div ref={caixa} className="rep-fala-texto" onScroll={marcar}>
      {palavras.map((p, k) => <span key={k} className={k < atual ? 'dita' : undefined}>{p} </span>)}
    </div>
  );
});

/** A conversa em texto, para quando não há gravação para tocar (quem tem gravação lê as falas no reprodutor). */
const ListaDeFalas = memo(function ListaDeFalas({ turnos, quem, complemento }: { turnos: Turno[]; quem: string; complemento: Entrevista['complemento'] }) {
  return (
    <div className="conversa-lida">
      {turnos.map((t, i) => (
        <Fragment key={i}>
          {complemento && i === complemento.a_partir_do_turno && i > 0 && (
            <p className="conversa-divisor">Continuação para fechar {complemento.pendencias.length === 1 ? 'um ponto que ficou' : `${complemento.pendencias.length} pontos que ficaram`} em aberto · {new Date(complemento.escolhidas_em).toLocaleDateString('pt-BR')}</p>
          )}
          <p className={`${t.quem}${t.sobreposta ? ' sobreposta' : ''}${t.apoio ? ' apoio' : ''}`}>
            <span className="conversa-tempo">{t.inicio_ms !== undefined ? mmss(t.inicio_ms / 1000) : ''}</span>
            <b>{t.quem === 'ia' ? 'Maia' : quem}{t.sobreposta ? <small> (por cima da Maia)</small> : null}</b>
            <span className="conversa-fala">{limparMarcasDeSom(t.texto)}</span>
          </p>
        </Fragment>
      ))}
    </div>
  );
});

/** A conversa em texto e, quando há gravação, o reprodutor: quem não é a pessoa entrevistada lê o nome dela no lugar de "Você". */
export function ConversaTranscrita({ e, minha, aberta, titulo = 'Conversa transcrita' }: { e: Entrevista; minha: boolean; aberta: boolean; titulo?: string }) {
  const quem = minha ? 'Você' : e.entrevistado?.trim().split(/\s+/)[0] ?? 'Entrevistado';
  const { partes, semGravacao, avulsas, total } = useMemo(() => partesDaConversa(e.audios, e.audios_sessoes, e.metricas?.bases_ms, e.turnos), [e.audios, e.audios_sessoes, e.metricas?.bases_ms, e.turnos]);
  if (!e.turnos.length) return null;
  const tocavel = partes.some((p) => p.falas.length);
  const baixar = () => baixarConversaEmMarkdown({
    tema: e.tema, finalidade: e.finalidade, processo: e.processo, entrevistado: e.entrevistado, nomePessoa: quem === 'Você' ? (e.entrevistado?.trim().split(/\s+/)[0] ?? 'Pessoa entrevistada') : quem,
    data: e.iniciada_em ?? e.criado_em, duracao_s: e.metricas?.duracao_s, turnos: e.turnos, complemento: e.complemento, bases_ms: e.metricas?.bases_ms,
  });
  return (
    <details className="cartao conversa-detalhes" open={aberta}>
      <summary><span>{titulo}</span><Icone nome="seta-baixo" tamanho={18} /></summary>
      {tocavel && <Reprodutor partes={partes} variasSessoes={total > 1} quem={quem} aoBaixar={baixar} />}
      {/* Sessão que ficou sem gravação (a página fechou antes de o áudio ser enviado): as falas dela estão no Markdown. */}
      {tocavel && semGravacao.length > 0 && (
        <p className="rep-sem-gravacao"><Icone nome="info" tamanho={15} />
          {semGravacao.length === 1
            ? `A gravação da parte ${semGravacao[0].numero} (${mmss(semGravacao[0].de)} a ${mmss(semGravacao[0].ate)}) não foi guardada.`
            : `As gravações das partes ${semGravacao.map((x) => x.numero).join(', ').replace(/, (\d+)$/, ' e $1')} não foram guardadas.`} As falas {semGravacao.length === 1 ? 'dela' : 'delas'} estão no arquivo .md.
        </p>
      )}
      {avulsas.map((u, i) => <audio key={u} controls src={u} className="conversa-audio" preload="none" aria-label={`Gravação avulsa ${i + 1}`} />)}
      {/* Com gravação, as falas aparecem no reprodutor, junto com o áudio; sem ela, a conversa em texto. */}
      {!tocavel && (
        <>
          <div className="conversa-acoes"><button type="button" className="rep-chip" onClick={baixar}><Icone nome="baixar" tamanho={15} />Baixar a conversa (.md)</button></div>
          <ListaDeFalas turnos={e.turnos} quem={quem} complemento={e.complemento} />
        </>
      )}
    </details>
  );
}

function Reprodutor({ partes, variasSessoes, quem, aoBaixar }: { partes: Parte[]; variasSessoes: boolean; quem: string; aoBaixar: () => void }) {
  const audio = useRef<HTMLAudioElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const trilha = useRef<HTMLDivElement>(null);
  const raiz = useRef<HTMLDivElement>(null);
  const [k, setK] = useState(0); // a gravação (parte) aberta
  const [t, setT] = useState(0);
  const [tocando, setTocando] = useState(false);
  const [velocidade, setVelocidade] = useState(1);
  const [largura, setLargura] = useState(0);
  const [inicioOnda, setInicioOnda] = useState(0); // onde a área das ondas começa dentro do cartão (para a seta do bloco)
  const [ondas, setOndas] = useState<Record<number, Onda>>({});
  const [passe, setPasse] = useState<{ x: number; t: number } | null>(null);
  const [arrastando, setArrastando] = useState(false);
  const pendente = useRef<{ t: number; tocar: boolean } | null>(null);
  const decodificando = useRef(new Set<number>());
  const parte = partes[k];
  const dur = Math.max(parte.estimada, ondas[k]?.dur ?? 0, t);

  // A largura da área das ondas (para o desenho, a agulha e o bloco da fala).
  useEffect(() => {
    const el = trilha.current;
    if (!el) return;
    const ro = new ResizeObserver(() => { setLargura(el.clientWidth); setInicioOnda(el.offsetLeft); });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // A agulha corre com o áudio enquanto toca.
  useEffect(() => {
    if (!tocando) return;
    let id = 0;
    const passo = () => { const a = audio.current; if (a) setT(a.currentTime); id = requestAnimationFrame(passo); };
    id = requestAnimationFrame(passo);
    return () => cancelAnimationFrame(id);
  }, [tocando]);

  // O desenho das ondas.
  useEffect(() => {
    const cv = canvas.current, el = raiz.current;
    if (!cv || !el) return;
    const css = getComputedStyle(el);
    const cor = (v: string) => css.getPropertyValue(v).trim();
    desenhar(cv, parte, dur, t, ondas[k], { verde: cor('--rep-verde'), azul: cor('--rep-azul'), azulSuave: cor('--rep-azul-suave'), azulLinha: cor('--rep-azul-linha'), base: cor('--rep-base') }, css.fontFamily);
  }, [parte, dur, t, ondas, k, largura]);

  // A fala do momento (sem os "aham" da Maia): a que está acontecendo nesse ponto (se duas, a que começou por último);
  // no silêncio entre duas falas, a última que terminou. Uma fala curta dentro de outra que continua (um "entendi" da
  // Maia no meio do relato da pessoa) aparece na onda, mas não toma o bloco: o texto não fica trocando de lugar.
  const falas = useMemo(() => parte.falas.filter((f) => !f.apoio), [parte]);
  const fala = useMemo(() => {
    let agora: Fala | null = null, antes: Fala | null = null;
    for (const f of falas) {
      if (f.s > t + 0.05) break;
      if (t <= f.e + 0.3 && !(agora && agora.e > f.e + 0.5 && f.e - f.s < 4)) agora = f;
      if (!antes || f.e >= antes.e) antes = f;
    }
    return agora ?? antes;
  }, [falas, t]);
  const falando = !!fala && t <= fala.e + 0.3;
  // Quantas palavras da fala já foram ditas (proporcional ao tempo dela); passada, todas.
  const nPalavras = useMemo(() => (fala ? fala.texto.split(/\s+/).length : 0), [fala]);
  const atual = !fala ? 0 : !falando ? nPalavras : Math.floor(Math.min(1, Math.max(0, (t - fala.s) / Math.max(0.1, fala.e - fala.s))) * nPalavras);

  const decodificar = useCallback((n: number) => {
    if (decodificando.current.has(n)) return;
    decodificando.current.add(n);
    ondaDaGravacao(partes[n].url).then((o) => setOndas((x) => ({ ...x, [n]: o }))).catch(() => { /* fica a onda aproximada */ });
  }, [partes]);

  const irPara = useCallback((n: number, s: number, tocar: boolean) => {
    const a = audio.current;
    if (n !== k) { pendente.current = { t: s, tocar }; setK(n); setT(s); return; }
    if (!a) return;
    a.currentTime = Math.max(0, s);
    setT(Math.max(0, s));
    if (tocar) { decodificar(n); void a.play().catch(() => {}); }
  }, [k, decodificar]);

  // Ao trocar de gravação, aplica o ponto pedido quando o áudio novo carregar.
  const aoCarregar = () => {
    const a = audio.current, p = pendente.current;
    if (!a) return;
    a.playbackRate = velocidade;
    if (!p) return;
    pendente.current = null;
    a.currentTime = p.t;
    if (p.tocar) { decodificar(k); void a.play().catch(() => {}); }
  };

  const alternar = () => {
    const a = audio.current;
    if (!a) return;
    if (a.paused) { decodificar(k); void a.play().catch(() => {}); } else a.pause();
  };
  const trocarVelocidade = () => {
    const v = VELOCIDADES[(VELOCIDADES.indexOf(velocidade) + 1) % VELOCIDADES.length];
    setVelocidade(v);
    if (audio.current) audio.current.playbackRate = v;
  };

  // Clique e arraste nas faixas: o ponto vai para onde o cursor está.
  const tempoNoX = (clientX: number) => {
    const r = trilha.current!.getBoundingClientRect();
    const x = Math.min(r.width, Math.max(0, clientX - r.left));
    return { x, t: (x / r.width) * dur };
  };
  const ultimoAjuste = useRef(0);
  function apertar(ev: React.PointerEvent) {
    trilha.current?.setPointerCapture(ev.pointerId);
    setArrastando(true);
    const p = tempoNoX(ev.clientX);
    setPasse(p);
    setT(p.t);
    if (audio.current) audio.current.currentTime = p.t;
  }
  function mover(ev: React.PointerEvent) {
    const p = tempoNoX(ev.clientX);
    setPasse(p);
    if (!arrastando) return;
    setT(p.t);
    const agora = performance.now();
    if (audio.current && agora - ultimoAjuste.current > 120) { ultimoAjuste.current = agora; audio.current.currentTime = p.t; }
  }
  function soltar(ev: React.PointerEvent) {
    if (!arrastando) return;
    setArrastando(false);
    const p = tempoNoX(ev.clientX);
    if (audio.current) audio.current.currentTime = p.t;
    setT(p.t);
    if (ev.pointerType !== 'mouse') setPasse(null);
  }
  function tecla(ev: React.KeyboardEvent) {
    const a = audio.current;
    if (!a) return;
    const salto = ev.shiftKey ? 15 : 5;
    const ir = (s: number) => { ev.preventDefault(); const x = Math.min(dur, Math.max(0, s)); a.currentTime = x; setT(x); };
    if (ev.key === 'ArrowRight') ir(t + salto);
    else if (ev.key === 'ArrowLeft') ir(t - salto);
    else if (ev.key === 'Home') ir(0);
    else if (ev.key === 'End') ir(dur - 0.5);
    else if (ev.key === ' ' || ev.key === 'Enter') { ev.preventDefault(); alternar(); }
  }

  // A fala sob o cursor, para a etiqueta do ponto.
  const falaNoPasse = passe ? (() => { let x: Fala | null = null; for (const f of falas) if (f.s <= passe.t && f.e + 0.3 >= passe.t) x = f; return x; })() : null;
  const xDe = (s: number) => (largura ? (s / dur) * largura : 0);
  // A seta sai do ponto em que a fala começou (na área das ondas) e desce até o bloco, que ocupa a largura do cartão.
  const ligaX = Math.min(Math.max(inicioOnda + (fala ? xDe(fala.s) : 0), 14), Math.max(14, inicioOnda + largura - 14));
  const quemFala = fala ? (fala.quem === 'ia' ? 'Maia' : quem) : '';

  return (
    <div className="rep" ref={raiz}>
      <div className="rep-barra">
        {variasSessoes ? (
          <div className="rep-partes" role="tablist" aria-label="Gravações da conversa">
            {partes.map((p, n) => (
              <button key={p.url} type="button" role="tab" aria-selected={n === k} onClick={() => irPara(n, 0, tocando)}>
                Parte {p.numero}<small>{mmss(Math.max(p.estimada, ondas[n]?.dur ?? 0))}</small>
              </button>
            ))}
          </div>
        ) : <span />}
        <div className="rep-barra-acoes">
          <span className="rep-relogio" aria-live="off"><b>{mmss(t)}</b> / {mmss(dur)}</span>
          <button type="button" className="rep-chip" onClick={trocarVelocidade} title="Velocidade da reprodução" aria-label={`Velocidade: ${velocidade}×. Trocar`}>{String(velocidade).replace('.', ',')}×</button>
          <button type="button" className="rep-chip" onClick={aoBaixar} title="Baixa a conversa em Markdown, com o tempo de cada fala"><Icone nome="baixar" tamanho={14} /><span><span className="rep-chip-texto">Baixar </span>.md</span></button>
        </div>
      </div>

      <div className="rep-palco">
        <button type="button" className="rep-play" onClick={alternar} aria-label={tocando ? 'Pausar' : 'Ouvir a conversa'} title={tocando ? 'Pausar (espaço)' : 'Ouvir (espaço)'}>
          <Icone nome={tocando ? 'pausa' : 'play'} tamanho={18} />
        </button>
        <div className="rep-cartao">
          <div className="rep-faixa rep-faixa-pessoa" aria-hidden="true" />
          <div className="rep-faixa rep-faixa-maia" aria-hidden="true" />
          <div className="rep-rotulo rep-rotulo-pessoa"><strong>{quem}</strong><span>{quem === 'Você' ? 'Sua fala' : 'Pessoa entrevistada'}</span></div>
          <div className="rep-rotulo rep-rotulo-maia"><strong>Maia</strong><span>Ouvindo e falando</span></div>
          <div ref={trilha} className={`rep-trilha${arrastando ? ' arrastando' : ''}`} role="slider" tabIndex={0}
            aria-label="Ponto da conversa" aria-valuemin={0} aria-valuemax={Math.round(dur)} aria-valuenow={Math.round(t)} aria-valuetext={`${mmss(t)} de ${mmss(dur)}`}
            onPointerDown={apertar} onPointerMove={mover} onPointerUp={soltar} onPointerCancel={soltar} onPointerLeave={() => !arrastando && setPasse(null)} onKeyDown={tecla}>
            <canvas ref={canvas} aria-hidden="true" />
            <div className="rep-agulha" style={{ transform: `translateX(${xDe(t)}px)` }} aria-hidden="true" />
            {passe && (
              <>
                <div className="rep-passe" style={{ transform: `translateX(${passe.x}px)` }} aria-hidden="true" />
                <div className="rep-etiqueta" style={{ left: Math.min(Math.max(passe.x, 90), Math.max(90, largura - 90)) }} aria-hidden="true">
                  <b>{mmss(parte.base / 1000 + passe.t)}</b>{falaNoPasse && <> · <span className={falaNoPasse.quem}>{falaNoPasse.quem === 'ia' ? 'Maia' : quem}</span><small>{falaNoPasse.texto.slice(0, 64)}{falaNoPasse.texto.length > 64 ? '…' : ''}</small></>}
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      <div className="rep-falas">
        <div className="rep-falas-trilho" aria-live="off">
          {fala ? (
            <>
              <span className={`rep-liga ${fala.quem}`} style={{ left: ligaX }} aria-hidden="true" />
              <div key={fala.i} className={`rep-fala ${fala.quem}${falando ? '' : ' passada'}`}>
                <div className="rep-fala-topo">
                  <strong>{quemFala}</strong>
                  <span>{mmss(parte.base / 1000 + fala.s)}{fala.sobreposta ? ' · por cima da Maia' : ''}</span>
                </div>
                <TextoNoTempo texto={fala.texto} atual={atual} />
              </div>
            </>
          ) : (
            <div className="rep-fala vazia"><p>Aperte o play: as falas aparecem aqui, junto com o áudio.</p></div>
          )}
        </div>
      </div>

      <audio ref={audio} src={parte.url} preload="metadata" onLoadedMetadata={aoCarregar}
        onPlay={() => setTocando(true)} onPause={() => { setTocando(false); if (audio.current) setT(audio.current.currentTime); }}
        onEnded={() => { setTocando(false); if (k + 1 < partes.length) irPara(k + 1, 0, true); }} />
    </div>
  );
}
