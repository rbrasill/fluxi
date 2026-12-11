'use client';
import { useEffect, useState } from 'react';
import { Icone } from '@/components/Icone';

// Botões discretos no canto da tela: voltar ao topo e ir ao fim (decisão 234). Cada um só aparece quando
// falta mais de uma tela para chegar ao seu destino (ex.: POP com muitos passos); em páginas curtas não aparecem.
// Dentro do app, quem os põe na tela é o layout (app/app/layout.tsx), uma vez só; as páginas públicas põem os seus.

export function VoltarAoTopo() {
  const [topo, setTopo] = useState(false);
  const [fim, setFim] = useState(false);

  useEffect(() => {
    let quadro = 0;
    const conferir = () => {
      quadro = 0;
      const tela = window.innerHeight;
      const y = window.scrollY;
      const total = document.documentElement.scrollHeight;
      setTopo(y > tela);
      setFim(total - (y + tela) > tela);
    };
    const pedir = () => { if (!quadro) quadro = requestAnimationFrame(conferir); };
    conferir();
    window.addEventListener('scroll', pedir, { passive: true });
    window.addEventListener('resize', pedir);
    // A página cresce depois de carregar (passos, imagens): reconfere quando a altura muda.
    const obs = new ResizeObserver(pedir);
    obs.observe(document.body);
    return () => {
      if (quadro) cancelAnimationFrame(quadro);
      window.removeEventListener('scroll', pedir);
      window.removeEventListener('resize', pedir);
      obs.disconnect();
    };
  }, []);

  function irPara(destino: 'topo' | 'fim') {
    const suave = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const top = destino === 'topo' ? 0 : document.documentElement.scrollHeight;
    window.scrollTo({ top, behavior: suave ? 'smooth' : 'auto' });
  }

  return (
    <div className="rolagem-atalhos">
      <button type="button" className={`voltar-topo ${topo ? 'visivel' : ''}`} onClick={() => irPara('topo')} aria-label="Voltar ao topo" title="Voltar ao topo" tabIndex={topo ? 0 : -1}>
        <Icone nome="topo" tamanho={18} />
      </button>
      <button type="button" className={`voltar-topo ${fim ? 'visivel' : ''}`} onClick={() => irPara('fim')} aria-label="Ir para o fim da página" title="Ir para o fim da página" tabIndex={fim ? 0 : -1}>
        <Icone nome="fim" tamanho={18} />
      </button>
    </div>
  );
}
