'use client';
import { useEffect, useState, type MouseEvent } from 'react';
import { Icone } from '@/components/Icone';

// "Nesta página": o índice do documento. A partir de 901px fica aberto ao lado do texto; abaixo disso é uma barra que
// abre. A seção que está na tela fica marcada, e o endereço com #seção leva até ela.

const LARGO = '(min-width: 901px)';
const doEndereco = () => { try { return decodeURIComponent(location.hash.slice(1)); } catch { return ''; } };
const rolarAte = (ancora: string, suave = false) => {
  const e = document.getElementById(ancora);
  if (!e) return;
  e.scrollIntoView({ block: 'start', behavior: suave && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'auto' });
  if (!e.hasAttribute('tabindex')) e.tabIndex = -1;
  e.focus({ preventScroll: true });
};

export function NestaPagina({ itens }: { itens: { ancora: string; rotulo: string; sub?: boolean }[] }) {
  const [largo, setLargo] = useState(false);
  const [aberto, setAberto] = useState(false);
  const [atual, setAtual] = useState('');
  const chave = itens.map((i) => i.ancora).join(' ');

  useEffect(() => {
    const m = matchMedia(LARGO);
    const ajustar = () => { setLargo(m.matches); setAberto(m.matches); };
    ajustar();
    m.addEventListener('change', ajustar);
    return () => m.removeEventListener('change', ajustar);
  }, []);

  // A marca: o último item cujo começo já passou do terço de cima da tela. No fim da página, onde as últimas seções não
  // chegam lá, vale a do endereço (se estiver na tela) ou a última.
  useEffect(() => {
    const ancoras = chave ? chave.split(' ') : [];
    let pedido = 0;
    const marcar = () => {
      pedido = 0;
      const topoDe = (a: string) => document.getElementById(a)?.getBoundingClientRect().top;
      let marcada = ancoras[0] ?? '';
      for (const a of ancoras) { const t = topoDe(a); if (t !== undefined && t <= innerHeight * 0.34) marcada = a; }
      if (scrollY > 0 && innerHeight + scrollY >= document.documentElement.scrollHeight - 2) {
        const h = doEndereco(), t = ancoras.includes(h) ? topoDe(h) : undefined;
        marcada = t !== undefined && t >= 0 ? h : ancoras[ancoras.length - 1] ?? '';
      }
      setAtual(marcada);
    };
    const depois = () => { pedido ||= requestAnimationFrame(marcar); };
    const mudouOEndereco = () => { if (ancoras.includes(doEndereco())) rolarAte(doEndereco()); depois(); };
    addEventListener('scroll', depois, { passive: true });
    addEventListener('resize', depois);
    addEventListener('hashchange', mudouOEndereco);
    depois();
    return () => {
      cancelAnimationFrame(pedido);
      removeEventListener('scroll', depois);
      removeEventListener('resize', depois);
      removeEventListener('hashchange', mudouOEndereco);
    };
  }, [chave]);

  // Quem chega com #seção no endereço: o conteúdo só existe depois de carregado, então a rolagem é feita aqui. A página
  // ainda pode crescer (imagens, o topo); até a pessoa mexer na tela (ou 3 segundos), a seção volta ao lugar.
  useEffect(() => {
    const h = doEndereco();
    if (!h || !chave.split(' ').includes(h)) return;
    const tamanho = new ResizeObserver(() => rolarAte(h)); // o primeiro aviso vem logo ao observar
    const parar = () => {
      tamanho.disconnect();
      for (const t of ['wheel', 'touchstart', 'keydown', 'pointerdown']) removeEventListener(t, parar);
    };
    tamanho.observe(document.body);
    for (const t of ['wheel', 'touchstart', 'keydown', 'pointerdown']) addEventListener(t, parar);
    const prazo = setTimeout(parar, 3000);
    return () => { clearTimeout(prazo); parar(); };
  }, [chave]);

  if (!itens.length) return null;

  function ir(e: MouseEvent<HTMLAnchorElement>, ancora: string) {
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.button) return;
    e.preventDefault();
    if (!largo) {
      // Fecha antes de rolar: a barra aberta fica acima do texto e mudaria o lugar da seção.
      const d = e.currentTarget.closest('details');
      if (d) d.open = false;
      setAberto(false);
    }
    // `pushState`, que o Next acompanha: com `location.hash` a entrada do histórico fica sem o estado dele, e o voltar a
    // partir de outro documento mudaria o endereço sem mudar a tela. Ele não dispara "hashchange": rola e marca aqui.
    if (doEndereco() !== ancora) history.pushState(null, '', `#${ancora}`);
    rolarAte(ancora, true);
    setAtual(ancora);
  }

  return (
    <nav className="idx" aria-label="Nesta página">
      <details open={aberto} onToggle={(e) => setAberto(e.currentTarget.open)}>
        <summary tabIndex={largo ? -1 : undefined} onClick={(e) => { if (largo) e.preventDefault(); }}>Nesta página<Icone nome="seta-baixo" tamanho={18} /></summary>
        <ol>
          {itens.map((i) => (
            <li key={i.ancora} className={i.sub ? 'sub' : undefined}>
              <a href={`#${i.ancora}`} aria-current={atual === i.ancora ? 'location' : undefined} onClick={(e) => ir(e, i.ancora)}>{i.rotulo}</a>
            </li>
          ))}
        </ol>
      </details>
    </nav>
  );
}
