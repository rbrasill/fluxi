import { useEffect, useRef, useState } from 'react';

const FOCAVEIS = 'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled)';

/**
 * O teclado de uma janela aberta sobre a página: o foco entra nela, o Tab não sai, Esc pede para fechar (`aoEsc` decide)
 * e, ao fechar, o foco volta para o botão que a abriu. Devolve a referência para a caixa da janela.
 * Com um diálogo de confirmação por cima (`components/Dialogos`), quem cuida do teclado é ele: este não recebe nada.
 */
export function useJanela<T extends HTMLElement>(aoEsc: () => void) {
  const caixa = useRef<T>(null);
  const esc = useRef(aoEsc);
  // Quem tinha o foco, lido ao montar: depois disso um campo com autoFocus já o teria levado.
  const [anterior] = useState(() => (typeof document === 'undefined' ? null : document.activeElement as HTMLElement | null));
  useEffect(() => { esc.current = aoEsc; });
  useEffect(() => {
    // O foco entra na janela: no campo marcado com `data-foco-inicial`, se houver, ou na própria caixa. Se um campo com
    // autoFocus já ficou com ele, nada muda.
    if (!caixa.current?.contains(document.activeElement)) (caixa.current?.querySelector<HTMLElement>('[data-foco-inicial]') ?? caixa.current)?.focus();
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); esc.current(); return; }
      if (e.key !== 'Tab' || !caixa.current) return;
      const itens = [...caixa.current.querySelectorAll<HTMLElement>(FOCAVEIS)].filter((x) => x.offsetParent !== null);
      if (!itens.length) return;
      const [primeiro, ultimo] = [itens[0], itens[itens.length - 1]];
      const fora = !caixa.current.contains(document.activeElement) || document.activeElement === caixa.current;
      if (e.shiftKey ? fora || document.activeElement === primeiro : fora || document.activeElement === ultimo) {
        e.preventDefault();
        (e.shiftKey ? ultimo : primeiro).focus();
      }
    };
    document.addEventListener('keydown', tecla);
    return () => {
      document.removeEventListener('keydown', tecla);
      if (anterior?.isConnected) anterior.focus();
    };
  }, [anterior]);
  return caixa;
}

/** Chama `f` quando a pessoa volta para esta aba (depois de resolver algo em outra, por exemplo). */
export function useAoVoltar(f: () => void) {
  const atual = useRef(f);
  useEffect(() => { atual.current = f; });
  useEffect(() => {
    const voltou = () => { if (document.visibilityState === 'visible') atual.current(); };
    window.addEventListener('focus', voltou);
    document.addEventListener('visibilitychange', voltou);
    return () => { window.removeEventListener('focus', voltou); document.removeEventListener('visibilitychange', voltou); };
  }, []);
}
