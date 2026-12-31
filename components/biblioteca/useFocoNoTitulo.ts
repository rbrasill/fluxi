'use client';
import { useEffect, useRef } from 'react';
import { useBiblioteca } from './Contexto';

// Ao mudar de página dentro da Biblioteca, o foco vai para o título quando o conteúdo chega, para quem usa o teclado ou o
// leitor de tela continuar dali. Não no carregamento da página, nem com #seção no endereço (o foco é da seção), nem com
// uma janela aberta (o foco é dela), nem com a pessoa já num campo (digitando na busca, por exemplo).

/** `chave`: o que identifica o conteúdo que está na tela; vazia enquanto ele não chegou. */
export function useFocoNoTitulo(chave: string) {
  const { navegou } = useBiblioteca();
  const focada = useRef('');
  useEffect(() => {
    if (!chave || focada.current === chave) return;
    focada.current = chave;
    if (!navegou() || location.hash || document.querySelector('.bib [role="dialog"]')) return;
    if (document.activeElement instanceof HTMLElement && document.activeElement.matches('input, select, textarea')) return;
    document.querySelector<HTMLElement>('.bib main h1')?.focus({ preventScroll: true });
  }, [chave, navegou]);
}
