'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Icone } from '@/components/Icone';
import { baixarMapa, imagemDoMapa, type DadosDoMapa } from '@/lib/mapa-de-conexoes';

// Visualização ampliada do Mapa de conexões (decisão 160): o mapa em tela cheia, na mesma imagem em alta resolução que
// se baixa, para navegar arrastando e aproximar com a roda do mouse, o gesto de pinça ou os botões. Esc fecha.

const ESCALA_DA_IMAGEM = 3; // a imagem sai em 3×: até 300% continua nítida
const ZOOM_MAX = 4;
type Vista = { s: number; x: number; y: number };

export function VisualizadorDoMapa({ dados, aoFechar }: { dados: DadosDoMapa; aoFechar: () => void }) {
  const [imagem, setImagem] = useState<{ url: string; blob: Blob; w: number; h: number } | null>(null);
  const [erro, setErro] = useState(false);
  const [vista, setVista] = useState<Vista>({ s: 1, x: 0, y: 0 });
  const [arrastando, setArrastando] = useState(false);
  const palco = useRef<HTMLDivElement>(null);
  const toques = useRef(new Map<number, { x: number; y: number }>());
  const pinca = useRef<{ d: number; s: number } | null>(null);
  const minimo = useRef(.2);
  const fechar = useRef<HTMLButtonElement>(null);

  // Gera a imagem ao abrir.
  useEffect(() => {
    let url = '';
    let vivo = true;
    imagemDoMapa(dados).then((blob) => {
      if (!vivo) return;
      url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => vivo && setImagem({ url, blob, w: img.naturalWidth / ESCALA_DA_IMAGEM, h: img.naturalHeight / ESCALA_DA_IMAGEM });
      img.onerror = () => setErro(true);
      img.src = url;
    }).catch(() => setErro(true));
    return () => { vivo = false; if (url) URL.revokeObjectURL(url); };
  }, [dados]);

  /** O mapa inteiro na tela, centralizado. */
  const ajustar = useCallback(() => {
    const p = palco.current;
    if (!p || !imagem) return;
    const s = Math.min((p.clientWidth - 48) / imagem.w, (p.clientHeight - 48) / imagem.h, 1.5);
    minimo.current = Math.min(s, 1) * .5;
    setVista({ s, x: (p.clientWidth - imagem.w * s) / 2, y: (p.clientHeight - imagem.h * s) / 2 });
  }, [imagem]);
  useEffect(() => { ajustar(); }, [ajustar]);
  useEffect(() => {
    window.addEventListener('resize', ajustar);
    return () => window.removeEventListener('resize', ajustar);
  }, [ajustar]);

  /** Aproxima ou afasta mantendo parado o ponto (px, py) do palco. */
  const zoom = useCallback((fator: number, px?: number, py?: number) => {
    const p = palco.current;
    if (!p) return;
    const cx = px ?? p.clientWidth / 2, cy = py ?? p.clientHeight / 2;
    setVista((v) => {
      const s = Math.min(ZOOM_MAX, Math.max(minimo.current, v.s * fator));
      const k = s / v.s;
      return { s, x: cx - (cx - v.x) * k, y: cy - (cy - v.y) * k };
    });
  }, []);
  const tamanhoReal = () => {
    const p = palco.current;
    if (!p) return;
    zoom(1 / vista.s);
  };

  // Teclado: Esc fecha; + e - aproximam e afastam; 0 ajusta à tela. O foco começa no "Fechar".
  useEffect(() => {
    fechar.current?.focus();
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); aoFechar(); }
      else if (e.key === '+' || e.key === '=') zoom(1.25);
      else if (e.key === '-') zoom(1 / 1.25);
      else if (e.key === '0') ajustar();
    };
    document.addEventListener('keydown', tecla);
    const rolagem = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', tecla); document.body.style.overflow = rolagem; };
  }, [aoFechar, zoom, ajustar]);

  // A roda do mouse aproxima no ponto do cursor (o ouvinte não é passivo, para a página não rolar junto).
  useEffect(() => {
    const p = palco.current;
    if (!p) return;
    const roda = (e: WheelEvent) => {
      e.preventDefault();
      const r = p.getBoundingClientRect();
      zoom(Math.exp(-e.deltaY * (e.ctrlKey ? .01 : .0015)), e.clientX - r.left, e.clientY - r.top);
    };
    p.addEventListener('wheel', roda, { passive: false });
    return () => p.removeEventListener('wheel', roda);
  }, [zoom]);

  // Arrastar move o mapa; com dois dedos, a pinça aproxima e afasta.
  function apertar(e: React.PointerEvent) {
    if ((e.target as HTMLElement).closest('button')) return;
    palco.current?.setPointerCapture(e.pointerId);
    toques.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (toques.current.size === 2) {
      const [a, b] = [...toques.current.values()];
      pinca.current = { d: Math.hypot(a.x - b.x, a.y - b.y), s: vista.s };
    }
    setArrastando(true);
  }
  function mover(e: React.PointerEvent) {
    const antes = toques.current.get(e.pointerId);
    if (!antes) return;
    const agora = { x: e.clientX, y: e.clientY };
    toques.current.set(e.pointerId, agora);
    if (toques.current.size === 2 && pinca.current) {
      const [a, b] = [...toques.current.values()];
      const r = palco.current!.getBoundingClientRect();
      const alvo = pinca.current.s * Math.hypot(a.x - b.x, a.y - b.y) / pinca.current.d;
      zoom(alvo / vista.s, (a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top);
      return;
    }
    setVista((v) => ({ ...v, x: v.x + agora.x - antes.x, y: v.y + agora.y - antes.y }));
  }
  function soltar(e: React.PointerEvent) {
    toques.current.delete(e.pointerId);
    if (toques.current.size < 2) pinca.current = null;
    if (!toques.current.size) setArrastando(false);
  }
  function duploClique(e: React.MouseEvent) {
    const r = palco.current!.getBoundingClientRect();
    zoom(2, e.clientX - r.left, e.clientY - r.top);
  }

  const titulo = `Mapa de conexões · ${dados.processo.nome}`;
  return (
    <div className="mapa-visualizador" role="dialog" aria-modal="true" aria-label={titulo}>
      <div className="mapa-vis-barra">
        <div className="mapa-vis-titulo"><Icone nome="rota" tamanho={18} /><span>{titulo}</span></div>
        <div className="mapa-vis-acoes">
          <div className="mapa-vis-zoom" role="group" aria-label="Zoom">
            <button type="button" onClick={() => zoom(1 / 1.25)} title="Afastar (−)" aria-label="Afastar">−</button>
            <button type="button" className="mapa-vis-pct" onClick={tamanhoReal} title="Tamanho real (100%)" aria-label={`Zoom de ${Math.round(vista.s * 100)}%. Voltar ao tamanho real`}>{Math.round(vista.s * 100)}%</button>
            <button type="button" onClick={() => zoom(1.25)} title="Aproximar (+)" aria-label="Aproximar">+</button>
          </div>
          <button type="button" className="btn btn-escuro" onClick={ajustar} title="Mostra o mapa inteiro (0)"><Icone nome="ajustar" tamanho={16} />Ajustar à tela</button>
          <button type="button" className="btn btn-escuro" onClick={() => imagem && void baixarMapa(dados, imagem.blob)} disabled={!imagem} title="Baixa o mapa como imagem PNG em alta resolução"><Icone nome="baixar" tamanho={16} />Baixar imagem</button>
          <button type="button" className="btn btn-escuro btn-icon" ref={fechar} onClick={aoFechar} title="Fechar (Esc)" aria-label="Fechar"><Icone nome="fechar" tamanho={18} /></button>
        </div>
      </div>
      <div ref={palco} className={`mapa-vis-palco${arrastando ? ' arrastando' : ''}`}
        onPointerDown={apertar} onPointerMove={mover} onPointerUp={soltar} onPointerCancel={soltar} onDoubleClick={duploClique}>
        {erro ? <p className="mapa-vis-aviso">Não foi possível montar o mapa. Feche e tente de novo.</p>
          : !imagem ? <p className="mapa-vis-aviso">Preparando o mapa…</p>
            : <img src={imagem.url} alt={titulo} width={imagem.w} height={imagem.h} draggable={false}
                style={{ transform: `translate(${vista.x}px, ${vista.y}px) scale(${vista.s})` }} />}
      </div>
      <p className="mapa-vis-dica">Arraste para mover · Role o mouse, use a pinça ou os botões para o zoom · Clique duas vezes para aproximar</p>
    </div>
  );
}
