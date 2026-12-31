'use client';
import { useEffect, useRef, type ReactNode } from 'react';

// Coluna lateral que acompanha a rolagem (decisão 234). Se cabe na tela, fica presa no topo, como antes.
// Se é mais alta que a tela, rola junto com a página: descendo, para quando o fim dela chega ao pé da tela;
// subindo, para quando o começo dela chega ao topo. Assim todo cartão fica ao alcance em qualquer ponto
// da página, sem barra de rolagem dentro da coluna (que cortaria menus e sombras).

const MARGEM = 20;

export function LateralQueAcompanha({ className, rotulo, children }: { className?: string; rotulo: string; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let topo = MARGEM;
    let ultimoY = window.scrollY;
    let quadro = 0;

    const ajustar = () => {
      quadro = 0;
      // Abaixo de 1100px a coluna desce para baixo do conteúdo e não fica presa (ver CSS).
      if (getComputedStyle(el).position !== 'sticky') { el.style.top = ''; ultimoY = window.scrollY; return; }
      const y = window.scrollY;
      const sobra = window.innerHeight - el.offsetHeight - MARGEM; // negativo quando a coluna não cabe
      topo = sobra >= MARGEM ? MARGEM : Math.min(MARGEM, Math.max(sobra, topo - (y - ultimoY)));
      ultimoY = y;
      el.style.top = `${Math.round(topo)}px`;
    };
    const pedir = () => { if (!quadro) quadro = requestAnimationFrame(ajustar); };

    ajustar();
    window.addEventListener('scroll', pedir, { passive: true });
    window.addEventListener('resize', pedir);
    // Cartões abrem e fecham (comentários, avisos): a altura muda sem rolagem.
    const obs = new ResizeObserver(pedir);
    obs.observe(el);
    return () => {
      if (quadro) cancelAnimationFrame(quadro);
      window.removeEventListener('scroll', pedir);
      window.removeEventListener('resize', pedir);
      obs.disconnect();
      el.style.top = '';
    };
  }, []);

  return <aside ref={ref} className={className} aria-label={rotulo}>{children}</aside>;
}
